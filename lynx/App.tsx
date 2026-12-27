import { useEffect, useState, useLynxGlobalEventListener } from "@lynx-js/react";
import { api } from "./api";
import { Chat } from "./screens/Chat";
import { FriendList } from "./screens/Friends";
import { Login } from "./screens/Login";
import { Photos } from "./screens/Photos";
import { Settings } from "./screens/Settings";
import { Upload } from "./screens/Upload";
import { Button, type Run } from "./ui";

const TABS = [["upload", "Đăng ảnh"], ["photos", "Ảnh"], ["chat", "Tin nhắn"], ["friends", "Bạn bè"], ["settings", "Cài đặt"]] as const;
type Tab = (typeof TABS)[number][0];
export function App() {
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [tab, setTab] = useState<Tab>("upload");
  const [wide, setWide] = useState(Boolean((lynx.__globalProps as { wide?: boolean }).wide));
  const [status, setStatus] = useState("");

  useLynxGlobalEventListener("wide", (value: unknown) => setWide(Boolean(value)));

  const run: Run = async (job, done = "") => {
    "background only";
    setStatus("Đang xử lý…");
    try {
      await job();
      setStatus(done);
    } catch (e) {
      const error = e as Error & { status?: number };
      if (error.status === 401) setAuth("out");
      setStatus(error.message);
    }
  };

  useEffect(() => {
    api("/api/me").then(() => setAuth("in"), () => setAuth("out"));
  }, []);

  const go = (next: Tab) => {
    "background only";
    setStatus("");
    setTab(next);
  };

  return (
    <view class={`app ${wide ? "wide" : ""}`}>
      {auth === "in" ? (
        <view class="nav">
          {wide ? <text class="brand">● lockerd</text> : null}
          {TABS.map(([id, label]) => (
            <Button key={id} label={label} kind={`tab ${tab === id ? "on" : ""}`} onTap={() => go(id)} />
          ))}
        </view>
      ) : null}
      <scroll-view key={tab} class="page" scroll-orientation="vertical">
        <view class="column">
          {auth === "out" ? <Login run={run} onIn={() => setAuth("in")} /> : null}
          {auth === "in" && tab === "upload" ? <Upload run={run} /> : null}
          {auth === "in" && tab === "photos" ? <Photos run={run} /> : null}
          {auth === "in" && tab === "chat" ? <Chat run={run} /> : null}
          {auth === "in" && tab === "friends" ? <FriendList run={run} /> : null}
          {auth === "in" && tab === "settings" ? <Settings run={run} onOut={() => { setAuth("out"); go("upload"); }} /> : null}
        </view>
      </scroll-view>
      {status ? <view class="status"><text>{status}</text></view> : null}
    </view>
  );
}
