import { getSeen } from "../lang";
import { ChatModule, type LocketClient } from "locket-sdk";
import { fail, guard, live, readJson, sid } from "../guard";

// The library writes chat history to chat_history.json (beside sessionPath, or in the cwd when it is "").
// ponytail: swaps its two private disk methods for one object per client, so history dies with the session.
// Recheck this on a locket-sdk upgrade; the real-client test in server.chat.test.ts guards it.
const inMemory = new WeakSet<object>();
function chatOf(client: LocketClient): ChatModule {
  if (!inMemory.has(client.chat)) {
    const history = {};
    Object.assign(client.chat, { _loadHistory: () => history, _saveHistory: () => {} });
    inMemory.add(client.chat);
  }
  return client.chat;
}

// Ids end up in Firestore paths and the socket URL, so no slashes, dots or query characters.
const isId = (v: string | null | undefined): v is string => /^[A-Za-z0-9_-]{1,128}$/.test(v ?? "");
const isText = (v: string | undefined): v is string => !!v?.trim() && v.length <= 1000;
const bad = () => fail(400, "Yêu cầu không hợp lệ");
const ok = (result: unknown) => Response.json(result ?? { ok: true });

type Body = Record<string, string | undefined>;
const write = (handler: (body: Body, chat: ChatModule, client: LocketClient) => Promise<Response>) => ({
  POST: guard(async (req, client) => {
    const body = await readJson(req);
    return body ? handler(body, chatOf(client), client) : bad();
  }),
});

// locket-sdk drops which photo a message answers, so read the same documents again and keep that part.
type Reply = { thumbnail: string | null; deleted: boolean };
export function repliesIn(data: unknown): Map<string, Reply> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const documents: any[] = (data as any)?.documents ?? [];
  return new Map(
    documents
      .filter((d) => d.fields?.reply_moment?.stringValue)
      .map((d) => {
        const url: string = d.fields.thumbnail_url?.stringValue ?? "";
        return [d.name.split("/").pop(), { thumbnail: url.startsWith("https://") ? url : null, deleted: d.fields.deleted_moment?.booleanValue === true }];
      }),
  );
}

async function repliesOf(client: LocketClient, conversation: string): Promise<Map<string, Reply>> {
  try {
    const token = await client.session.getValidToken();
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/locket-4252a/databases/(default)/documents/conversations/${conversation}/messages`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    return repliesIn(await res.json());
  } catch {
    return new Map(); // the text is still worth showing
  }
}

// The second read runs beside the library's own, so it adds no wait when the conversation is known.
async function withReplies(client: LocketClient, known: string | null, read: Promise<{ conversation_id: string; message_id: string | null }[]>) {
  const early = known ? repliesOf(client, known) : null;
  const messages = await read;
  const conversation = messages[0]?.conversation_id;
  if (!isId(conversation)) return messages;
  const replies = await (early ?? repliesOf(client, conversation));
  return messages.map((m) => ({ ...m, reply: replies.get(m.message_id ?? "") }));
}

const streams = new WeakMap<LocketClient, number>();

export const chatRoutes = {
  "/api/chat/reactions": { GET: guard(async () => Response.json(ChatModule.getSupportedReactions())) },
  // Locket can leave a conversation unread after your own message; having written last means you saw it.
  "/api/chat/conversations": {
    GET: guard(async (_req, client) => {
      const list = await chatOf(client).getConversations();
      return Response.json(
        list.map((c) => (c.latest_message?.sender_uid === client.session.uid ? { ...c, unread_count: 0, is_read: true, latest_message: { ...c.latest_message, mine: true } } : c)),
      );
    }),
  },
  "/api/chat/messages": {
    GET: guard(async (req, client) => {
      const query = new URL(req.url).searchParams;
      const conversationId = query.get("conversation");
      const otherUserId = query.get("peer");
      const source = query.get("source");
      if (!conversationId && !otherUserId) return bad();
      if ((conversationId !== null && !isId(conversationId)) || (otherUserId !== null && !isId(otherUserId))) return bad();
      if (source !== null && source !== "server" && source !== "session") return bad();
      const chat = chatOf(client);
      const target = { conversationId, otherUserId };
      if (source === "session") return Response.json(await chat.getMessages({ ...target, fetchServer: false }));
      const read = source === "server" ? chat.fetchMessagesFromServer(target) : chat.getMessages({ ...target, fetchServer: true });
      return Response.json(await withReplies(client, conversationId, read));
    }),
  },
  "/api/chat/send": write(async ({ peer, text, moment }, chat) => {
    if (!isId(peer)) return bad();
    if (moment !== undefined) {
      if (!isId(moment) || (text && !isText(text))) return bad();
      return ok(await chat.sendMoment(peer, moment, text?.trim() || null));
    }
    if (!isText(text)) return bad();
    return ok(await chat.sendMessage({ receiverUid: peer, text: text.trim() }));
  }),
  "/api/chat/recall": write(async ({ conversation, message }, chat) => {
    if (!isId(conversation) || !isId(message)) return bad();
    return ok(await chat.deleteMessage(conversation, message));
  }),
  "/api/chat/react": write(async ({ conversation, message, emoji }, chat) => {
    if (!isId(conversation) || !isId(message) || !emoji || !ChatModule.getSupportedReactions().includes(emoji)) return bad();
    return ok(await chat.sendReaction(conversation, message, emoji));
  }),
  "/api/chat/unreact": write(async ({ conversation, message }, chat) => {
    if (!isId(conversation) || !isId(message)) return bad();
    return ok(await chat.removeReaction(conversation, message));
  }),
  "/api/chat/read": write(async ({ conversation, peer, receipt }, chat, client) => {
    if (!conversation && !peer) return bad();
    if ((conversation !== undefined && !isId(conversation)) || (peer !== undefined && !isId(peer))) return bad();
    if (receipt !== "yes" && receipt !== "no" && receipt !== "auto") return bad();
    // "auto" is a chat being opened: the account's switch decides, so turning it off reaches every device.
    if (receipt === "auto" && !getSeen(client.session.uid!)) return ok(null);
    return ok(await chat.markAsRead({ conversationUid: conversation ?? null, otherUserId: peer ?? null, sendReadReceipt: receipt !== "no" }));
  }),
  // Session memory only, nothing is sent. The sender is always the logged-in user.
  "/api/chat/record": write(async ({ conversation, peer, text }, chat, client) => {
    if (!isId(conversation) || !isId(peer) || !isText(text)) return bad();
    return ok(chat.recordMessage({ conversationId: conversation, senderUid: client.session.uid!, receiverUid: peer, text: text.trim() }));
  }),
  "/api/chat/stream": {
    GET: guard(async (req, client) => {
      const peer = new URL(req.url).searchParams.get("peer");
      if (!isId(peer)) return bad();
      const count = streams.get(client) ?? 0;
      if (count >= 3) return fail(429, "Đang mở quá nhiều kết nối trực tiếp");
      streams.set(client, count + 1);

      const id = sid(req);
      const encoder = new TextEncoder();
      let out: ReadableStreamDefaultController<Uint8Array>;
      let upstream: { close(): void } | undefined;
      let beat: Timer | undefined;
      let open = true;
      const stop = () => {
        if (!open) return;
        open = false;
        clearInterval(beat);
        upstream?.close();
        streams.set(client, streams.get(client)! - 1);
        try {
          out.close();
        } catch {
          // already cancelled by the browser
        }
      };
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (out = c), cancel: stop });
      const send = (chunk: string) => {
        if (live(id) !== client) return stop();
        if (open) out.enqueue(encoder.encode(chunk));
      };
      req.signal.addEventListener("abort", stop);
      try {
        // No library reconnect: ending the stream makes EventSource reconnect, which opens a fresh socket.
        const socket = await chatOf(client).listenRealtime(peer, (data) => send(`data: ${JSON.stringify(data)}\n\n`), { autoReconnect: false });
        upstream = socket;
        socket.on("close", stop);
      } catch (e) {
        stop();
        throw e;
      }
      if (!open) upstream.close(); // the browser left while connecting
      send("retry: 5000\n\n");
      // Keeps Bun's idle timeout away and notices a logout within 2 seconds.
      if (open) beat = setInterval(() => send(": beat\n\n"), 2000);
      return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
    }),
  },
};
