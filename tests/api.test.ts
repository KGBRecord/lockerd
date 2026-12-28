import { afterAll, expect, test } from "bun:test";

process.env.PORT = "0";
process.env.HOST = "127.0.0.1"; // containers set 0.0.0.0, which the Host check rejects
const { server } = await import("../src/server/index");

test("serves what installing on a phone needs", async () => {
  for (const path of ["/manifest.webmanifest", "/icon-180.png", "/icon-192.png", "/icon-512.png"])
    expect((await fetch(new URL(path, server.url))).status).toBe(200);
});
afterAll(() => server.stop(true));

test("API rejects callers without a session and foreign origins", async () => {
  for (const path of ["api/me", "api/friends", "api/moments"]) {
    expect((await fetch(new URL(path, server.url))).status).toBe(401);
    const foreign = await fetch(new URL(path, server.url), { method: "POST", headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
  }
});
