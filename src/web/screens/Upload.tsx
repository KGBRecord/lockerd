/** @jsxImportSource @lynx-js/react */
import { Seg, Pick, Picker, Card } from "../ui";
import { useEffect, useLynxGlobalEventListener, useRef, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { t } from "../lang";
import { Button, Field, Fold, fullName, Head, type Person, type Run } from "../ui";

type Audience = "me" | "all" | "some" | "except";
type Group = { name: string; ids: string[] };
type NoteType = { name: string; value: string };
const COLORS = [["", "Mặc định"], ["#FF5F6D,#FFC371", "Hoàng hôn"], ["#36D1DC,#5B86E5", "Biển"], ["#11998E,#38EF7D", "Lá"], ["#232526,#414345", "Đêm"]] as const;
const TEXT_COLORS = [["", "Mặc định"], ["#FFFFFF", "Trắng"], ["#000000", "Đen"], ["#F3D98B", "Vàng"]] as const;
const PRIORITIES = [["balanced", "Cân bằng"], ["audio", "Ưu tiên tiếng"], ["video", "Ưu tiên hình"]] as const;

const NOTE_LABELS: Record<string, string> = {
  STANDARD: "Thường", REVIEW: "Đánh giá", MUSIC: "Nhạc", LOCATION: "Địa điểm", WEATHER: "Thời tiết", TIME: "Giờ",
  STREAK: "Chuỗi ngày", STAR_SIGN: "Cung hoàng đạo", POLL: "Bình chọn", LOCKET_COUNT: "Số Locket", COLORS: "Màu nền",
  HALLOWEEN_2026: "Halloween 2026", CHRISTMAS_EVE_2026: "Đêm Giáng Sinh", CHRISTMAS_DAY_2026: "Giáng Sinh",
  NEW_YEARS_EVE_2026: "Giao thừa", NEW_YEARS_DAY_2027: "Năm mới 2027", NEW_YEARS_DAY_2027_ALTERNATE: "Năm mới 2027 (kiểu 2)",
  AUTUMN_2026: "Mùa thu", COLOR_PALETTE: "Bảng màu", PARTY_TIME: "Tiệc tùng", GOOD_MORNING: "Chào buổi sáng",
  GOODNIGHT: "Chúc ngủ ngon", OOTD: "Đồ hôm nay", MISS_YOU: "Nhớ bạn",
};
// The rest are Vietnamese phrases spelled without diacritics; show them as words.
const noteLabel = (name: string) => (NOTE_LABELS[name] ? t(NOTE_LABELS[name]!) : name.toLowerCase().replace(/_/g, " "));
const AUDIENCES = [["me", "Chỉ mình tôi", "◐"], ["all", "Tất cả bạn bè", "◎"], ["some", "Chọn người", "＋"], ["except", "Trừ ra", "－"]] as const;

function Face(props: { label: string; on: boolean; glyph?: string; src?: string; onTap: () => void }) {
  return (
    <view class={`face ${props.on ? "on" : ""}`} bindtap={props.onTap} {...{ tabindex: 0 }} accessibility-element accessibility-label={props.on ? t("{0}, đang chọn", props.label) : props.label} accessibility-trait="button" data-button="1">
      <view class="face-ring">
        {props.glyph ? <text class="face-glyph">{props.glyph}</text> : <image class="face-image" mode="aspectFill" src={props.src ?? ""} />}
      </view>
      <text class="face-name">{props.label}</text>
    </view>
  );
}

function Choices(props: any) {
  return <Seg label={props.label} wrap={props.wrap} options={props.options.map(([id, label]: string[]) => [id, t(label!)])} value={props.value} onPick={props.onPick} />;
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
  const [audience, setAudience] = useState<Audience>("all");
  const [friends, setFriends] = useState<Person[]>([]);
  const [to, setTo] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupName, setGroupName] = useState("");
  const [preview, setPreview] = useState<{ text: string; color: string; colors: string[] } | null>(null);
  const busy = useRef(false);
  const [url, setUrl] = useState("");
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState({ image: false, video: false });
  useLynxGlobalEventListener("picked", (what: unknown, on: unknown) => setPicked((p) => ({ ...p, [what as string]: Boolean(on) })));

  useEffect(() => { props.run(async () => setNoteTypes(await api("/api/moments/note-types"))); }, []);
  useEffect(() => { call("load", { key: "groups" }).then((saved) => setGroups((saved as Group[] | null) ?? [])); }, []);

  const choose = (next: string) => {
    "background only";
    setAudience(next as Audience);
    // "some" picks who sees it, "except" who does not: the same ticks would mean the opposite.
    if (next !== audience) setTo([]);
    if ((next === "some" || next === "except") && !friends.length) props.run(async () => setFriends((await api("/api/friends")).friends));
  };
  const send = async (path: string, fields: Record<string, string | string[]>, files: string[]) => {
    "background only";
    const result = await call("post", { path, fields, files });
    if (result.status >= 400) throw Object.assign(new Error(result.data.error), { status: result.status });
    return result.data;
  };
  const post = () => {
    "background only";
    if (busy.current) return; // a second tap would post twice
    const picking = audience === "some" || audience === "except";
    const recipients = audience === "some" ? to : audience === "except" ? friends.filter((p) => !to.includes(p.uid)).map((p) => p.uid) : [];
    busy.current = true;
    props.run(async () => {
      await send("/api/moments", { caption, noteType, icon, colors, textColor, priority, autoCompress: compress, audience: picking ? "some" : audience, to: recipients }, kind === "video" ? ["video", "image"] : ["image"]);
      await call("resetPhoto", {});
      setPicked({ image: false, video: false });
      setCaption("");
      setIcon("");
      setRound(round + 1);
      setPreview(null);
    }, "Đã đăng.").finally(() => void (busy.current = false));
  };
  const keep = (next: Group[]) => {
    "background only";
    setGroups(next);
    call("store", { key: "groups", value: next });
  };
  const chosen = groups.find((g) => g.name === groupName.trim());
  const saveGroup = () => {
    "background only";
    const name = groupName.trim();
    if (name && to.length) keep([...groups.filter((g) => g.name !== name), { name, ids: to }]);
  };
  const dropGroup = () => {
    "background only";
    call("confirm", { text: t("Xóa nhóm {0}?", groupName), ok: t("Xóa nhóm") }).then((yes) => yes && (keep(groups.filter((g) => g.name !== groupName.trim())), setGroupName("")));
  };
  const showOverlay = () => {
    "background only";
    props.run(async () => {
      const overlay = await api("/api/moments/overlay", { caption, noteType, icon, colors, textColor });
      setPreview({ text: overlay.alt_text || t("(trống)"), color: overlay.data.text_color, colors: overlay.data.background.colors });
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

  // A preview of older choices would mislead.
  useEffect(() => setPreview(null), [caption, noteType, icon, colors, textColor]);
  const switchKind = (next: string) => {
    "background only";
    setKind(next as "image" | "video");
    setSecond("1"); // the field remounts empty
  };

  const needle = search.trim().toLowerCase();
  const found = noteTypes.filter((t) => (needle ? `${t.name} ${t.value} ${noteLabel(t.name)}`.toLowerCase().includes(needle) : false)).slice(0, 24);
  const common = noteTypes.slice(0, 11);

  return (
    <view class="stack upload">
      <lynx-wrapper><Head title={t("Gửi một khoảnh khắc")} sub={t("Chọn ảnh hoặc video, viết vài chữ, chọn người xem.")} /></lynx-wrapper>
      <view class="studio">
      <view class="stage">
      <lynx-wrapper><Choices label="Media" options={[["image", "Ảnh"], ["video", "Video"]]} value={kind} onPick={switchKind} /></lynx-wrapper>
      <lynx-wrapper>{kind === "video" ? <Picker tag="lk-video" key={`v${round}`} class="frame" /> : null}</lynx-wrapper>
      <lynx-wrapper>{kind === "video" ? <text class="mute small">{t("Ảnh bìa (không bắt buộc). Bỏ trống thì máy chủ tự trích từ video.")}</text> : null}</lynx-wrapper>
      <view class="lens">
        <lynx-wrapper><Picker tag="lk-photo" key="photo" class="frame" /></lynx-wrapper>
        <view class="caption">
          <Field key={`c${round}`} label={t("Lời nhắn")} placeholder={t("Viết lời nhắn lên ảnh")} onInput={setCaption} />
        </view>
      </view>
      </view>
      <view class="panel">
      <lynx-wrapper><Card className="note">
        <text class="h2">{t("Kiểu ghi chú")}</text>
        <Seg wrap label={t("Kiểu ghi chú")} options={common.map((n) => [n.value, noteLabel(n.name)])} value={noteType} onPick={setNoteType} />
        <Field label={t("Tìm kiểu khác")} placeholder={t("Ví dụ: cà phê, COFFEE")} onInput={setSearch} />
        {needle ? (
          <view class="chips found">
            {found.map((t) => (
              <Button key={t.name} label={noteLabel(t.name)} kind={noteType === t.value ? "on small" : "small"} onTap={() => setNoteType(t.value)} />
            ))}
          </view>
        ) : null}
        {needle && !found.length ? <text class="mute small">{t("Không có kiểu nào khớp.")}</text> : null}
      </Card></lynx-wrapper>
      <lynx-wrapper>{kind === "video" ? (
        <Card className="squeeze">
          <text class="h2">{t("Nén video")}</text>
          <Choices wrap label={t("Nén video")} options={PRIORITIES} value={priority} onPick={setPriority} />
          <Choices wrap label={t("Nén video")} options={[["true", "Tự nén nếu trên 6 MB"], ["false", "Không nén"]]} value={compress} onPick={setCompress} />
        </Card>
      ) : null}</lynx-wrapper>
      <lynx-wrapper><Card className="audience">
        <text class="h2">{t("Ai được xem")}</text>
        <Seg wrap label={t("Ai được xem")} options={AUDIENCES.map(([id, label, glyph]) => [id, `${glyph} ${t(label)}`])} value={audience} onPick={choose} />
        {audience === "except" ? <text class="mute small">{t("Chọn những người KHÔNG được xem.")}</text> : null}
        {(audience === "some" || audience === "except") && groups.length ? (
          <view class="chips">
            {groups.map((g) => (
              <Button key={g.name} label={g.name} kind={groupName === g.name ? "on small" : "small"} onTap={() => (setGroupName(g.name), setTo(g.ids.filter((id) => friends.some((p) => p.uid === id))))} />
            ))}
          </view>
        ) : null}
        {audience === "some" || audience === "except" ? (
          <view class="faces">
            {friends.map((p) => (
              <Pick key={p.uid} label={fullName(p)} src={p.profile_picture_url} on={to.includes(p.uid)} onTap={() => setTo(to.includes(p.uid) ? to.filter((id) => id !== p.uid) : [...to, p.uid])} />
            ))}
          </view>
        ) : null}
        {(audience === "some" || audience === "except") && to.length ? (
          <view class="bar keep">
            <lynx-wrapper><Field label={t("Lưu lựa chọn thành nhóm")} placeholder={t("Tên nhóm, ví dụ: Nhà mình")} onInput={setGroupName} /></lynx-wrapper>
            <lynx-wrapper><Button label={t(chosen ? "Cập nhật" : "Lưu nhóm")} kind="small" onTap={saveGroup} /></lynx-wrapper>
            <lynx-wrapper>{chosen ? <Button label={t("Xóa nhóm")} kind="small" onTap={dropGroup} /> : null}</lynx-wrapper>
          </view>
        ) : null}
      </Card></lynx-wrapper>
      <lynx-wrapper><Button label={t("Gửi đi")} kind={picked[kind] ? "primary" : "primary off"} onTap={post} /></lynx-wrapper>
      <lynx-wrapper><Fold label={t("Màu, biểu tượng và công cụ")} kind="tools">
        <Field key={`i${round}`} label={t("Biểu tượng (emoji)")} placeholder="☕" onInput={setIcon} />
        <text class="mute">{t("Màu nền")}</text>
        <Choices wrap label={t("Màu nền")} options={COLORS} value={colors} onPick={setColors} />
        <text class="mute">{t("Màu chữ")}</text>
        <Choices wrap label={t("Màu chữ")} options={TEXT_COLORS} value={textColor} onPick={setTextColor} />
        <Button label={t("Xem thử ghi chú")} onTap={showOverlay} />
        {preview ? (
          <view class="overlay-preview" style={preview.colors.length > 1 ? { backgroundImage: `linear-gradient(135deg, ${preview.colors.join(", ")})` } : { backgroundColor: preview.colors[0] ?? "#4a5170" }}>
            <text style={{ color: preview.color }}>{preview.text}</text>
          </view>
        ) : null}
        <Button label={t("Chỉ tải ảnh lên")} onTap={() => upload("image")} />
        {kind === "video" ? <Button label={t("Chỉ tải video lên")} onTap={() => upload("video")} /> : null}
        {kind === "video" ? <Button label={t("Nén và tải về")} onTap={optimize} /> : null}
        {kind === "video" ? <Field label={t("Trích ảnh tại giây")} placeholder="1" onInput={setSecond} /> : null}
        {kind === "video" ? <Button label={t("Trích ảnh bìa và tải về")} onTap={thumbnail} /> : null}
        {url ? <text class="mute small" text-selection>{url}</text> : null}
      </Fold></lynx-wrapper>
      </view>
      </view>
    </view>
  );
}
