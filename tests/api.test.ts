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
    expect(html).toContain('<dialog class="guide" id="guide"');
    expect(await get("/sitemap.xml")).not.toContain("/guide");
    for (const path of ["/guide", "/huong-dan"]) {
      const old = await fetch(new URL(path, server.url), { redirect: "manual" });
      expect([old.status, old.headers.get("location")]).toEqual([301, "/"]);
    }
    expect((await fetch(new URL("/og.png", server.url))).status).toBe(200);
  } finally {
    delete process.env.PUBLIC_HOST;
  }
});

test("scripts get a new address per build and are not held by caches", async () => {
  const src = /src="(\/host\.js\?v=[a-z0-9]+)"/.exec(await (await fetch(server.url)).text())![1]!;
  const host = await fetch(new URL(src, server.url));
  expect(host.status).toBe(200);
  expect(host.headers.get("cache-control")).toBe("no-cache");
});

test("/v2 serves the redesign and its assets, unindexed", async () => {
  await Bun.$`bun src/web-v2/build.ts`.cwd(new URL("../", import.meta.url).pathname).quiet();
  const page = await fetch(new URL("/v2", server.url));
  expect([page.status, page.headers.get("x-robots-tag"), page.headers.get("x-frame-options")]).toEqual([200, "noindex", "DENY"]);
  const html = await page.text();
  expect(html).toContain('<meta name="robots" content="noindex">');
  expect(html).not.toContain("/host.js");
  const assets = [...html.matchAll(/(?:src|href)="(\/v2\/app\.(?:js|css)\?v=[a-z0-9]+)"/g)].map((m) => m[1]!);
  expect(assets.length).toBe(2);
  for (const path of assets) expect((await fetch(new URL(path, server.url))).status).toBe(200);
});

test("serves what installing on a phone needs", async () => {
  for (const path of ["/manifest.webmanifest", "/icon-180.png", "/icon-192.png", "/icon-512.png"])
    expect((await fetch(new URL(path, server.url))).status).toBe(200);
});
afterAll(() => server.stop(true));

test("one public host over https", async () => {
  const ask = (host: string, origin: string) => foreign(new Request(`http://${host}/api/me`, { headers: { origin } }));
  expect(ask("app.example", "https://app.example")).toBe(true);
  process.env.PUBLIC_HOST = "app.example";
  try {
    expect(ask("app.example", "https://app.example")).toBe(false);
    expect(ask("app.example", "http://app.example")).toBe(true);
    expect(ask("app.example", "https://evil.example")).toBe(true);
    expect(ask("other.example", "https://other.example")).toBe(true);
  } finally {
    delete process.env.PUBLIC_HOST;
  }
});

test("API rejects callers without a session and foreign origins", async () => {
  for (const path of ["api/me", "api/friends", "api/moments"]) {
    expect((await fetch(new URL(path, server.url))).status).toBe(401);
    const foreign = await fetch(new URL(path, server.url), { method: "POST", headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
  }
});
