import type { LocketClient } from "locket.js";
import { createClient } from "./locket";

// Static files only, resolved under fixed folders.
const webCore = new URL("./node_modules/@lynx-js/web-core/dist/client_prod/", import.meta.url);
const file = (path: string) => async () => {
  const found = Bun.file(new URL(path, import.meta.url));
  return (await found.exists()) ? new Response(found) : new Response("Not found. Run: bun run build", { status: 404 });
};

// ponytail: sessions live in memory, a restart means logging in again; persist them if that hurts.
const sessions = new Map<string, LocketClient>();

const fail = (status: number, error: string) => Response.json({ error }, { status });
const sid = (req: Bun.BunRequest) => req.cookies.get("sid") ?? "";

// JSON only: a cross-site form cannot send it without a preflight.
async function readJson(req: Request): Promise<Record<string, string | undefined> | null> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return null;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return null;
  return Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string"));
}

function guard(handler: (req: Bun.BunRequest, client: LocketClient) => Promise<Response>) {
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

export const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 15 * 1024 * 1024,
  routes: {
    "/": file("./index.html"),
    "/host.js": file("./host.js"),
    "/main.web.bundle": file("./dist/main.web.bundle"),
    "/lynx-web/*": async (req) => {
      const url = new URL(new URL(req.url).pathname.slice("/lynx-web/".length), webCore);
      if (!url.href.startsWith(webCore.href)) return fail(404, "Not found");
      const found = Bun.file(url);
      return (await found.exists()) ? new Response(found) : fail(404, "Not found");
    },
    "/api/login": {
      POST: async (req) => {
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
    "/api/friends": {
      GET: guard(async (_req, client) => {
        const [friends, requests] = await Promise.all([client.friends.getAllFriends(), client.friends.getFriendRequests()]);
        return Response.json({ friends, ...requests });
      }),
      POST: guard(async (req, client) => {
        const body = await readJson(req);
        const actions = {
          add: (v: string) => client.friends.sendRequestByUsername(v),
          accept: (v: string) => client.friends.acceptRequest(v),
          remove: (v: string) => client.friends.remove(v),
        };
        if (!body?.value || !Object.hasOwn(actions, body.action ?? "")) return fail(400, "Yêu cầu không hợp lệ");
        await actions[body.action as keyof typeof actions](body.value);
        return Response.json({ ok: true });
      }),
    },
    "/api/moments": {
      GET: guard(async (req, client) => {
        const pageToken = new URL(req.url).searchParams.get("page");
        return Response.json(await client.moments.getMoments({ limit: 24, pageToken }));
      }),
      POST: guard(async (req, client) => {
        const form = await req.formData();
        const file = form.get("image");
        if (!(file instanceof File) || !file.type.startsWith("image/")) return fail(400, "Cần một tấm ảnh");
        // Anything but an explicit choice stays private.
        const audience = form.get("audience");
        const recipients = form.getAll("to").map(String);
        if (audience === "some" && !recipients.length) return fail(400, "Chưa chọn người nhận");
        await client.moments.post({
          image: Buffer.from(await file.arrayBuffer()),
          caption: String(form.get("caption") ?? ""),
          isPrivate: audience !== "all" && audience !== "some",
          recipients: audience === "some" ? recipients : null,
        });
        return Response.json({ ok: true });
      }),
    },
  },
});

console.log(`lockerd: ${server.url}`);
