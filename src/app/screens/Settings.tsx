import { useEffect, useLynxGlobalEventListener, useState } from "@lynx-js/react";
import { api, call } from "../api";
import { Button, Field, Fold, fullName, Head, Section, type Person, type Run } from "../ui";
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
      <Head title="Cài đặt" sub={me ? [me.username && `@${me.username}`, me.email].filter(Boolean).join(" · ") : ""} />
      {me && props.wide ? (
        <Section title="Hồ sơ" note="Tên và ảnh bạn bè nhìn thấy.">
          <view class="avatar-edit">
            <image class="avatar-row" mode="aspectFill" src={me.profile_picture_url ?? ""} />
            <lk-photo class="frame compact" />
            {picked ? <Button label="Đổi ảnh đại diện" kind="primary" onTap={avatar} /> : null}
          </view>
          <view class="fields">
            <Field label="Họ" placeholder="Họ" value={me.last_name ?? ""} onInput={setLast} />
            <Field label="Tên" placeholder="Tên" value={me.first_name ?? ""} onInput={setFirst} />
            <Field label="Ngày sinh" type="date" value={birthdate} placeholder="YYYY-MM-DD" onInput={setBirthdate} />
          </view>
          <Button label="Lưu" kind="primary" onTap={saveProfile} />
        </Section>
      ) : null}
      {me && !props.wide ? (
        <Section title="Hồ sơ" note="Tên và ảnh bạn bè nhìn thấy.">
          <view class="fields">
            <Field label="Họ" placeholder="Họ" value={me.last_name ?? ""} onInput={setLast} />
            <Field label="Tên" placeholder="Tên" value={me.first_name ?? ""} onInput={setFirst} />
          </view>
          <Button label="Lưu tên" kind="primary" onTap={save} />
        </Section>
      ) : null}
      {props.wide ? (
        <view class="stack">
          <Push run={props.run} />
          <Device run={props.run} />
        </view>
      ) : (
        <view class="stack">
          <Account run={props.run} birthdate={birthdate} onBirthdate={setBirthdate} picture={me?.profile_picture_url ?? ""} />
          <Fold label="Nâng cao: thông báo, thiết bị, App Check" kind="advanced">
            <Push run={props.run} />
            <Device run={props.run} />
          </Fold>
        </view>
      )}
      <Search run={props.run} />
      <Display />
      <Accounts run={props.run} />
      <Button label="Đăng xuất" kind="logout" onTap={logout} />
      <lk-repo class="settings-repo" />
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
    <Section title="Tìm kiếm" note="Người lạ có tìm được bạn bằng username không.">
      <view class="chips">
        <Button label="Cho tìm" kind={allow === true ? "on small" : "small"} onTap={() => pick(true)} />
        <Button label="Không cho" kind={allow === false ? "on small" : "small"} onTap={() => pick(false)} />
      </view>
    </Section>
  );
}

const ACCENTS = [["", "Vàng"], ["#9fd3ff", "Xanh"], ["#f4a7c3", "Hồng"], ["#a8e6b0", "Lá"]] as const;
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
    <Section title="Hiển thị" note="Chỉ lưu trên trình duyệt này.">
      <text class="mute">Số ảnh mỗi hàng</text>
      <view class="chips">{COLUMNS.map(([id, label]) => <Button key={id} label={label} kind={look.columns === id ? "on small" : "small"} onTap={() => pick({ ...look, columns: id })} />)}</view>
      <text class="mute">Màu nhấn</text>
      <view class="chips">{ACCENTS.map(([id, label]) => <Button key={label} label={label} kind={look.accent === id ? "on small" : "small"} onTap={() => pick({ ...look, accent: id })} />)}</view>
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
    <Section title="Tài khoản" note="Tối đa 4 tài khoản trên trình duyệt này.">
      {list.map((a) => (
        <view key={a.uid} class="bar">
          <view class="grow">
            <text class="h2">{fullName(a)}</text>
            <text class="mute small">{a.email ?? ""}</text>
          </view>
          {a.current ? <text class="mute small">Đang dùng</text> : <Button label="Chuyển" kind="small" onTap={() => use(a.uid)} />}
        </view>
      ))}
      <Button label={adding ? "Thôi" : "Thêm tài khoản"} kind="small" onTap={() => setAdding(!adding)} />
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
      <Section title="Ảnh đại diện">
        <view class="avatar-edit">
          <image class="avatar-big" mode="aspectFill" src={props.picture} />
          <lk-photo class="frame round" />
        </view>
        <Button label="Đổi ảnh đại diện" kind={picked ? "primary" : "off"} onTap={avatar} />
      </Section>
      <Section title="Ngày sinh">
        <Field label="Ngày sinh" type="date" value={props.birthdate} placeholder="YYYY-MM-DD" onInput={props.onBirthdate} />
        <Button label="Lưu ngày sinh" onTap={() => { "background only"; props.run(() => api("/api/me/birthdate", { birthdate: props.birthdate }), "Đã lưu."); }} />
      </Section>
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
    <Section title="Thông báo" note="Đồng bộ và token đẩy.">
      <view class="chips">
        <Button label="Đồng bộ, bật thông báo" onTap={() => post("/api/me/sync", { push: "on" }, "Đã đồng bộ.")} />
        <Button label="Đồng bộ, tắt thông báo" onTap={() => post("/api/me/sync", { push: "off" }, "Đã đồng bộ.")} />
      </view>
      <Field label="FCM token" placeholder="Dán token" onInput={setToken} />
      <view class="chips">
        <Button label="Gửi token" onTap={() => post("/api/me/push-token", { mode: "set", token: token.trim() })} />
        <Button label="Tạo token giả" onTap={() => pushToken("fake", "Đăng ký một token thông báo giả cho tài khoản?")} />
        <Button label="Gỡ token" onTap={() => pushToken("clear", "Gỡ token thông báo của phiên này?")} />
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
      setUpdate(latest ? `Đang dùng ${current}, mới nhất ${latest}.` : `Đang dùng ${current}, chưa lấy được bản mới nhất.`);
    });
  };
  return (
    <view class="stack">
      {state ? (
        <Section title="App Check" note={`Token: ${APPCHECK[state.appcheck.status] ?? state.appcheck.status}${state.appcheck.expiresAt ? `, hạn ${new Date(state.appcheck.expiresAt).toISOString()}` : ""}`}>
          <Field label="App Check token" placeholder="Dán token" onInput={setToken} />
          <view class="chips">
            <Button label="Đặt token" onTap={() => { if (token.trim()) send("/api/appcheck", { token }); else props.run(async () => {}, "Dán App Check token trước."); }} />
            <Button label="Xóa token" onTap={() => send("/api/appcheck", { token: "" }, "Đã xóa token.")} />
          </view>
          <Field label="DeviceCheck token" placeholder="Lấy từ máy iOS thật" onInput={setDeviceToken} />
          <Button label="Đổi lấy App Check token" onTap={() => send("/api/appcheck/exchange", { deviceToken })} />
        </Section>
      ) : null}
      {state ? (
        <Section title="Thiết bị giả lập" note={`${state.authenticated ? "Đã xác thực" : "Chưa xác thực"} · ${state.device.auto_emulate ? "tự động" : "tùy chỉnh"} · ${state.device.installation_id}`}>
          <text class="raw">{state.userAgent}</text>
          <view class="fields">
          {DEVICE_FIELDS.map(([key, label, hint]) => (
            <Field key={key} label={label} placeholder={hint} onInput={(v) => setFields((f) => ({ ...f, [key]: v }))} />
          ))}
          </view>
          <view class="chips">
            <Button label="Dùng thông số này" onTap={() => send("/api/device", { ...fields, mode: "custom" })} />
            <Button label="Tự động" onTap={() => send("/api/device", { mode: "auto" })} />
          </view>
        </Section>
      ) : null}
      <Button label="Kiểm tra bản cập nhật locket.js" onTap={check} />
      {update ? <text class="mute">{update}</text> : null}
    </view>
  );
}
