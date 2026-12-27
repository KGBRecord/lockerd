import { createClient } from "../locket";
import { fail, guard, readJson, sessions, sid } from "./guard";

export const accountRoutes = {
  "/api/login": {
    POST: async (req: Bun.BunRequest) => {
      // JSON only: a cross-site form cannot send it without a preflight.
      if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Cần JSON");
      const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
      if (typeof body?.email !== "string" || typeof body.password !== "string" || !body.email || !body.password)
        return fail(400, "Thiếu email hoặc mật khẩu");
      const client = createClient();
      try {
        await client.login(body.email, body.password);
      } catch (e) {
        return fail(401, e instanceof Error ? e.message : String(e));
      }
      const id = crypto.randomUUID();
      sessions.set(id, client);
      req.cookies.set("sid", id, { httpOnly: true, sameSite: "strict", path: "/" });
      return Response.json({ ok: true });
    },
  },
  "/api/logout": {
    POST: guard(async (req) => {
      sessions.delete(sid(req));
      req.cookies.delete("sid");
      return Response.json({ ok: true });
    }),
  },
  "/api/me": {
    GET: guard(async (_req, client) => Response.json(await client.user.getProfile())),
    POST: guard(async (req, client) => {
      const body = await readJson(req);
      if (!body?.first) return fail(400, "Thiếu tên");
      await client.user.updateName(body.first, body.last ?? "");
      return Response.json({ ok: true });
    }),
  },
};
