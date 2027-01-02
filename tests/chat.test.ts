import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { existsSync } from "node:fs";
import type { LocketClient } from "locket-sdk";
import { createClient } from "../src/server/locket";
import { chatRoutes } from "../src/server/routes/chat";
import { sessions } from "../src/server/guard";

// Only chat routes, on our own server: index.ts is shared (and stopped) by server.test.ts.
const server = Bun.serve({ port: 0, routes: chatRoutes, fetch: () => new Response(null, { status: 404 }) });
afterAll(() => server.stop(true));

const socket = { close: mock(), on: mock() };
let push: (data: unknown) => void;
const chat = {
  getConversations: mock(async () => []),
  getMessages: mock(async () => []),
  fetchMessagesFromServer: mock(async () => []),
  sendMessage: mock(async () => ({})),
  sendMoment: mock(async () => ({})),
  deleteMessage: mock(async () => ({})),
  sendReaction: mock(async () => ({})),
  removeReaction: mock(async () => ({})),
  markAsRead: mock(async () => ({})),
  recordMessage: mock((o: unknown) => o),
  listenRealtime: mock(async (_peer: string, onMessage: (data: unknown) => void, _options: unknown) => {
    push = onMessage;
    return socket;
  }),
};
beforeEach(() => {
  sessions.set("t", { chat, session: { uid: "me" } } as unknown as LocketClient);
  // The route adds its own history methods to this object; clear only the mocks.
  for (const fn of [...Object.values(chat), socket.close, socket.on]) (fn as { mockClear?: () => void }).mockClear?.();
});

const call = (path: string, body?: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  fetch(new URL(`api/chat/${path}`, server.url), {
    method: body ? "POST" : "GET",
    headers: { cookie: "sid=t", ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
const target = { conversation: "c1", message: "m1" };

test("routes pass validated arguments to the library", async () => {
  expect(await (await call("reactions")).json()).toContain("🔥");
  const requests: [string, unknown, keyof typeof chat, unknown[]][] = [
    ["conversations", undefined, "getConversations", []],
    ["messages?conversation=c1&peer=p1", undefined, "getMessages", [{ conversationId: "c1", otherUserId: "p1", fetchServer: true }]],
    ["messages?peer=p1&source=session", undefined, "getMessages", [{ conversationId: null, otherUserId: "p1", fetchServer: false }]],
    ["messages?conversation=c1&source=server", undefined, "fetchMessagesFromServer", [{ conversationId: "c1", otherUserId: null }]],
    ["send", { peer: "p1", text: " hi " }, "sendMessage", [{ receiverUid: "p1", text: "hi" }]],
    ["send", { peer: "p1", moment: "mo1", text: "" }, "sendMoment", ["p1", "mo1", null]],
    ["recall", target, "deleteMessage", ["c1", "m1"]],
    ["react", { ...target, emoji: "🔥" }, "sendReaction", ["c1", "m1", "🔥"]],
    ["unreact", target, "removeReaction", ["c1", "m1"]],
    ["read", { conversation: "c1", receipt: "no" }, "markAsRead", [{ conversationUid: "c1", otherUserId: null, sendReadReceipt: false }]],
    ["record", { conversation: "c1", peer: "p1", text: "note", senderUid: "other" }, "recordMessage", [{ conversationId: "c1", senderUid: "me", receiverUid: "p1", text: "note" }]],
  ];
  for (const [path, body, method, args] of requests) {
    chat[method].mockClear();
    expect((await call(path, body)).status).toBe(200);
    expect(chat[method].mock.calls[0] as unknown[]).toEqual(args);
  }
});

test("routes reject bad input, strangers and foreign origins without touching the library", async () => {
  const requests: [string, unknown?][] = [
    ["messages"], ["messages?conversation=../users"], ["messages?peer=p1&source=disk"],
    ["send", { peer: "p1", text: "  " }], ["send", { peer: "p1", text: "x".repeat(1001) }], ["send", { text: "hi" }],
    ["send", { peer: "a&userId=x", text: "hi" }], ["send", { peer: "p1", moment: "../x" }],
    ["recall", { conversation: "c1" }], ["recall", { conversation: "c1", message: 5 }],
    ["react", { ...target, emoji: "💩" }], ["unreact", { message: "m1" }],
    ["read", { receipt: "yes" }], ["read", { conversation: "c1" }], ["record", { conversation: "c1", peer: "p1" }],
    ["stream"], ["stream?peer=a%26b"],
  ];
  for (const [path, body] of requests) expect([path, (await call(path, body)).status]).toEqual([path, 400]);
  expect((await call("send", { peer: "p1", text: "hi" }, { "content-type": "text/plain" })).status).toBe(400);
  for (const path of Object.keys(chatRoutes).map((p) => p.slice("/api/chat/".length))) {
    const method = "GET" in chatRoutes[`/api/chat/${path}` as keyof typeof chatRoutes] ? undefined : {};
    expect((await call(path, method, { cookie: "sid=nobody" })).status).toBe(401);
    expect((await call(path, method, { origin: "https://evil.example" })).status).toBe(403);
  }
  for (const [name, fn] of Object.entries(chat)) if (!name.startsWith("_")) expect(fn).not.toHaveBeenCalled();
});

test("chat history of a real client stays in memory", async () => {
  const client = createClient();
  client.session.uid = "me";
  sessions.set("t", client);
  const existed = existsSync("chat_history.json");
  expect((await call("record", { conversation: "c1", peer: "p1", text: "note" })).status).toBe(200);
  const saved = (await (await call("messages?conversation=c1&source=session")).json()) as { text: string }[];
  expect(saved.map((m) => m.text)).toEqual(["note"]);
  expect(existsSync("chat_history.json")).toBe(existed);
  sessions.set("other", createClient());
  expect(await (await call("messages?conversation=c1&source=session", undefined, { cookie: "sid=other" })).json()).toEqual([]);
});

test("stream forwards events and closes the upstream socket when the browser leaves", async () => {
  const abort = new AbortController();
  const res = await call("stream?peer=p1", undefined, {}, abort.signal);
  expect(res.headers.get("content-type")).toBe("text/event-stream");
  expect(chat.listenRealtime.mock.calls[0]?.[0]).toBe("p1");
  expect(chat.listenRealtime.mock.calls[0]?.[2]).toEqual({ autoReconnect: false });
  const reader = res.body!.getReader();
  push({ body: "yo" });
  let seen = "";
  while (!seen.includes('data: {"body":"yo"}')) seen += new TextDecoder().decode((await reader.read()).value);
  expect(socket.close).not.toHaveBeenCalled();
  abort.abort();
  await Bun.sleep(100);
  expect(socket.close).toHaveBeenCalled();
});

test("stream ends and closes the upstream socket after logout", async () => {
  const res = await call("stream?peer=p1");
  sessions.delete("t");
  await res.text(); // resolves only once the server ends the stream
  expect(socket.close).toHaveBeenCalled();
}, 8000);

test("a conversation you wrote to last is never unread", async () => {
  chat.getConversations.mockResolvedValueOnce([
    { conversation_id: "mine", unread_count: 1, is_read: false, latest_message: { sender_uid: "me" } },
    { conversation_id: "theirs", unread_count: 2, is_read: false, latest_message: { sender_uid: "p1" } },
  ] as never);
  const list = (await (await call("conversations")).json()) as { unread_count: number; is_read: boolean; latest_message: { mine?: boolean } }[];
  expect(list.map((c) => [c.unread_count, c.is_read, Boolean(c.latest_message.mine)])).toEqual([[0, true, true], [2, false, false]]);
});

test("the reply read does not wait for the message read", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  chat.getMessages.mockImplementationOnce(async () => {
    await held;
    return [];
  });
  globalThis.fetch = Object.assign(async (...args: Parameters<typeof fetch>) => {
    const url = String(args[0]);
    if (!url.includes("firestore")) return real(...args);
    asked.push(url);
    return Response.json({});
  }, real) as typeof fetch;
  sessions.set("t", { chat, session: { uid: "me", getValidToken: async () => "x" } } as unknown as LocketClient);
  try {
    const answer = call("messages?conversation=c1");
    await Bun.sleep(50);
    expect(asked).toHaveLength(1);
    release();
    expect((await answer).status).toBe(200);
  } finally {
    globalThis.fetch = real;
  }
});
