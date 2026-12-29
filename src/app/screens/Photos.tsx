import { useEffect, useRef, useState } from "@lynx-js/react";
import { api } from "../api";
import { t } from "../i18n";
import { defaults, isoDay } from "../dates";
import { ago, Button, Field, fullName, Head, type Person, type Run } from "../ui";
import { MomentDetail, momentId, picture, when, type Raw } from "./Moment";

const MODES = [["all", "Lịch sử"], ["latest", "Mới nhất"], ["shared", "Từ bạn bè"], ["rollcall", "Rollcall"], ["filters", "Bộ lọc"]] as const;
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
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [week, setWeek] = useState(() => defaults().week);
  const [year, setYear] = useState(() => defaults().year);
  const [open, setOpen] = useState<Raw | null>(null);
  const latest = useRef(0);
  const asked = useRef("");
  const seen = useRef("");

  const load = (path: string, more = false) => {
    "background only";
    if (!more) {
      asked.current = "";
      setMoments([]);
      setNext(null);
    }
    const request = ++latest.current;
    props.run(async () => {
      const data = await api(path).catch((e) => {
        asked.current = ""; // the button can ask again
        throw e;
      });
      if (request !== latest.current) return; // a slow reply for a tab already left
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
  // Scrolling to the button and tapping it may both ask; each page is read once.
  const more = () => {
    "background only";
    if (!next || asked.current === next) return;
    asked.current = next;
    history(user, next);
  };
  // The history feed has no date filter, so read back until the start date and filter here.
  // ponytail: stops after 2000 photos; move to a Firestore date query if anyone has more.
  const between = (uid: string, from: string, to: string) => {
    "background only";
    if (!from && !to) return history(uid);
    setMoments([]);
    setNext(null);
    const request = ++latest.current;
    props.run(async () => {
      const found: Raw[] = [];
      let page = "";
      for (let i = 0; i < 20; i++) {
        const data = await api(`/api/moments?${query({ user: uid, page, limit: "100" })}`);
        if (request !== latest.current) return;
        const days: string[] = data.moments.map((m: Raw) => isoDay(new Date(String(m.date))));
        found.push(...data.moments.filter((_: Raw, n: number) => (!from || days[n]! >= from) && (!to || days[n]! <= to)));
        page = data.nextPageToken ?? "";
        if (!page || (from && days[days.length - 1]! < from)) break;
      }
      setMoments(found);
    });
  };
  const switchTo = (to: Mode) => {
    "background only";
    latest.current++;
    setMode(to);
    setUser("");
    // The filter fields remount with their defaults, so typed values must not linger.
    const initial = defaults();
    setStart("");
    setEnd("");
    setWeek(initial.week);
    setYear(initial.year);
    setMoments([]);
    setNext(null);
    if (to === "all") history("");
    // Every friend is a chip, so open on the first one instead of an empty screen.
    if (to === "shared" && friends[0]) shared({ user: friends[0].uid });
    const params: Record<string, string> = to === "rollcall" ? { week: initial.week, year: initial.year } : {};
    if (to === "latest" || to === "filters" || to === "rollcall") load(`/api/moments/${to}?${query(params)}`);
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

  const viewable = mode !== "filters" && mode !== "rollcall";
  // Going back returns to the photo that was opened, not to the top of the list.
  useEffect(() => {
    "background only";
    if (open) seen.current = momentId(open);
    else if (seen.current) lynx.createSelectorQuery().select(`#shot-${seen.current}`).invoke({ method: "scrollIntoView", params: { scrollIntoViewOptions: { block: "center", inline: "nearest" } } }).exec();
  }, [open]);

  // The list stays mounted behind the detail view, so typed filters survive going back.
  return (
    <view class="photos">
      {open ? (
        <MomentDetail
          run={props.run}
          moment={open}
          friends={friends}
          mine={(open.user_uid ?? open.user) === me}
          onClose={() => setOpen(null)}
          onDeleted={() => {
            "background only";
            setMoments((old) => old.filter((m) => momentId(m) !== momentId(open)));
            setOpen(null);
          }}
        />
      ) : null}
    <view class={open ? "gone" : "stack"}>
      <Head title={t("Khoảnh khắc")} />
      <scroll-view class="swipe" scroll-orientation="horizontal">
      <view class="chips seg">
        {MODES.map(([id, label]) => <Button key={id} label={t(label)} kind={mode === id ? "on" : ""} onTap={() => switchTo(id)} />)}
      </view>
      </scroll-view>
      {mode === "all" || mode === "shared" ? (
        <scroll-view class="swipe" scroll-orientation="horizontal">
        <view class="chips">
          {mode === "all" ? <Button label={t("Mọi người")} kind={user ? "small" : "on small"} onTap={() => history("")} /> : null}
          {mode === "all" && me ? <Button label={t("Của tôi")} kind={user === me ? "on small" : "small"} onTap={() => (setStart(""), setEnd(""), history(me))} /> : null}
          {friends.map((p) => (
            <Button key={p.uid} label={fullName(p)} kind={user === p.uid ? "on small" : "small"} onTap={() => (mode === "all" ? history(p.uid) : shared({ user: p.uid }))} />
          ))}
        </view>
        </scroll-view>
      ) : null}
      {mode === "all" && me && user === me ? (
        <view class="card bar">
          <Field label={t("Từ ngày")} type="date" value={start} placeholder="YYYY-MM-DD" onInput={setStart} />
          <Field label={t("Đến ngày")} type="date" value={end} placeholder="YYYY-MM-DD" onInput={setEnd} />
          <Button label={t("Lọc")} onTap={() => between(me, start, end)} />
        </view>
      ) : null}
      {mode === "rollcall" ? (
        <view class="card bar">
          <Field label={t("Tuần (bỏ trống: tuần này)")} value={week} placeholder="1-53" onInput={setWeek} />
          <Field label={t("Năm")} value={year} placeholder="2026" onInput={setYear} />
          <Button label={t("Xem")} onTap={() => load(`/api/moments/rollcall?${query({ week: week.trim(), year: year.trim() })}`)} />
        </view>
      ) : null}
      <view class="grid mosaic">
        {moments.map((m, i) => (
          <view key={momentId(m) || String(i)} id={`shot-${momentId(m)}`} class={`shot ${!viewable && !picture(m) ? "bare" : i % 7 === 0 ? "big" : ""}`}>
            {viewable || picture(m) ? (
              <view class="shot-open" bindtap={() => viewable && setOpen(m)} {...{ tabindex: 0 }} accessibility-element accessibility-label={t("Xem {0}", m.caption || t("khoảnh khắc"))} accessibility-trait="button" data-button="1">
                <image class="shot-image" mode="aspectFill" src={picture(m)} />
                {m.video_url ? <text class="shot-badge">▶ Video</text> : null}
              </view>
            ) : null}
            <text class="mute small" text-maxline="2">{viewable ? [friends.find((p) => p.uid === (m.user_uid ?? m.user))?.first_name, m.caption, ago(m.created_at || when(m))].filter(Boolean).join(" · ") : m.name || m.title || m.caption || m.id || ""}</text>
          </view>
        ))}
      </view>
      {!moments.length ? <text class="mute">{t("Chưa có gì ở đây.")}</text> : null}
      {/* A new key per page, so a button still on screen reports appearing again. */}
      {next ? (
        <view key={next} binduiappear={more}>
          <Button label={t("Xem thêm")} onTap={more} />
        </view>
      ) : null}
    </view>
    </view>
  );
}
