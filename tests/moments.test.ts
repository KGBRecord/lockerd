import { afterAll, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { createClient } from "../src/server/locket";
import { sessions } from "../src/server/guard";
import { keepHistoryInMemory, momentsRoutes } from "../src/server/routes/moments";

// Only this area's routes, so other test files keep their own server.
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", routes: momentsRoutes });
afterAll(() => server.stop(true));

let calls: [string, ...unknown[]][] = [];
let thumb = Buffer.from("jpg");
beforeEach(() => void ((calls = []), (thumb = Buffer.from("jpg"))));
const spy = (name: string, result: () => unknown = () => ({})) => (...args: unknown[]) => {
  calls.push([name, ...args]);
  return Promise.resolve(result());
};
const real = createClient().moments;
sessions.set("fake", {
  moments: {
    post: spy("post"),
    uploadImage: spy("uploadImage", () => "https://x/i"),
    uploadVideo: spy("uploadVideo", () => "https://x/v"),
    optimizeVideo: spy("optimizeVideo", () => {
      throw new Error("FFmpeg is required but no working ffmpeg binary was found.");
    }),
    extractThumbnail: spy("extractThumbnail", () => thumb),
    buildOverlay: (o: object) => real.buildOverlay(o),
    decodeQueryCursor: (t: string) => real.decodeQueryCursor(t),
    getLatest: spy("getLatest", () => []),
    getMoments: spy("getMoments", () => ({ moments: [{ user_uid: "me", thumbnail_url: "https://s/o/users%2Ffriend1%2Fmoments%2Fa.webp" }], nextPageToken: null })),
    getAllMyMoments: spy("getAllMyMoments", () => []),
    getSharedMomentsByUser: spy("getSharedMomentsByUser", () => []),
    getSharedMomentsByUsername: spy("getSharedMomentsByUsername", () => []),
    getFilters: spy("getFilters", () => []),
    markAsViewed: spy("markAsViewed"),
    react: spy("react"),
    getViews: spy("getViews", () => ({ count: 1 })),
    comment: spy("comment"),
    getRollcallPosts: spy("getRollcallPosts", () => []),
  },
  postApi: spy("postApi"),
  session: { uid: "me" },
} as never);

const request = (path: string, init: RequestInit = {}) => fetch(new URL(`/api/moments${path}`, server.url), { ...init, headers: { cookie: "sid=fake", ...init.headers } });
const json = (path: string, body: object) => request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "a.jpg");
const mp4 = new File(["\0\0\0\x18ftypmp42"], "a.mp4");
const multipart = (path: string, fields: Record<string, string | File | string[]>) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) body.append(key, item);
  return request(path, { method: "POST", body });
};

test("post passes media, overlay options and audience to the library", async () => {
  expect((await multipart("", { video: mp4, caption: "hi", noteType: "music", icon: "🎵", colors: "#112233,#445566", textColor: "#FFFFFF", audience: "some", to: ["u1", "u2"], priority: "audio" })).status).toBe(200);
  expect(calls[0]?.[1]).toMatchObject({ image: null, caption: "hi", noteType: "music", icon: "🎵", colors: ["#112233", "#445566"], textColor: "#FFFFFF", isPrivate: false, recipients: ["u1", "u2"], priority: "audio", autoCompress: true });
  expect(Buffer.isBuffer((calls[0]?.[1] as { video: unknown }).video)).toBe(true);
  await multipart("", { image: jpeg, audience: "everyone" });
  expect(calls[1]?.[1]).toMatchObject({ isPrivate: true, recipients: null, noteType: "standard", colors: null });
});

test("bad uploads never reach the library", async () => {
  const playlist = new File(["#EXTM3U\nfile:///etc/passwd"], "a.mp4", { type: "video/mp4" });
  for (const fields of [
    {},
    { image: "/etc/passwd" },
    { video: "https://internal/x" },
    { video: playlist },
    { image: mp4 },
    { image: jpeg, noteType: "nope" },
    { image: jpeg, colors: "red" },
    { image: jpeg, audience: "some" },
    { image: jpeg, audience: "some", to: ["../x"] },
    { image: jpeg, caption: "x".repeat(501) },
    { image: jpeg, priority: "fast" },
  ] as Record<string, string | File | string[]>[])
    expect((await multipart("", fields)).status).toBe(400);
  expect((await multipart("/thumbnail", { video: mp4, at: "-1" })).status).toBe(400);
  expect((await json("", {})).status).toBe(400);
  expect(calls).toEqual([]);
});

test("media tools call the library and report a missing ffmpeg", async () => {
  expect(await (await multipart("/upload-image", { image: jpeg })).json()).toEqual({ url: "https://x/i" });
  expect(await (await multipart("/upload-video", { video: mp4, autoCompress: "false" })).json()).toEqual({ url: "https://x/v" });
  expect(calls[1]?.[2]).toEqual({ priority: "balanced", autoCompress: false });
  const failed = await multipart("/optimize", { video: mp4 });
  expect(failed.status).toBe(422);
  expect(((await failed.json()) as { error: string }).error).toContain("ffmpeg");
  expect((await multipart("/thumbnail", { video: mp4, at: "2.5" })).status).toBe(200);
  expect(calls.at(-1)?.[2]).toBe(2.5);
  thumb = Buffer.alloc(0);
  expect((await multipart("/thumbnail", { video: mp4 })).status).toBe(422);
  const overlay = (await (await json("/overlay", { caption: "yo", icon: "☕" })).json()) as { alt_text: string };
  expect(overlay.alt_text).toBe("☕ yo");
});

test("reads forward validated arguments", async () => {
  const listed = (await (await request("?user=friend1&limit=5")).json()) as { moments: { user_uid: string }[] };
  expect(listed.moments[0]?.user_uid).toBe("friend1");
  for (const path of ["/latest", "/filters", "/mine?start=2026-01-01&end=2026-02-01&limit=9", "/shared?user=u1", "/shared?username=an.b&limit=3", "/views?id=m1", "/rollcall?week=5&year=2026", "/rollcall"])
    expect((await request(path)).status).toBe(200);
  expect(calls).toEqual([
    ["getMoments", { limit: 5, pageToken: null, filteredByUserId: "friend1" }],
    ["getLatest"],
    ["getFilters"],
    ["getAllMyMoments", { limit: 9, startDate: "2026-01-01", endDate: "2026-02-01" }],
    ["getSharedMomentsByUser", "u1", 50],
    ["getSharedMomentsByUsername", "an.b", 3],
    ["getViews", "m1"],
    ["getRollcallPosts", 5, 2026, "banner"],
    ["getRollcallPosts", null, null, "banner"],
  ]);
  calls = [];
  for (const path of ["?page=junk", "?limit=1000", "?user=a/b", "/mine?start=2026-02-30", "/mine?start=2026-03-01&end=2026-01-01", "/shared", "/shared?username=a%20b", "/views?id=..%2F..%2Fusers", "/rollcall?week=54", "/rollcall?source=A!"])
    expect((await request(path)).status).toBe(400);
  expect(calls).toEqual([]);
});

test("writes are POST with validated JSON", async () => {
  await json("/viewed", { id: "m1" });
  await json("/react", { id: "m1", reaction: "🔥" });
  await json("/comment", { id: "m1", to: "u1", text: " hay " });
  await json("/delete", { id: "m1" });
  expect(calls).toEqual([["markAsViewed", "m1"], ["react", "m1", "🔥", false], ["comment", "m1", "u1", "hay", false], ["postApi", "deleteMomentV2", { moment_uid: "m1", owner_uid: expect.anything(), delete_globally: true }]]);
  calls = [];
  for (const [path, body] of [["/delete", { id: "a/b" }], ["/viewed", {}], ["/react", { id: "m1", reaction: "x".repeat(17) }], ["/comment", { id: "m1", to: "u1", text: "  " }], ["/comment", { id: "m1", text: "a" }]] as const)
    expect((await json(path, body)).status).toBe(400);
  for (const path of ["/viewed", "/react", "/comment", "/delete"]) expect((await request(path)).status).toBe(404);
  expect((await fetch(new URL("/api/moments/latest", server.url))).status).toBe(401);
  expect(calls).toEqual([]);
});

test("posted-moment history stays in memory", () => {
  const client = createClient();
  keepHistoryInMemory(client);
  client.moments.recordPostedMoment({ id: "memory-only" });
  expect((client.moments as unknown as { _loadHistory(): unknown[] })._loadHistory()).toEqual([{ id: "memory-only" }]);
  expect(existsSync("my_moments_default.json")).toBe(false);
});
