import { afterAll, beforeEach, expect, test } from "bun:test";
import type { LocketClient } from "locket.js";
import { accountRoutes } from "../src/server/routes/account";
import { friendsRoutes } from "../src/server/routes/friends";
import { sessions } from "../src/server/guard";

const UID = "a1".repeat(14);
let calls: unknown[][] = [];
let avatarStatus = 200;
const spy = (name: string, result: unknown = {}) => async (...args: unknown[]) => {
  calls.push([name, ...args]);
  return result;
};
sessions.set("social", {
  session: { uid: "social" },
  friends: {
    getAllFriends: spy("getAllFriends", []),
    getFriendRequests: spy("getFriendRequests", { incoming: [], outgoing: [] }),
    getGroupsAndFriends: spy("getGroupsAndFriends", { groups: [] }),
    suggestFriends: spy("suggestFriends"),
    resolveInviteTokenFromUsername: async (u: string) => (calls.push(["resolve", u]), u === "ghost" ? null : "tok"),
    fetchUserByInviteToken: spy("fetchByToken", { user: { uid: UID } }),
    sendRequestByUsername: spy("sendRequestByUsername"),
    sendRequest: spy("sendRequest"),
    acceptRequest: spy("acceptRequest"),
    remove: spy("remove"),
    block: spy("block"),
    unblock: spy("unblock"),
  },
  user: {
    getProfile: spy("getProfile", { uid: UID }),
    getProfileByUsername: spy("getProfileByUsername", { error: "no" }),
    updateName: spy("updateName"),
    updateBirthdate: spy("updateBirthdate"),
    syncClientData: spy("sync"),
    setNotificationToken: spy("pushToken"),
    updateAvatar: async (image: unknown) => (calls.push(["updateAvatar", image]), { status: avatarStatus, profile_picture_url: "u", user: { idToken: "SECRET" } }),
  },
  device: { userAgent: "ua", toDict: () => ({ auto_emulate: true, appcheck_token: "SECRET", instance_id_token: "SECRET" }) },
  getAppCheckStatus: () => ({ status: "valid", token: "SECRET", expiresAt: 1 }),
  isAuthenticated: () => true,
  setDevice: (o: unknown) => void calls.push(["setDevice", o]),
  setAppCheckToken: (t: unknown) => void calls.push(["setAppCheckToken", t]),
  exchangeDeviceCheckToken: spy("exchange", { token: "SECRET" }),
  checkForUpdates: spy("checkForUpdates", "9.9.9"),
} as unknown as LocketClient);

const server = Bun.serve({ port: 0, hostname: "127.0.0.1", routes: { ...accountRoutes, ...friendsRoutes } });
afterAll(() => {
  sessions.delete("social");
  server.stop(true);
});
beforeEach(() => {
  calls = [];
  avatarStatus = 200;
});

const send = async (path: string, body?: unknown) => {
  const form = body instanceof FormData;
  const res = await fetch(new URL(path, server.url), {
    method: body ? "POST" : "GET",
    headers: { cookie: "sid=social", ...(body && !form ? { "content-type": "application/json" } : {}) },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, text: await res.text() };
};

test("routes pass exact arguments to the library", async () => {
  const cases: [string, unknown, unknown[]][] = [
    ["/api/friends", { action: "add", value: "an.binh" }, ["sendRequestByUsername", "an.binh"]],
    ["/api/friends", { action: "request", value: UID }, ["sendRequest", UID]],
    ["/api/friends", { action: "accept", value: UID }, ["acceptRequest", UID]],
    ["/api/friends", { action: "remove", value: UID }, ["remove", UID]],
    ["/api/friends", { action: "block", value: UID }, ["block", UID]],
    ["/api/friends", { action: "unblock", value: UID }, ["unblock", UID]],
    ["/api/friends/groups", undefined, ["getGroupsAndFriends"]],
    ["/api/friends/suggestions", undefined, ["suggestFriends"]],
    [`/api/user?uid=${UID}`, undefined, ["getProfile", UID]],
    ["/api/me", { first: " An ", last: "Lê" }, ["updateName", "An", "Lê"]],
    ["/api/me/birthdate", { birthdate: "2000-02-29" }, ["updateBirthdate", "2000-02-29"]],
    ["/api/me/sync", { push: "off" }, ["sync", { pushNotifications: false }]],
    ["/api/me/push-token", { mode: "fake" }, ["pushToken", { autoFake: true }]],
    ["/api/me/push-token", { mode: "clear" }, ["pushToken", { fcmToken: "", autoFake: false }]],
    ["/api/me/push-token", { mode: "set", token: "t".repeat(30) }, ["pushToken", { fcmToken: "t".repeat(30), autoFake: false }]],
    ["/api/device", { mode: "auto" }, ["setDevice", { autoEmulate: true }]],
    ["/api/device", { mode: "custom", iosVersion: "18.1", modelName: "", appcheckProxyUrl: "https://evil.example" }, ["setDevice", { autoEmulate: false, iosVersion: "18.1" }]],
    ["/api/appcheck", { token: "" }, ["setAppCheckToken", null]],
    ["/api/appcheck", { token: "a".repeat(30) }, ["setAppCheckToken", "a".repeat(30)]],
    ["/api/appcheck/exchange", { deviceToken: "d".repeat(30) }, ["exchange", "d".repeat(30)]],
    ["/api/update-check", {}, ["checkForUpdates"]],
  ];
  for (const [path, body, expected] of cases) {
    calls = [];
    const res = await send(path, body);
    expect([path, res.status]).toEqual([path, 200]);
    expect(calls[0]).toEqual(expected);
    expect(res.text).not.toContain("SECRET");
  }
});

test("a pending invite is not also listed as a friend", async () => {
  const friends = sessions.get("social")!.friends;
  const { getAllFriends, getFriendRequests } = friends;
  friends.getAllFriends = async () => [{ uid: "a" }, { uid: "b" }, { uid: "c" }] as never;
  friends.getFriendRequests = async () => ({ incoming: [{ uid: "b" }], outgoing: [{ uid: "c" }] }) as never;
  expect(JSON.parse((await send("/api/friends")).text).friends).toEqual([{ uid: "a" }]);
  Object.assign(friends, { getAllFriends, getFriendRequests });
});

test("lookup resolves the invite token first, and unknown users are 404", async () => {
  expect((await send("/api/friends/lookup?username=an")).status).toBe(200);
  expect(calls).toEqual([["resolve", "an"], ["fetchByToken", "tok"]]);
  expect((await send("/api/friends/lookup?username=ghost")).status).toBe(404);
  expect((await send("/api/user?username=ghost")).status).toBe(404);
});

test("bad input never reaches the library", async () => {
  const cases: [string, unknown?][] = [
    ["/api/friends", { action: "add", value: "../x" }],
    ["/api/friends", { action: "block", value: "not-a-uid" }],
    ["/api/friends", { action: "toString", value: UID }],
    ["/api/friends/lookup?username=a%2Fb"],
    ["/api/friends/lookup?username=.."],
    ["/api/user"],
    ["/api/user?uid=x"],
    ["/api/me", { first: "  " }],
    ["/api/me", { first: "a".repeat(51) }],
    ["/api/me/birthdate", { birthdate: "2001-02-29" }],
    ["/api/me/birthdate", { birthdate: "2999-01-01" }],
    ["/api/me/sync", { push: "yes" }],
    ["/api/me/push-token", { mode: "set", token: "short" }],
    ["/api/device", { mode: "custom" }],
    ["/api/device", { mode: "custom", customUserAgent: "a\r\nX: 1" }],
    ["/api/appcheck", {}],
    ["/api/appcheck", { token: "has space ".repeat(5) }],
    ["/api/appcheck/exchange", { deviceToken: "" }],
    ["/api/avatar", { image: "/etc/passwd" }],
  ];
  for (const [path, body] of cases) expect([path, (await send(path, body)).status]).toEqual([path, 400]);
  expect(calls).toEqual([]);
});

test("avatar sends bytes only, hides tokens and reports a refused update", async () => {
  const form = (bytes: number[]) => {
    const data = new FormData();
    data.set("image", new File([new Uint8Array(bytes)], "a.jpg", { type: "image/jpeg" }));
    return data;
  };
  expect((await send("/api/avatar", form([1, 2, 3]))).status).toBe(400);
  expect(calls).toEqual([]);
  const res = await send("/api/avatar", form([0xff, 0xd8, 0xff, 0]));
  expect(res).toEqual({ status: 200, text: '{"profile_picture_url":"u"}' });
  expect(calls[0]?.[1]).toEqual(Buffer.from([0xff, 0xd8, 0xff, 0]));
  avatarStatus = 400;
  expect((await send("/api/avatar", form([0xff, 0xd8, 0xff, 0]))).status).toBe(502);
});
