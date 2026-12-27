import { useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, fullName, Head, type Person, type Run } from "../ui";

export function Upload(props: { run: Run }) {
  const [caption, setCaption] = useState("");
  const [audience, setAudience] = useState<"me" | "all" | "some">("me");
  const [friends, setFriends] = useState<Person[]>([]);
  const [to, setTo] = useState<string[]>([]);
  const [round, setRound] = useState(0);

  const choose = (next: "me" | "all" | "some") => {
    "background only";
    setAudience(next);
    if (next === "some" && !friends.length) props.run(async () => setFriends((await api("/api/friends")).friends));
  };
  const post = () => {
    "background only";
    props.run(async () => {
      const result = await call("post", { caption, audience, to: audience === "some" ? to : [] });
      if (result.status >= 400) throw Object.assign(new Error(result.data.error), { status: result.status });
      await call("resetPhoto", {});
      setCaption("");
      setRound(round + 1);
    }, "Đã đăng.");
  };

  return (
    <view class="stack">
      <Head title="Gửi một khoảnh khắc" sub="Chọn ảnh, viết vài chữ, chọn người xem." />
      <lk-photo class="frame" />
      <Field key={round} label="Lời nhắn" placeholder="Viết gì đó" onInput={setCaption} />
      <view class="card">
        <text class="h2">Ai được xem</text>
        <view class="chips">
          {([["me", "Chỉ mình tôi"], ["all", "Tất cả bạn bè"], ["some", "Chọn người"]] as const).map(([id, label]) => (
            <Button key={id} label={label} kind={audience === id ? "on" : ""} onTap={() => choose(id)} />
          ))}
        </view>
        {audience === "some" ? (
          <view class="chips">
            {friends.map((p) => (
              <Button key={p.uid} label={`${to.includes(p.uid) ? "✓ " : ""}${fullName(p)}`} kind={to.includes(p.uid) ? "on" : ""} onTap={() => setTo(to.includes(p.uid) ? to.filter((id) => id !== p.uid) : [...to, p.uid])} />
            ))}
          </view>
        ) : null}
      </view>
      <Button label="Đăng" kind="primary" onTap={post} />
    </view>
  );
}
