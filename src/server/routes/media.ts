import { fail, guard } from "../guard";

// The stores send no CORS headers, so the browser cannot save their files itself.
// Only these hosts: anything else would turn the server into an open proxy.
const HOSTS = ["firebasestorage.googleapis.com", "cdn.locketcamera.com"];
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

export const mediaRoutes = {
  "/api/media": {
    GET: guard(async (req) => {
      const url = URL.parse(new URL(req.url).searchParams.get("url") ?? "");
      if (url?.protocol !== "https:" || url.port || !HOSTS.includes(url.hostname)) return fail(400, "Địa chỉ tệp không hợp lệ");
      const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
      const type = res.headers.get("content-type")?.split(";")[0] ?? "";
      if (!res.ok || !TYPES[type]) return fail(502, `Không tải được tệp (${res.status})`);
      return new Response(res.body, {
        headers: {
          "content-type": type,
          "content-disposition": `attachment; filename="locket-${Date.now()}.${TYPES[type]}"`,
          "x-content-type-options": "nosniff",
          "cache-control": "private, no-store",
        },
      });
    }),
  },
};
