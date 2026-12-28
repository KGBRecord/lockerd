import { expect, spyOn, test } from "bun:test";
import { sessions, touch } from "../src/server/guard";
import { mediaRoutes } from "../src/server/routes/media";

const ask = (url: string, cookie = "sid=m") => {
  const req = new Request(`http://127.0.0.1/api/media?url=${encodeURIComponent(url)}`) as Bun.BunRequest;
  Object.defineProperty(req, "cookies", { value: new Bun.CookieMap(cookie) });
  return mediaRoutes["/api/media"].GET(req);
};

test("saves only Locket media, for a signed in caller", async () => {
  expect((await ask("https://firebasestorage.googleapis.com/a", "")).status).toBe(401);
  const client = {} as never;
  sessions.set("m", client);
  touch(client);
  const upstream = spyOn(globalThis, "fetch").mockResolvedValue(new Response("x", { headers: { "content-type": "image/webp" } }));
  try {
    for (const bad of ["http://firebasestorage.googleapis.com/a", "https://evil.example/a", "https://firebasestorage.googleapis.com.evil.example/a", "https://cdn.locketcamera.com:8443/a", "file:///etc/passwd", ""])
      expect((await ask(bad)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
    const ok = await ask("https://cdn.locketcamera.com/a");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-disposition")).toMatch(/^attachment; filename="locket-\d+\.webp"$/);
    upstream.mockResolvedValue(new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect((await ask("https://cdn.locketcamera.com/a")).status).toBe(502);
  } finally {
    upstream.mockRestore();
    sessions.delete("m");
  }
});
