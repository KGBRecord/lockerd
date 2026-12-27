import { accountRoutes } from "./server/account";
import { chatRoutes } from "./server/chat";
import { friendsRoutes } from "./server/friends";
import { fail } from "./server/guard";
import { momentsRoutes } from "./server/moments";

// Static files only, resolved under fixed folders.
const webCore = new URL("./node_modules/@lynx-js/web-core/dist/client_prod/", import.meta.url);
const file = (path: string) => async () => {
  const found = Bun.file(new URL(path, import.meta.url));
  return (await found.exists()) ? new Response(found) : new Response("Not found. Run: bun run build", { status: 404 });
};

export const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 15 * 1024 * 1024,
  routes: {
    "/": file("./index.html"),
    "/host.js": file("./host.js"),
    "/main.web.bundle": file("./dist/main.web.bundle"),
    "/lynx-web/*": async (req) => {
      const url = new URL(new URL(req.url).pathname.slice("/lynx-web/".length), webCore);
      if (!url.href.startsWith(webCore.href)) return fail(404, "Not found");
      const found = Bun.file(url);
      return (await found.exists()) ? new Response(found) : fail(404, "Not found");
    },
    ...accountRoutes,
    ...friendsRoutes,
    ...momentsRoutes,
    ...chatRoutes,
  },
});

console.log(`lockerd: ${server.url}`);
