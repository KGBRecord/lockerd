import { AsyncLocalStorage } from "node:async_hooks";
import type { LocketClient } from "locket.js";

// ponytail: sessions live in memory, a restart means logging in again; persist them if that hurts.
export const sessions = new Map<string, LocketClient>();

export const fail = (status: number, error: string) => Response.json({ error }, { status });
export const sid = (req: Bun.BunRequest) => req.cookies.get("sid") ?? "";

// JSON only: a cross-site form cannot send it without a preflight.
export async function readJson(req: Request): Promise<Record<string, string | undefined> | null> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return null;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return null;
  return Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string"));
}

// A missing or nonsense value keeps the default, never "no limit".
export const setting = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return value > 0 && Number.isFinite(value) ? value : fallback;
};
export const IDLE_MS = setting("SESSION_IDLE_HOURS", 12) * 60 * 60 * 1000;
export const MAX_MS = setting("SESSION_MAX_DAYS", 7) * 24 * 60 * 60 * 1000;
const born = new WeakMap<LocketClient, number>();
const seen = new WeakMap<LocketClient, number>();
export function live(id: string) {
  const client = sessions.get(id);
  if (client && (Date.now() - (seen.get(client) ?? Date.now()) > IDLE_MS || Date.now() - (born.get(client) ?? Date.now()) > MAX_MS)) {
    sessions.delete(id);
    return;
  }
  return client;
}
export const touch = (client: LocketClient) => {
  if (!born.has(client)) born.set(client, Date.now());
  seen.set(client, Date.now());
};

// The Host check stops DNS rebinding, where the attacker's page and its Host header agree with each other.
// One public name, served over HTTPS by a proxy or tunnel that keeps the Host header.
export const publicHost = () => process.env.PUBLIC_HOST?.trim().toLowerCase() ?? "";
export function foreign(req: Request) {
  const url = new URL(req.url);
  const origin = req.headers.get("origin");
  if (url.hostname === publicHost()) return origin !== null && origin !== `https://${url.host}`;
  return !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || (origin !== null && origin !== url.origin);
}

// Upstream text can quote request URLs and tokens.
export const safeMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e))
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "***")
    .replace(/((?:token|key|upload_id)=)[^&\s"']+/gi, "$1***")
    .slice(0, 300);

// locket.js turns failed reads into empty lists. Watch its requests so the route can report them.
// ponytail: misses errors sent with HTTP 200; drop this once the library throws.
const failures = new AsyncLocalStorage<Map<string, number | string>>();
// Reaction reads stay optional: they decorate a list that is still useful without them.
const watched = /^https:\/\/(firestore\.googleapis\.com\/(?!.*\/reactions$)|securetoken\.googleapis\.com\/|api\.locketcamera\.com\/getLatestMomentV2$)/;
export const trackFetch = (base: typeof fetch) =>
  Object.assign(async (...args: Parameters<typeof fetch>) => {
    const failed = failures.getStore();
    const url = String(args[0] instanceof Request ? args[0].url : args[0]);
    if (!failed || !watched.test(url)) return base(...args);
    try {
      const res = await base(...args);
      // A successful retry of the same URL clears the failure.
      if (res.ok || res.status === 304) failed.delete(url);
      else failed.set(url, res.status);
      return res;
    } catch (e) {
      failed.set(url, "mất kết nối");
      throw e;
    }
  }, base) as typeof fetch;
globalThis.fetch = trackFetch(globalThis.fetch);

export function guard(handler: (req: Bun.BunRequest, client: LocketClient) => Promise<Response>) {
  return async (req: Bun.BunRequest) => {
    if (foreign(req)) return fail(403, "Sai nguồn gửi");
    const client = live(sid(req));
    if (!client) return fail(401, "Chưa đăng nhập");
    touch(client);
    const failed = new Map<string, number | string>();
    try {
      const res = await failures.run(failed, () => handler(req, client));
      const [reason] = failed.values();
      // Only reads: failing a write that went through would invite a duplicate retry.
      return reason === undefined || req.method !== "GET" ? res : fail(502, `Không đọc được dữ liệu từ Locket (${reason})`);
    } catch (e) {
      return fail(502, safeMessage(e));
    }
  };
}
