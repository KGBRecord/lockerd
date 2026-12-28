import { afterAll, expect, test } from "bun:test";

process.env.PORT = "0";
process.env.HOST = "127.0.0.1"; // containers set 0.0.0.0, which the Host check rejects
const { server } = await import("../src/server/index");
const { foreign } = await import("../src/server/guard");

test("search and link previews only for a public deployment", async () => {
  const get = async (path: string) => (await fetch(new URL(path, server.url))).text();
  expect(await get("/")).toContain('content="noindex"');
  expect(await get("/robots.txt")).toContain("Disallow: /\n");
  expect((await fetch(new URL("/sitemap.xml", server.url))).status).toBe(404);
  process.env.PUBLIC_HOST = "app.example";
  try {
    const html = await get("/");
    expect(html).not.toMatch(/%(ORIGIN|ROBOTS)%/);
    expect(html).toContain('property="og:image" content="https://app.example/og.png"');
    expect(JSON.parse(/ld\+json">(.*?)<\/script>/.exec(html)![1]!).url).toBe("https://app.example/");
    expect(await get("/robots.txt")).toContain("Sitemap: https://app.example/sitemap.xml");
    expect(await get("/sitemap.xml")).toContain("<loc>https://app.example/</loc>");
    expect((await fetch(new URL("/og.png", server.url))).status).toBe(200);
  } finally {
    delete process.env.PUBLIC_HOST;
  }
});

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
