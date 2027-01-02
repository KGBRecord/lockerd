import { NoteType, type LocketClient } from "locket-sdk";
import { fail, guard, readJson } from "../guard";
import { square } from "../square";
import { heicToJpeg, isHeic } from "../heic";

class Invalid extends Error {}
const invalid = (message: string): never => {
  throw new Invalid(message);
};
const match = (value: unknown, pattern: RegExp, message: string) => (typeof value === "string" && pattern.test(value) ? value : invalid(message));
// Ids end up inside library URL paths, so no slashes or dots.
const id = (value: unknown) => match(value, /^[A-Za-z0-9_-]{1,128}$/, "Mã không hợp lệ");
const text = (value: unknown, max: number) => (typeof value !== "string" || value.length > max ? invalid("Nội dung không hợp lệ hoặc quá dài") : value);
const int = (value: string | null, min: number, max: number, fallback: number) => {
  if (!value) return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : invalid(`Số phải từ ${min} đến ${max}`);
};
const day = (value: string | null) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && value.length === 10 ? value : invalid("Ngày phải có dạng YYYY-MM-DD");
};

const noteTypes: Record<string, string> = Object.fromEntries(Object.entries(NoteType).filter(([, v]) => typeof v === "string"));
const color = (value: string) => match(value, /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Màu phải có dạng #RRGGBB");

// Options shared by post() and buildOverlay().
function overlayOptions(get: (key: string) => unknown) {
  const noteType = String(get("noteType") || "standard");
  if (!Object.values(noteTypes).includes(noteType)) invalid("Kiểu ghi chú không hợp lệ");
  const colors = String(get("colors") || "").split(",").filter(Boolean).map(color);
  if (colors.length > 4) invalid("Tối đa 4 màu");
  const textColor = String(get("textColor") || "");
  return {
    noteType,
    icon: text(get("icon") || "", 16) || null,
    colors: colors.length ? colors : null,
    textColor: textColor ? color(textColor) : null,
  };
}

const PRIORITIES = ["balanced", "audio", "video"];
const priority = (value: unknown) => (PRIORITIES.includes(String(value || "balanced")) ? String(value || "balanced") : invalid("Ưu tiên nén không hợp lệ"));

// Magic bytes, not the declared MIME type: ffmpeg would follow a playlist disguised as a video to local files.
const isImage = (b: Buffer) => b.subarray(0, 3).toString("hex") === "ffd8ff" || b.subarray(0, 4).toString("hex") === "89504e47" || (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP");
const isVideo = (b: Buffer) => b.toString("latin1", 4, 8) === "ftyp" || b.subarray(0, 4).toString("hex") === "1a45dfa3";

const isGif = (b: Buffer) => b.toString("latin1", 0, 4) === "GIF8";
// A position outside 0..1 would reach the ffmpeg filter; anything odd means the middle.
const place = (v: unknown) => (typeof v === "string" && /^(0(\.\d+)?|1)$/.test(v) ? Number(v) : 0.5);

async function form(req: Request) {
  return req.formData().catch(() => invalid("Cần dữ liệu multipart"));
}
// Only uploaded bytes reach the library: it would treat a string as a local path or a URL to fetch.
async function media(data: Awaited<ReturnType<typeof form>>, name: "image" | "video", gif = false) {
  const file = data.get(name);
  if (file === null) return null;
  const label = name === "image" ? "Ảnh" : "Video";
  if (!(file instanceof File) || !file.size) return invalid(`${label} không hợp lệ`);
  if (file.size > 14 * 1024 * 1024) return invalid(`${label} quá lớn (tối đa 14 MB)`);
  const bytes = Buffer.from(await file.arrayBuffer());
  return (name === "image" ? isImage : isVideo)(bytes) || (gif && isGif(bytes)) ? bytes : invalid(`${label} không đúng định dạng`);
}
const need = <T>(value: T | null, message: string): T => value ?? invalid(message);

const NO_FFMPEG = "Máy chủ không xử lý được video: thiếu ffmpeg hoặc tệp video hỏng. Cài ffmpeg rồi thử lại.";

// locket-sdk writes the posted-moment history to the working directory; keep it in this session's memory.
const inMemory = new WeakSet<object>();
export function keepHistoryInMemory(client: LocketClient) {
  if (inMemory.has(client.moments)) return;
  let history: unknown[] = [];
  Object.assign(client.moments, {
    _loadHistory: () => history,
    _saveHistory: (next: unknown[]) => void (history = next),
  });
  inMemory.add(client.moments);
}

// The library stamps every history entry with the caller's uid; the storage path names the real owner.
const owner = (url = "") => /\/users(?:%2F|\/)([A-Za-z0-9_-]+)(?:%2F|\/)moments/i.exec(url)?.[1];

function route(handler: (req: Bun.BunRequest, client: LocketClient, query: URLSearchParams) => Promise<Response>) {
  const guarded = guard(async (req, client) => {
    try {
      keepHistoryInMemory(client);
      return await handler(req, client, new URL(req.url).searchParams);
    } catch (e) {
      if (e instanceof Invalid) return fail(400, e.message);
      if (e instanceof Error && /ffmpeg|video compression/i.test(e.message)) return fail(422, NO_FFMPEG);
      throw e;
    }
  });
  return (req: Bun.BunRequest, server?: Bun.Server<unknown>) => {
    server?.timeout(req, 255); // transcoding outlasts Bun's 10 s idle default
    return guarded(req);
  };
}

// JSON writes that act on one moment.
const action = (run: (client: LocketClient, momentId: string, body: Record<string, string | undefined>) => Promise<unknown>) => ({
  POST: route(async (req, client) => {
    const body = (await readJson(req)) ?? invalid("Cần JSON");
    return Response.json({ ok: true, result: (await run(client, id(body.id), body)) ?? null });
  }),
});

export const momentsRoutes = {
  "/api/moments": {
    GET: route(async (_req, client, query) => {
      const pageToken = query.get("page");
      if (pageToken && !client.moments.decodeQueryCursor(pageToken)) invalid("Trang không hợp lệ");
      const user = query.get("user");
      const data = await client.moments.getMoments({ limit: int(query.get("limit"), 1, 100, 24), pageToken, filteredByUserId: user ? id(user) : null });
      return Response.json({ ...data, moments: data.moments.map((m) => ({ ...m, user_uid: owner(m.thumbnail_url) ?? m.user_uid })) });
    }),
    POST: route(async (req, client) => {
      const data = await form(req);
      const image = await media(data, "image");
      let video = await media(data, "video", true);
      if (video && (isGif(video) || data.has("cropX"))) video = await square(video, place(data.get("cropX")), place(data.get("cropY")));
      if (!image && !video) invalid("Cần một tấm ảnh hoặc video");
      // Anything but an explicit choice stays private.
      const audience = data.get("audience");
      const recipients = data.getAll("to").map(id);
      if (audience === "some" && !recipients.length) invalid("Chưa chọn người nhận");
      const result = await client.moments.post({
        image,
        video,
        caption: text(data.get("caption") ?? "", 500),
        ...overlayOptions((key) => data.get(key)),
        priority: priority(data.get("priority")),
        autoCompress: data.get("autoCompress") !== "false",
        isPrivate: audience !== "all" && audience !== "some",
        recipients: audience === "some" ? recipients : null,
      });
      return Response.json({ ok: true, result: result ?? null });
    }),
  },
  "/api/moments/heic": {
    POST: route(async (req) => {
      const file = (await form(req)).get("image");
      if (!(file instanceof File) || !file.size || file.size > 14 * 1024 * 1024) invalid("Ảnh không hợp lệ (tối đa 14 MB)");
      const bytes = Buffer.from(await (file as File).arrayBuffer());
      if (!isHeic(bytes)) invalid("Ảnh không đúng định dạng");
      return new Response(await heicToJpeg(bytes), { headers: { "content-type": "image/jpeg" } });
    }),
  },
  "/api/moments/upload-image": {
    POST: route(async (req, client) => {
      const image = need(await media(await form(req), "image"), "Chưa chọn ảnh");
      return Response.json({ url: await client.moments.uploadImage(image) });
    }),
  },
  "/api/moments/upload-video": {
    POST: route(async (req, client) => {
      const data = await form(req);
      const video = need(await media(data, "video"), "Chưa chọn video");
      const options = { priority: priority(data.get("priority")), autoCompress: data.get("autoCompress") !== "false" };
      return Response.json({ url: await client.moments.uploadVideo(video, options) });
    }),
  },
  "/api/moments/optimize": {
    POST: route(async (req, client) => {
      const data = await form(req);
      const video = need(await media(data, "video"), "Chưa chọn video");
      const out = await client.moments.optimizeVideo(video, { priority: priority(data.get("priority")) });
      return new Response(new Uint8Array(out), { headers: { "content-type": "video/mp4" } });
    }),
  },
  "/api/moments/thumbnail": {
    POST: route(async (req, client) => {
      const data = await form(req);
      const video = need(await media(data, "video"), "Chưa chọn video");
      const at = Number(data.get("at") || 1);
      if (!(at >= 0 && at <= 600)) invalid("Giây phải từ 0 đến 600");
      const out = await client.moments.extractThumbnail(video, at);
      // The library returns an empty buffer instead of throwing when ffmpeg is missing or fails.
      if (!out.length) return fail(422, NO_FFMPEG);
      return new Response(new Uint8Array(out), { headers: { "content-type": out.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : "image/jpeg" } });
    }),
  },
  "/api/moments/overlay": {
    POST: route(async (req, client) => {
      const body = (await readJson(req)) ?? invalid("Cần JSON");
      return Response.json(client.moments.buildOverlay({ text: text(body.caption ?? "", 500), ...overlayOptions((key) => body[key]) }));
    }),
  },
  "/api/moments/note-types": {
    GET: route(async () => Response.json(Object.entries(noteTypes).map(([name, value]) => ({ name, value })))),
  },
  "/api/moments/latest": {
    GET: route(async (_req, client) => Response.json({ moments: await client.moments.getLatest() })),
  },
  "/api/moments/mine": {
    GET: route(async (_req, client, query) => {
      const startDate = day(query.get("start"));
      const endDate = day(query.get("end"));
      if (startDate && endDate && startDate > endDate) invalid("Ngày bắt đầu phải trước ngày kết thúc");
      return Response.json({ moments: await client.moments.getAllMyMoments({ limit: int(query.get("limit"), 1, 200, 50), startDate, endDate }) });
    }),
  },
  "/api/moments/shared": {
    GET: route(async (_req, client, query) => {
      const limit = int(query.get("limit"), 1, 200, 50);
      const username = query.get("username");
      const moments = username
        ? await client.moments.getSharedMomentsByUsername(match(username, /^[A-Za-z0-9._]{1,40}$/, "Username không hợp lệ"), limit)
        : await client.moments.getSharedMomentsByUser(id(query.get("user")), limit);
      return Response.json({ moments });
    }),
  },
  "/api/moments/filters": {
    GET: route(async (_req, client) => Response.json({ data: (await client.moments.getFilters()) ?? null })),
  },
  "/api/moments/rollcall": {
    GET: route(async (_req, client, query) => {
      const week = int(query.get("week"), 1, 53, 0) || null;
      const year = int(query.get("year"), 2020, 2100, 0) || null;
      const source = match(query.get("source") || "banner", /^[a-z_]{1,32}$/, "Nguồn không hợp lệ");
      return Response.json({ data: (await client.moments.getRollcallPosts(week, year, source)) ?? null });
    }),
  },
  "/api/moments/views": {
    GET: route(async (_req, client, query) => Response.json(await client.moments.getViews(id(query.get("id"))))),
  },
  "/api/moments/viewed": action((client, momentId) => client.moments.markAsViewed(momentId)),
  "/api/moments/react": action((client, momentId, body) => client.moments.react(momentId, text(body.reaction || "❤️", 16), body.fromMemory === "true")),
  "/api/moments/comment": action((client, momentId, body) => {
    const message = text(body.text, 1000).trim() || invalid("Chưa viết bình luận");
    return client.moments.comment(momentId, id(body.to), message, body.fromMemory === "true");
  }),
  // Not client.moments.delete(): locket-sdk 1.0.0 leaves out the owner and Locket answers "Malformed request".
  "/api/moments/delete": action((client, momentId) =>
    client.postApi("deleteMomentV2", { moment_uid: momentId, owner_uid: client.session.uid, delete_globally: true }),
  ),
};
