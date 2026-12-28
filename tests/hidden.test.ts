import { expect, spyOn, test } from "bun:test";
import { sessions, touch } from "../src/server/guard";
import { isHeic } from "../src/server/heic";
import { accountRoutes } from "../src/server/routes/account";
import { friendsRoutes } from "../src/server/routes/friends";

const request = (body?: object) => {
  const req = new Request("http://127.0.0.1/api/x", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) as Bun.BunRequest;
  Object.defineProperty(req, "cookies", { value: new Bun.CookieMap("sid=h") });
  return req;
};

test("lists hidden friends and sends the two settings Locket understands", async () => {
  const sent: unknown[] = [];
  const client = { session: { uid: "me", getValidToken: async () => "t" }, postApi: async (...a: unknown[]) => void sent.push(a) } as never;
  sessions.set("h", client);
  touch(client);
  const read = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ documents: [{ name: "x/friends/a", fields: { hidden: { booleanValue: true } } }, { name: "x/friends/b", fields: { hidden: { booleanValue: false } } }] }),
  );
  try {
    expect(await (await friendsRoutes["/api/friends/hidden"].GET(request())).json()).toEqual(["a"]);
    await friendsRoutes["/api/friends/hidden"].POST(request({ uid: "friendAbc1234567890abc" }));
    await accountRoutes["/api/me/search"].POST(request({ allow: "off" }));
    expect((await accountRoutes["/api/me/search"].POST(request({ allow: "maybe" }))).status).toBe(400);
    expect(sent).toEqual([["toggleFriendHidden", { user_uid: "friendAbc1234567890abc" }], ["changeProfileInfo", { username_discoverability_disabled: true }]]);
  } finally {
    read.mockRestore();
    sessions.delete("h");
  }
});

test("recognises an iPhone photo by its bytes", () => {
  expect(isHeic(Buffer.from("\0\0\0\x18ftypheic", "latin1"))).toBe(true);
  expect(isHeic(Buffer.from("\0\0\0\x18ftypisom", "latin1"))).toBe(false);
});
