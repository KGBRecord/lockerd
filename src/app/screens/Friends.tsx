import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, Fold, fullName, Head, Row, type Friends, type Person, type Run } from "../ui";

// Group and suggestion payloads are undocumented: take what looks familiar, spell out the rest.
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

export function FriendList(props: { run: Run; onChat: (uid: string) => void }) {
  const [data, setData] = useState<Friends>({ friends: [], incoming: [], outgoing: [] });
  const [username, setUsername] = useState("");
  const [round, setRound] = useState(0);
  const [found, setFound] = useState<Person | null>(null);
  const [profile, setProfile] = useState<Person | null>(null);
  const [groups, setGroups] = useState<Loose>(null);
  const [suggested, setSuggested] = useState<Loose>(null);
  // ponytail: locket.js cannot list blocked users, so only this visit's blocks are listed; search by username to unblock later.
  const [blocked, setBlocked] = useState<Person[]>([]);
  const [invited, setInvited] = useState<string[]>([]);
  const load = async () => {
    "background only";
    setData(await api("/api/friends"));
  };
  useEffect(() => { props.run(load); }, []);
  const change = (action: string, value: string, done = "") => {
    "background only";
    props.run(async () => {
      await api("/api/friends", { action, value });
      await load();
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
    if (await call("confirm", { text: `Xóa ${fullName(p)} khỏi danh sách bạn?`, ok: "Xóa bạn" })) change("remove", p.uid, "Đã xóa bạn.");
  };
  const block = async (p: Person) => {
    "background only";
    if (!(await call("confirm", { text: `Chặn ${fullName(p)}?`, ok: "Chặn" }))) return;
    props.run(async () => {
      await api("/api/friends", { action: "block", value: p.uid });
      setBlocked((list) => [...list.filter((b) => b.uid !== p.uid), p]);
      await load();
    }, "Đã chặn.");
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
    <Row key={p.uid} person={p} action={action} onAction={onAction}>
      <Button label="Xem" kind="small" onTap={() => view(`uid=${encodeURIComponent(p.uid)}`)} />
      <Button label="Chặn" kind="small" onTap={() => block(p)} />
    </Row>
  );
  const groupList = listIn(groups, "groups");
  const suggestions = listIn(suggested, "suggestions", "users", "friends")?.map((s) => (s?.user ?? s) as Person).filter((p) => p?.uid);
  const known = [...data.friends, ...data.incoming, ...data.outgoing, ...(suggestions ?? [])];
  const member = (m: Loose) => {
    const uid: string = typeof m === "string" ? m : (m?.uid ?? m?.user_uid ?? "");
    const p = known.find((k) => k.uid === uid) ?? (m?.first_name || m?.username ? (m as Person) : null);
    return p ? fullName(p) : `Người lạ (${uid.slice(0, 6)}…)`;
  };
  const fresh = suggestions?.filter((p) => !invited.includes(p.uid) && !blocked.some((b) => b.uid === p.uid));
  const isBlocked = blocked.some((b) => b.uid === found?.uid);
  return (
    <view class="stack">
      <Head title="Bạn bè" sub={`${data.friends.length} người trong danh sách`} />
      <view class="people">
      <view class="people-side">
      <text class="h2">Thêm bạn</text>
      <Field key={round} label="Tên người dùng" placeholder="username" onInput={setUsername} />
      <view class="chips">
        <Button label="Tìm" kind="primary" onTap={search} />
        <Button label="Xem hồ sơ" onTap={() => { if (name()) view(`username=${encodeURIComponent(name())}`); else needName(); }} />
        <Button label="Kết bạn ngay" onTap={add} />
      </view>
      {found ? (
        <view class="card">
          <Row person={found} action={isBlocked || invited.includes(found.uid) ? undefined : "Kết bạn"} onAction={() => invite(found)} />
          <view class="chips">
            {isBlocked ? null : <Button label="Chặn" onTap={() => block(found)} />}
            <Button label="Bỏ chặn" onTap={() => unblock(found)} />
          </view>
        </view>
      ) : null}
      {profile ? (
        <view class="card">
          <Row person={profile} action="Đóng" onAction={() => setProfile(null)} />
          <text class="mute">{[profile.username && `@${profile.username}`, profile.uid].filter(Boolean).join(" · ")}</text>
        </view>
      ) : null}
      {data.incoming.length ? <text class="h2">Lời mời</text> : null}
      {data.incoming.map((p) => person(p, "Đồng ý", () => change("accept", p.uid, "Đã kết bạn.")))}
      {data.outgoing.length ? <text class="h2">Đã gửi</text> : null}
      {data.outgoing.map((p) => <Row key={p.uid} person={p} />)}
      <Fold label="Gợi ý, nhóm và người đã chặn" kind="more">
      <view class="chips">
        <Button label="Gợi ý kết bạn" onTap={() => get("/api/friends/suggestions", setSuggested)} />
        <Button label="Xem nhóm" onTap={() => get("/api/friends/groups", setGroups)} />
      </view>
      {suggested ? <text class="h2">Gợi ý</text> : null}
      {fresh?.map((p) => <Row key={p.uid} person={p} action="Kết bạn" onAction={() => invite(p)} />)}
      {suggested && !fresh?.length ? <text class="raw">{(suggestions?.length ? "" : readable(suggested.suggestions ?? suggested)) || "Chưa có gợi ý."}</text> : null}
      {groups ? <text class="h2">Nhóm</text> : null}
      {groupList?.map((g, i) => {
        const members = listIn(g, "members", "member_uids", "users", "friends");
        return (
          <view key={g?.uid ?? g?.id ?? String(i)} class="card">
            <text class="h2">{g?.name ?? g?.title ?? `Nhóm ${i + 1}`}</text>
            <text class="mute">{members ? `${members.length} thành viên: ${members.map(member).join(", ")}` : readable(g)}</text>
          </view>
        );
      })}
      {groups && !groupList?.length ? <text class="raw">{(groupList ? "" : readable(groups)) || "Chưa có nhóm."}</text> : null}
      {blocked.length ? <text class="h2">Vừa chặn</text> : null}
      {blocked.map((p) => <Row key={p.uid} person={p} action="Bỏ chặn" onAction={() => unblock(p)} />)}
      </Fold>
      </view>
      <view class="people-main">
        <text class="h2">{`Danh sách (${data.friends.length})`}</text>
        <view class="cards">
          {data.friends.map((p) => (
            <view key={p.uid} class="pc">
              <image class="avatar" mode="aspectFill" src={p.profile_picture_url ?? ""} />
              <view class="grow pc-name">
                <text class="h2">{fullName(p)}</text>
                {p.username ? <text class="mute small">{`@${p.username}`}</text> : null}
              </view>
              <Button label="Nhắn" kind="small" onTap={() => props.onChat(p.uid)} />
              <view class="three">
                <Button label="Xem" kind="small" onTap={() => view(`uid=${encodeURIComponent(p.uid)}`)} />
                <Button label="Xóa" kind="small" onTap={() => remove(p)} />
                <Button label="Chặn" kind="small" onTap={() => block(p)} />
              </view>
              <Fold label="⋯" kind="menu">
                <view class="chips">
                  <Button label="Xem hồ sơ" onTap={() => view(`uid=${encodeURIComponent(p.uid)}`)} />
                  <Button label="Xóa bạn" kind="danger" onTap={() => remove(p)} />
                  <Button label="Chặn" kind="danger" onTap={() => block(p)} />
                </view>
              </Fold>
            </view>
          ))}
        </view>
      </view>
      </view>
    </view>
  );
}
