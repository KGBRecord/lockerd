import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, fullName, Head, Row, type Friends, type Person, type Run } from "../ui";

// Group and suggestion payloads are undocumented: take what looks familiar, show the rest as is.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const listIn = (data: Loose, ...keys: string[]): Loose[] | null =>
  Array.isArray(data) ? data : (keys.map((k) => data?.[k]).find(Array.isArray) ?? null);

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
  const name = () => {
    "background only";
    return username.trim().replace(/^@/, "");
  };
  const get = (path: string, set: (value: Loose) => void) => {
    "background only";
    props.run(async () => set(await api(path)));
  };
  const search = () => {
    "background only";
    if (!name()) return;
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
    if (!name()) return;
    change("add", name(), "Đã gửi lời mời.");
    setUsername("");
    setRound(round + 1);
  };
  const remove = async (p: Person) => {
    "background only";
    if (await call("confirm", { text: `Xóa ${fullName(p)} khỏi danh sách bạn?` })) change("remove", p.uid);
  };
  const block = async (p: Person) => {
    "background only";
    if (!(await call("confirm", { text: `Chặn ${fullName(p)}?` }))) return;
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
  return (
    <view class="stack">
      <Head title="Bạn bè" sub={`${data.friends.length} người trong danh sách`} />
      <view class="people">
      <view class="people-side">
      <Field key={round} label="Username" placeholder="Username" onInput={setUsername} />
      <view class="chips">
        <Button label="Tìm" kind="primary" onTap={search} />
        <Button label="Xem hồ sơ" onTap={() => { if (name()) view(`username=${encodeURIComponent(name())}`); }} />
        <Button label="Kết bạn ngay" onTap={add} />
      </view>
      {found ? (
        <view class="card">
          <Row person={found} action="Kết bạn" onAction={() => change("request", found.uid, "Đã gửi lời mời.")} />
          <view class="chips">
            <Button label="Chặn" onTap={() => block(found)} />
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
      {data.incoming.map((p) => person(p, "Đồng ý", () => change("accept", p.uid)))}
      {data.outgoing.length ? <text class="h2">Đã gửi</text> : null}
      {data.outgoing.map((p) => <Row key={p.uid} person={p} />)}
      {blocked.length ? <text class="h2">Vừa chặn</text> : null}
      {blocked.map((p) => <Row key={p.uid} person={p} action="Bỏ chặn" onAction={() => unblock(p)} />)}
      <view class="chips">
        <Button label="Gợi ý kết bạn" onTap={() => get("/api/friends/suggestions", setSuggested)} />
        <Button label="Xem nhóm" onTap={() => get("/api/friends/groups", setGroups)} />
      </view>
      {suggestions?.map((p) => <Row key={p.uid} person={p} action="Kết bạn" onAction={() => change("request", p.uid, "Đã gửi lời mời.")} />)}
      {suggested && !suggestions?.length ? (suggestions ? <text class="mute">Chưa có gợi ý.</text> : <text class="raw">{JSON.stringify(suggested, null, 2)}</text>) : null}
      {groupList?.map((g, i) => (
        <view key={g?.uid ?? g?.id ?? String(i)} class="card">
          <text class="h2">{g?.name ?? g?.title ?? `Nhóm ${i + 1}`}</text>
          <text class="raw">{JSON.stringify(g, null, 2)}</text>
        </view>
      ))}
      {groupList && !groupList.length ? <text class="mute">Chưa có nhóm.</text> : null}
      {groups && !groupList ? <text class="raw">{JSON.stringify(groups, null, 2)}</text> : null}
      </view>
      <view class="people-main">
        <text class="h2">{`Danh sách (${data.friends.length})`}</text>
        <view class="cards">
          {data.friends.map((p) => (
            <view key={p.uid} class="pc">
              <Row person={p}>
                <Button label="Nhắn" kind="small main" onTap={() => props.onChat(p.uid)} />
                <Button label="Xem" kind="small" onTap={() => view(`uid=${encodeURIComponent(p.uid)}`)} />
                <Button label="Xóa" kind="small" onTap={() => remove(p)} />
                <Button label="Chặn" kind="small" onTap={() => block(p)} />
              </Row>
            </view>
          ))}
        </view>
      </view>
      </view>
    </view>
  );
}
