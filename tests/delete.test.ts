import { expect, test } from "bun:test";
import { sessions, touch } from "../src/server/guard";
import { momentsRoutes } from "../src/server/routes/moments";

test("deleting a moment names its owner, as Locket requires", async () => {
  const sent: unknown[] = [];
  const client = { moments: {}, session: { uid: "me" }, postApi: async (...args: unknown[]) => void sent.push(args) } as never;
  sessions.set("d", client);
  touch(client);
  const req = new Request("http://127.0.0.1/api/moments/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "m1" }),
  }) as Bun.BunRequest;
  Object.defineProperty(req, "cookies", { value: new Bun.CookieMap("sid=d") });
  try {
    expect((await momentsRoutes["/api/moments/delete"].POST(req)).status).toBe(200);
    expect(sent).toEqual([["deleteMomentV2", { moment_uid: "m1", owner_uid: "me", delete_globally: true }]]);
  } finally {
    sessions.delete("d");
  }
});
