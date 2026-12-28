import { useEffect, useLynxGlobalEventListener, useRef, useState } from "@lynx-js/react";
import type { ChatConversationSummary as Conversation, ChatMessageEntry as Message, MomentEntry } from "locket.js";
import { api, call } from "../api";
import { Button, Field, Fold, fullName, Head, Row, type Person, type Run } from "../ui";

type Target = { peer: string | null; conversation: string | null };

const query = (t: Target, source: string) =>
  [t.conversation && `conversation=${encodeURIComponent(t.conversation)}`, t.peer && `peer=${encodeURIComponent(t.peer)}`, source && `source=${source}`].filter(Boolean).join("&");

export function Chat(props: { run: Run; wide: boolean; peer: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [reactions, setReactions] = useState<string[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selected, setSelected] = useState("");
  const [text, setText] = useState("");
  const [round, setRound] = useState(0);
  const [moments, setMoments] = useState<MomentEntry[] | null>(null);
  const [menu, setMenu] = useState(0); // remounting the Fold closes it
  const current = useRef<Target | null>(null);

  const nameOf = (uid: string | null) => {
    const person = people.find((p) => p.uid === uid);
    return person ? fullName(person) : uid ? `Người lạ (${uid.slice(0, 6)}…)` : "Không rõ";
  };

  const loadList = async () => {
    "background only";
    setConversations(await api("/api/chat/conversations"));
  };

  const load = async (to: Target, source = "") => {
    "background only";
    const list = (await api(`/api/chat/messages?${query(to, source)}`)) as Message[];
    if (current.current !== to) return; // another chat was opened meanwhile
    // A chat opened from the friend list learns its conversation id from its first message.
    to.conversation ??= list[0]?.conversation_id ?? null;
    setMessages(list);
  };

  useEffect(() => {
    props.run(async () => {
      const [supported, people] = await Promise.all([api("/api/chat/reactions"), api("/api/friends")]);
      setReactions(supported);
      setFriends(people.friends);
      setPeople([...people.friends, ...people.incoming, ...people.outgoing]); // names for every known uid
      const list = (await api("/api/chat/conversations")) as Conversation[];
      setConversations(list);
      if (props.peer) open(props.peer, list.find((x) => x.peer_uid === props.peer)?.conversation_id ?? null);
    });
    return () => {
      "background only";
      current.current = null;
      call("unlisten", {});
    };
  }, []);

  // The socket payload is undocumented, so any event just means "reload this chat".
  useLynxGlobalEventListener("chat", () => {
    "background only";
    if (current.current) load(current.current).catch(() => {});
  });

  const open = (peer: string | null, conversation: string | null) => {
    "background only";
    const to = { peer, conversation };
    current.current = to;
    setTarget(to);
    setMessages([]);
    setSelected("");
    setText("");
    setRound((n) => n + 1); // a fresh input, so a draft never follows into another chat
    setMoments(null);
    call(peer ? "listen" : "unlisten", { peer });
    props.run(() => load(to));
  };

  const back = () => {
    "background only";
    current.current = null;
    setTarget(null);
    call("unlisten", {});
    props.run(loadList);
  };

  const reload = (source: string) => {
    "background only";
    const to = current.current!;
    setMenu((n) => n + 1);
    props.run(() => load(to, source));
  };

  const act = (path: string, body: Record<string, string>, done = "") => {
    "background only";
    const to = current.current!;
    props.run(async () => {
      await api(path, body);
      setSelected("");
      await load(to);
      await loadList();
    }, done);
  };

  const send = (moment?: string) => {
    "background only";
    const to = current.current!;
    if (!moment && !text.trim()) return props.run(async () => {}, "Nhập tin nhắn trước.");
    props.run(async () => {
      await api("/api/chat/send", { peer: to.peer, text, moment });
      setText("");
      setRound((n) => n + 1);
      setMoments(null);
      await load(to);
      await loadList();
    });
  };

  const record = () => {
    "background only";
    const to = current.current!;
    if (!to.conversation) return props.run(async () => {}, "Cần có cuộc trò chuyện trước.");
    if (!text.trim()) return props.run(async () => {}, "Nhập tin nhắn trước.");
    props.run(async () => {
      await api("/api/chat/record", { conversation: to.conversation, peer: to.peer, text });
      setText("");
      setRound((n) => n + 1);
      await load(to, "session");
    }, "Đã lưu tạm, chưa gửi.");
  };

  const recall = async (conversation: string, message: string) => {
    "background only";
    if (await call("confirm", { text: "Thu hồi tin nhắn này?" })) act("/api/chat/recall", { conversation, message }, "Đã thu hồi.");
  };

  const read = (receipt: "yes" | "no") => {
    "background only";
    const to = current.current!;
    const body = { receipt, conversation: to.conversation ?? undefined, peer: to.peer ?? undefined };
    setMenu((n) => n + 1);
    props.run(async () => {
      await api("/api/chat/read", body);
      await loadList();
    }, "Đã đánh dấu đã đọc.");
  };

  const pickMoment = () => {
    "background only";
    if (moments) return setMoments(null);
    props.run(async () => setMoments((await api("/api/moments")).moments));
  };

  const avatarOf = (uid: string | null) => people.find((p) => p.uid === uid)?.profile_picture_url ?? "";

  const list = (
      <view class="stack chat-list">
        <Button label="Tải lại" onTap={() => { "background only"; props.run(loadList); }} />
        {conversations.map((c) => (
          <view key={c.conversation_id} class={`row ${target?.conversation === c.conversation_id ? "current" : ""}`}>
            <image class="avatar" mode="aspectFill" src={avatarOf(c.peer_uid)} />
            <view class="grow chat-summary">
              <text class="h2">{nameOf(c.peer_uid)}</text>
              <text class="mute small">{c.latest_message.text?.replace(/\u200b/g, "") || "(không có chữ)"}</text>
            </view>
            {c.unread_count || !c.is_read ? <text class="chat-unread">{c.unread_count ? `${c.unread_count} mới` : "Mới"}</text> : null}
            <Button label="Mở" onTap={() => open(c.peer_uid, c.conversation_id)} />
          </view>
        ))}
        {conversations.length ? null : <text class="mute">Chưa có cuộc trò chuyện nào.</text>}
        <text class="h2">Nhắn cho bạn bè</text>
        {friends.map((p) => (
          <Row key={p.uid} person={p} action="Nhắn" onAction={() => open(p.uid, conversations.find((c) => c.peer_uid === p.uid)?.conversation_id ?? null)} />
        ))}
      </view>
  );

  const tools = (
    <view class="chips">
        <Button label="Tải từ máy chủ" onTap={() => reload("server")} />
        <Button label="Lịch sử phiên" onTap={() => reload("session")} />
        <Button label="Đánh dấu đã đọc" onTap={() => read("yes")} />
        <Button label="Đọc ẩn" onTap={() => read("no")} />
    </view>
  );

  const thread = target ? (
    <view class="stack thread">
      {props.wide ? null : <Button label="‹ Danh sách" onTap={back} />}
      <Head title={nameOf(target.peer)} sub="Chạm vào tin nhắn để thả cảm xúc hoặc thu hồi." />
      {props.wide ? <Fold key={menu} label="Tuỳ chọn" kind="menu">{tools}</Fold> : tools}
      {messages.map((m, i) => {
        const id = m.message_id ?? "";
        const key = id || m.client_token || String(i);
        const body = m.text.replace(/\u200b/g, "") || "Khoảnh khắc";
        const shown = m.reactions?.map((r) => r.emoji).join(" ") || m.reaction;
        return (
          <view key={key} class={`chat-line ${m.is_me ? "mine" : ""}`}>
            <view class="chat-bubble" bindtap={() => setSelected(selected === key ? "" : key)} {...{ tabindex: 0 }} accessibility-element accessibility-label={`${m.is_me ? "Bạn" : nameOf(m.sender_uid)}: ${body}`} accessibility-trait="button" data-button="1">
              <text>{body}</text>
              {shown ? <text class="small">{shown}</text> : null}
            </view>
            {selected === key && id ? (
              <view class="chips chat-actions">
                {m.is_me ? <Button label="Thu hồi" onTap={() => recall(m.conversation_id, id)} /> : null}
                {m.is_me ? null : reactions.map((emoji) => (
                  <Button key={emoji} label={emoji} onTap={() => act("/api/chat/react", { conversation: m.conversation_id, message: id, emoji })} />
                ))}
                {m.is_me ? null : <Button label="Bỏ cảm xúc" onTap={() => act("/api/chat/unreact", { conversation: m.conversation_id, message: id })} />}
              </view>
            ) : null}
          </view>
        );
      })}
      {messages.length ? null : <text class="mute">Chưa có tin nhắn.</text>}
      {target.peer ? (
        <view class="stack">
          <Field key={round} label="Tin nhắn" placeholder="Nhập tin nhắn" onInput={setText} />
          <Button label="Gửi" kind="primary" onTap={() => send()} />
          <Button label={moments ? "Đóng ảnh" : "Gửi kèm khoảnh khắc"} onTap={pickMoment} />
          {moments ? (
            <view class="grid">
              {moments.map((m) => (
                <view key={m.moment_uid} class="shot" bindtap={() => send(m.moment_uid)} {...{ tabindex: 0 }} accessibility-element accessibility-label={`Gửi ${m.caption || "khoảnh khắc"}`} accessibility-trait="button" data-button="1">
                  <image class="shot-image" mode="aspectFill" src={m.thumbnail_url ?? m.image_url ?? ""} />
                  {m.caption ? <text class="mute small">{m.caption}</text> : null}
                </view>
              ))}
            </view>
          ) : null}
          {moments && !moments.length ? <text class="mute">Chưa có khoảnh khắc nào.</text> : null}
          <Button label="Lưu tạm trong phiên (không gửi)" onTap={record} />
        </view>
      ) : null}
    </view>
  ) : null;

  if (!props.wide) return thread ?? <view class="stack"><Head title="Tin nhắn" />{list}</view>;
  return (
    <view class="stack">
      <Head title="Tin nhắn" />
      <view class="split">
        {list}
        {thread ?? <view class="stack thread"><text class="mute">Chọn một cuộc trò chuyện.</text></view>}
      </view>
    </view>
  );
}
