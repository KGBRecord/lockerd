import { accountRoutes } from "./routes/account";
import { chatRoutes } from "./routes/chat";
import { friendsRoutes } from "./routes/friends";
import { fail, publicHost } from "./guard";
import { mediaRoutes } from "./routes/media";
import { momentsRoutes } from "./routes/moments";

// Static files only, resolved under fixed folders.
const root = new URL("../../", import.meta.url);
const webCore = new URL("node_modules/@lynx-js/web-core/dist/client_prod/", root);
const file = (path: string) => async () => {
  const found = Bun.file(new URL(path, root));
  // No framing: another local port counts as the same site.
  return (await found.exists())
    ? new Response(found, { headers: { "x-frame-options": "DENY", "cache-control": "no-cache" } })
    : new Response("Not found. Run: bun run build", { status: 404 });
};

// Link previews and search engines need absolute URLs. Only a public deployment asks to be indexed.
const site = () => (publicHost() ? `https://${publicHost()}` : "");
const text = (body: string, type: string) => new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "x-frame-options": "DENY" } });
// A CDN may hold a file for hours whatever we say now, so every build gets its own address.
const version = async () => Bun.hash((await Promise.all(["src/web/host.js", "src/web/i18n.js", "dist/main.web.bundle"].map(async (p) => {
  const found = Bun.file(new URL(p, root));
  return (await found.exists()) ? found.text() : "";
}))).join("")).toString(36);
const page = (path: string) => async () => {
  const html = await Bun.file(new URL(path, root)).text();
  const v = await version();
  return text(html.replace('src="/host.js"', `src="/host.js?v=${v}"`).replaceAll("%ORIGIN%", site()).replaceAll("%ROBOTS%", site() ? "index, follow, max-image-preview:large" : "noindex"), "text/html");
};
const robots = () => text(site() ? `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${site()}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n", "text/plain");
const sitemap = () =>
  site() ? text(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site()}/</loc></url></urlset>\n`, "application/xml") : fail(404, "Not found");

const home = () => new Response(null, { status: 301, headers: { location: "/" } });

export const server = Bun.serve({
  // Containers set HOST=0.0.0.0 and publish the port on loopback only.
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 15 * 1024 * 1024,
  // Bun's development error page shows source and local paths.
  development: false,
  error: () => fail(500, "Lỗi máy chủ"),
  routes: {
    "/": page("src/web/index.html"),
    // The guide is a popup on the home page now; search engines still know its old addresses.
    "/guide": home,
    "/huong-dan": home,
    "/robots.txt": robots,
    "/sitemap.xml": sitemap,
    "/og.png": file("src/web/og.png"),
    "/host.js": file("src/web/host.js"),
    "/i18n.js": file("src/web/i18n.js"),
    "/favicon.svg": file("src/web/favicon.svg"),
    "/manifest.webmanifest": file("src/web/manifest.webmanifest"),
    "/icon-180.png": file("src/web/icon-180.png"),
    "/icon-192.png": file("src/web/icon-192.png"),
    "/icon-512.png": file("src/web/icon-512.png"),
    ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`/a2hs/${n}.jpg`, file(`src/web/a2hs/${n}.jpg`)])),
    "/main.web.bundle": file("dist/main.web.bundle"),
    // The redesigned interface, built by src/web-v2/build.ts. Not for search engines while / exists.
    "/v2": async () => {
      const res = await file("dist/v2/index.html")();
      res.headers.set("x-robots-tag", "noindex");
      return res;
    },
    "/v2/app.js": file("dist/v2/app.js"),
    "/v2/app.css": file("dist/v2/app.css"),
    "/lynx-web/*": async (req) => {
      const url = new URL(new URL(req.url).pathname.slice("/lynx-web/".length), webCore);
      if (!url.href.startsWith(webCore.href)) return fail(404, "Not found");
      const found = Bun.file(url);
      return (await found.exists()) ? new Response(found) : fail(404, "Not found");
    },
    ...accountRoutes,
    ...friendsRoutes,
    ...momentsRoutes,
    ...mediaRoutes,
    ...chatRoutes,
  },
});

// 0.0.0.0 is not an address to open: API calls are only answered on loopback names.
console.log(`lockerd: ${server.url}`.replace("0.0.0.0", "127.0.0.1"));
