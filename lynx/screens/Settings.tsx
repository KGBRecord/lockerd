import { useEffect, useState } from "@lynx-js/react";
import { api } from "../api";
import { Button, Field, Head, type Person, type Run } from "../ui";

export function Settings(props: { run: Run; onOut: () => void }) {
  const [me, setMe] = useState<Person | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  useEffect(() => {
    props.run(async () => {
      const data: Person = await api("/api/me");
      setMe(data);
      setFirst(data.first_name ?? "");
      setLast(data.last_name ?? "");
    });
  }, []);
  const save = () => {
    "background only";
    props.run(() => api("/api/me", { first, last }), "Đã lưu.");
  };
  const logout = () => {
    "background only";
    props.run(async () => {
      await api("/api/logout", {});
      props.onOut();
    });
  };
  return (
    <view class="stack">
      <Head title="Cài đặt" sub={me ? [me.username && `@${me.username}`, me.email].filter(Boolean).join(" · ") : ""} />
      {me ? (
        <view class="card">
          <Field label="Tên" placeholder="Tên" value={me.first_name ?? ""} onInput={setFirst} />
          <Field label="Họ" placeholder="Họ" value={me.last_name ?? ""} onInput={setLast} />
          <Button label="Lưu" kind="primary" onTap={save} />
        </view>
      ) : null}
      <Button label="Đăng xuất" onTap={logout} />
    </view>
  );
}
