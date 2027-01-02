import { afterAll, expect, spyOn, test } from "bun:test";
import { LocketClient } from "locket-sdk";
import { createClient } from "../src/server/locket";
import { allPages, IDLE_MS, safeMessage, sessions, trackFetch } from "../src/server/guard";
import { accountRoutes, LOGIN_LIMIT } from "../src/server/routes/account";
import { friendsRoutes } from "../src/server/routes/friends";
import { chatRoutes } from "../src/server/routes/chat";

const server = Bun.serve({ port: 0, hostname: "127.0.0.1", routes: { ...accountRoutes, ...friendsRoutes, ...chatRoutes } });
const realFetch = globalThis.fetch;
// Nothing here may reach Locket or Firebase: library requests get this answer.
let upstream = () => new Response("{}");
globalThis.fetch = trackFetch(Object.assign(async (...args: Parameters<typeof fetch>) =>
  String(args[0]).startsWith(server.url.href) ? realFetch(...args) : upstream(), realFetch));
const login = spyOn(LocketClient.prototype, "login").mockRejectedValue(new Error("Login failed: key=abc"));
afterAll(() => {
  globalThis.fetch = realFetch;
  login.mockRestore();
  sessions.delete("sec");
  server.stop(true);
});

const call = (path: string, init: RequestInit = {}, headers: Record<string, string> = {}) =>
  fetch(new URL(path, server.url), { ...init, headers: { cookie: "sid=sec", ...headers } });
const signedIn = () => {
  const client = createClient();
  Object.assign(client.session, { uid: "me", idToken: "t", expiresAt: Date.now() + 3_600_000 });
  sessions.set("sec", client);
};

test("failed reads the library swallows become errors, empty lists stay empty", async () => {
  signedIn();
  for (const path of ["api/friends", "api/chat/conversations", "api/chat/messages?peer=p1"]) {
    upstream = () => new Response("{}");
    expect([path, (await call(path)).status]).toEqual([path, 200]);
    upstream = () => Response.json({ error: {} }, { status: 403 });
    expect([path, (await call(path)).status]).toEqual([path, 502]);
    upstream = () => {
      throw new Error("offline");
    };
    expect([path, (await call(path)).status]).toEqual([path, 502]);
  }
});

test("a foreign Host is refused even when Origin agrees with it", async () => {
  signedIn();
  const headers = { host: "evil.example", origin: "http://evil.example" };
  expect((await call("api/friends", {}, headers)).status).toBe(403);
  expect((await call("api/login", { method: "POST" }, headers)).status).toBe(403);
});

test("idle sessions expire", async () => {
  signedIn();
  upstream = () => new Response("{}");
  expect((await call("api/friends")).status).toBe(200);
  const now = spyOn(Date, "now").mockReturnValue(Date.now() + IDLE_MS + 1);
  expect((await call("api/friends")).status).toBe(401);
  now.mockRestore();
  expect(sessions.has("sec")).toBe(false);
});

test("repeated failed logins are throttled and do not echo secrets", async () => {
  const attempt = () => call("api/login", { method: "POST", body: '{"email":"a@b.c","password":"x"}' }, { "content-type": "application/json" });
  for (let i = 0; i < LOGIN_LIMIT; i++) {
    const res = await attempt();
    expect([res.status, await res.text()]).toEqual([401, '{"error":"Login failed: key=***"}']);
  }
  expect((await attempt()).status).toBe(429);
  expect(login).toHaveBeenCalledTimes(LOGIN_LIMIT);
  expect(safeMessage(new Error("bad eyJa.eyJb.c"))).toBe("bad ***");
});

test("a chat list longer than one page is read to the end", async () => {
  const asked: string[] = [];
  const read = allPages((async (url: string) => {
    asked.push(url);
    return Response.json(url.includes("pageToken=t2") ? { documents: [2] } : { documents: [1], nextPageToken: "t2" });
  }) as typeof fetch);
  const res = await read("https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/conversations/c1/messages");
  expect(await res.json()).toEqual({ documents: [1, 2] });
  expect(asked).toHaveLength(2);
});
