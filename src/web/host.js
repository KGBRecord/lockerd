/* global __REV__, __SDK__ -- stamped by build.ts */
// Browser side of the screens: does HTTP for them, and owns the media pickers and player. Bundled into app.js.
import { pickLang, tr } from "./i18n.js";
import { editVideo } from "./edit.js";

const lang = pickLang(localStorage.getItem("lk:lang"), navigator);
const t = (key, ...args) => tr(lang, key, ...args);
document.documentElement.lang = lang;
if (lang !== "vi") {
  // The served head stays Vietnamese for crawlers; only the visitor's tab changes.
  document.title = t("Locket web: dùng Locket trên máy tính · lockerd");
  document.querySelector("meta[name=description]").content = t("lockerd là web client không chính thức, mã nguồn mở cho Locket: đăng ảnh và video, xem lại khoảnh khắc, tải ảnh về, nhắn tin và quản lý bạn bè từ trình duyệt.");
}

// The guide is a popup; its Vietnamese text is in the served HTML so search engines read it.
const guideBox = document.getElementById("guide");
if (lang !== "vi") {
  guideBox.replaceChildren(document.getElementById("guide-en").content);
  guideBox.setAttribute("aria-label", "Guide");
}
guideBox.addEventListener("click", ({ target }) => (target === guideBox || target.matches(".guide-close")) && guideBox.close());

let photo = null;
let video = null;
let cut = null; // where the square sits in a video that is not square
let editPending = false;
let live = null;
let poll;
const pickers = new Set();

customElements.define("lk-repo", class extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host{display:flex;gap:8px} a,button{flex:1;border-radius:var(--lk-repo-radius,14px);cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;padding:0 10px;border:1px solid #2a2f45;background:#151826;color:#eef0f7;text-decoration:none;font:600 14px "Be Vietnam Pro",system-ui;transition:border-color .2s,color .2s} a:hover,button:hover{border-color:var(--lk-accent,#f3d98b);color:var(--lk-accent,#f3d98b)} a:focus-visible,button:focus-visible{outline:2px solid var(--lk-accent,#f3d98b);outline-offset:2px} :host{flex-wrap:wrap} small{width:100%;text-align:right;color:var(--lk-accent,#f3d98b);font:600 13px/1.4 "Be Vietnam Pro",system-ui} small b{display:block;padding-right:22%;font-size:22px;animation:point 1s ease-in-out infinite alternate} :host([class]) small{display:none} @keyframes point{to{translate:0 5px}} @media (prefers-reduced-motion:reduce){small b{animation:none}}
    </style><a href="https://github.com/KGBRecord/lockerd" target="_blank" rel="noopener noreferrer" aria-label="${t("Mã nguồn trên GitHub")}"><svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg><span>GitHub</span></a><button type="button" class="guide-open">${t("Hướng dẫn")}</button><p style="width:100%;margin:0;text-align:center;font:500 12px/24px system-ui;color:#999999">by <a href="https://github.com/KGBRecord" target="_blank" rel="noopener noreferrer" style="display:inline;border:0;background:none;padding:0;min-height:0;font:inherit;color:inherit;text-decoration:underline">@KGBRecord</a></p>${this.className === "settings-repo" ? `<p style="width:100%;margin:0;text-align:center;font:500 12px/24px ui-monospace,monospace;color:#999999">${[["lockerd", __REV__], ["locket-sdk", __SDK__]].filter(([, sha]) => sha).map(([name, sha]) => `${name} <a href="https://github.com/KGBRecord/${name}/commit/${sha}" target="_blank" rel="noopener noreferrer" style="display:inline;border:0;background:none;padding:0;min-height:0;font:inherit;color:inherit;text-decoration:underline">${sha}</a>`).join("<br>")}</p>` : ""}`;
    this.shadowRoot.querySelector(".guide-open").addEventListener("click", () => guideBox.showModal());
    // iOS has no install prompt: point at the guide until it has been opened once.
    if (!/iPhone/.test(navigator.userAgent) || navigator.standalone || localStorage.getItem("lk:a2hs")) return;
    const guide = this.shadowRoot.querySelector(".guide-open");
    const hint = document.createElement("small");
    hint.innerHTML = `${t("Thêm vào màn hình chính? Xem ở đây")}<b aria-hidden="true">↓</b>`;
    this.shadowRoot.querySelector("a").before(hint);
    guide.addEventListener("click", () => (localStorage.setItem("lk:a2hs", "1"), hint.remove()));
  }
});

// Our own date picker: the OS one ignores the app's look. Value is yyyy-mm-dd in local time, "" when empty.
const day = (y, m, n) => new Date(y, m, n);
const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
const fmt = (x, options) => x.toLocaleDateString(lang === "vi" ? "vi-VN" : "en-GB", options);
function pickDate(label, value) {
  const today = new Date();
  let [y, m] = (value ? value.split("-").map(Number) : [today.getFullYear(), today.getMonth() + 1]);
  m -= 1;
  let mode = "days";
  let chosen = value;
  const box = document.createElement("dialog");
  box.className = "cal";
  box.setAttribute("aria-label", label);
  const cell = (data, text, extra = "") => `<button type="button" ${data} ${extra}>${text}</button>`;
  const draw = () => {
    const first = y - (((y % 12) + 12) % 12);
    const grid = mode === "days"
      ? `<div class="week">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<span>${fmt(day(2024, 0, n), { weekday: "narrow" })}</span>`).join("")}</div><div class="days">${"<span></span>".repeat((day(y, m, 1).getDay() + 6) % 7)}${Array.from({ length: day(y, m + 1, 0).getDate() }, (_, i) => {
          const v = iso(day(y, m, i + 1));
          return cell(`data-pick="${v}"`, i + 1, `${v === value ? 'aria-pressed="true"' : ""} ${v === iso(today) ? 'aria-current="date"' : ""}`);
        }).join("")}</div>`
      : `<div class="big">${Array.from({ length: 12 }, (_, i) => mode === "months"
          ? cell(`data-month="${i}"`, fmt(day(y, i, 1), { month: "short" }), i === m ? 'aria-pressed="true"' : "")
          : cell(`data-year="${first + i}"`, first + i, first + i === y ? 'aria-pressed="true"' : "")).join("")}</div>`;
    const title = mode === "days" ? fmt(day(y, m, 1), { month: "long", year: "numeric" }) : mode === "months" ? y : `${first} – ${first + 11}`;
    box.innerHTML = `<header>${cell('data-step="-1"', "‹", `aria-label="${t("Trước")}"`)}${cell("data-up", title)}${cell('data-step="1"', "›", `aria-label="${t("Sau")}"`)}</header>${grid}<footer>${cell('data-pick=""', t("Xóa ngày"))}${cell(`data-pick="${iso(today)}"`, t("Hôm nay"))}</footer>`;
  };
  box.onclick = ({ target }) => {
    if (target === box) return box.close();
    const b = target.closest("button");
    if (!b) return;
    const { pick, step, month, year } = b.dataset;
    if (pick !== undefined) return void ((chosen = pick), box.close());
    if (step) [y, m] = mode === "days" ? [day(y, m + Number(step), 1).getFullYear(), day(y, m + Number(step), 1).getMonth()] : [y + Number(step) * (mode === "months" ? 1 : 12), m];
    else if (month) [m, mode] = [Number(month), "days"];
    else if (year) [y, mode] = [Number(year), "months"];
    else mode = mode === "days" ? "years" : "days";
    draw();
    box.querySelector(step ? `[data-step="${step}"]` : "[data-up]").focus();
  };
  draw();
  document.body.append(box);
  // Only a pick changes it: browsers disagree on returnValue after Escape.
  box.showModal();
  return new Promise((done) => (box.onclose = () => (box.remove(), done(chosen))));
}

customElements.define("lk-date", class extends HTMLElement {
  static observedAttributes = ["value", "label"];
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open", delegatesFocus: true }).innerHTML = `<style>
        :host{display:block} button{display:flex;width:100%;box-sizing:border-box;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:0 16px;border:1px solid #2a2f45;border-radius:14px;background:#10121c;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui;cursor:pointer} button.empty{color:#98a0bb} button:focus-visible{outline:2px solid var(--lk-accent,#f3d98b);outline-offset:2px}
      </style><button type="button"><span></span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"/></svg></button>`;
      this.shadowRoot.querySelector("button").addEventListener("click", async () => {
        const before = this.getAttribute("value") ?? "";
        const next = await pickDate(this.getAttribute("label"), before);
        if (next === before) return;
        this.setAttribute("value", next);
        view.sendGlobalEvent("date", [this.getAttribute("label"), next]);
      });
    }
    this.attributeChangedCallback();
  }
  attributeChangedCallback() {
    const button = this.shadowRoot?.querySelector("button");
    if (!button) return;
    const value = this.getAttribute("value") ?? "";
    const text = value ? fmt(day(...value.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0))), { day: "2-digit", month: "2-digit", year: "numeric" }) : t("Chọn ngày");
    button.querySelector("span").textContent = text;
    button.classList.toggle("empty", !value);
    button.setAttribute("aria-label", `${this.getAttribute("label")}: ${text}`);
  }
});

async function readImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap || !/\.hei[cf]$|image\/hei[cf]/i.test(`${file.name} ${file.type}`)) return bitmap;
  const form = new FormData();
  form.set("image", file);
  const res = await fetch("/api/moments/heic", { method: "POST", body: form }).catch(() => null);
  return res?.ok ? createImageBitmap(await res.blob()).catch(() => null) : null;
}

// Pixel by pixel because Safari has no canvas filter.
// ponytail: up to 1.2 MP on the main thread per movement; move to a worker if sliders lag on old phones.
function paint(g, size, { light, contrast, color }) {
  if (light === 1 && contrast === 1 && color === 1) return;
  const image = g.getImageData(0, 0, size, size);
  const d = image.data; // clamps to 0..255 on write
  const tone = (v) => (v * light - 128) * contrast + 128;
  for (let i = 0; i < d.length; i += 4) {
    const r = tone(d[i]), gr = tone(d[i + 1]), b = tone(d[i + 2]);
    const grey = 0.299 * r + 0.587 * gr + 0.114 * b;
    d[i] = grey + (r - grey) * color;
    d[i + 1] = grey + (gr - grey) * color;
    d[i + 2] = grey + (b - grey) * color;
  }
  g.putImageData(image, 0, 0);
}

customElements.define("lk-photo", class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      label{position:relative;display:grid;place-items:center;aspect-ratio:var(--lk-ratio,1);overflow:hidden;text-align:center;border:var(--lk-border,1.5px dashed #4a5170);border-radius:var(--lk-radius,44px);cursor:pointer;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui;background:var(--lk-surface,#141726);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);transition:border-color .2s}
      label b{white-space:nowrap} label:hover,label.over{border-color:var(--lk-accent,#f3d98b)} span b{display:inline-block;margin-bottom:var(--lk-gap,10px);padding:var(--lk-btn,11px 22px);border-radius:999px;background:var(--lk-accent,#f3d98b);color:#221b05} span{color:#98a0bb} label:focus-within{outline:2px solid var(--lk-accent,#f3d98b);outline-offset:3px}
      input[type=file]{position:absolute;inset:0;opacity:0;cursor:pointer} [hidden]{display:none!important}
      .edit{position:relative} canvas{display:block;width:100%;aspect-ratio:var(--lk-ratio,1);object-fit:cover;border-radius:var(--lk-radius,44px);cursor:grab;touch-action:none} canvas:active{cursor:grabbing} canvas:focus-visible{outline:2px solid var(--lk-accent,#f3d98b);outline-offset:3px}
      .tools{position:absolute;inset:10px 10px auto;display:flex;gap:10px;align-items:center;justify-content:flex-end}
      .tools input{flex:1;min-width:0;height:44px;margin:0;padding:0 12px;border-radius:999px;background:#05060acc;accent-color:var(--lk-accent,#f3d98b)} button{min-height:44px;padding:0 14px;border:0;border-radius:999px;background:#05060acc;color:#eef0f7;font:600 13px "Be Vietnam Pro",system-ui;cursor:pointer}
      .adjust{display:grid;gap:4px;margin-top:10px;font:13px "Be Vietnam Pro",system-ui;color:#98a0bb} .adjust div{display:flex;gap:8px} .adjust div button{flex:1;border:1px solid #2a2f45;background:#151826}
      .adjust label{display:grid;grid-template-columns:90px 1fr;place-items:center stretch;min-height:44px;aspect-ratio:auto;overflow:visible;border:0;border-radius:0;background:none;text-align:left;color:inherit;font:inherit} .adjust input{width:100%;min-height:44px;margin:0;accent-color:var(--lk-accent,#f3d98b)}
      :host(.compact) .adjust,:host(.round) .adjust{display:none}
      .shoot{display:none;width:100%;margin-top:10px;border:1px solid #2a2f45;background:#151826} @media (pointer:coarse){.shoot{display:block}} :host(.compact) .shoot,:host(.round) .shoot{display:none}
    </style><label><span style="padding-bottom:var(--lk-pad,0px)"><b>${t("Chọn ảnh")}</b><i style="display:var(--lk-hint,inline);font-style:normal"><br>${t("hoặc kéo thả vào đây")}</i></span><input type="file" accept="image/*,.heic,.heif" aria-label="${t("Chọn ảnh")}"></label>
    <div class="edit" hidden><canvas tabindex="0" role="img" aria-label="${t("Khung cắt ảnh: kéo hoặc dùng phím mũi tên để chỉnh")}"></canvas><div class="tools"><input type="range" min="1" max="4" step="0.01" aria-label="${t("Phóng to")}"><button type="button">${t("Đổi ảnh")}</button><button type="button" class="drop">${t("Bỏ ảnh")}</button></div>
    <div class="adjust"><div><button type="button" data-turn="rotate">${t("Xoay")}</button><button type="button" data-turn="flip">${t("Lật")}</button><button type="button" data-turn="reset">${t("Đặt lại")}</button></div>
    ${[["light", "Sáng"], ["contrast", "Tương phản"], ["color", "Màu"]].map(([name, text]) => `<label>${t(text)}<input type="range" data-tone="${name}" min="0.5" max="1.5" step="0.05" value="1"></label>`).join("")}</div></div>
    <button type="button" class="shoot">${t("Chụp ảnh")}</button><input type="file" class="camera" accept="image/*" capture="environment" hidden>`;
    const input = this.shadowRoot.querySelector("input[type=file]");
    input.onchange = () => input.files[0] && this.pick(input.files[0]);
    // capture opens the phone's own camera, so the photo keeps its full quality.
    const camera = this.shadowRoot.querySelector(".camera");
    camera.onchange = () => camera.files[0] && this.pick(camera.files[0]);
    this.shadowRoot.querySelector(".shoot").onclick = () => ((camera.value = ""), camera.click());
    for (const type of ["dragenter", "dragleave", "drop"]) input.addEventListener(type, () => input.parentElement.classList.toggle("over", type === "dragenter"));
    this.shadowRoot.querySelector("button").onclick = () => ((input.value = ""), input.click());
    this.shadowRoot.querySelector(".drop").onclick = () => {
      this.connectedCallback(); // rebuilds the empty frame and forgets the photo
      view.sendGlobalEvent("picked", ["image", false]);
    };
    const canvas = this.shadowRoot.querySelector("canvas");
    this.shadowRoot.querySelector("[type=range]").oninput = ({ target }) => this.move(0, 0, Number(target.value));
    // One finger (or the mouse) drags, two fingers pinch, the wheel zooms.
    const touches = new Map();
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    canvas.onpointerdown = (e) => (touches.set(e.pointerId, [e.clientX, e.clientY]), canvas.setPointerCapture(e.pointerId));
    canvas.onpointermove = (e) => {
      const from = touches.get(e.pointerId);
      if (!from) return;
      const before = touches.size === 2 ? spread() : 0;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (before) return this.zoomTo((this.zoom * spread()) / before);
      // Screen pixels to source pixels: the frame shows `side` of them across its width.
      const scale = this.side() / canvas.clientWidth;
      this.move((from[0] - e.clientX) * scale, (from[1] - e.clientY) * scale);
    };
    canvas.onpointerup = canvas.onpointercancel = (e) => touches.delete(e.pointerId);
    canvas.onwheel = (e) => (e.preventDefault(), this.zoomTo(this.zoom * Math.exp(-e.deltaY / 500)));
    this.tone = { light: 1, contrast: 1, color: 1 };
    for (const slider of this.shadowRoot.querySelectorAll("[data-tone]")) slider.oninput = () => ((this.tone[slider.dataset.tone] = Number(slider.value)), this.move(0, 0));
    for (const button of this.shadowRoot.querySelectorAll("[data-turn]")) button.onclick = () => this.turnPhoto(button.dataset.turn);
    canvas.onkeydown = (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step) return;
      e.preventDefault();
      this.move((step[0] * this.side()) / 20, (step[1] * this.side()) / 20);
    };
    this.bitmap = null;
    photo = null;
    pickers.add(this);
  }
  disconnectedCallback() {
    pickers.delete(this);
  }
  zoomTo(zoom) {
    const next = Math.min(Math.max(zoom, 1), 4);
    this.shadowRoot.querySelector("[type=range]").value = next;
    this.move(0, 0, next);
  }
  // The source itself is redrawn turned, so cropping and dragging need to know nothing about it.
  turnPhoto(how) {
    const from = how === "reset" ? this.original : this.bitmap;
    const quarter = how === "rotate";
    const source = Object.assign(document.createElement("canvas"), { width: quarter ? from.height : from.width, height: quarter ? from.width : from.height });
    const g = source.getContext("2d");
    g.translate(source.width / 2, source.height / 2);
    if (quarter) g.rotate(Math.PI / 2);
    if (how === "flip") g.scale(-1, 1);
    g.drawImage(from, -from.width / 2, -from.height / 2);
    if (how === "reset") {
      for (const slider of this.shadowRoot.querySelectorAll("[data-tone]")) slider.value = 1;
      this.tone = { light: 1, contrast: 1, color: 1 };
    }
    this.bitmap = source;
    this.x = source.width / 2;
    this.y = source.height / 2;
    this.zoomTo(1);
  }
  side() {
    return Math.min(this.bitmap.width, this.bitmap.height) / this.zoom;
  }
  // Locket photos are square. Shift the frame, keep it inside the picture and re-encode what it shows.
  move(dx, dy, zoom = this.zoom) {
    const { bitmap } = this;
    this.zoom = zoom;
    const side = this.side();
    const clamp = (v, max) => Math.min(Math.max(v, side / 2), max - side / 2);
    this.x = clamp(this.x + dx, bitmap.width);
    this.y = clamp(this.y + dy, bitmap.height);
    const canvas = this.shadowRoot.querySelector("canvas");
    const g = canvas.getContext("2d");
    g.drawImage(bitmap, this.x - side / 2, this.y - side / 2, side, side, 0, 0, canvas.width, canvas.height);
    paint(g, canvas.width, this.tone);
    // ponytail: one encode per movement; the latest one wins. Throttle if dragging stutters on old phones.
    const turn = (this.turn = (this.turn ?? 0) + 1);
    canvas.toBlob((blob) => turn === this.turn && this.bitmap === bitmap && (photo = blob), "image/jpeg", 0.9);
  }
  async pick(file) {
    const note = this.shadowRoot.querySelector("span");
    const bitmap = await readImage(file);
    this.bitmap = this.original = bitmap;
    photo = null;
    this.shadowRoot.querySelector("label").hidden = Boolean(bitmap);
    this.shadowRoot.querySelector(".edit").hidden = !bitmap;
    if (!bitmap) {
      // The earlier photo is gone too, or it would be posted under this message.
      view.sendGlobalEvent("picked", ["image", false]);
      note.textContent = t("Trình duyệt không đọc được ảnh này");
      return;
    }
    const size = Math.min(bitmap.width, bitmap.height, 1080);
    Object.assign(this.shadowRoot.querySelector("canvas"), { width: size, height: size });
    this.shadowRoot.querySelector("[type=range]").value = 1;
    for (const slider of this.shadowRoot.querySelectorAll("[data-tone]")) slider.value = 1;
    this.tone = { light: 1, contrast: 1, color: 1 };
    this.x = bitmap.width / 2;
    this.y = bitmap.height / 2;
    this.move(0, 0, 1);
    view.sendGlobalEvent("picked", ["image", true]);
  }
});

// Lynx has no file input or video element either.
customElements.define("lk-video", class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      label{position:relative;display:block;padding:22px;text-align:center;border:1.5px dashed #4a5170;border-radius:22px;cursor:pointer;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui}
      label:focus-within{outline:2px solid var(--lk-accent,#f3d98b);outline-offset:3px} label input{position:absolute;inset:0;opacity:0;cursor:pointer}
      video,img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:22px;margin-top:10px}
      [type=range]{width:100%;min-height:44px;accent-color:var(--lk-accent,#f3d98b)} [hidden]{display:none}
      output{display:block;margin-top:6px;font-size:13px} .mute[aria-pressed=true]{background:#fff;color:#111} button:disabled{opacity:.5}
      button{width:100%;min-height:44px;margin-top:10px;border:1px solid #2a2f45;border-radius:14px;background:#151826;color:#eef0f7;font:600 13px "Be Vietnam Pro",system-ui;cursor:pointer}
    </style><label><span></span><input type="file" accept="video/mp4,video/quicktime,video/webm,image/gif" aria-label="${t("Chọn video hoặc GIF")}"></label><video controls playsinline hidden></video><img alt="${t("GIF sẽ đăng")}" hidden><input type="range" min="0" max="1" step="0.01" aria-label="${t("Vị trí khung vuông")}" hidden>
      <div class="cutter" hidden><span>${t("Bắt đầu")}</span><input type="range" min="0" step="0.1" aria-label="${t("Bắt đầu")}"><span>${t("Kết thúc")}</span><input type="range" min="0" step="0.1" aria-label="${t("Kết thúc")}"><output></output>
      <button type="button" class="mute" aria-pressed="false">${t("Tắt tiếng")}</button><button type="button" class="apply">${t("Cắt và nén")}</button></div><button type="button" class="drop" hidden>${t("Bỏ tệp đã chọn")}</button>`;
    const [input, slider, from, to] = this.shadowRoot.querySelectorAll("input");
    const [cutter, output, mute, apply] = [".cutter", "output", ".mute", ".apply"].map((s) => this.shadowRoot.querySelector(s));
    const note = this.shadowRoot.querySelector("span");
    const drop = this.shadowRoot.querySelector(".drop");
    drop.onclick = () => ((input.value = ""), input.onchange());
    const [player, still] = [this.shadowRoot.querySelector("video"), this.shadowRoot.querySelector("img")];
    const empty = t("Chọn video hoặc GIF");
    note.textContent = empty;
    // The square slides along the longer side; the preview shows the same cut the server makes.
    const frame = () => {
      for (const view of [player, still]) view.style.objectPosition = `${slider.value * 100}% ${slider.value * 100}%`;
      this.wide && (cut = slider.value);
    };
    // Anything changed here only reaches the post through "Cắt và nén".
    const changed = (seconds) => {
      editPending = true;
      output.textContent = t("Đoạn dài {0} giây", Math.max(0, to.value - from.value).toFixed(1));
      if (seconds !== undefined) player.currentTime = seconds;
    };
    from.oninput = () => changed(Number(from.value));
    to.oninput = () => changed(Number(to.value));
    mute.onclick = () => {
      player.muted = mute.getAttribute("aria-pressed") !== "true";
      mute.setAttribute("aria-pressed", String(player.muted));
      changed();
    };
    apply.onclick = async () => {
      const file = input.files[0];
      const [start, end] = [Number(from.value), Number(to.value)];
      if (end - start < 0.5) return void (output.textContent = t("Đoạn cắt quá ngắn"));
      apply.disabled = true;
      try {
        const edited = await editVideo(file, { start, end, place: Number(slider.value), mute: mute.getAttribute("aria-pressed") === "true" }, (p) => (output.textContent = t("Đang xử lý {0}%", Math.round(p * 100))));
        if (input.files[0] !== file) return; // another file was picked meanwhile
        if (edited.size > 14 * 1024 * 1024) return void (output.textContent = t("Vẫn quá lớn, hãy cắt ngắn hơn"));
        video = edited;
        editPending = false;
        cut = "0.5"; // already square; asking for a crop makes the server write a plain MP4
        output.textContent = t("Xong, còn {0} MB. Bấm Gửi đi.", (edited.size / 1048576).toFixed(1));
        view.sendGlobalEvent("picked", ["video", true]);
      } catch {
        output.textContent = t("Không xử lý được video này. Giữ màn hình mở rồi thử lại.");
      } finally {
        apply.disabled = false;
      }
    };
    const measured = (width, height) => {
      this.wide = width !== height;
      slider.hidden = !this.wide;
      slider.value = 0.5;
      cut = null;
      frame();
    };
    slider.oninput = () => {
      frame();
      if (video && video !== input.files[0]) changed(); // the edited clip has the old square baked in
    };
    player.onloadedmetadata = () => {
      measured(player.videoWidth, player.videoHeight);
      if (!Number.isFinite(player.duration)) return;
      from.max = to.max = player.duration.toFixed(1);
      from.value = 0;
      to.value = to.max;
      changed();
      editPending = false;
      cutter.hidden = false;
      if (!video) output.textContent = t("Video trên 14 MB: chọn đoạn rồi bấm Cắt và nén.");
    };
    still.onload = () => measured(still.naturalWidth, still.naturalHeight);
    input.onchange = () => {
      const file = input.files[0];
      const gif = file?.type === "image/gif";
      const fits = Boolean(file) && file.size <= 14 * 1024 * 1024;
      video = fits ? file : null;
      editPending = false;
      // No file means the picker was emptied, not that one was too big.
      note.textContent = !file ? empty : gif && !fits ? t("Tệp quá lớn (tối đa 14 MB)") : file.name;
      view.sendGlobalEvent("picked", ["video", Boolean(video)]);
      URL.revokeObjectURL(player.src || still.src);
      player.hidden = !file || gif;
      still.hidden = !gif || !fits;
      cutter.hidden = true;
      player.muted = false;
      mute.setAttribute("aria-pressed", "false");
      drop.hidden = !file;
      slider.hidden = true;
      cut = null;
      player.removeAttribute("src");
      still.removeAttribute("src");
      if (file && (!gif || fits)) (gif ? still : player).src = URL.createObjectURL(file);
    };
    video = null;
    cut = null;
    editPending = false;
    pickers.add(this);
  }
  disconnectedCallback() {
    pickers.delete(this);
  }
});

customElements.define("lk-player", class extends HTMLElement {
  static observedAttributes = ["src", "poster"];
  attributeChangedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" }).innerHTML = `<style>video{width:100%;aspect-ratio:1;object-fit:cover;border-radius:26px;background:#1d2133}</style><video controls playsinline preload="metadata" aria-label="${t("Video khoảnh khắc")}"></video>`;
    const player = this.shadowRoot.querySelector("video");
    for (const name of ["src", "poster"]) {
      const value = this.getAttribute(name) ?? "";
      if (value.startsWith("https://") && player.getAttribute(name) !== value) player.setAttribute(name, value);
    }
  }
});

async function request(path, init) {
  try {
    const res = await fetch(path, init);
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } catch {
    return { status: 599, data: { error: "Không gọi được máy chủ" } };
  }
}

const saveLang = (value) => request("/api/me/lang", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: value }) });

const handlers = {
  api: ({ path, body }) => request(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined),
  // Multipart upload of the picked files. A binary reply (optimized video, thumbnail) is downloaded.
  post: async ({ path, fields, files }) => {
    const picked = { image: [photo, "moment.jpg"], video: [video, video?.name] };
    // A cover alone would be posted as a photo.
    if (files.includes("video") && editPending) return { status: 400, data: { error: "Bấm Cắt và nén trước khi gửi" } };
    if (files.includes("video") && !video) return { status: 400, data: { error: "Chưa chọn video" } };
    const form = new FormData();
    for (const kind of files) if (picked[kind][0]) form.set(kind, ...picked[kind]);
    if (![...form.keys()].length) return { status: 400, data: { error: "Chưa chọn tệp" } };
    if (files.includes("video") && cut !== null) {
      form.set("cropX", cut);
      form.set("cropY", cut);
    }
    for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) form.append(key, item);
    try {
      const res = await fetch(path, { method: "POST", body: form });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || type.startsWith("application/json")) return { status: res.status, data: await res.json().catch(() => ({})) };
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement("a"), { href: url, download: `lockerd.${type.split("/")[1]}` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { status: res.status, data: {} };
    } catch {
      return { status: 599, data: { error: "Không gọi được máy chủ" } };
    }
  },
  // The library stores avatars as WebP. A browser that cannot encode it (Safari) falls back to PNG.
  avatar: async () => {
    if (!photo) return { status: 400, data: { error: "Chọn ảnh trước khi đổi" } };
    const bitmap = await createImageBitmap(photo);
    const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    const form = new FormData();
    form.set("image", await new Promise((done) => canvas.toBlob(done, "image/webp", 0.9)), "avatar.webp");
    return request("/api/avatar", { method: "POST", body: form });
  },
  resetPhoto: () => {
    for (const picker of pickers) picker.connectedCallback();
    return true;
  },
  confirm: ({ text, ok }) => window.lkAsk(text, ok),
  look: (value) => {
    localStorage.setItem("lk:look", JSON.stringify(value));
    applyLook();
    return true;
  },
  reload: () => (location.reload(), true),
  // The signed-in account's language wins over this browser's; an account without one adopts this one.
  account: async () => {
    const { status, data } = await request("/api/me/lang");
    if (status !== 200) return false;
    if (!data.lang) await saveLang(lang);
    else if (data.lang !== lang) {
      localStorage.setItem("lk:lang", data.lang);
      location.reload();
    }
    return true;
  },
  // ponytail: a reload redraws every label at once; re-render in place if losing the open tab annoys.
  lang: async ({ lang: next }) => {
    if (next === lang) return true;
    localStorage.setItem("lk:lang", next);
    await saveLang(next); // refused when signed out, which is fine
    location.reload();
    return true;
  },
  // ponytail: preferences live in this browser only; move them to the server if they must follow the account.
  load: ({ key }) => JSON.parse(localStorage.getItem(`lk:${key}`) ?? "null"),
  store: ({ key, value }) => {
    localStorage.setItem(`lk:${key}`, JSON.stringify(value));
    return true;
  },
  // A phone saves into its photo library only through the share sheet.
  save: async ({ url }) => {
    const res = await fetch(`/api/media?url=${encodeURIComponent(url)}`).catch(() => null);
    if (!res?.ok) return { status: res?.status ?? 0, data: (await res?.json().catch(() => null)) ?? { error: "Không tải được tệp" } };
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "locket";
    const file = new File([await res.blob()], name, { type: res.headers.get("content-type") ?? "" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return { status: 200 };
      } catch (e) {
        if (e.name === "AbortError") return { status: 200, cancelled: true };
        // the tap is too old to share: download instead
      }
    }
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return { status: 200 };
  },
  warm: (urls) => {
    for (const url of urls) if (url.startsWith("https://")) new Image().src = url;
    return true;
  },
  // Live chat: one EventSource at a time. "open" also fires after a reconnect, so missed messages get reloaded.
  listen: ({ peer }) => {
    live?.close();
    live = new EventSource(`/api/chat/stream?peer=${encodeURIComponent(peer)}`);
    live.onopen = live.onmessage = () => document.hidden || view.sendGlobalEvent("chat", []); // a hidden page reads nothing, so it sends no receipt
    // Locket's socket can stay silent, so also look every few seconds while the page is on screen.
    clearInterval(poll);
    poll = setInterval(() => document.hidden || view.sendGlobalEvent("chat", []), 4000);
    return true;
  },
  unlisten: () => {
    clearInterval(poll);
    live?.close();
    return true;
  },
};

// A plain element the app is rendered into (ui.tsx), outside any framework's own root.
const view = Object.assign(document.createElement("lynx-view"), { sendGlobalEvent: (name, args) => window.lkSend(name, args) });
window.lkView = view;

// The app's CSS reads these custom properties.
function applyLook() {
  const { accent = "", columns = "0" } = JSON.parse(localStorage.getItem("lk:look") ?? "{}");
  // An account may still have a color saved from before: only the grays apply.
  const vars = { "--lk-accent": ["#c8c8c8", "#9a9a9a"].includes(accent) ? accent : "", "--lk-cols": Number(columns) || "", "--lk-shot": { 2: "48.5%", 3: "31.5%", 4: "23%" }[columns] ?? "" };
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
}
applyLook();
const wide = matchMedia("(min-width: 900px)");
view.globalProps = { wide: wide.matches, lang };
view.onNativeModulesCall = (name, data) => handlers[name]?.(data);
document.body.append(view);
wide.addEventListener("change", () => {
  view.globalProps = { wide: wide.matches, lang };
  view.sendGlobalEvent("wide", [wide.matches]);
});

// Lynx views are not native buttons: give focused ones Enter and Space.
addEventListener("keydown", (event) => {
  const target = event.composedPath()[0];
  if ((event.key === "Enter" || event.key === " ") && target.getAttribute?.("data-button")) {
    event.preventDefault();
    target.click();
  }
});

// The iOS keyboard covers the page and pans it, hiding the back button. Shrink to what is visible
// and tell the app, which drops the tab bar while typing.
let typing = false;
function fit() {
  const open = innerHeight - visualViewport.height > 120;
  if (open !== typing) view.sendGlobalEvent("keyboard", [(typing = open)]);
  const height = open ? `${visualViewport.height}px` : "";
  if (height !== document.body.style.height) {
    document.body.style.height = height;
    view.sendGlobalEvent("resized", []); // a shorter list keeps its old scroll position
  }
  if (open || scrollY) scrollTo(0, 0);
}
// iOS reports the resize before the new height is readable, so look again a few times.
const refit = () => [0, 100, 300, 600, 1000].forEach((ms) => setTimeout(fit, ms));
visualViewport?.addEventListener("resize", refit);
visualViewport?.addEventListener("scroll", fit);
addEventListener("focusin", refit);
addEventListener("focusout", refit);
