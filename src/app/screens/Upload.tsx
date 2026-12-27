import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, Fold, fullName, Head, type Person, type Run } from "../ui";

type Audience = "me" | "all" | "some";
type NoteType = { name: string; value: string };
const COLORS = [["", "Mặc định"], ["#FF5F6D,#FFC371", "Hoàng hôn"], ["#36D1DC,#5B86E5", "Biển"], ["#11998E,#38EF7D", "Lá"], ["#232526,#414345", "Đêm"]] as const;
const TEXT_COLORS = [["", "Mặc định"], ["#FFFFFF", "Trắng"], ["#000000", "Đen"], ["#F3D98B", "Vàng"]] as const;
const PRIORITIES = [["balanced", "Cân bằng"], ["audio", "Ưu tiên tiếng"], ["video", "Ưu tiên hình"]] as const;

function Choices(props: { options: readonly (readonly [string, string])[]; value: string; onPick: (v: string) => void }) {
  return (
    <view class="chips">
      {props.options.map(([id, label]) => (
        <Button key={id} label={label} kind={props.value === id ? "on" : ""} onTap={() => props.onPick(id)} />
      ))}
    </view>
  );
}

export function Upload(props: { run: Run }) {
  const [kind, setKind] = useState<"image" | "video">("image");
  const [caption, setCaption] = useState("");
  const [icon, setIcon] = useState("");
  const [colors, setColors] = useState("");
  const [textColor, setTextColor] = useState("");
  const [noteType, setNoteType] = useState("standard");
  const [noteTypes, setNoteTypes] = useState<NoteType[]>([]);
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("balanced");
  const [compress, setCompress] = useState("true");
  const [second, setSecond] = useState("1");
  const [audience, setAudience] = useState<Audience>("me");
  const [friends, setFriends] = useState<Person[]>([]);
  const [to, setTo] = useState<string[]>([]);
  const [preview, setPreview] = useState("");
  const [url, setUrl] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => { props.run(async () => setNoteTypes(await api("/api/moments/note-types"))); }, []);

  const choose = (next: string) => {
    "background only";
    setAudience(next as Audience);
    if (next === "some" && !friends.length) props.run(async () => setFriends((await api("/api/friends")).friends));
  };
  const send = async (path: string, fields: Record<string, string | string[]>, files: string[]) => {
    "background only";
    const result = await call("post", { path, fields, files });
    if (result.status >= 400) throw Object.assign(new Error(result.data.error), { status: result.status });
    return result.data;
  };
  const post = () => {
    "background only";
    props.run(async () => {
      await send("/api/moments", { caption, noteType, icon, colors, textColor, priority, autoCompress: compress, audience, to: audience === "some" ? to : [] }, kind === "video" ? ["video", "image"] : ["image"]);
      await call("resetPhoto", {});
      setCaption("");
      setIcon("");
      setRound(round + 1);
    }, "Đã đăng.");
  };
  const showOverlay = () => {
    "background only";
    props.run(async () => {
      const overlay = await api("/api/moments/overlay", { caption, noteType, icon, colors, textColor });
      setPreview(`${overlay.alt_text || "(trống)"} · ${overlay.overlay_id} · ${overlay.data.background.colors.join(" ") || "nền mờ"}`);
    });
  };
  const upload = (what: "image" | "video") => {
    "background only";
    props.run(async () => setUrl((await send(`/api/moments/upload-${what}`, what === "video" ? { priority, autoCompress: compress } : {}, [what])).url), "Đã tải lên.");
  };
  const optimize = () => {
    "background only";
    props.run(() => send("/api/moments/optimize", { priority }, ["video"]), "Đã nén, đang tải về máy.");
  };
  const thumbnail = () => {
    "background only";
    props.run(() => send("/api/moments/thumbnail", { at: second }, ["video"]), "Đã trích ảnh, đang tải về máy.");
  };

  const needle = search.trim().toLowerCase();
  const found = noteTypes.filter((t) => (needle ? `${t.name} ${t.value}`.toLowerCase().includes(needle) : false)).slice(0, 24);
  const common = noteTypes.slice(0, 11);

  return (
    <view class="stack">
      <Head title="Đăng ảnh" sub="Chọn ảnh hoặc video, viết vài chữ, chọn người xem." />
      <view class="studio">
      <view class="stage">
      <Choices options={[["image", "Ảnh"], ["video", "Video"]]} value={kind} onPick={(v) => setKind(v as "image" | "video")} />
      {kind === "video" ? <lk-video key={`v${round}`} class="frame" /> : null}
      {kind === "video" ? <text class="mute small">Ảnh bìa (không bắt buộc). Bỏ trống thì máy chủ tự trích từ video.</text> : null}
      <lk-photo key="photo" class="frame" />
      <Field key={`c${round}`} label="Lời nhắn" placeholder="Viết gì đó" onInput={setCaption} />
      </view>
      <view class="panel">
      <view class="card note">
        <text class="h2">{`Kiểu ghi chú: ${noteTypes.find((t) => t.value === noteType)?.name ?? noteType}`}</text>
        <view class="chips">
          {(needle ? found : common).map((t) => (
            <Button key={t.name} label={t.name} kind={noteType === t.value ? "on small" : "small"} onTap={() => setNoteType(t.value)} />
          ))}
        </view>
        <Field label="Tìm kiểu khác" placeholder="Ví dụ: COFFEE" onInput={setSearch} />
        <Fold label="Màu và biểu tượng">
        <Field key={`i${round}`} label="Biểu tượng (emoji)" placeholder="☕" onInput={setIcon} />
        <text class="mute">Màu nền</text>
        <Choices options={COLORS} value={colors} onPick={setColors} />
        <text class="mute">Màu chữ</text>
        <Choices options={TEXT_COLORS} value={textColor} onPick={setTextColor} />
        <Button label="Xem thử ghi chú" onTap={showOverlay} />
        {preview ? <text class="mute small">{preview}</text> : null}
        </Fold>
      </view>
      {kind === "video" ? (
        <view class="card squeeze">
          <text class="h2">Nén video</text>
          <Choices options={PRIORITIES} value={priority} onPick={setPriority} />
          <Choices options={[["true", "Tự nén nếu trên 6 MB"], ["false", "Không nén"]]} value={compress} onPick={setCompress} />
        </view>
      ) : null}
      <view class="card audience">
        <text class="h2">Ai được xem</text>
        <Choices options={[["me", "Chỉ mình tôi"], ["all", "Tất cả bạn bè"], ["some", "Chọn người"]]} value={audience} onPick={choose} />
        {audience === "some" ? (
          <view class="chips">
            {friends.map((p) => (
              <Button key={p.uid} label={`${to.includes(p.uid) ? "✓ " : ""}${fullName(p)}`} kind={to.includes(p.uid) ? "on" : ""} onTap={() => setTo(to.includes(p.uid) ? to.filter((id) => id !== p.uid) : [...to, p.uid])} />
            ))}
          </view>
        ) : null}
      </view>
      <Button label="Đăng" kind="primary" onTap={post} />
      <Fold label="Công cụ (không đăng)" kind="tools">
        <Button label="Chỉ tải ảnh lên" onTap={() => upload("image")} />
        {kind === "video" ? <Button label="Chỉ tải video lên" onTap={() => upload("video")} /> : null}
        {kind === "video" ? <Button label="Nén và tải về" onTap={optimize} /> : null}
        {kind === "video" ? <Field label="Trích ảnh tại giây" placeholder="1" onInput={setSecond} /> : null}
        {kind === "video" ? <Button label="Trích ảnh bìa và tải về" onTap={thumbnail} /> : null}
        {url ? <text class="mute small" text-selection>{url}</text> : null}
      </Fold>
      </view>
      </view>
    </view>
  );
}
