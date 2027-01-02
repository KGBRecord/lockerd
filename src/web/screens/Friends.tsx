/** @jsxImportSource @lynx-js/react */
import { Card, Swipe, More } from "../ui";
import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { day, t } from "../lang";
import { diffFriends, type Known, type Lost } from "../lost";
import { Button, Field, Fold, fullName, Head, Row, type Friends, type Person, type Run } from "../ui";

// Group payloads are undocumented: take what looks familiar, spell out the rest.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const listIn = (data: Loose, ...keys: string[]): Loose[] | null =>
  Array.isArray(data) ? data : (keys.map((k) => data?.[k]).find(Array.isArray) ?? null);
// Any JSON as indented "key: value" lines; empty containers give "".
const readable = (value: Loose, indent = ""): string =>
  value && typeof value === "object"
    ? Object.entries(value)
        .map(([key, v]) => {
          const label = Array.isArray(value) ? "•" : `${key}:`;
          return v && typeof v === "object" ? `${indent}${label}\n${readable(v, `${indent}  `)}` : `${indent}${label} ${v}`;
        })
        .join("\n")
    : `${indent}${value ?? ""}`;

// Stored as d/m/yyyy since before there were two languages; shown in the current one.
const since = (at: string) => {
  const [d, m, y] = at.split("/").map(Number);
  return d && m && y ? day(new Date(y, m - 1, d), true) : at;
};

export function FriendList(props: { run: Run; onChat: (uid: string) => void }) {
  const [data, setData] = useState<Friends>({ friends: [], incoming: [], outgoing: [] });
  const [username, setUsername] = useState("");
  const [round, setRound] = useState(0);
  const [found, setFound] = useState<Person | null>(null);
  const [profile, setProfile] = useState<Person | null>(null);
  const [groups, setGroups] = useState<Loose>(null);
  // ponytail: locket-sdk cannot list blocked users, so only this visit's blocks are listed; search by username to unblock later.
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [invited, setInvited] = useState<string[]>([]);
  const [lost, setLost] = useState<Lost[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const hide = (p: Person) => {
    "background only";
    const was = hidden.includes(p.uid);
    props.run(async () => {
      await api("/api/friends/hidden", { uid: p.uid });
      setHidden(await api("/api/friends/hidden"));
    }, was ? "Đã bỏ ẩn." : "Đã ẩn.");
  };
  // Compare with what this browser saw last time; people you removed yourself are taken out first.
  const track = async (friends: Person[], removed = "") => {
    "background only";
    const key = `friends:${(await api("/api/me")).uid}`;
    const saved = (await call("load", { key })) as { known: Known[]; lost: Lost[] } | null;
    const before = (saved?.known ?? []).filter((p) => p.uid !== removed);
    const next = diffFriends(before, saved?.lost ?? [], friends.map((p) => ({ uid: p.uid, name: p.first_name || p.username ? fullName(p) : "" })), new Date().toLocaleDateString("vi-VN"));
    await call("store", { key, value: next });
    setLost(next.lost);
  };
  const load = async (removed = "") => {
    "background only";
    const next: Friends = await api("/api/friends");
    setData(next);
    await track(next.friends, removed);
  };
  useEffect(() => {
    props.run(() => load());
    api("/api/friends/hidden").then(setHidden, () => {});
  }, []);
  const change = (action: string, value: string, done = "") => {
    "background only";
    props.run(async () => {
      await api("/api/friends", { action, value });
      await load(action === "remove" ? value : "");
    }, done);
  };
  const invite = (p: Person) => {
    "background only";
    props.run(async () => {
      await api("/api/friends", { action: "request", value: p.uid });
      setInvited((list) => [...list, p.uid]);
      await load();
    }, "Đã gửi lời mời.");
  };
  const name = () => {
    "background only";
    return username.trim().replace(/^@/, "");
  };
  const get = (path: string, set: (value: Loose) => void) => {
    "background only";
    props.run(async () => set(await api(path)));
  };
  const needName = () => {
    "background only";
    props.run(async () => {}, "Nhập username trước.");
  };
  const search = () => {
    "background only";
    if (!name()) return needName();
    setFound(null);
    setProfile(null);
    get(`/api/friends/lookup?username=${encodeURIComponent(name())}`, setFound);
  };
  const view = (query: string) => {
    "background only";
    setProfile(null);
    get(`/api/user?${query}`, setProfile);
  };
  const add = () => {
    "background only";
    if (!name()) return needName();
    change("add", name(), "Đã gửi lời mời.");
    setUsername("");
    setRound(round + 1);
  };
  const remove = async (p: Person) => {
    "background only";
    if (await call("confirm", { text: t("Xóa {0} khỏi danh sách bạn?", fullName(p)), ok: t("Xóa bạn") })) change("remove", p.uid, "Đã xóa bạn.");
  };
  const block = async (p: Person) => {
    "background only";
    if (!(await call("confirm", { text: t("Chặn {0}?", fullName(p)), ok: t("Chặn") }))) return;
    props.run(async () => {
      await api("/api/friends", { action: "block", value: p.uid });
      setBlocked((list) => [...list.filter((b) => b.uid !== p.uid), p]);
      await load(p.uid);
    }, "Đã chặn.");
  };
  const acceptAll = async () => {
    "background only";
    const all = data.incoming;
    if (!(await call("confirm", { text: t("Đồng ý cả {0} lời mời?", all.length), ok: t("Đồng ý tất cả") }))) return;
    props.run(async () => {
      for (const p of all) await api("/api/friends", { action: "accept", value: p.uid });
      await load();
    }, "Đã kết bạn.");
  };
  const unblock = (p: Person) => {
    "background only";
    props.run(async () => {
      await api("/api/friends", { action: "unblock", value: p.uid });
      setBlocked((list) => list.filter((b) => b.uid !== p.uid));
      await load();
    }, "Đã bỏ chặn.");
  };
  const person = (p: Person, action?: string, onAction?: () => void) => (
    <Row key={p.uid} person={p} action={action} onAction={onAction} more={[[t("Xem"), () => view(`uid=${encodeURIComponent(p.uid)}`)], [t("Chặn"), () => block(p)]]} />
  );
  const groupList = listIn(groups, "groups");
  const known = [...data.friends, ...data.incoming, ...data.outgoing];
  const member = (m: Loose) => {
    const uid: string = typeof m === "string" ? m : (m?.uid ?? m?.user_uid ?? "");
    const p = known.find((k) => k.uid === uid) ?? (m?.first_name || m?.username ? (m as Person) : null);
    return p ? fullName(p) : t("Người lạ ({0}…)", uid.slice(0, 6));
  };
  const isBlocked = blocked.some((b) => b.uid === found?.uid);
  return (
    <view class="stack">
      <lynx-wrapper><Head title={t("Bạn bè")} sub={t("{0} người trong danh sách", data.friends.length)} /></lynx-wrapper>
      <view class="people">
      <view class="people-side">
      <text class="h2">{t("Thêm bạn")}</text>
      <lynx-wrapper><Field key={round} label={t("Tên người dùng")} placeholder="username" onInput={setUsername} /></lynx-wrapper>
      <view class="chips">
        <lynx-wrapper><Button label={t("Tìm")} kind="primary" onTap={search} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Xem hồ sơ")} onTap={() => { if (name()) view(`username=${encodeURIComponent(name())}`); else needName(); }} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Kết bạn ngay")} onTap={add} /></lynx-wrapper>
      </view>
      <lynx-wrapper>{found ? (
        <Card>
          <Row person={found} action={isBlocked || invited.includes(found.uid) ? undefined : t("Kết bạn")} onAction={() => invite(found)} />
          <view class="chips">
            <lynx-wrapper>{isBlocked ? null : <Button label={t("Chặn")} onTap={() => block(found)} />}</lynx-wrapper>
            <lynx-wrapper><Button label={t("Bỏ chặn")} onTap={() => unblock(found)} /></lynx-wrapper>
          </view>
        </Card>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{profile ? (
        <Card>
          <Row person={profile} action={t("Đóng")} onAction={() => setProfile(null)} />
          <text class="mute">{[profile.username && `@${profile.username}`, profile.uid].filter(Boolean).join(" · ")}</text>
        </Card>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{data.incoming.length ? <view class="req-head"><text class="h2">{`${t("Lời mời")} (${data.incoming.length})`}</text><lynx-wrapper>{data.incoming.length > 1 ? <Button label={t("Đồng ý tất cả")} kind="small" onTap={acceptAll} /> : null}</lynx-wrapper></view> : null}</lynx-wrapper>
      <lynx-wrapper>{data.incoming.map((p) => person(p, t("Đồng ý"), () => change("accept", p.uid, "Đã kết bạn.")))}</lynx-wrapper>
      <lynx-wrapper>{data.outgoing.length ? <text class="h2">{t("Đã gửi")}</text> : null}</lynx-wrapper>
      <lynx-wrapper>{data.outgoing.map((p) => <Row key={p.uid} person={p} />)}</lynx-wrapper>
      <lynx-wrapper><Fold label={t("Nhóm, người đã vắng và đã chặn")} kind="more">
      <view class="chips">
        <Button label={t("Xem nhóm")} onTap={() => get("/api/friends/groups", setGroups)} />
      </view>
      {groups ? <text class="h2">{t("Nhóm")}</text> : null}
      {groupList?.map((g, i) => {
        const members = listIn(g, "members", "member_uids", "users", "friends");
        return (
          <Card key={g?.uid ?? g?.id ?? String(i)}>
            <text class="h2">{g?.name ?? g?.title ?? t("Nhóm {0}", i + 1)}</text>
            <text class="mute">{members ? t("{0} thành viên: {1}", members.length, members.map(member).join(", ")) : readable(g)}</text>
          </Card>
        );
      })}
      {groups && !groupList?.length ? <text class="raw">{(groupList ? "" : readable(groups)) || t("Chưa có nhóm.")}</text> : null}
      {lost.length ? <text class="h2">{t("Không còn trong danh sách")}</text> : null}
      {lost.map((p) => <text key={p.uid} class="mute">{t("{0} · thấy vắng ngày {1}", p.name || t("Người lạ"), since(p.at))}</text>)}
      {blocked.length ? <text class="h2">{t("Vừa chặn")}</text> : null}
      {blocked.map((p) => <Row key={p.uid} person={p} action={t("Bỏ chặn")} onAction={() => unblock(p)} />)}
      </Fold></lynx-wrapper>
      </view>
      <view class="people-main">
        <text class="h2">{t("Danh sách ({0})", data.friends.length)}</text>
        <view class="cards">
          {data.friends.map((p) => (
            <Swipe key={p.uid} phoneOnly label={fullName(p)} actions={[{ id: "remove", label: t("Xóa|bạn"), icon: "✕", onSelect: () => remove(p) }, { id: "hide", label: t(hidden.includes(p.uid) ? "Hiện" : "Ẩn"), icon: "◐", onSelect: () => hide(p) }, { id: "view", label: t("Xem"), icon: "◎", onSelect: () => view(`uid=${encodeURIComponent(p.uid)}`) }, { id: "block", label: t("Chặn"), icon: "⊘", onSelect: () => block(p) }]}><Card className="friend"><view class="pc">
              <image class="avatar" mode="aspectFill" src={p.profile_picture_url ?? ""} />
              <view class="grow pc-name">
                <text class="h2">{fullName(p)}</text>
                <lynx-wrapper>{p.username ? <text class="mute small">{`@${p.username}`}</text> : null}</lynx-wrapper>
                <lynx-wrapper>{hidden.includes(p.uid) ? <text class="mute small">{t("Đang ẩn")}</text> : null}</lynx-wrapper>
              </view>
              <lynx-wrapper><Button label={t("Nhắn")} kind="small" onTap={() => props.onChat(p.uid)} /></lynx-wrapper>
              <view class="three">
                <lynx-wrapper><Button label={t("Xem")} kind="small" onTap={() => view(`uid=${encodeURIComponent(p.uid)}`)} /></lynx-wrapper>
                <lynx-wrapper><Button label={t(hidden.includes(p.uid) ? "Hiện" : "Ẩn")} kind={hidden.includes(p.uid) ? "on small" : "small"} onTap={() => hide(p)} /></lynx-wrapper>
                <lynx-wrapper><Button label={t("Xóa|bạn")} kind="small" onTap={() => remove(p)} /></lynx-wrapper>
                <lynx-wrapper><Button label={t("Chặn")} kind="small" onTap={() => block(p)} /></lynx-wrapper>
              </view>
              <lynx-wrapper><More label={`${t("Tuỳ chọn")}: ${fullName(p)}`} items={[[t("Xem hồ sơ"), () => view(`uid=${encodeURIComponent(p.uid)}`)], [t(hidden.includes(p.uid) ? "Bỏ ẩn" : "Ẩn bạn"), () => hide(p)], [t("Xóa bạn"), () => remove(p)], [t("Chặn"), () => block(p)]]} /></lynx-wrapper>
            </view></Card></Swipe>
          ))}
        </view>
      </view>
      </view>
    </view>
  );
}
