import { accountRoutes } from "./routes/account";
import { chatRoutes } from "./routes/chat";
import { friendsRoutes } from "./routes/friends";
import { fail, publicHost } from "./guard";
import { mediaRoutes } from "./routes/media";
import { momentsRoutes } from "./routes/moments";

// Static files only, resolved under fixed folders.
const root = new URL("../../", import.meta.url);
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
const page = async () => {
  const found = Bun.file(new URL("dist/index.html", root));
  if (!(await found.exists())) return new Response("Not found. Run: bun run build", { status: 404 });
  return text((await found.text()).replaceAll("%ORIGIN%", site()).replaceAll("%ROBOTS%", site() ? "index, follow, max-image-preview:large" : "noindex"), "text/html");
};
const robots = () => text(site() ? `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${site()}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n", "text/plain");
const sitemap = () =>
  site() ? text(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site()}/</loc></url></urlset>\n`, "application/xml") : fail(404, "Not found");

const home = () => new Response(null, { status: 301, headers: { location: "/" } });
// The interface used to live at /v2: bookmarks keep their query, and the browser keeps the hash.
const moved = (req: Request) => new Response(null, { status: 301, headers: { location: `/${new URL(req.url).search}` } });

export const server = Bun.serve({
  // Containers set HOST=0.0.0.0 and publish the port on loopback only.
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 15 * 1024 * 1024,
  // Bun's development error page shows source and local paths.
  development: false,
  error: () => fail(500, "Lỗi máy chủ"),
  routes: {
    "/": page,
    "/v2": moved,
    "/v2/": moved,
    // The guide is a popup on the home page now; search engines still know its old addresses.
    "/guide": home,
    "/huong-dan": home,
    "/robots.txt": robots,
    "/sitemap.xml": sitemap,
    "/og.png": file("src/web/og.png"),
    "/favicon.svg": file("src/web/favicon.svg"),
    "/manifest.webmanifest": file("src/web/manifest.webmanifest"),
    "/icon-180.png": file("src/web/icon-180.png"),
    "/icon-192.png": file("src/web/icon-192.png"),
    "/icon-512.png": file("src/web/icon-512.png"),
    ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`/a2hs/${n}.jpg`, file(`src/web/a2hs/${n}.jpg`)])),
    // Built by src/web-v2/build.ts; the page asks for them with a hash per build, as a CDN may hold files for hours.
    "/app.js": file("dist/app.js"),
    "/app.css": file("dist/app.css"),
    ...accountRoutes,
    ...friendsRoutes,
    ...momentsRoutes,
    ...mediaRoutes,
    ...chatRoutes,
  },
});

// 0.0.0.0 is not an address to open: API calls are only answered on loopback names.
console.log(`lockerd: ${server.url}`.replace("0.0.0.0", "127.0.0.1"));
