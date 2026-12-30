// Builds /v2 into dist/v2: src/app's screens on real React, with ui.tsx standing in for their UI.
// React Bits draws to the DOM, so this cannot be part of the Lynx bundle.
// ponytail: screens are adapted by text swaps that fail the build when the markup changes;
// give the screens a shared UI interface if that breaks often.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript5";

const here = import.meta.dir;
const repo = resolve(here, "../.."), web = `${repo}/src/web`, app = `${repo}/src/app`, out = `${repo}/dist/v2`;
const swap = (text: string, from: RegExp | string, to: string) => {
  const next = text.replace(from, () => to);
  if (next === text) throw new Error(`source changed, no match for ${from}`);
  return next;
};
// a regex from a literal start to a literal end, both included
const span = (a: string, b: string) => new RegExp(`${RegExp.escape(a)}[\\s\\S]*?${RegExp.escape(b)}`);

const SWAPS: Record<string, { use: string; list: [RegExp | string, string][] }> = {
  "App.tsx": { use: "Nav, Status", list: [
    [span(`{auth === "in" && (wide || !typing) ? (`, `) : null}\n      <scroll-view key={tab}`), `{auth === "in" && (wide || !typing) ? <Nav tabs={TABS} icons={ICONS} tab={tab} go={go} unread={unread} wide={wide} me={me} onOut={logout} /> : null}\n      <scroll-view key={tab}`],
    [span(`{status ? <view class="status">`, `: null}`), `<Status text={status ? msg(status) : ""} busy={status === "Đang xử lý…"} />`],
    ["<view class={`app ${lang()}", "<view data-tab={auth === \"in\" ? tab : \"\"} class={`app ${lang()}"],
  ] },
  "screens/Upload.tsx": { use: "Seg, Pick, Picker, Card", list: [
    [`<view class="card note">`, `<Card className="note">`],
    [`</view>\n      {kind === "video" ? (\n        <view class="card squeeze">`, `</Card>\n      {kind === "video" ? (\n        <Card className="squeeze">`],
    [`value={compress} onPick={setCompress} />\n        </view>`, `value={compress} onPick={setCompress} />\n        </Card>`],
    [`<view class="card audience">`, `<Card className="audience">`],
    [`</view>\n      <Button label={t("Gửi đi")}`, `</Card>\n      <Button label={t("Gửi đi")}`],
    [span("function Choices(props", "\n  );\n}"), `function Choices(props: any) {\n  return <Seg label={props.label} wrap={props.wrap} options={props.options.map(([id, label]: string[]) => [id, t(label!)])} value={props.value} onPick={props.onPick} />;\n}`],
    [`options={[["image", "Ảnh"], ["video", "Video"]]}`, `label="Media" options={[["image", "Ảnh"], ["video", "Video"]]}`],
    [`<lk-video key={\`v\${round}\`} class="frame" />`, `<Picker tag="lk-video" key={\`v\${round}\`} class="frame" />`],
    [`<lk-photo key="photo" class="frame" />`, `<Picker tag="lk-photo" key="photo" class="frame" />`],
    [span(`<view class="chips">\n          {common.map`, "</view>"), `<Seg wrap label={t("Kiểu ghi chú")} options={common.map((n) => [n.value, noteLabel(n.name)])} value={noteType} onPick={setNoteType} />`],
    [`options={PRIORITIES}`, `label={t("Nén video")} options={PRIORITIES}`],
    [`options={[["true",`, `wrap label={t("Nén video")} options={[["true",`],
    [span(`<view class="faces">\n          {AUDIENCES`, "</view>"), `<Seg wrap label={t("Ai được xem")} options={AUDIENCES.map(([id, label, glyph]) => [id, \`\${glyph} \${t(label)}\`])} value={audience} onPick={choose} />`],
    [`<Face key={p.uid}`, `<Pick key={p.uid}`],
    [`options={COLORS}`, `wrap label={t("Màu nền")} options={COLORS}`],
    [`options={TEXT_COLORS}`, `wrap label={t("Màu chữ")} options={TEXT_COLORS}`],
  ] },
  "screens/Photos.tsx": { use: "Seg, Tile, Card", list: [
    [`<view class="card bar">\n          <Field label={t("Từ ngày")}`, `<Card className="bar">\n          <Field label={t("Từ ngày")}`],
    [`onTap={() => between(me, start, end)} />\n        </view>`, `onTap={() => between(me, start, end)} />\n        </Card>`],
    [`<view class="card bar">\n          <Field label={t("Tuần`, `<Card className="bar">\n          <Field label={t("Tuần`],
    [`year: year.trim() })}\`)} />\n        </view>`, `year: year.trim() })}\`)} />\n        </Card>`],
    [span(`<view class="chips seg">`, "</view>"), `<Seg label={t("Khoảnh khắc")} options={MODES.map(([id, label]) => [id, t(label)])} value={mode} onPick={(v) => switchTo(v as Mode)} />`],
    [span(`<view class="shot-open"`, "</view>"), `<view class="shot-open">\n                <Tile src={picture(m)} label={t("Xem {0}", m.caption || t("khoảnh khắc"))} note={[friends.find((p) => p.uid === (m.user_uid ?? m.user))?.first_name, m.caption, ago(m.created_at || when(m))].filter(Boolean).join(" · ")} badge={m.video_url ? "▶ Video" : undefined} onTap={() => viewable && setOpen(m)} />\n              </view>`],
  ] },
  "screens/Chat.tsx": { use: "Card, Swipe", list: [
    [span("<view key={key} class={`row contact", `data-button="1">`), "<view key={key}><Swipe label={nameOf(uid)} actions={conversation ? [[\"no\", \"Đọc ẩn\", \"◌\"], [\"yes\", \"Đánh dấu đã đọc\", \"✓\"]].map(([receipt, label, icon]) => ({ id: receipt!, label: t(label!), icon, onSelect: () => void props.run(async () => { await api(\"/api/chat/read\", { receipt, conversation, peer: uid ?? undefined }); await loadList(); }, \"Đã đánh dấu đã đọc.\") })) : []}><Card className={`contact-card ${target && target.peer === uid ? \"current\" : \"\"}`}><view class={`row contact ${target && target.peer === uid ? \"current\" : \"\"}`} bindtap={() => open(uid, conversation)} {...{ tabindex: 0 }} accessibility-element accessibility-label={t(\"Mở trò chuyện với {0}\", nameOf(uid))} accessibility-trait=\"button\" data-button=\"1\">"],
    [`      </view>\n    </view>\n  );\n  const quiet`, `      </view>\n    </view></Card></Swipe></view>\n  );\n  const quiet`],
  ] },
  "screens/Friends.tsx": { use: "Card, Swipe", list: [
    [span(`<Row key={p.uid} person={p} action={action}`, `</Row>`), `<Row key={p.uid} person={p} action={action} onAction={onAction} more={[[t("Xem"), () => view(\`uid=\${encodeURIComponent(p.uid)}\`)], [t("Chặn"), () => block(p)]]} />`],
    [span(`{data.incoming.length ? <text class="h2">`, `onTap={acceptAll} /> : null}`), `{data.incoming.length ? <view class="req-head"><text class="h2">{\`\${t("Lời mời")} (\${data.incoming.length})\`}</text>{data.incoming.length > 1 ? <Button label={t("Đồng ý tất cả")} kind="small" onTap={acceptAll} /> : null}</view> : null}`],
    [`<view class="card">\n          <Row person={found}`, `<Card>\n          <Row person={found}`],
    [`</view>\n        </view>\n      ) : null}\n      {profile ?`, `</view>\n        </Card>\n      ) : null}\n      {profile ?`],
    [span(`<view class="card">\n          <Row person={profile}`, "</view>\n      ) : null}"), `<Card>\n          <Row person={profile} action={t("Đóng")} onAction={() => setProfile(null)} />\n          <text class="mute">{[profile.username && \`@\${profile.username}\`, profile.uid].filter(Boolean).join(" · ")}</text>\n        </Card>\n      ) : null}`],
    [`<view key={g?.uid ?? g?.id ?? String(i)} class="card">`, `<Card key={g?.uid ?? g?.id ?? String(i)}>`],
    [`: readable(g)}</text>\n          </view>`, `: readable(g)}</text>\n          </Card>`],
    [`<view key={p.uid} class="pc">`, `<Swipe key={p.uid} phoneOnly label={fullName(p)} actions={[{ id: "remove", label: t("Xóa|bạn"), icon: "✕", onSelect: () => remove(p) }, { id: "hide", label: t(hidden.includes(p.uid) ? "Hiện" : "Ẩn"), icon: "◐", onSelect: () => hide(p) }, { id: "view", label: t("Xem"), icon: "◎", onSelect: () => view(\`uid=\${encodeURIComponent(p.uid)}\`) }, { id: "block", label: t("Chặn"), icon: "⊘", onSelect: () => block(p) }]}><Card className="friend"><view class="pc">`],
    [`</Fold>\n            </view>\n          ))}`, `</Fold>\n            </view></Card></Swipe>\n          ))}`],
  ] },
  "screens/Settings.tsx": { use: "ACCENTS, accentLabel, Seg, Switch, Picker", list: [
    [span(`<view class={\`seen`, "</view>\n      </view>"), `<Switch label={t("Gửi “đã xem”")} on={on} onTap={toggle} />`],
    [span(`<view class="chips">\n        <Button label={t("Cho tìm")}`, "</view>"), `<Seg label={t("Tìm kiếm")} options={[["on", t("Cho tìm")], ["off", t("Không cho")]]} value={allow === null ? "none" : allow ? "on" : "off"} onPick={(v) => pick(v === "on")} />`],
    [span(`<view class="chips">{COLUMNS`, "</view>"), `<Seg label={t("Số ảnh mỗi hàng")} options={COLUMNS.map(([id, label]) => [id, t(label)])} value={look.columns} onPick={(id) => pick({ ...look, columns: id })} />`],
    [span(`<view class="chips">{ACCENTS`, "</view>"), `<Seg wrap label={t("Màu nhấn")} options={ACCENTS.map(([id, label]) => [id, t(label)])} value={look.accent} onPick={(id) => pick({ ...look, accent: id })} />`],
    [span(`const ACCENTS = [`, `] as const;`), ``],
    [`<lk-photo class="frame compact" />`, `<Picker tag="lk-photo" class="frame compact" />`],
    [`<lk-photo class="frame round" />`, `<Picker tag="lk-photo" class="frame round" />`],
    [`ACCENTS.map(([id, label]) => [id, t(label)])`, `ACCENTS.map(([id, label]) => [id, accentLabel(label)])`],
  ] },
  "screens/Moment.tsx": { use: "Card, Heart", list: [
    [`{REACTIONS.map((emoji) =>`, `<Heart onLike={async () => { let ok = false; await props.run(async () => { await api("/api/moments/react", { id, reaction: REACTIONS[0] }); ok = true; }, "Đã thả cảm xúc."); return ok; }} />\n            {REACTIONS.slice(1).map((emoji) =>`],
    [`<view class="card">\n          <Button label={t("Ai đã xem")}`, `<Card>\n          <Button label={t("Ai đã xem")}`],
    [`onTap={remove} />\n        </view>\n      ) : (\n        <view class="card">`, `onTap={remove} />\n        </Card>\n      ) : (\n        <Card>`],
    [`act("viewed", {}, "Đã đánh dấu.")} />\n        </view>`, `act("viewed", {}, "Đã đánh dấu.")} />\n        </Card>`],
  ] },
  "screens/Login.tsx": { use: "Card", list: [
    ["<view class={`card ${props.add ? \"\" : \"login\"}`}>", "<Card className={props.add ? \"\" : \"login\"}>"],
    [`<lk-repo />}\n    </view>`, `<lk-repo />}\n    </Card>`],
  ] },
};

// ReactLynx puts a <lynx-wrapper> around every dynamic slot that has siblings; the app's CSS counts on it.
function wrapSlots(source: string, file: string) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const marks: [number, string][] = [];
  const tag = (n: any) => (ts.isJsxElement(n) ? n.openingElement : n).tagName.getText();
  const isHost = (n: any) => (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && /^[a-z]/.test(tag(n));
  const visit = (n: any) => {
    if (ts.isJsxElement(n) && /^[a-z]/.test(tag(n)) && tag(n) !== "text") {
      const kids = n.children.filter((c: any) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces) && !(ts.isJsxExpression(c) && !c.expression));
      if (kids.length > 1) for (const c of kids) if (!isHost(c) && !ts.isJsxText(c)) marks.push([c.getStart(), "<lynx-wrapper>"], [c.getEnd(), "</lynx-wrapper>"]);
    }
    n.forEachChild(visit);
  };
  visit(tree);
  for (const [at, t] of marks.sort((a, b) => b[0] - a[0])) source = source.slice(0, at) + t + source.slice(at);
  return source;
}
const applied = new Set<string>();
function screen(path: string) {
  let source = readFileSync(path, "utf8");
  const rule = SWAPS[path.slice(app.length + 1)];
  const jsx = "/** @jsxImportSource @lynx-js/react */\n"; // Bun skips the app's tsconfig for some of these files
  if (!rule) return jsx + source;
  applied.add(path);
  for (const [from, to] of rule.list) source = swap(source, from, to);
  return jsx + wrapSlots(`import { ${rule.use} } from "v2";\n${source}`, path);
}

// @lynx-js/react on the web: React, with the app's tags mapped to Lynx's own web elements.
const REACT = `
import { createElement, useEffect, useRef } from "react";
export { Fragment, useState, useEffect, useRef } from "react";
export function useLynxGlobalEventListener(name, fn) {
  const last = useRef(fn); last.current = fn;
  useEffect(() => window.lkOn(name, (...a) => last.current(...a)), [name]);
}
const TAGS = { view: "x-view", text: "x-text", image: "x-image", input: "x-input", svg: "x-svg" };
const hooked = new WeakMap();
function listen(props) {
  return (el) => {
    if (!el) return;
    if (!hooked.has(el)) {
      // web-elements names typing "lynxinput"; the plain "input" carries no value
      el.addEventListener("lynxinput", (e) => hooked.get(el).bindinput?.(e));
      el.addEventListener("confirm", (e) => hooked.get(el).bindconfirm?.(e)); // the Enter key, with its value
      if (props.binduiappear) new IntersectionObserver(([x]) => x.isIntersecting && hooked.get(el).binduiappear?.()).observe(el.firstElementChild ?? el);
    }
    hooked.set(el, props);
  };
}
export function jsx(type, props, key) {
  if (typeof type !== "string") return createElement(type, { ...props, key });
  const { children, bindtap, bindinput, bindconfirm, binduiappear, ...rest } = props;
  if (bindtap) rest.onClick = bindtap;
  if (rest["accessibility-label"]) rest["aria-label"] = rest["accessibility-label"];
  if (rest["accessibility-trait"]) rest.role = rest["accessibility-trait"];
  if (bindinput || bindconfirm || binduiappear) rest.ref = listen({ bindinput, bindconfirm, binduiappear });
  const kids = type === "text" ? [children].flat(9).map((c, i) => (typeof c === "string" || typeof c === "number" ? createElement("raw-text", { key: i, text: String(c) }) : c)) : children;
  const tag = TAGS[type] ?? type;
  return Array.isArray(kids) ? createElement(tag, { ...rest, key }, ...kids) : createElement(tag, { ...rest, key }, kids);
}
export const jsxs = jsx, jsxDEV = jsx;
`;

// Black and white: every hex color of the page, app and host CSS becomes its luminance gray.
const luma = (r: number, g: number, b: number) => Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
const gray = (css: string) => css.replace(/rgb(a?)\((\d+), ?(\d+), ?(\d+)/g, (_, a, r, g, b) => `rgb${a}(${Array(3).fill(luma(+r, +g, +b)).join(", ")}`).replace(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi, (_, h: string) => {
  if (h.length < 6) h = [...h].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `#${luma(r!, g!, b!).toString(16).padStart(2, "0").repeat(3)}${h.slice(6)}`;
});


// host.js runs as it is, apart from loading Lynx, its confirmation and colored accents.
let host = gray(readFileSync(`${web}/host.js`, "utf8"));
host = swap(host, /^import "\/lynx-web[^\n]*$/m, `import { pickLang, tr } from "${web}/i18n.js";`);
host = swap(host, /^const build = [^\n]*\nconst \{ pickLang, tr \} = [^\n]*$/m, `const build = "";`);
host = swap(host, `document.createElement("lynx-view")`, `Object.assign(document.createElement("lynx-view"), { updateGlobalProps(p) { this.globalProps = p; }, sendGlobalEvent: (n, a) => window.lkSend(n, a) });\nwindow.lkView = view;\n// No shadow root: React Bits CSS and focus handling then work as written.\nObject.defineProperty(view, "shadowRoot", { value: view })`);
host = swap(host, `confirm: ({ text, ok }) => ask(text, ok),`, `confirm: ({ text, ok }) => window.lkAsk(text, ok),`);
// The accent is shared with /, where it may be a color.
host = swap(host, `"--lk-accent": accent,`, `"--lk-accent": ["#c8c8c8", "#9a9a9a"].includes(accent) ? accent : "",`);

const bundle = await Bun.build({
  entrypoints: [`${here}/ui.tsx`], target: "browser", minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "v2",
    setup(b) {
      b.onResolve({ filter: /^host$/ }, () => ({ path: "host", namespace: "v" }));
      b.onResolve({ filter: /^@lynx-js\/react(\/jsx(-dev)?-runtime)?$/ }, () => ({ path: "react", namespace: "v" }));
      // The screens' ui module is ours; ours still reaches the real one.
      b.onResolve({ filter: /^(v2|\.\.?\/ui)$/ }, (a) => (a.path === "v2" || a.importer.includes("/src/app/") ? { path: `${here}/ui.tsx` } : undefined));
      b.onResolve({ filter: /App\.css$/ }, () => ({ path: "none", namespace: "v" }));
      b.onLoad({ filter: /.*/, namespace: "v" }, (a) => ({ contents: { host, react: REACT, none: "" }[a.path]!, loader: "js" }));
      b.onLoad({ filter: /src\/app\/.*\.tsx$/ }, (a) => ({ contents: screen(a.path), loader: "tsx" }));
    },
  }],
});
if (!bundle.success) throw new AggregateError(bundle.logs);
if (applied.size !== Object.keys(SWAPS).length) throw new Error(`only ${applied.size} of ${Object.keys(SWAPS).length} screens were adapted`);
const output = async (ext: string) => (await Promise.all(bundle.outputs.filter((o) => o.path.endsWith(ext)).map((o) => o.text()))).join("\n");

// What Lynx's compiler does to App.css, as far as the cascade goes: flex settings become the variables
// its element styles read (so style.css can override them), every selector gets one more class of
// specificity, view/text/image/input are the x- elements, and `page` is the root div.
const declarations = (body: string) => body
  .replace(/(^|;)(\s*)(flex(-direction|-wrap|-grow|-shrink|-basis)?\s*:)/g, "$1$2--$3")
  .replace(/(^|;)(\s*)display\s*:\s*flex\b/g, "$1$2--lynx-display-toggle: var(--lynx-display-flex); --lynx-display: flex; display: flex");
const selector = (s: string) => (s === "page" ? 'div[part="page"]' : `${s.replace(/(^|[\s>+~])(view|text|image|input)(?![\w-])/g, "$1x-$2")}:not([l-e-name])`);
const appCss = readFileSync(`${app}/App.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\})|([^{}]+)\{([^}]*)\}/g, (_, frames, selectors: string, body: string) =>
    frames ?? `${selectors.split(",").map((s) => selector(s.trim())).join(", ")} {${declarations(body)}}`);
// Lynx's element styles: the ones the page gets, then the ones / has inside its shadow root.
const webCore = resolve(Bun.resolveSync("@lynx-js/web-core/package.json", repo), "..");
const inShadow = await Bun.build({ entrypoints: [`${webCore}/css/in_shadow.css`] });
if (!inShadow.success) throw new AggregateError(inShadow.logs);
const lynxCss = `${readFileSync(Bun.resolveSync("@lynx-js/web-core/client.prod.css", repo), "utf8")}\n${await inShadow.outputs[0]!.text()}`.replace(/:host\(([^)]*)\)/g, "lynx-view$1").replace(/:host/g, "lynx-view");
const [pageCss, inApp] = readFileSync(`${here}/style.css`, "utf8").split("/* @app */");
const css = [
  gray(`${lynxCss}\n${appCss}\n.wide .fit > lynx-wrapper > .stack { flex: 1; height: auto; min-height: 0; }`),
  gray(await output(".css")), inApp, pageCss,
].join("\n");
const js = await output(".js");
const v = Bun.hash(js + css).toString(36);

// The same page as / (styles, guide popup), without what is only for search engines.
const html = gray(readFileSync(`${web}/index.html`, "utf8"))
  .replace(/^\s*<(link rel="(manifest|canonical)"|link rel="stylesheet" href="\/lynx-web|meta (property|name="twitter)|script type="application\/ld\+json"|script type="module")[^\n]*\n/gm, "")
  .replace("%ROBOTS%", "noindex")
  .replace("</head>", () => `<link rel="stylesheet" href="/v2/app.css?v=${v}">\n<script type="module" src="/v2/app.js?v=${v}"></script>\n</head>`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Minifying drops comments, and the license wants its notice in every copy.
const notice = `/*! Includes React Bits components, MIT + Commons Clause.\n\n${readFileSync(`${here}/react-bits/LICENSE.md`, "utf8")}*/\n`;
await Promise.all([Bun.write(`${out}/index.html`, html), Bun.write(`${out}/app.js`, notice + js), Bun.write(`${out}/app.css`, notice + css)]);
console.log(`dist/v2: app.js ${(js.length / 1024).toFixed(0)} kB, app.css ${(css.length / 1024).toFixed(0)} kB`);
