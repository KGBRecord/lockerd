/** @jsxImportSource @lynx-js/react */
import { Card, Swipe } from "../ui";
import { useEffect, useLynxGlobalEventListener, useRef, useState } from "@lynx-js/react";
import type { ChatConversationSummary as Conversation, ChatMessageEntry as Message, MomentEntry } from "locket-sdk";
import { api, call, forget, lastThread, saveThread } from "../api";
import { t } from "../lang";
import { ago, Button, Field, Fold, fullName, Head, type Person, type Run } from "../ui";

type Shown = Message & { reply?: { thumbnail: string | null; deleted: boolean } };
type Target = { peer: string | null; conversation: string | null; quiet?: boolean };

const query = (t: Target, source: string) =>
  [t.conversation && `conversation=${encodeURIComponent(t.conversation)}`, t.peer && `peer=${encodeURIComponent(t.peer)}`, source && `source=${source}`].filter(Boolean).join("&");

export function Chat(props: { run: Run; wide: boolean; peer: string; onList: (list: Conversation[]) => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [reactions, setReactions] = useState<string[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [messages, setMessages] = useState<Shown[]>([]);
  const [selected, setSelected] = useState("");
  const [round, setRound] = useState(0);
  const [pending, setPending] = useState<{ key: number; to: Target; text: string }[]>([]);
  const sent = useRef(0);
  const typed = useRef("");
  const loads = useRef(0);
  const shown = useRef(0);
  const polling = useRef(false);
  const [moments, setMoments] = useState<MomentEntry[] | null>(null);
  const [menu, setMenu] = useState(0); // remounting the Fold closes it
  const current = useRef<Target | null>(null);
  const acked = useRef("");

  const nameOf = (uid: string | null) => {
    const person = people.find((p) => p.uid === uid);
    return person ? fullName(person) : uid ? t("Người lạ ({0}…)", uid.slice(0, 6)) : t("Không rõ");
  };

  const loadList = async () => {
    "background only";
    const list = (await api("/api/chat/conversations")) as Conversation[];
    setConversations(list);
    props.onList(list);
    return list;
  };

  // Tells the server a chat was looked at; the account's switch in Settings decides about the receipt.
  const ack = (to: Target, list: Shown[]) => {
    "background only";
    const last = [...list].reverse().find((m) => !m.is_me)?.message_id;
    // A chat that opened by itself was not looked at yet.
    if (to.quiet || !last || last === acked.current) return;
    acked.current = last;
    api("/api/chat/read", { receipt: "auto", conversation: to.conversation ?? undefined, peer: to.peer ?? undefined })
      .then(loadList)
      .catch(() => (acked.current = ""));
  };

  const load = async (to: Target, source = "") => {
    "background only";
    const key = to.peer ?? to.conversation ?? "";
    const turn = ++loads.current;
    const list = (await api(`/api/chat/messages?${query(to, source)}`)) as Shown[];
    if (!source) saveThread(key, list);
    if (current.current !== to || turn < shown.current) return; // another chat, or a later read won
    shown.current = turn;
    // A chat opened from the friend list learns its conversation id from its first message.
    to.conversation ??= list[0]?.conversation_id ?? null;
    // Unchanged means no re-render, so polling does not pull a reader down to the newest message.
    setMessages((old) => (JSON.stringify(old) === JSON.stringify(list) ? old : list));
    if (!source) ack(to, list);
  };

  useEffect(() => {
    props.run(async () => {
      const [supported, people] = await Promise.all([api("/api/chat/reactions"), api("/api/friends")]);
      setReactions(supported);
      setFriends(people.friends);
      setPeople([...people.friends, ...people.incoming, ...people.outgoing]); // names for every known uid
      const list = await loadList();
      if (props.peer) return open(props.peer, list.find((x) => x.peer_uid === props.peer)?.conversation_id ?? null);
      // Two panes: show the newest chat instead of an empty one. Reading sends no receipt.
      const newest = [...list].sort((a, b) => String(b.latest_message.timestamp ?? "").localeCompare(String(a.latest_message.timestamp ?? "")))[0];
      if (props.wide && newest) open(newest.peer_uid, newest.conversation_id, true);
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
    if (!current.current || polling.current) return; // slow reads must not pile up
    polling.current = true;
    load(current.current).catch(() => {}).then(() => (polling.current = false));
  });

  const open = (peer: string | null, conversation: string | null, quiet = false) => {
    "background only";
    const to: Target = { peer, conversation, quiet };
    current.current = to;
    setTarget(to);
    setMessages((lastThread(peer ?? conversation ?? "") as Shown[] | undefined) ?? []); // cached copy only on open, never on a poll
    setSelected("");
    write("");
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

  const write = (value: string) => {
    "background only";
    typed.current = value;
  };

  // Changes the input in place: remounting it would drop the focus between two messages.
  const fill = (value: string) => {
    "background only";
    write(value);
    lynx.createSelectorQuery().select("#composer").invoke({ method: "setValue", params: { value } }).exec();
  };

  // The message shows at once; a failed one goes back into the input.
  const send = (moment?: string, draft = typed.current) => {
    "background only";
    const to = current.current!;
    const body = moment && !draft.trim() ? "" : draft.trim();
    if (!moment && !body) return props.run(async () => {}, "Nhập tin nhắn trước.");
    const key = ++sent.current;
    setPending((list) => [...list, { key, to, text: body }]);
    fill("");
    setMoments(null);
    props.run(async () => {
      try {
        await api("/api/chat/send", { peer: to.peer, text: draft, moment }).catch((e) => {
          if (current.current === to && !typed.current) fill(draft);
          throw e;
        });
        await load(to);
      } finally {
        setPending((list) => list.filter((p) => p.key !== key));
      }
      await loadList();
    });
  };

  const record = () => {
    "background only";
    const to = current.current!;
    if (!to.conversation) return props.run(async () => {}, "Cần có cuộc trò chuyện trước.");
    const text = typed.current;
    if (!text.trim()) return props.run(async () => {}, "Nhập tin nhắn trước.");
    props.run(async () => {
      await api("/api/chat/record", { conversation: to.conversation, peer: to.peer, text });
      fill("");
      await load(to, "session");
    }, "Đã lưu tạm, chưa gửi.");
  };

  const recall = async (conversation: string, message: string) => {
    "background only";
    if (await call("confirm", { text: t("Thu hồi tin nhắn này?"), ok: t("Thu hồi") })) act("/api/chat/recall", { conversation, message }, "Đã thu hồi.");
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

  // Keep the newest message in view.
  const toEnd = () => {
    "background only";
    lynx.createSelectorQuery().select("#msg-end").invoke({ method: "scrollIntoView", params: { scrollIntoViewOptions: { block: "end", inline: "nearest" } } }).exec();
  };
  // Only a new last message moves the reader; a reaction or a fresh photo link does not.
  const last = messages.at(-1);
  useEffect(() => {
    "background only";
    if (last || pending.length) toEnd();
  }, [last?.message_id ?? last?.client_token, pending.length]);
  // The keyboard shrinks the list. The wait lets the new height, and the hidden tab bar, lay out first.
  useLynxGlobalEventListener("resized", () => {
    "background only";
    setTimeout(toEnd, 100);
  });

  const avatarOf = (uid: string | null) => people.find((p) => p.uid === uid)?.profile_picture_url ?? "";

  const contact = (key: string, uid: string | null, conversation: string | null, note: string, time: string, unread: string) => (
    <view key={key}><Swipe label={nameOf(uid)} actions={conversation ? [["no", "Đọc ẩn", "◌"], ["yes", "Đánh dấu đã đọc", "✓"]].map(([receipt, label, icon]) => ({ id: receipt!, label: t(label!), icon, onSelect: () => void props.run(async () => { await api("/api/chat/read", { receipt, conversation, peer: uid ?? undefined }); await loadList(); }, "Đã đánh dấu đã đọc.") })) : []}><Card className={`contact-card ${target && target.peer === uid ? "current" : ""}`}><view class={`row contact ${target && target.peer === uid ? "current" : ""}`} bindtap={() => open(uid, conversation)} {...{ tabindex: 0 }} accessibility-element accessibility-label={t("Mở trò chuyện với {0}", nameOf(uid))} accessibility-trait="button" data-button="1">
      <image class="avatar" mode="aspectFill" src={avatarOf(uid)} />
      <view class="grow chat-summary">
        <text class="h2">{nameOf(uid)}</text>
        <text class={unread ? "small" : "mute small"}>{note}</text>
      </view>
      <view class="contact-side">
        <lynx-wrapper>{time ? <text class="mute small">{time}</text> : null}</lynx-wrapper>
        <lynx-wrapper>{unread ? <text class="chat-unread">{unread}</text> : null}</lynx-wrapper>
      </view>
    </view></Card></Swipe></view>
  );
  const quiet = friends.filter((p) => !conversations.some((c) => c.peer_uid === p.uid));

  const list = (
    <view class="chat-list">
      <lynx-wrapper>{[...conversations].sort((a, b) => String(b.latest_message.timestamp ?? "").localeCompare(String(a.latest_message.timestamp ?? ""))).map((c) =>
        contact(c.conversation_id, c.peer_uid, c.conversation_id, ((c.latest_message as { mine?: boolean }).mine ? t("Bạn: ") : "") + (c.latest_message.text?.replace(/\u200b/g, "") || t("Khoảnh khắc")), ago(c.latest_message.timestamp), c.unread_count || !c.is_read ? (c.unread_count ? t("{0} mới", c.unread_count) : t("mới")) : ""),
      )}</lynx-wrapper>
      <lynx-wrapper>{quiet.length ? <text class="mute small label">{t("Chưa nhắn")}</text> : null}</lynx-wrapper>
      <lynx-wrapper>{quiet.map((p) => contact(p.uid, p.uid, null, t("Bắt đầu trò chuyện"), "", ""))}</lynx-wrapper>
    </view>
  );

  const tools = (
    <view class="chips">
        <lynx-wrapper><Button label={t("Tải từ máy chủ")} onTap={() => reload("server")} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Lịch sử phiên")} onTap={() => reload("session")} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Đánh dấu đã đọc")} onTap={() => read("yes")} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Đọc ẩn")} onTap={() => read("no")} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Tải lại danh sách")} onTap={() => { "background only"; setMenu((n) => n + 1); forget(); props.run(loadList); }} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Lưu nháp trong phiên")} onTap={record} /></lynx-wrapper>
    </view>
  );

  const thread = target ? (
    <view class="thread">
      <view class="thread-head">
        <lynx-wrapper>{props.wide ? null : <Button label="‹" kind="round" onTap={back} />}</lynx-wrapper>
        <image class="avatar" mode="aspectFill" src={avatarOf(target.peer)} />
        <text class="h2 grow">{nameOf(target.peer)}</text>
        <lynx-wrapper><Fold key={menu} label={props.wide ? t("Tuỳ chọn") : "⋯"} kind="menu">
          {tools}
        </Fold></lynx-wrapper>
      </view>
      <scroll-view class="messages" scroll-orientation="vertical">
        <view class="messages-body">
        <lynx-wrapper>{messages.map((m, i) => {
          const id = m.message_id ?? "";
          const key = id || m.client_token || String(i);
          const text = m.text.replace(/\u200b/g, "");
          const body = text || t("Khoảnh khắc");
          const shown = m.reactions?.map((r) => r.emoji).join(" ") || m.reaction;
          const day = new Date(m.timestamp).toDateString();
          return (
            <view key={key} class={`chat-line ${m.is_me ? "mine" : ""}`}>
              <lynx-wrapper>{i === 0 || day !== new Date(messages[i - 1].timestamp).toDateString() ? <text class="mute small day">{ago(m.timestamp)}</text> : null}</lynx-wrapper>
              <view class="chat-bubble" bindtap={() => setSelected(selected === key ? "" : key)} {...{ tabindex: 0 }} accessibility-element accessibility-label={`${m.is_me ? t("Bạn") : nameOf(m.sender_uid)}: ${body}`} accessibility-trait="button" data-button="1">
                <lynx-wrapper>{m.reply ? (
                  <view class="reply">
                    <text class="mute small">{t(m.reply.deleted ? "Trả lời một ảnh đã xóa" : "Trả lời ảnh")}</text>
                    <lynx-wrapper>{m.reply.thumbnail && !m.reply.deleted ? <image class="reply-shot" mode="aspectFill" src={m.reply.thumbnail} accessibility-label={t("Ảnh được trả lời")} /> : null}</lynx-wrapper>
                  </view>
                ) : null}</lynx-wrapper>
                <lynx-wrapper>{text || !m.reply ? <text>{body}</text> : null}</lynx-wrapper>
              </view>
              <lynx-wrapper>{shown ? <text class="small reaction">{shown}</text> : null}</lynx-wrapper>
              <lynx-wrapper>{selected === key && id ? (
                <view class="chips chat-actions">
                  <text class="mute small">{ago(m.timestamp)}</text>
                  <lynx-wrapper>{m.is_me ? <Button label={t("Thu hồi")} onTap={() => recall(m.conversation_id, id)} /> : null}</lynx-wrapper>
                  <lynx-wrapper>{m.is_me ? null : reactions.map((emoji) => (
                    <Button key={emoji} label={emoji} onTap={() => act("/api/chat/react", { conversation: m.conversation_id, message: id, emoji })} />
                  ))}</lynx-wrapper>
                  <lynx-wrapper>{m.is_me ? null : <Button label={t("Bỏ cảm xúc")} onTap={() => act("/api/chat/unreact", { conversation: m.conversation_id, message: id })} />}</lynx-wrapper>
                </view>
              ) : null}</lynx-wrapper>
            </view>
          );
        })}</lynx-wrapper>
        <lynx-wrapper>{pending.filter((p) => p.to === target).map((p) => (
          <view key={`pending-${p.key}`} class="chat-line mine">
            <view class="chat-bubble"><text>{p.text || t("Khoảnh khắc")}</text></view>
            <text class="mute small">{t("Đang gửi…")}</text>
          </view>
        ))}</lynx-wrapper>
        <lynx-wrapper>{messages.length || pending.length ? null : <text class="mute empty">{t("Chưa có tin nhắn. Gửi câu đầu tiên đi.")}</text>}</lynx-wrapper>
        <view id="msg-end" />
        </view>
      </scroll-view>
      <lynx-wrapper>{moments ? (
        <scroll-view class="picker" scroll-orientation="horizontal">
          <view class="picker-row">
            <lynx-wrapper>{moments.map((m) => (
              <view key={m.moment_uid} class="pick" bindtap={() => send(m.moment_uid)} {...{ tabindex: 0 }} accessibility-element accessibility-label={t("Gửi {0}", m.caption || t("khoảnh khắc"))} accessibility-trait="button" data-button="1">
                <image class="shot-image" mode="aspectFill" src={m.thumbnail_url ?? m.image_url ?? ""} />
              </view>
            ))}</lynx-wrapper>
            <lynx-wrapper>{moments.length ? null : <text class="mute">{t("Chưa có khoảnh khắc nào.")}</text>}</lynx-wrapper>
          </view>
        </scroll-view>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{target.peer ? (
        <view class="composer">
          <lynx-wrapper>{props.wide ? null : <Button label={moments ? "✕" : "＋"} kind="round" onTap={pickMoment} />}</lynx-wrapper>
          <view class="grow">
            <Field key={round} label={t("Tin nhắn|field")} placeholder={t("Nhắn cho {0}", nameOf(target.peer))} id="composer" onInput={write} onConfirm={(value) => send(undefined, value)} />
          </view>
          <lynx-wrapper>{props.wide ? <Button label={t(moments ? "Đóng ảnh" : "Gửi kèm khoảnh khắc")} onTap={pickMoment} /> : null}</lynx-wrapper>
          <lynx-wrapper><Button label={t("Gửi")} kind="primary" onTap={() => send()} /></lynx-wrapper>
        </view>
      ) : null}</lynx-wrapper>
    </view>
  ) : null;

  if (!props.wide) return thread ?? <view class="stack"><lynx-wrapper><Head title={t("Tin nhắn")} /><lynx-wrapper></lynx-wrapper>{list}</lynx-wrapper></view>;
  return (
    <view class="stack">
      <lynx-wrapper><Head title={t("Tin nhắn")} /></lynx-wrapper>
      <view class="split">
        <lynx-wrapper>{list}</lynx-wrapper>
        <lynx-wrapper>{thread ?? <view class="thread"><text class="mute empty">{t("Chọn một người để nhắn.")}</text></view>}</lynx-wrapper>
      </view>
    </view>
  );
}
