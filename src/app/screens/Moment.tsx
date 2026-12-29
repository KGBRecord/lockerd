import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { day, t } from "../i18n";
import { Button, Field, fullName, type Person, type Run } from "../ui";

// Raw moments differ by source: history and feed use user_uid, getLatest returns canonical_uid and user.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Raw = Record<string, any>;
export const momentId = (m: Raw): string => m.moment_uid ?? m.canonical_uid ?? m.id ?? "";
export const picture = (m: Raw): string => m.image_url || m.thumbnail_url || "";

export function when(m: Raw) {
  const value = m.created_at || m.date?._seconds || m.date;
  if (!value || typeof value === "object") return "";
  const date = new Date(/^\d+$/.test(String(value)) ? Number(value) * 1000 : value);
  return Number.isNaN(date.getTime()) ? "" : `${day(date, true)} ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

const REACTIONS = ["❤️", "💛", "🔥", "😍", "😂", "😘"];

export function MomentDetail(props: { run: Run; moment: Raw; mine: boolean; friends: Person[]; onClose: () => void; onDeleted: () => void }) {
  const m = props.moment;
  const id = momentId(m);
  const owner: string = m.user_uid ?? m.user ?? "";
  const [views, setViews] = useState<Raw | null>(null);
  const [comment, setComment] = useState("");
  const [round, setRound] = useState(0);
  const name = (uid: string) => {
    const person = props.friends.find((p) => p.uid === uid);
    return person ? fullName(person) : uid;
  };

  // The page keeps the list's scroll offset; start the detail at its top.
  useEffect(() => {
    "background only";
    lynx.createSelectorQuery().select(".detail").invoke({ method: "scrollIntoView", params: { scrollIntoViewOptions: { block: "start", inline: "nearest" } } }).exec();
  }, []);

  const act = (path: string, body: Raw, done: string) => {
    "background only";
    props.run(() => api(`/api/moments/${path}`, { id, ...body }), done);
  };
  const save = () => {
    "background only";
    props.run(async () => {
      const result = await call("save", { url: m.video_url || picture(m) });
      if (result.status >= 400 || !result.status) throw Object.assign(new Error(result.data?.error ?? "Không tải được tệp"), { status: result.status });
    });
  };
  const loadViews = () => {
    "background only";
    props.run(async () => setViews(await api(`/api/moments/views?id=${encodeURIComponent(id)}`)));
  };
  const send = () => {
    "background only";
    if (!comment.trim()) return void props.run(async () => { throw new Error("Chưa viết bình luận"); });
    props.run(async () => {
      await api("/api/moments/comment", { id, to: owner, text: comment });
      setComment("");
      setRound(round + 1);
    }, "Đã gửi bình luận.");
  };
  const remove = async () => {
    "background only";
    if (!(await call("confirm", { text: t("Xóa khoảnh khắc này? Không thể hoàn tác."), ok: t("Xóa") }))) return;
    props.run(async () => {
      await api("/api/moments/delete", { id });
      props.onDeleted();
    }, "Đã xóa.");
  };

  return (
    <view class="stack detail">
      <Button label={t("‹ Quay lại")} kind="back" onTap={props.onClose} />
      <view class="detail-body">
      <view class="detail-media">
      {m.video_url ? <lk-player class="frame" src={m.video_url} poster={picture(m)} /> : <image class="shot-image frame" mode="aspectFill" src={picture(m)} accessibility-label={m.caption || t("Khoảnh khắc")} />}
      <Button label={t("Tải về")} onTap={save} />
      </view>
      <view class="detail-side">
      {m.caption ? <text class="h2">{m.caption}</text> : null}
      <text class="mute">{[props.mine ? t("Của bạn") : name(owner), when(m)].filter(Boolean).join(" · ")}</text>
      {props.mine ? (
        <view class="card">
          <Button label={t("Ai đã xem")} onTap={loadViews} />
          {views ? <text class="h2">{t("{0} lượt xem", views.count ?? views.moment_views?.length ?? 0)}</text> : null}
          {(views?.moment_views ?? []).map((v: Raw, i: number) => <text key={i} class="mute">{name(v.user ?? v.user_uid ?? v.uid ?? "")}</text>)}
          {(views?.reactions ?? []).map((r: Raw, i: number) => <text key={`r${i}`}>{`${r.emoji} ${name(r.sender)}`}</text>)}
          <Button label={t("Xóa khoảnh khắc")} onTap={remove} />
        </view>
      ) : (
        <view class="card">
          <view class="chips reactions">
            {REACTIONS.map((emoji) => <Button key={emoji} label={emoji} onTap={() => act("react", { reaction: emoji }, "Đã thả cảm xúc.")} />)}
          </view>
          <Field key={round} label={t("Trả lời riêng người đăng")} placeholder={t("Viết gì đó")} onInput={setComment} />
          <Button label={t("Gửi bình luận")} kind="primary" onTap={send} />
          <Button label={t("Đánh dấu đã xem")} onTap={() => act("viewed", {}, "Đã đánh dấu.")} />
        </view>
      )}
      </view>
      </view>
    </view>
  );
}
