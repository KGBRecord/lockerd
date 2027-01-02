/** @jsxImportSource @lynx-js/react */
import { Nav, Status } from "./ui";
import { useEffect, useState, useLynxGlobalEventListener } from "@lynx-js/react";
import { api, call, forget, forgetAll, preload } from "./api";
import { lang, msg, t } from "./lang";
import { Chat } from "./screens/Chat";
import { FriendList } from "./screens/Friends";
import { Login } from "./screens/Login";
import { Photos } from "./screens/Photos";
import { Settings } from "./screens/Settings";
import { Upload } from "./screens/Upload";
import { fullName, type Person, type Run } from "./ui";

const TABS = [["upload", "Đăng ảnh"], ["photos", "Ảnh|tab"], ["chat", "Tin nhắn"], ["friends", "Bạn bè"], ["settings", "Cài đặt"]] as const;
type Tab = (typeof TABS)[number][0];
const icon = (paths: string, color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONS = {
  upload: '<rect x="3" y="3" width="18" height="18" rx="6"/><path d="M12 8v8M8 12h8"/>',
  photos: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-5-5L6 21"/>',
  chat: '<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12Z"/>',
  friends: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c.6-3.4 2.9-5 6-5s5.4 1.6 6 5M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 15.5c2 .6 3.2 2.1 3.5 4.5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.4"/><circle cx="8" cy="17" r="2.4"/>',
};
export function App() {
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [tab, setTab] = useState<Tab>("upload");
  const [wide, setWide] = useState(Boolean((lynx.__globalProps as { wide?: boolean }).wide));
  const [status, setStatus] = useState("");

  const [me, setMe] = useState<Person | null>(null);
  const [peer, setPeer] = useState("");
  const [unread, setUnread] = useState(0);
  const [round, setRound] = useState(0); // bumped to reload the open screen

  // Chat hands over each list it reads: a reply changes the count without changing tabs.
  const count = (list: { unread_count?: number; is_read?: boolean }[]) => setUnread(list.filter((c) => c.unread_count || !c.is_read).length);

  useEffect(() => {
    if (auth !== "in") return;
    api("/api/chat/conversations").then(count, () => {});
  }, [auth, tab, round]);

  useLynxGlobalEventListener("wide", (value: unknown) => setWide(Boolean(value)));
  const [typing, setTyping] = useState(false);
  useLynxGlobalEventListener("keyboard", (open: unknown) => setTyping(Boolean(open)));

  useEffect(() => {
    if (!status || status === "Đang xử lý…") return;
    const timer = setTimeout(() => setStatus(""), 4000);
    return () => clearTimeout(timer);
  }, [status]);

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

  useEffect(() => {
    if (auth === "in") {
      call("account", {}); // the account's saved language
      preload();
      api("/api/me").then(setMe, () => {});
    } else if (auth === "out") {
      forgetAll(); // nothing of one account may show for the next
    }
  }, [auth]);

  const go = (next: Tab) => {
    "background only";
    setStatus("");
    setPeer("");
    setTab(next);
    preload();
  };
  const again = () => {
    "background only";
    forget();
    preload();
    setRound((n) => n + 1);
  };
  const chatWith = (uid: string) => {
    "background only";
    go("chat");
    setPeer(uid);
  };
  const out = () => {
    "background only";
    setAuth("out");
    go("upload");
  };
  const logout = () => {
    "background only";
    run(async () => {
      if ((await api("/api/logout", {})).switched) await call("reload", {});
      else out();
    });
  };

  return (
    <view data-tab={auth === "in" ? tab : ""} class={`app ${lang()} ${wide ? "wide" : ""}`}>
      <lynx-wrapper>{auth === "in" && (wide || !typing) ? <Nav tabs={TABS} icons={ICONS} tab={tab} go={go} unread={unread} wide={wide} me={me} onOut={logout} /> : null}</lynx-wrapper>
      <scroll-view key={tab} class="page" scroll-orientation="vertical">
        <view key={round} class={`column ${auth === "in" && tab === "chat" ? "fit" : ""}`}>
          <lynx-wrapper>{auth === "out" ? <Login run={run} onIn={() => setAuth("in")} /> : null}</lynx-wrapper>
          <lynx-wrapper>{auth === "in" && tab === "upload" ? <Upload run={run} /> : null}</lynx-wrapper>
          <lynx-wrapper>{auth === "in" && tab === "photos" ? <Photos run={run} /> : null}</lynx-wrapper>
          <lynx-wrapper>{auth === "in" && tab === "chat" ? <Chat run={run} wide={wide} peer={peer} onList={count} /> : null}</lynx-wrapper>
          <lynx-wrapper>{auth === "in" && tab === "friends" ? <FriendList run={run} onChat={chatWith} /> : null}</lynx-wrapper>
          <lynx-wrapper>{auth === "in" && tab === "settings" ? <Settings run={run} wide={wide} onOut={out} /> : null}</lynx-wrapper>
        </view>
      </scroll-view>
      <lynx-wrapper>{auth === "in" && (tab === "photos" || tab === "chat" || tab === "friends") ? (
        <view class="btn again" bindtap={again} {...{ tabindex: 0 }} accessibility-element accessibility-label={t("Làm mới")} accessibility-trait="button" data-button="1">
          <text class="btn-text">↻</text>
        </view>
      ) : null}</lynx-wrapper>
      <lynx-wrapper><Status text={status ? msg(status) : ""} busy={status === "Đang xử lý…"} /></lynx-wrapper>
    </view>
  );
}
