import { afterAll, expect, test } from "bun:test";

process.env.PORT = "0";
const { server } = await import("../src/server/index");
afterAll(() => server.stop(true));

test("API rejects callers without a session and foreign origins", async () => {
  for (const path of ["api/me", "api/friends", "api/moments"]) {
    expect((await fetch(new URL(path, server.url))).status).toBe(401);
    const foreign = await fetch(new URL(path, server.url), { method: "POST", headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
  }
});
