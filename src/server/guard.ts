import { AsyncLocalStorage } from "node:async_hooks";
import type { LocketClient } from "locket-sdk";
import { createClient } from "./locket";
import { drop, load, save } from "./store";

// Live clients; store.ts brings them back after a restart.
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
export const IDLE_MS = setting("SESSION_IDLE_HOURS", 30 * 24) * 60 * 60 * 1000;
export const MAX_MS = setting("SESSION_MAX_DAYS", 90) * 24 * 60 * 60 * 1000;
const born = new WeakMap<LocketClient, number>();
const seen = new WeakMap<LocketClient, number>();
const written = new WeakMap<LocketClient, { at: number; token: string }>();
export const expired = (start: number, last: number) => Date.now() - last > IDLE_MS || Date.now() - start > MAX_MS;

export function end(id: string) {
  sessions.delete(id);
  drop(id);
}
export function live(id: string) {
  const client = sessions.get(id);
  if (client && expired(born.get(client) ?? Date.now(), seen.get(client) ?? Date.now())) {
    end(id);
    return;
  }
  return client;
}
export function touch(client: LocketClient, id = "") {
  if (!born.has(client)) born.set(client, Date.now());
  seen.set(client, Date.now());
  const token = client.session?.refreshToken;
  const last = written.get(client);
  // Once an hour is enough for the idle clock; a rotated token is written at once.
  if (!id || !token || (last?.token === token && Date.now() - last.at < 3_600_000)) return;
  try {
    const { uid, email } = client.session;
    save(id, { born: born.get(client)!, seen: Date.now(), data: { uid: uid!, email: email!, refreshToken: token, installationId: client.device.installationId } });
    written.set(client, { at: Date.now(), token });
  } catch (e) {
    console.error(`session not saved: ${(e as Error).message}`); // still signed in until a restart
  }
}

// One restore per session, however many requests arrive at once.
const restoring = new Map<string, Promise<LocketClient | undefined>>();
export async function resume(id: string) {
  if (sessions.has(id)) return live(id);
  let job = restoring.get(id);
  if (!job) restoring.set(id, (job = revive(id).finally(() => restoring.delete(id))));
  return job;
}
async function revive(id: string) {
  const saved = load(id);
  if (!saved) return;
  if (expired(saved.born, saved.seen)) return void drop(id);
  const client = createClient();
  const { uid, email, refreshToken, installationId } = saved.data;
  // Any non-empty idToken: refresh() replaces it.
  Object.assign(client.session, { uid, email, refreshToken, idToken: "expired", expiresAt: 0 });
  client.device.installationId = installationId;
  try {
    await client.session.refresh();
  } catch (e) {
    // A refused token is gone for good; an unreachable Google is not.
    if (!/request failed/i.test((e as Error).message)) drop(id);
    return;
  }
  if (!load(id)) return;
  born.set(client, saved.born);
  sessions.set(id, client);
  touch(client, id);
  return client;
}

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

// locket-sdk turns failed reads into empty lists. Watch its requests so the route can report them.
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
// locket-sdk reads one page of a chat. Firestore orders pages by document id, not by time, so new
// messages can sit on a later page.
// ponytail: reads the whole thread each time, at most 40 pages; keep a cursor if threads get huge.
const chatList = /^https:\/\/firestore\.googleapis\.com\/.*\/documents\/(users\/[^/?]+\/conversations|conversations\/[^/?]+\/messages)$/;
export const allPages = (base: typeof fetch) =>
  Object.assign(async (...args: Parameters<typeof fetch>) => {
    const url = String(args[0] instanceof Request ? args[0].url : args[0]);
    if (!chatList.test(url) || (args[1]?.method ?? "GET") !== "GET") return base(...args);
    const documents: unknown[] = [];
    let token = "";
    for (let page = 0; page < 40; page++) {
      const res = await base(`${url}?pageSize=300${token && `&pageToken=${encodeURIComponent(token)}`}`, args[1]);
      if (!res.ok) return res;
      const data = (await res.json()) as { documents?: unknown[]; nextPageToken?: string };
      documents.push(...(data.documents ?? []));
      token = data.nextPageToken ?? "";
      if (!token) break;
    }
    return Response.json({ documents });
  }, base) as typeof fetch;
globalThis.fetch = trackFetch(allPages(globalThis.fetch));

export function guard(handler: (req: Bun.BunRequest, client: LocketClient) => Promise<Response>) {
  return async (req: Bun.BunRequest) => {
    if (foreign(req)) return fail(403, "Sai nguồn gửi");
    const client = await resume(sid(req));
    if (!client) return fail(401, "Chưa đăng nhập");
    touch(client, sid(req));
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
