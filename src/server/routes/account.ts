import type { LocketClient, SetDeviceOptions } from "locket.js";
import { version } from "../../../node_modules/locket.js/package.json";
import { createClient } from "../locket";
import { isUid, isUsername } from "./friends";
import { end, expired, fail, foreign, guard, live, MAX_MS, publicHost, readJson, resume, safeMessage, sessions, setting, sid, touch } from "../guard";
import { getBirthdate, setBirthdate, getLang, getSeen, getUi, setLang, setSeen, setUi } from "../lang";
import { prune } from "../store";

// ponytail: one counter for everyone, so someone who knows an allowed email can stall its login;
// count per client address once the proxy's header can be trusted. Parallel attempts count before they finish.
export const LOGIN_LIMIT = setting("LOGIN_LIMIT", 5); // per minute
let attempts: number[] = [];

const ok = () => Response.json({ ok: true });

// Other signed-in accounts of this browser. The ids open the sealed sessions, so they stay in httpOnly cookies.
const MAX_ACCOUNTS = 4;
const others = (req: Bun.BunRequest) => (req.cookies.get("sids") ?? "").split(".").filter((id) => id && id !== sid(req));
const keep = (req: Bun.BunRequest, current: string, rest: string[]) => {
  const options = { httpOnly: true, sameSite: "strict" as const, path: "/", maxAge: Math.floor(MAX_MS / 1000), secure: new URL(req.url).hostname === publicHost() };
  req.cookies.set("sid", current, options);
  req.cookies.set("sids", rest.join("."), options);
};
const signedIn = async (ids: string[]) =>
  (await Promise.all(ids.map(async (id) => ({ id, client: await resume(id) })))).flatMap(({ id, client }) => (client ? [{ id, client }] : []));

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
      const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown; add?: unknown } | null;
      if (typeof body?.email !== "string" || typeof body.password !== "string" || !body.email || !body.password)
        return fail(400, "Thiếu email hoặc mật khẩu");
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
      // Adding keeps the accounts already here; a plain login replaces the current one.
      const here = [...(body.add === true ? [sid(req)] : []), ...others(req)].filter(Boolean);
      if (body.add !== true) end(sid(req));
      // Signing in again to an account that is here replaces its old session.
      for (const old of await signedIn(here)) if (old.client.session.uid === client.session.uid) end(old.id);
      const kept = (await signedIn(here)).map((s) => s.id);
      for (const id of kept.splice(MAX_ACCOUNTS - 1)) end(id);
      for (const old of sessions.keys()) live(old); // drops the expired ones
      prune(expired);
      const id = crypto.randomUUID();
      touch(client, id);
      sessions.set(id, client);
      keep(req, id, kept);
      return Response.json({ ok: true });
    },
  },
  "/api/logout": {
    POST: guard(async (req) => {
      end(sid(req));
      const [next, ...rest] = (await signedIn(others(req))).map((s) => s.id);
      if (next) keep(req, next, rest);
      else {
        req.cookies.delete("sid");
        req.cookies.delete("sids");
      }
      return Response.json({ ok: true, switched: Boolean(next) });
    }),
  },
  "/api/accounts": {
    GET: guard(async (req, client) => {
      const list = [client, ...(await signedIn(others(req))).map((s) => s.client)];
      return Response.json(
        await Promise.all(
          list.map(async (c) => {
            const profile = await c.user.getProfile().catch(() => null);
            return { uid: c.session.uid, email: c.session.email, first_name: profile?.first_name, last_name: profile?.last_name, current: c === client };
          }),
        ),
      );
    }),
    POST: guard(async (req) => {
      const uid = (await readJson(req))?.uid ?? "";
      const open = await signedIn(others(req));
      const target = open.find((s) => s.client.session.uid === uid);
      if (!target) return fail(404, "Tài khoản này chưa đăng nhập trên trình duyệt");
      keep(req, target.id, [sid(req), ...open.filter((s) => s !== target).map((s) => s.id)]);
      return ok();
    }),
  },
  "/api/me": {
    GET: guard(async (_req, client) => {
      const profile = await client.user.getProfile();
      const theirs: unknown = profile?.birthdate;
      if (typeof theirs === "string" && /^\d{4}-\d{2}-\d{2}/.test(theirs)) return Response.json(profile);
      // Field names and shape only, digits masked: enough to learn what Locket sends.
      console.log("profile birth fields:", JSON.stringify(Object.entries(profile ?? {}).filter(([key]) => /birth/i.test(key))).replace(/\d/g, "9"));
      const mine = getBirthdate(client.session.uid!);
      return Response.json(mine ? { ...profile, birthdate: mine } : profile);
    }),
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
  // Always the session's own account: the body never names one.
  "/api/me/lang": {
    GET: guard(async (_req, client) => Response.json({ lang: getLang(client.session.uid!) })),
    POST: guard(async (req, client) => {
      const lang = (await readJson(req))?.lang;
      if (lang !== "vi" && lang !== "en") return fail(400, "Yêu cầu không hợp lệ");
      setLang(client.session.uid!, lang);
      return ok();
    }),
  },
  "/api/me/ui": {
    GET: guard(async (_req, client) => Response.json({ ui: getUi(client.session.uid!) })),
    POST: guard(async (req, client) => {
      const ui = (await readJson(req))?.ui;
      if (ui !== "v1" && ui !== "v2") return fail(400, "Yêu cầu không hợp lệ");
      setUi(client.session.uid!, ui);
      return ok();
    }),
  },
  "/api/me/seen": {
    GET: guard(async (_req, client) => Response.json({ on: getSeen(client.session.uid!) })),
    POST: guard(async (req, client) => {
      const on = (await readJson(req))?.on as unknown;
      if (on !== "yes" && on !== "no") return fail(400, "Yêu cầu không hợp lệ");
      setSeen(client.session.uid!, on === "yes");
      return ok();
    }),
  },
  "/api/me/search": {
    GET: guard(async (_req, client) => {
      const token = await client.session.getValidToken();
      const res = await fetch(`https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/users/${client.session.uid}`, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) return fail(502, `Không đọc được dữ liệu từ Locket (${res.status})`);
      const { fields } = (await res.json()) as { fields?: { username_discoverability_disabled?: { booleanValue?: boolean } } };
      return Response.json({ allow: !fields?.username_discoverability_disabled?.booleanValue });
    }),
    POST: guard(async (req, client) => {
      const allow = (await readJson(req))?.allow;
      if (allow !== "on" && allow !== "off") return fail(400, "Yêu cầu không hợp lệ");
      await client.postApi("changeProfileInfo", { username_discoverability_disabled: allow === "off" });
      return ok();
    }),
  },
  "/api/me/birthdate": {
    POST: guard(async (req, client) => {
      const birthdate = (await readJson(req))?.birthdate ?? "";
      if (!isBirthdate(birthdate)) return fail(400, "Ngày sinh phải có dạng YYYY-MM-DD");
      await client.user.updateBirthdate(birthdate);
      setBirthdate(client.session.uid!, birthdate);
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
