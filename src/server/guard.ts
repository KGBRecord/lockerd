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

export function guard(handler: (req: Bun.BunRequest, client: LocketClient) => Promise<Response>) {
  return async (req: Bun.BunRequest) => {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) return fail(403, "Sai nguồn gửi");
    const client = sessions.get(sid(req));
    if (!client) return fail(401, "Chưa đăng nhập");
    try {
      return await handler(req, client);
    } catch (e) {
      return fail(502, e instanceof Error ? e.message : String(e));
    }
  };
}
