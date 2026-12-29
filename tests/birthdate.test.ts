import { expect, test } from "bun:test";
import { sessions, touch } from "../src/server/guard";
import { accountRoutes } from "../src/server/routes/account";

test("a saved birthdate shows again when Locket does not return it", async () => {
  const client = { session: { uid: "born" }, user: { getProfile: async () => ({ first_name: "A" }), updateBirthdate: async () => ({}) } } as never;
  sessions.set("sid-born", client);
  touch(client);
  const req = (path: string, body?: object) => {
    const request = new Request(`http://127.0.0.1${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) as Bun.BunRequest;
    Object.defineProperty(request, "cookies", { value: new Bun.CookieMap("sid=sid-born") });
    return request;
  };
  try {
    expect((await accountRoutes["/api/me/birthdate"].POST(req("/api/me/birthdate", { birthdate: "2000-02-29" }))).status).toBe(200);
    expect(await (await accountRoutes["/api/me"].GET(req("/api/me"))).json()).toEqual({ first_name: "A", birthdate: "2000-02-29" });
  } finally {
    sessions.delete("sid-born");
  }
});
