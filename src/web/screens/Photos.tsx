/** @jsxImportSource @lynx-js/react */
import { Tile, Card } from "../ui";
import { useEffect, useRef, useState } from "@lynx-js/react";
import { api } from "../api";
import { t } from "../lang";
import { isoDay } from "../dates";
import { ago, Button, Dropdown, Field, fullName, Head, type Person, type Run } from "../ui";
import { MomentDetail, momentId, picture, when, type Raw } from "./Moment";

const query = (params: Record<string, string>) =>
  Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

export function Photos(props: { run: Run }) {
  const [moments, setMoments] = useState<Raw[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [me, setMe] = useState("");
  const [friends, setFriends] = useState<Person[]>([]);
  const [user, setUser] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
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
      const list: Raw[] = data.moments;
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
  useEffect(() => {
    history("");
    props.run(async () => {
      const [profile, list] = await Promise.all([api("/api/me"), api("/api/friends")]);
      setMe(profile.uid ?? "");
      setFriends(list.friends);
    });
  }, []);

  // Going back returns to the photo that was opened, not to the top of the list.
  useEffect(() => {
    "background only";
    if (open) seen.current = momentId(open);
    else if (seen.current) lynx.createSelectorQuery().select(`#shot-${seen.current}`).invoke({ method: "scrollIntoView", params: { scrollIntoViewOptions: { block: "center", inline: "nearest" } } }).exec();
  }, [open]);

  // The list stays mounted behind the detail view, so typed filters survive going back.
  return (
    <view class="photos">
      <lynx-wrapper>{open ? (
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
      ) : null}</lynx-wrapper>
    <view class={open ? "gone" : "stack"}>
      <lynx-wrapper><Head title={t("Khoảnh khắc")} /></lynx-wrapper>
      <lynx-wrapper><Dropdown label={t("Xem ảnh của")} options={[["", t("Mọi người")], ...(me ? [[me, t("Của tôi")]] : []), ...friends.map((p) => [p.uid, fullName(p)])]} value={user} onPick={(uid) => (setStart(""), setEnd(""), history(uid))} /></lynx-wrapper>
      <lynx-wrapper>{me && user === me ? (
        <Card className="bar">
          <Field label={t("Từ ngày")} type="date" value={start} placeholder="YYYY-MM-DD" onInput={setStart} />
          <Field label={t("Đến ngày")} type="date" value={end} placeholder="YYYY-MM-DD" onInput={setEnd} />
          <Button label={t("Lọc")} onTap={() => between(me, start, end)} />
        </Card>
      ) : null}</lynx-wrapper>
      <view class="grid mosaic">
        {moments.map((m, i) => (
          <view key={momentId(m) || String(i)} id={`shot-${momentId(m)}`} class={`shot ${i % 7 === 0 ? "big" : ""}`}>
              <view class="shot-open">
                <Tile src={picture(m)} label={t("Xem {0}", m.caption || t("khoảnh khắc"))} note={[friends.find((p) => p.uid === (m.user_uid ?? m.user))?.first_name, m.caption, ago(m.created_at || when(m))].filter(Boolean).join(" · ")} badge={m.video_url ? "▶ Video" : undefined} onTap={() => setOpen(m)} />
              </view>
            <text class="mute small" text-maxline="2">{[friends.find((p) => p.uid === (m.user_uid ?? m.user))?.first_name, m.caption, ago(m.created_at || when(m))].filter(Boolean).join(" · ")}</text>
          </view>
        ))}
      </view>
      <lynx-wrapper>{!moments.length ? <text class="mute">{t("Chưa có gì ở đây.")}</text> : null}</lynx-wrapper>
      {/* A new key per page, so a button still on screen reports appearing again. */}
      <lynx-wrapper>{next ? (
        <view key={next} binduiappear={more}>
          <Button label={t("Xem thêm")} onTap={more} />
        </view>
      ) : null}</lynx-wrapper>
    </view>
    </view>
  );
}
