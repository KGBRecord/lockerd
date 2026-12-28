import { afterAll, expect, test } from "bun:test";

process.env.PORT = "0";
process.env.HOST = "127.0.0.1"; // containers set 0.0.0.0, which the Host check rejects
const { server } = await import("../src/server/index");
const { foreign } = await import("../src/server/guard");

test("serves what installing on a phone needs", async () => {
  for (const path of ["/manifest.webmanifest", "/icon-180.png", "/icon-192.png", "/icon-512.png"])
    expect((await fetch(new URL(path, server.url))).status).toBe(200);
});
afterAll(() => server.stop(true));

test("one public host over https, and only listed accounts", async () => {
  const login = (email: string) =>
    fetch(new URL("api/login", server.url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });
  const ask = (host: string, origin: string) => foreign(new Request(`http://${host}/api/me`, { headers: { origin } }));
  expect(ask("app.example", "https://app.example")).toBe(true);
  process.env.PUBLIC_HOST = "app.example";
  try {
    expect(ask("app.example", "https://app.example")).toBe(false);
    expect(ask("app.example", "http://app.example")).toBe(true);
    expect(ask("app.example", "https://evil.example")).toBe(true);
    expect(ask("other.example", "https://other.example")).toBe(true);
    expect((await login("me@example.com")).status).toBe(403); // public and no list: closed
    process.env.ALLOWED_EMAILS = "me@example.com";
    expect((await login("you@example.com")).status).toBe(403);
  } finally {
    delete process.env.PUBLIC_HOST;
    delete process.env.ALLOWED_EMAILS;
  }
});

test("API rejects callers without a session and foreign origins", async () => {
  for (const path of ["api/me", "api/friends", "api/moments"]) {
    expect((await fetch(new URL(path, server.url))).status).toBe(401);
    const foreign = await fetch(new URL(path, server.url), { method: "POST", headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
  }
});
