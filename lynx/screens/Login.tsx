import { useState } from "@lynx-js/react";
import { api } from "../api";
import { Button, Field, type Run } from "../ui";

export function Login(props: { run: Run; onIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = () => {
    "background only";
    props.run(async () => {
      if (!email || !password) throw new Error("Thiếu email hoặc mật khẩu");
      await api("/api/login", { email, password });
      props.onIn();
    });
  };
  return (
    <view class="card login">
      <text class="brand">● lockerd</text>
      <text class="mute">Đăng nhập bằng tài khoản Locket.</text>
      <Field label="Email" type="email" placeholder="ban@example.com" onInput={setEmail} />
      <Field label="Mật khẩu" type="password" placeholder="Mật khẩu Locket" onInput={setPassword} />
      <Button label="Đăng nhập" kind="primary" onTap={submit} />
    </view>
  );
}
