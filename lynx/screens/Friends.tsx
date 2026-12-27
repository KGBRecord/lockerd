import { useEffect, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, fullName, Head, Row, type Friends, type Person, type Run } from "../ui";

export function FriendList(props: { run: Run }) {
  const [data, setData] = useState<Friends>({ friends: [], incoming: [], outgoing: [] });
  const [username, setUsername] = useState("");
  const [round, setRound] = useState(0);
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
  const add = () => {
    "background only";
    const value = username.trim().replace(/^@/, "");
    if (!value) return;
    change("add", value, "Đã gửi lời mời.");
    setUsername("");
    setRound(round + 1);
  };
  const remove = async (p: Person) => {
    "background only";
    if (await call("confirm", { text: `Xóa ${fullName(p)} khỏi danh sách bạn?` })) change("remove", p.uid);
  };
  return (
    <view class="stack">
      <Head title="Bạn bè" />
      <Field key={round} label="Username" placeholder="Username" onInput={setUsername} />
      <Button label="Kết bạn" kind="primary" onTap={add} />
      {data.incoming.length ? <text class="h2">Lời mời</text> : null}
      {data.incoming.map((p) => <Row key={p.uid} person={p} action="Đồng ý" onAction={() => change("accept", p.uid)} />)}
      <text class="h2">{`Danh sách (${data.friends.length})`}</text>
      {data.friends.map((p) => <Row key={p.uid} person={p} action="Xóa" onAction={() => remove(p)} />)}
      {data.outgoing.length ? <text class="h2">Đã gửi</text> : null}
      {data.outgoing.map((p) => <Row key={p.uid} person={p} />)}
    </view>
  );
}
