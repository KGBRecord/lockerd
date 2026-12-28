import { expect, test } from "bun:test";
import { sessions, touch } from "../src/server/guard";
import { accountRoutes } from "../src/server/routes/account";

const add = (id: string, uid: string) => {
  const client = { session: { uid, email: `${uid}@x.test` }, user: { getProfile: async () => ({ first_name: uid }) } } as never;
  sessions.set(id, client);
  touch(client);
};
const request = (cookies: Record<string, string>, body?: object) => {
  const req = new Request("http://127.0.0.1/api/accounts", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) as Bun.BunRequest;
  Object.defineProperty(req, "cookies", { value: new Bun.CookieMap(Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ")) });
  return req;
};

test("switches only between accounts this browser holds, and never shows session ids", async () => {
  add("acc-a", "a");
  add("acc-b", "b");
  add("acc-c", "c"); // someone else's
  try {
    const listed = await (await accountRoutes["/api/accounts"].GET(request({ sid: "acc-a", sids: "acc-b.gone" }))).text();
    expect(JSON.parse(listed).map((x: { uid: string; current: boolean }) => [x.uid, x.current])).toEqual([["a", true], ["b", false]]);
    expect(listed).not.toContain("acc-");

    const stranger = await accountRoutes["/api/accounts"].POST(request({ sid: "acc-a", sids: "acc-b" }, { uid: "c" }));
    expect(stranger.status).toBe(404);

    const req = request({ sid: "acc-a", sids: "acc-b" }, { uid: "b" });
    expect((await accountRoutes["/api/accounts"].POST(req)).status).toBe(200);
    expect([req.cookies.get("sid"), req.cookies.get("sids")]).toEqual(["acc-b", "acc-a"]);

    const out = request({ sid: "acc-b", sids: "acc-a" }, {});
    expect(await (await accountRoutes["/api/logout"].POST(out)).json()).toEqual({ ok: true, switched: true });
    expect([out.cookies.get("sid"), sessions.has("acc-b")]).toEqual(["acc-a", false]);
  } finally {
    for (const id of ["acc-a", "acc-b", "acc-c"]) sessions.delete(id);
  }
});
