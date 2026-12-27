import { useEffect, useState, useLynxGlobalEventListener } from "@lynx-js/react";
import { api, call } from "./api";

type Person = { uid: string; first_name?: string; last_name?: string; username?: string; email?: string; profile_picture_url?: string };
type Moment = { id?: string; image_url: string; video_url?: string; caption?: string };
type Friends = { friends: Person[]; incoming: Person[]; outgoing: Person[] };
type Run = (job: () => Promise<unknown>, done?: string) => Promise<void>;

const TABS = [["upload", "Đăng ảnh"], ["photos", "Ảnh"], ["friends", "Bạn bè"], ["settings", "Cài đặt"]] as const;
type Tab = (typeof TABS)[number][0];
const fullName = (p: Person) => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || p.uid;

function Button(props: { label: string; onTap: () => void; kind?: string }) {
  return (
    <view class={`btn ${props.kind ?? ""}`} bindtap={props.onTap} {...{ tabindex: 0 }} accessibility-element accessibility-label={props.label} accessibility-trait="button" data-button="1">
      <text class="btn-text">{props.label}</text>
    </view>
  );
}

function Field(props: { label: string; placeholder: string; value?: string; type?: "text" | "email" | "password"; onInput: (v: string) => void }) {
  return (
    <view class="field">
      <text>{props.label}</text>
      <input class="input" type={props.type ?? "text"} placeholder={props.placeholder} {...(props.value === undefined ? {} : { value: props.value })} accessibility-label={props.label} bindinput={(e: { detail: { value: string } }) => props.onInput(e.detail.value)} />
    </view>
  );
}

function Head(props: { title: string; sub?: string }) {
  return (
    <view class="head">
      <text class="h1">{props.title}</text>
      {props.sub ? <text class="mute">{props.sub}</text> : null}
    </view>
  );
}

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
          {auth === "in" && tab === "friends" ? <FriendList run={run} /> : null}
          {auth === "in" && tab === "settings" ? <Settings run={run} onOut={() => { setAuth("out"); go("upload"); }} /> : null}
        </view>
      </scroll-view>
      {status ? <view class="status"><text>{status}</text></view> : null}
    </view>
  );
}

function Login(props: { run: Run; onIn: () => void }) {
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

function Upload(props: { run: Run }) {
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

function Photos(props: { run: Run }) {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const load = (page: string | null) => {
    "background only";
    props.run(async () => {
      const data = await api(`/api/moments${page ? `?page=${encodeURIComponent(page)}` : ""}`);
      setMoments((old) => (page ? [...old, ...data.moments] : data.moments));
      setNext(data.nextPageToken ?? null);
    });
  };
  useEffect(() => load(null), []);
  return (
    <view class="stack">
      <Head title="Ảnh đã đăng" />
      <view class="grid">
        {moments.map((m, i) => (
          <view key={m.id ?? String(i)} class="shot">
            <image class="shot-image" mode="aspectFill" src={m.image_url} accessibility-label={m.caption || "Khoảnh khắc"} />
            {m.caption ? <text class="mute small">{m.caption}</text> : null}
          </view>
        ))}
      </view>
      {next ? <Button label="Xem thêm" onTap={() => load(next)} /> : null}
    </view>
  );
}

function Row(props: { person: Person; action?: string; onAction?: () => void }) {
  return (
    <view class="row">
      <image class="avatar" mode="aspectFill" src={props.person.profile_picture_url ?? ""} />
      <text class="grow">{fullName(props.person)}</text>
      {props.action && props.onAction ? <Button label={props.action} onTap={props.onAction} /> : null}
    </view>
  );
}

function FriendList(props: { run: Run }) {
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

function Settings(props: { run: Run; onOut: () => void }) {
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
