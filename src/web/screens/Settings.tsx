/** @jsxImportSource @lynx-js/react */
import { ACCENTS, accentLabel, Seg, Switch, Picker } from "../ui";
import { useEffect, useLynxGlobalEventListener, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { msg, t } from "../lang";
import { Button, Field, Fold, fullName, Head, LangPicker, Section, type Person, type Run } from "../ui";
import { Login } from "./Login";

// ponytail: Locket's stored format is undocumented; anything but YYYY-MM-DD leaves the field empty.
const savedDay = (me: Person | null) => /^\d{4}-\d{2}-\d{2}/.exec(String((me as { birthdate?: unknown } | null)?.birthdate ?? ""))?.[0] ?? "";

export function Settings(props: { run: Run; wide: boolean; onOut: () => void }) {
  const [me, setMe] = useState<Person | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [picked, setPicked] = useState(false);
  useLynxGlobalEventListener("picked", (_what: unknown, on: unknown) => setPicked(Boolean(on)));
  useEffect(() => {
    props.run(async () => {
      const data: Person = await api("/api/me");
      setMe(data);
      setFirst(data.first_name ?? "");
      setLast(data.last_name ?? "");
      setBirthdate(savedDay(data));
    });
  }, []);
  const save = () => {
    "background only";
    props.run(() => api("/api/me", { first, last }), "Đã lưu.");
  };
  const saveProfile = () => {
    "background only";
    props.run(async () => {
      await api("/api/me", { first, last });
      if (birthdate && birthdate !== savedDay(me)) await api("/api/me/birthdate", { birthdate: birthdate.trim() });
    }, "Đã lưu.");
  };
  const avatar = () => {
    "background only";
    props.run(async () => {
      const result = await call("avatar", {});
      if (result.status >= 400) throw Object.assign(new Error(result.data.error), { status: result.status });
      await call("resetPhoto", {});
      setPicked(false);
    }, "Đã đổi ảnh đại diện.");
  };
  const logout = () => {
    "background only";
    props.run(async () => {
      // Another account of this browser takes over if there is one.
      if ((await api("/api/logout", {})).switched) await call("reload", {});
      else props.onOut();
    });
  };
  return (
    <view class="stack">
      <lynx-wrapper><Head title={t("Cài đặt")} sub={me ? [me.username && `@${me.username}`, me.email].filter(Boolean).join(" · ") : ""} /></lynx-wrapper>
      <lynx-wrapper>{me && props.wide ? (
        <Section title={t("Hồ sơ")} note={t("Tên và ảnh bạn bè nhìn thấy.")}>
          <view class="avatar-edit">
            <image class="avatar-row" mode="aspectFill" src={me.profile_picture_url ?? ""} />
            <lynx-wrapper><Picker tag="lk-photo" class="frame compact" /></lynx-wrapper>
            <lynx-wrapper>{picked ? <Button label={t("Đổi ảnh đại diện")} kind="primary" onTap={avatar} /> : null}</lynx-wrapper>
          </view>
          <view class="fields">
            <lynx-wrapper><Field label={t("Họ")} placeholder={t("Họ")} value={me.last_name ?? ""} onInput={setLast} /></lynx-wrapper>
            <lynx-wrapper><Field label={t("Tên")} placeholder={t("Tên")} value={me.first_name ?? ""} onInput={setFirst} /></lynx-wrapper>
            <lynx-wrapper><Field label={t("Ngày sinh")} type="date" value={birthdate} placeholder="YYYY-MM-DD" onInput={setBirthdate} /></lynx-wrapper>
          </view>
          <Button label={t("Lưu")} kind="primary" onTap={saveProfile} />
        </Section>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{me && !props.wide ? (
        <Section title={t("Hồ sơ")} note={t("Tên và ảnh bạn bè nhìn thấy.")}>
          <view class="fields">
            <lynx-wrapper><Field label={t("Họ")} placeholder={t("Họ")} value={me.last_name ?? ""} onInput={setLast} /></lynx-wrapper>
            <lynx-wrapper><Field label={t("Tên")} placeholder={t("Tên")} value={me.first_name ?? ""} onInput={setFirst} /></lynx-wrapper>
          </view>
          <Button label={t("Lưu tên")} kind="primary" onTap={save} />
        </Section>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{props.wide ? (
        <view class="stack">
          <lynx-wrapper><Push run={props.run} /></lynx-wrapper>
          <lynx-wrapper><Device run={props.run} /></lynx-wrapper>
        </view>
      ) : (
        <view class="stack">
          <lynx-wrapper><Account run={props.run} birthdate={birthdate} onBirthdate={setBirthdate} picture={me?.profile_picture_url ?? ""} /></lynx-wrapper>
          <lynx-wrapper><Fold label={t("Nâng cao: thông báo, thiết bị, App Check")} kind="advanced">
            <Push run={props.run} />
            <Device run={props.run} />
          </Fold></lynx-wrapper>
        </view>
      )}</lynx-wrapper>
      <lynx-wrapper><Search run={props.run} /></lynx-wrapper>
      <lynx-wrapper><Display /></lynx-wrapper>
      <lynx-wrapper><Receipts run={props.run} /></lynx-wrapper>
      <lynx-wrapper><Section title={t("Ngôn ngữ")}>
        <LangPicker />
      </Section></lynx-wrapper>
      <lynx-wrapper><Accounts run={props.run} /></lynx-wrapper>
      <lynx-wrapper><Button label={t("Đăng xuất")} kind="logout" onTap={logout} /></lynx-wrapper>
      <lynx-wrapper><Section title={t("Giới thiệu")}>
        <lk-repo class="settings-repo" />
      </Section></lynx-wrapper>
    </view>
  );
}

function Search(props: { run: Run }) {
  const [allow, setAllow] = useState<boolean | null>(null);
  useEffect(() => { api("/api/me/search").then((d) => setAllow(d.allow), () => {}); }, []);
  const pick = (next: boolean) => {
    "background only";
    props.run(async () => {
      await api("/api/me/search", { allow: next ? "on" : "off" });
      setAllow((await api("/api/me/search")).allow);
    }, "Đã lưu.");
  };
  return (
    <Section title={t("Tìm kiếm")} note={t("Người lạ có tìm được bạn bằng username không.")}>
      <Seg label={t("Tìm kiếm")} options={[["on", t("Cho tìm")], ["off", t("Không cho")]]} value={allow === null ? "none" : allow ? "on" : "off"} onPick={(v) => pick(v === "on")} />
    </Section>
  );
}


const COLUMNS = [["0", "Tự động"], ["2", "2"], ["3", "3"], ["4", "4"]] as const;
function Display() {
  const [look, setLook] = useState({ accent: "", columns: "0" });
  useEffect(() => { call("load", { key: "look" }).then((saved) => saved && setLook(saved as typeof look)); }, []);
  const pick = (next: typeof look) => {
    "background only";
    setLook(next);
    call("look", next);
  };
  return (
    <Section title={t("Hiển thị")} note={t("Chỉ lưu trên trình duyệt này.")}>
      <text class="mute">{t("Số ảnh mỗi hàng")}</text>
      <Seg label={t("Số ảnh mỗi hàng")} options={COLUMNS.map(([id, label]) => [id, t(label)])} value={look.columns} onPick={(id) => pick({ ...look, columns: id })} />
      <text class="mute">{t("Màu nhấn")}</text>
      <Seg wrap label={t("Màu nhấn")} options={ACCENTS.map(([id, label]) => [id, accentLabel(label)])} value={look.accent} onPick={(id) => pick({ ...look, accent: id })} />
    </Section>
  );
}

// One switch for every chat: whether opening it tells the sender. Off by default, a receipt cannot be taken back.
function Receipts(props: { run: Run }) {
  const [on, setOn] = useState(false);
  useEffect(() => { props.run(async () => setOn((await api("/api/me/seen")).on)); }, []);
  const toggle = () => {
    "background only";
    props.run(async () => {
      await api("/api/me/seen", { on: on ? "no" : "yes" });
      setOn(!on);
    });
  };
  return (
    <Section title={t("Đã xem")}>
      <Switch label={t("Gửi “đã xem”")} on={on} onTap={toggle} />
    </Section>
  );
}

type Saved = Person & { email?: string; current: boolean };
// Switching reloads the page, so nothing of the previous account stays on screen.
function Accounts(props: { run: Run }) {
  const [list, setList] = useState<Saved[]>([]);
  const [adding, setAdding] = useState(false);
  useEffect(() => { props.run(async () => setList(await api("/api/accounts"))); }, []);
  const reload = () => {
    "background only";
    call("reload", {});
  };
  const use = (uid: string) => {
    "background only";
    props.run(async () => {
      await api("/api/accounts", { uid });
      reload();
    });
  };
  return (
    <Section title={t("Tài khoản")} note={t("Tối đa 4 tài khoản trên trình duyệt này.")}>
      {list.map((a) => (
        <view key={a.uid} class="bar">
          <view class="grow">
            <text class="h2">{fullName(a)}</text>
            <text class="mute small">{a.email ?? ""}</text>
          </view>
          <lynx-wrapper>{a.current ? <text class="mute small">{t("Đang dùng")}</text> : <Button label={t("Chuyển")} kind="small" onTap={() => use(a.uid)} />}</lynx-wrapper>
        </view>
      ))}
      <Button label={t(adding ? "Thôi" : "Thêm tài khoản")} kind="small" onTap={() => setAdding(!adding)} />
      {adding ? <Login run={props.run} add onIn={reload} /> : null}
    </Section>
  );
}

function Account(props: { run: Run; birthdate: string; onBirthdate: (v: string) => void; picture: string }) {
  const [picked, setPicked] = useState(false);
  useLynxGlobalEventListener("picked", (_what: unknown, on: unknown) => setPicked(Boolean(on)));
  const avatar = () => {
    "background only";
    props.run(async () => {
      const result = await call("avatar", {});
      if (result.status >= 400) throw Object.assign(new Error(result.data.error), { status: result.status });
      await call("resetPhoto", {});
      setPicked(false);
    }, "Đã đổi ảnh đại diện.");
  };
  return (
    <view class="stack">
      <lynx-wrapper><Section title={t("Ảnh đại diện")}>
        <view class="avatar-edit">
          <image class="avatar-big" mode="aspectFill" src={props.picture} />
          <lynx-wrapper><Picker tag="lk-photo" class="frame round" /></lynx-wrapper>
        </view>
        <Button label={t("Đổi ảnh đại diện")} kind={picked ? "primary" : "off"} onTap={avatar} />
      </Section></lynx-wrapper>
      <lynx-wrapper><Section title={t("Ngày sinh")}>
        <Field label={t("Ngày sinh")} type="date" value={props.birthdate} placeholder="YYYY-MM-DD" onInput={props.onBirthdate} />
        <Button label={t("Lưu ngày sinh")} onTap={() => { "background only"; props.run(() => api("/api/me/birthdate", { birthdate: props.birthdate }), "Đã lưu."); }} />
      </Section></lynx-wrapper>
    </view>
  );
}

function Push(props: { run: Run }) {
  const [token, setToken] = useState("");
  const post = (path: string, body: unknown, done = "Đã lưu.") => {
    "background only";
    props.run(() => api(path, body), done);
  };
  const pushToken = async (mode: "fake" | "clear", text: string) => {
    "background only";
    if (await call("confirm", { text })) post("/api/me/push-token", { mode });
  };
  return (
    <Section title={t("Thông báo")} note={t("Đồng bộ và token đẩy.")}>
      <view class="chips">
        <lynx-wrapper><Button label={t("Đồng bộ, bật thông báo")} onTap={() => post("/api/me/sync", { push: "on" }, "Đã đồng bộ.")} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Đồng bộ, tắt thông báo")} onTap={() => post("/api/me/sync", { push: "off" }, "Đã đồng bộ.")} /></lynx-wrapper>
      </view>
      <Field label="FCM token" placeholder={t("Dán token")} onInput={setToken} />
      <view class="chips">
        <lynx-wrapper><Button label={t("Gửi token")} onTap={() => post("/api/me/push-token", { mode: "set", token: token.trim() })} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Tạo token giả")} onTap={() => pushToken("fake", t("Đăng ký một token thông báo giả cho tài khoản?"))} /></lynx-wrapper>
        <lynx-wrapper><Button label={t("Gỡ token")} onTap={() => pushToken("clear", t("Gỡ token thông báo của phiên này?"))} /></lynx-wrapper>
      </view>
    </Section>
  );
}

type DeviceState = {
  authenticated: boolean;
  userAgent: string;
  device: { auto_emulate: boolean; installation_id: string };
  appcheck: { status: string; expiresAt: number | null };
};
const APPCHECK: Record<string, string> = { missing: "chưa có", expired: "hết hạn", expiring: "sắp hết hạn", valid: "còn hạn", unknown: "không rõ hạn" };
const DEVICE_FIELDS = [["modelName", "Tên máy", "iPhone 15 Pro"], ["hardwareModel", "Mã máy", "iPhone16,1"], ["iosVersion", "Phiên bản iOS", "18.1.0"], ["appVersion", "Phiên bản Locket", "2.68.0"], ["buildNumber", "Số build", "2523"], ["customUserAgent", "User-Agent riêng", "Không bắt buộc"]] as const;

function Device(props: { run: Run }) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [token, setToken] = useState("");
  const [deviceToken, setDeviceToken] = useState("");
  const [update, setUpdate] = useState("");
  useEffect(() => { props.run(async () => setState(await api("/api/device"))); }, []);
  const send = (path: string, body: unknown, done = "Đã lưu.") => {
    "background only";
    props.run(async () => setState(await api(path, body)), done);
  };
  const check = () => {
    "background only";
    props.run(async () => {
      const { current, latest } = await api("/api/update-check", {});
      setUpdate(latest ? t("Đang dùng {0}, mới nhất {1}.", current, latest) : t("Đang dùng {0}, chưa lấy được bản mới nhất.", current));
    });
  };
  return (
    <view class="stack">
      <lynx-wrapper>{state ? (
        <Section title="App Check" note={`Token: ${msg(APPCHECK[state.appcheck.status] ?? state.appcheck.status)}${state.appcheck.expiresAt ? t(", hạn {0}", new Date(state.appcheck.expiresAt).toISOString()) : ""}`}>
          <Field label="App Check token" placeholder={t("Dán token")} onInput={setToken} />
          <view class="chips">
            <lynx-wrapper><Button label={t("Đặt token")} onTap={() => { if (token.trim()) send("/api/appcheck", { token }); else props.run(async () => {}, "Dán App Check token trước."); }} /></lynx-wrapper>
            <lynx-wrapper><Button label={t("Xóa token")} onTap={() => send("/api/appcheck", { token: "" }, "Đã xóa token.")} /></lynx-wrapper>
          </view>
          <Field label="DeviceCheck token" placeholder={t("Lấy từ máy iOS thật")} onInput={setDeviceToken} />
          <Button label={t("Đổi lấy App Check token")} onTap={() => send("/api/appcheck/exchange", { deviceToken })} />
        </Section>
      ) : null}</lynx-wrapper>
      <lynx-wrapper>{state ? (
        <Section title={t("Thiết bị giả lập")} note={`${t(state.authenticated ? "Đã xác thực" : "Chưa xác thực")} · ${t(state.device.auto_emulate ? "tự động" : "tùy chỉnh")} · ${state.device.installation_id}`}>
          <text class="raw">{state.userAgent}</text>
          <view class="fields">
          {DEVICE_FIELDS.map(([key, label, hint]) => (
            <Field key={key} label={t(label)} placeholder={t(hint)} onInput={(v) => setFields((f) => ({ ...f, [key]: v }))} />
          ))}
          </view>
          <view class="chips">
            <lynx-wrapper><Button label={t("Dùng thông số này")} onTap={() => send("/api/device", { ...fields, mode: "custom" })} /></lynx-wrapper>
            <lynx-wrapper><Button label={t("Tự động")} onTap={() => send("/api/device", { mode: "auto" })} /></lynx-wrapper>
          </view>
        </Section>
      ) : null}</lynx-wrapper>
      <lynx-wrapper><Button label={t("Kiểm tra bản cập nhật locket-sdk")} onTap={check} /></lynx-wrapper>
      <lynx-wrapper>{update ? <text class="mute">{update}</text> : null}</lynx-wrapper>
    </view>
  );
}
