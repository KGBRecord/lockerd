import { useEffect, useState } from "@lynx-js/react";
import { api } from "../api";
import { Button, Field, fullName, Head, type Person, type Run } from "../ui";
import { MomentDetail, momentId, picture, when, type Raw } from "./Moment";

const MODES = [["all", "Lịch sử"], ["latest", "Mới nhất"], ["mine", "Của tôi"], ["shared", "Từ bạn bè"], ["rollcall", "Rollcall"], ["filters", "Bộ lọc"]] as const;
type Mode = (typeof MODES)[number][0];
const query = (params: Record<string, string>) =>
  Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

// ponytail: rollcall and filter payloads are undocumented, so show whatever list they carry; type them once a real sample exists.
function listIn(data: unknown): Raw[] {
  if (Array.isArray(data)) return data.map((item) => (item && typeof item === "object" ? item : { name: String(item) }));
  if (!data || typeof data !== "object") return [];
  for (const value of Object.values(data)) {
    const found = listIn(value);
    if (found.length) return found;
  }
  return [];
}

export function Photos(props: { run: Run }) {
  const [mode, setMode] = useState<Mode>("all");
  const [moments, setMoments] = useState<Raw[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [me, setMe] = useState("");
  const [friends, setFriends] = useState<Person[]>([]);
  const [user, setUser] = useState("");
  const [username, setUsername] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [week, setWeek] = useState("");
  const [year, setYear] = useState("");
  const [open, setOpen] = useState<Raw | null>(null);

  const load = (path: string, more = false) => {
    "background only";
    if (!more) {
      setMoments([]);
      setNext(null);
    }
    props.run(async () => {
      const data = await api(path);
      const list: Raw[] = data.moments ?? listIn(data.data);
      setMoments((old) => (more ? [...old, ...list] : list));
      setNext(data.nextPageToken ?? null);
    });
  };
  const history = (uid: string, page = "") => {
    "background only";
    setUser(uid);
    load(`/api/moments?${query({ user: uid, page })}`, Boolean(page));
  };
  const switchTo = (to: Mode) => {
    "background only";
    setMode(to);
    setUser("");
    setMoments([]);
    setNext(null);
    if (to === "all") history("");
    if (to === "latest" || to === "mine" || to === "filters" || to === "rollcall") load(`/api/moments/${to}`);
  };
  useEffect(() => {
    history("");
    props.run(async () => {
      const [profile, list] = await Promise.all([api("/api/me"), api("/api/friends")]);
      setMe(profile.uid ?? "");
      setFriends(list.friends);
    });
  }, []);

  const shared = (params: Record<string, string>) => {
    "background only";
    setUser(params.user ?? "");
    load(`/api/moments/shared?${query(params)}`);
  };

  if (open)
    return (
      <MomentDetail
        run={props.run}
        moment={open}
        friends={friends}
        mine={mode === "mine" || (open.user_uid ?? open.user) === me}
        onClose={() => setOpen(null)}
        onDeleted={() => {
          "background only";
          setMoments((old) => old.filter((m) => momentId(m) !== momentId(open)));
          setOpen(null);
        }}
      />
    );

  const viewable = mode !== "filters" && mode !== "rollcall";
  return (
    <view class="stack">
      <Head title="Khoảnh khắc" />
      <scroll-view class="swipe" scroll-orientation="horizontal">
      <view class="chips seg">
        {MODES.map(([id, label]) => <Button key={id} label={label} kind={mode === id ? "on" : ""} onTap={() => switchTo(id)} />)}
      </view>
      </scroll-view>
      {mode === "all" || mode === "shared" ? (
        <scroll-view class="swipe" scroll-orientation="horizontal">
        <view class="chips">
          {mode === "all" ? <Button label="Mọi người" kind={user ? "small" : "on small"} onTap={() => history("")} /> : null}
          {friends.map((p) => (
            <Button key={p.uid} label={fullName(p)} kind={user === p.uid ? "on small" : "small"} onTap={() => (mode === "all" ? history(p.uid) : shared({ user: p.uid }))} />
          ))}
        </view>
        </scroll-view>
      ) : null}
      {mode === "shared" ? (
        <view class="card bar">
          <Field label="Hoặc theo username" placeholder="username" onInput={setUsername} />
          <Button label="Tìm" onTap={() => shared({ username: username.trim().replace(/^@/, "") })} />
        </view>
      ) : null}
      {mode === "mine" ? (
        <view class="card bar">
          <Field label="Từ ngày" placeholder="YYYY-MM-DD" onInput={setStart} />
          <Field label="Đến ngày" placeholder="YYYY-MM-DD" onInput={setEnd} />
          <Button label="Lọc" onTap={() => load(`/api/moments/mine?${query({ start: start.trim(), end: end.trim() })}`)} />
        </view>
      ) : null}
      {mode === "rollcall" ? (
        <view class="card bar">
          <Field label="Tuần (bỏ trống: tuần này)" placeholder="1-53" onInput={setWeek} />
          <Field label="Năm" placeholder="2026" onInput={setYear} />
          <Button label="Xem" onTap={() => load(`/api/moments/rollcall?${query({ week: week.trim(), year: year.trim() })}`)} />
        </view>
      ) : null}
      <view class="grid mosaic">
        {moments.map((m, i) => (
          <view key={momentId(m) || String(i)} class={`shot ${i % 7 === 0 ? "big" : ""}`}>
            {viewable || picture(m) ? (
              <view class="shot-open" bindtap={() => viewable && setOpen(m)} {...{ tabindex: 0 }} accessibility-element accessibility-label={`Xem ${m.caption || "khoảnh khắc"}`} accessibility-trait="button" data-button="1">
                <image class="shot-image" mode="aspectFill" src={picture(m)} />
                {m.video_url ? <text class="shot-badge">▶ Video</text> : null}
              </view>
            ) : null}
            <text class="mute small">{viewable ? m.caption || when(m) : m.name || m.title || m.caption || m.id || ""}</text>
          </view>
        ))}
      </view>
      {!moments.length ? <text class="mute">Chưa có gì ở đây.</text> : null}
      {next ? <Button label="Xem thêm" onTap={() => history(user, next)} /> : null}
    </view>
  );
}
