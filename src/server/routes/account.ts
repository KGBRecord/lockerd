import type { LocketClient, SetDeviceOptions } from "locket.js";
import { version } from "../../../node_modules/locket.js/package.json";
import { createClient } from "../locket";
import { isUid, isUsername } from "./friends";
import { fail, foreign, guard, live, publicHost, readJson, safeMessage, sessions, setting, sid, touch } from "../guard";

// A public server must not be a Locket gateway for strangers. Not tied to the request's Host,
// which a proxy passes through from the caller.
function mayLogIn(email: string) {
  const allowed = (process.env.ALLOWED_EMAILS ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
  return allowed.length ? allowed.includes(email.trim().toLowerCase()) : !publicHost();
}

// ponytail: one counter for everyone, so someone who knows an allowed email can stall its login;
// count per client address once the proxy's header can be trusted. Parallel attempts count before they finish.
export const LOGIN_LIMIT = setting("LOGIN_LIMIT", 5); // per minute
let attempts: number[] = [];

const ok = () => Response.json({ ok: true });

// A real calendar day between 1900 and today.
const isBirthdate = (v: string) => {
  const day = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(day.getTime()) && day.toISOString().startsWith(v) && v >= "1900" && day.getTime() <= Date.now();
};

// Judged by magic bytes, the declared MIME type is the caller's word.
const isImage = (b: Buffer) =>
  b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
  b.subarray(0, 4).toString("latin1") === "\x89PNG" ||
  (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP");

// Every field ends up in a request header or analytics value.
const DEVICE_FIELDS = {
  modelName: /^[\w ,.()-]{1,40}$/,
  hardwareModel: /^(hw\/)?[A-Za-z]+\d+[,_]\d+$/,
  iosVersion: /^\d{1,2}(\.\d{1,2}){0,2}$/,
  appVersion: /^\d{1,3}(\.\d{1,3}){1,2}$/,
  buildNumber: /^\d{1,8}$/,
  customUserAgent: /^[\x20-\x7e]{1,200}$/,
};

// Never sends device or App Check tokens back to the browser.
const deviceState = (client: LocketClient) => {
  const { appcheck_token: _a, instance_id_token: _i, ...device } = client.device.toDict();
  const { token: _t, ...appcheck } = client.getAppCheckStatus();
  return Response.json({ authenticated: client.isAuthenticated(), device, userAgent: client.device.userAgent, appcheck });
};

export const accountRoutes = {
  "/api/login": {
    POST: async (req: Bun.BunRequest) => {
      if (foreign(req)) return fail(403, "Sai nguồn gửi");
      // JSON only: a cross-site form cannot send it without a preflight.
      if (!req.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Cần JSON");
      const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
      if (typeof body?.email !== "string" || typeof body.password !== "string" || !body.email || !body.password)
        return fail(400, "Thiếu email hoặc mật khẩu");
      if (!mayLogIn(body.email)) return fail(403, "Tài khoản này không được phép dùng máy chủ");
      attempts = attempts.filter((at) => Date.now() - at < 60_000);
      if (attempts.length >= LOGIN_LIMIT) return fail(429, "Thử đăng nhập quá nhiều lần, đợi một phút");
      attempts.push(Date.now());
      const client = createClient();
      try {
        await client.login(body.email, body.password);
      } catch (e) {
        return fail(401, safeMessage(e));
      }
      attempts = [];
      sessions.delete(sid(req)); // the session this browser had before
      for (const old of sessions.keys()) live(old); // drops the expired ones
      const id = crypto.randomUUID();
      touch(client);
      sessions.set(id, client);
      req.cookies.set("sid", id, { httpOnly: true, sameSite: "strict", path: "/", secure: new URL(req.url).hostname === publicHost() });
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
      const first = body?.first?.trim() ?? "";
      const last = body?.last?.trim() ?? "";
      if (!first) return fail(400, "Thiếu tên");
      if (first.length > 50 || last.length > 50) return fail(400, "Tên quá dài");
      await client.user.updateName(first, last);
      return ok();
    }),
  },
  "/api/me/birthdate": {
    POST: guard(async (req, client) => {
      const birthdate = (await readJson(req))?.birthdate ?? "";
      if (!isBirthdate(birthdate)) return fail(400, "Ngày sinh phải có dạng YYYY-MM-DD");
      await client.user.updateBirthdate(birthdate);
      return ok();
    }),
  },
  "/api/me/sync": {
    POST: guard(async (req, client) => {
      const push = (await readJson(req))?.push;
      if (push !== "on" && push !== "off") return fail(400, "Yêu cầu không hợp lệ");
      await client.user.syncClientData({ pushNotifications: push === "on" });
      return ok();
    }),
  },
  "/api/me/push-token": {
    POST: guard(async (req, client) => {
      const body = await readJson(req);
      if (body?.mode === "fake") await client.user.setNotificationToken({ autoFake: true });
      else if (body?.mode === "clear") await client.user.setNotificationToken({ fcmToken: "", autoFake: false });
      else if (body?.mode === "set" && /^[\w:-]{20,4096}$/.test(body.token ?? ""))
        await client.user.setNotificationToken({ fcmToken: body.token, autoFake: false });
      else return fail(400, "Token không hợp lệ");
      return ok();
    }),
  },
  "/api/avatar": {
    POST: guard(async (req, client) => {
      const file = (await req.formData().catch(() => null))?.get("image");
      if (!(file instanceof File) || file.size > 5 * 1024 * 1024) return fail(400, "Cần một tấm ảnh dưới 5 MB");
      // Only bytes reach the library: a string would be read as a path on this machine.
      const image = Buffer.from(await file.arrayBuffer());
      if (!isImage(image)) return fail(400, "Cần ảnh JPEG, PNG hoặc WebP");
      // The result carries fresh login tokens, so only the status and URL are used.
      const { status, profile_picture_url } = await client.user.updateAvatar(image);
      if (status !== 200) return fail(502, `Không đổi được ảnh đại diện (${status})`);
      return Response.json({ profile_picture_url });
    }),
  },
  "/api/user": {
    GET: guard(async (req, client) => {
      const query = new URL(req.url).searchParams;
      const uid = query.get("uid");
      const username = query.get("username");
      let profile;
      if (uid !== null && isUid(uid)) profile = await client.user.getProfile(uid);
      else if (username !== null && isUsername(username)) profile = await client.user.getProfileByUsername(username);
      else return fail(400, "Người dùng không hợp lệ");
      return !profile || profile.error ? fail(404, "Không tìm thấy người dùng") : Response.json(profile);
    }),
  },
  "/api/device": {
    GET: guard(async (_req, client) => deviceState(client)),
    POST: guard(async (req, client) => {
      const body = await readJson(req);
      if (body?.mode === "auto") client.setDevice({ autoEmulate: true });
      else if (body?.mode === "custom") {
        const options: Record<string, string> = {};
        for (const [key, pattern] of Object.entries(DEVICE_FIELDS)) {
          const value = body[key]?.trim();
          if (!value) continue;
          if (!pattern.test(value)) return fail(400, `Giá trị không hợp lệ: ${key}`);
          options[key] = value;
        }
        if (!Object.keys(options).length) return fail(400, "Chưa nhập thông số nào");
        client.setDevice({ autoEmulate: false, ...(options as SetDeviceOptions) });
      } else return fail(400, "Yêu cầu không hợp lệ");
      return deviceState(client);
    }),
  },
  "/api/appcheck": {
    POST: guard(async (req, client) => {
      const token = (await readJson(req))?.token?.trim();
      // An empty string clears the token; a missing one is a mistake.
      if (token === undefined || (token && !/^[\w.~+/=-]{20,8192}$/.test(token))) return fail(400, "Token không hợp lệ");
      client.setAppCheckToken(token || null);
      return deviceState(client);
    }),
  },
  "/api/appcheck/exchange": {
    POST: guard(async (req, client) => {
      const token = (await readJson(req))?.deviceToken?.trim() ?? "";
      if (!/^[\w+/=-]{20,8192}$/.test(token)) return fail(400, "Device token không hợp lệ");
      await client.exchangeDeviceCheckToken(token);
      return deviceState(client);
    }),
  },
  "/api/update-check": {
    POST: guard(async (_req, client) => Response.json({ current: version, latest: await client.checkForUpdates() })),
  },
};
