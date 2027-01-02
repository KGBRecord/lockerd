// Builds the interface into dist/: the screens' ReactLynx tags run on real React.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const here = import.meta.dir;
const repo = resolve(here, "../.."), out = `${repo}/dist`;
const swap = (text: string, from: string, to: string) => {
  const next = text.replace(from, () => to);
  if (next === text) throw new Error(`source changed, no match for ${from}`);
  return next;
};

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


// A release is a `git archive`, which writes the commit into rev.txt; a checkout asks git.
const stamp = readFileSync(`${here}/rev.txt`, "utf8").trim();
const rev = !stamp.startsWith("$") ? stamp : Bun.which("git") ? Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: repo }).stdout.toString().trim() : "";
const sdk = JSON.parse(readFileSync(`${repo}/package.json`, "utf8")).dependencies["locket-sdk"].split("#")[1];

const bundle = await Bun.build({
  entrypoints: [`${here}/ui.tsx`], target: "browser", minify: true,
  define: { "process.env.NODE_ENV": '"production"', __REV__: JSON.stringify(rev), __SDK__: JSON.stringify(sdk) },
  plugins: [{
    name: "v2",
    setup(b) {
      b.onResolve({ filter: /^@lynx-js\/react(\/jsx(-dev)?-runtime)?$/ }, () => ({ path: "react", namespace: "v" }));
      b.onResolve({ filter: /App\.css$/ }, () => ({ path: "none", namespace: "v" }));
      b.onLoad({ filter: /.*/, namespace: "v" }, (a) => ({ contents: { react: REACT, none: "" }[a.path]!, loader: "js" }));
      b.onLoad({ filter: /src\/web\/host\.js$/ }, (a) => ({ contents: gray(readFileSync(a.path, "utf8")), loader: "js" }));
    },
  }],
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const output = async (ext: string) => (await Promise.all(bundle.outputs.filter((o) => o.path.endsWith(ext)).map((o) => o.text()))).join("\n");

// What Lynx's compiler does to App.css, as far as the cascade goes: flex settings become the variables
// its element styles read (so style.css can override them), every selector gets one more class of
// specificity, view/text/image/input are the x- elements, and `page` is the root div.
const declarations = (body: string) => body
  .replace(/(^|;)(\s*)(flex(-direction|-wrap|-grow|-shrink|-basis)?\s*:)/g, "$1$2--$3")
  .replace(/(^|;)(\s*)display\s*:\s*flex\b/g, "$1$2--lynx-display-toggle: var(--lynx-display-flex); --lynx-display: flex; display: flex");
const selector = (s: string) => (s === "page" ? 'div[part="page"]' : `${s.replace(/(^|[\s>+~])(view|text|image|input)(?![\w-])/g, "$1x-$2")}:not([l-e-name])`);
const appCss = readFileSync(`${here}/App.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\})|([^{}]+)\{([^}]*)\}/g, (_, frames, selectors: string, body: string) =>
    frames ?? `${selectors.split(",").map((s) => selector(s.trim())).join(", ")} {${declarations(body)}}`);
// Lynx's element styles: the ones for the page, then the ones Lynx keeps inside its shadow root.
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

// The server fills in %ORIGIN% and %ROBOTS% per request.
const html = swap(gray(readFileSync(`${here}/index.html`, "utf8")), "</head>", `<link rel="stylesheet" href="/app.css?v=${v}">\n<script type="module" src="/app.js?v=${v}"></script>\n</head>`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Minifying drops comments, and the license wants its notice in every copy.
const notice = `/*! Includes React Bits components, MIT + Commons Clause.\n\n${readFileSync(`${here}/react-bits/LICENSE.md`, "utf8")}*/\n`;
await Promise.all([Bun.write(`${out}/index.html`, html), Bun.write(`${out}/app.js`, notice + js), Bun.write(`${out}/app.css`, notice + css)]);
console.log(`dist: app.js ${(js.length / 1024).toFixed(0)} kB, app.css ${(css.length / 1024).toFixed(0)} kB`);
