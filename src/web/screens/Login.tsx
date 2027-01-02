/** @jsxImportSource @lynx-js/react */
import { Card } from "../ui";
import { useState } from "@lynx-js/react";
import { api } from "../api";
import { t } from "../lang";
import { Button, Field, LangPicker, type Run } from "../ui";

export function Login(props: { run: Run; onIn: () => void; add?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = () => {
    "background only";
    props.run(async () => {
      const address = email.trim();
      if (!address || !password) throw new Error("Thiếu email hoặc mật khẩu");
      if (!/^\S+@\S+\.\S+$/.test(address)) throw new Error("Email không hợp lệ");
      await api("/api/login", { email: address, password, add: Boolean(props.add) });
      props.onIn();
    });
  };
  return (
    <Card className={props.add ? "" : "login"}>
      {props.add ? null : <text class="brand">● lockerd</text>}
      <text class="mute">{t(props.add ? "Đăng nhập thêm một tài khoản Locket." : "Đăng nhập bằng tài khoản Locket.")}</text>
      <Field label="Email" type="email" placeholder={t("ban@example.com")} onInput={setEmail} />
      <Field label={t("Mật khẩu")} type="password" placeholder={t("Mật khẩu Locket")} onInput={setPassword} />
      <Button label={t(props.add ? "Thêm tài khoản" : "Đăng nhập")} kind="primary" onTap={submit} />
      {props.add ? null : <LangPicker />}
      {props.add ? null : <lk-repo />}
    </Card>
  );
}
