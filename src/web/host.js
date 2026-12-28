// Browser side of the Lynx app: mounts <lynx-view>, does HTTP for it, and owns the media pickers and player.
import "/lynx-web/static/js/client.js";

let photo = null;
let video = null;
let live = null;
const pickers = new Set();

customElements.define("lk-repo", class extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host{display:block;text-align:center} a{display:inline-block;padding:12px;color:#98a0bb;font:13px "Be Vietnam Pro",system-ui} a:hover{color:#f3d98b} a:focus-visible{outline:2px solid #f3d98b;border-radius:8px}
    </style><a href="https://github.com/KGBRecord/lockerd" target="_blank" rel="noopener noreferrer">Mã nguồn trên GitHub</a>`;
  }
});

customElements.define("lk-photo", class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      label{position:relative;display:grid;place-items:center;aspect-ratio:var(--lk-ratio,1);overflow:hidden;text-align:center;border:1.5px dashed #4a5170;border-radius:var(--lk-radius,44px);cursor:pointer;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui;background:#141726;transition:border-color .2s}
      label:hover,label.over{border-color:#f3d98b} span b{display:inline-block;margin-bottom:10px;padding:11px 22px;border-radius:999px;background:#f3d98b;color:#221b05} span{color:#98a0bb} label:focus-within{outline:2px solid #f3d98b;outline-offset:3px}
      input{position:absolute;inset:0;opacity:0;cursor:pointer} img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover} [hidden]{display:none}
    </style><label><span style="padding-bottom:var(--lk-pad,0px)"><b>Chọn ảnh</b><br>hoặc kéo thả vào đây</span><img alt="Ảnh sẽ đăng" hidden><input type="file" accept="image/*" aria-label="Chọn ảnh"></label>`;
    const input = this.shadowRoot.querySelector("input");
    input.onchange = () => input.files[0] && this.pick(input.files[0]);
    for (const type of ["dragenter", "dragleave", "drop"]) input.addEventListener(type, () => input.parentElement.classList.toggle("over", type === "dragenter"));
    photo = null;
    pickers.add(this);
  }
  disconnectedCallback() {
    pickers.delete(this);
  }
  // Locket photos are square; cropping here keeps the upload small and the preview honest.
  async pick(file) {
    const note = this.shadowRoot.querySelector("span");
    const bitmap = await createImageBitmap(file).catch(() => null);
    const preview = this.shadowRoot.querySelector("img");
    if (!bitmap) {
      // Drop the earlier photo too, or the message stays hidden and the old one gets posted.
      photo = null;
      view.sendGlobalEvent("picked", ["image", false]);
      preview.hidden = true;
      note.hidden = false;
      note.textContent = "Trình duyệt không đọc được ảnh này";
      return;
    }
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(side, 1080);
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    photo = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.9));
    view.sendGlobalEvent("picked", ["image", true]);
    URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(photo);
    preview.hidden = false;
    note.hidden = true;
  }
});

// Lynx has no file input or video element either.
customElements.define("lk-video", class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      label{position:relative;display:block;padding:22px;text-align:center;border:1.5px dashed #4a5170;border-radius:22px;cursor:pointer;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui}
      label:focus-within{outline:2px solid #f3d98b;outline-offset:3px} input{position:absolute;inset:0;opacity:0;cursor:pointer} video{width:100%;border-radius:22px;margin-top:10px} [hidden]{display:none}
    </style><label><span>Chọn video (MP4, MOV, WebM; tối đa 14 MB)</span><input type="file" accept="video/mp4,video/quicktime,video/webm" aria-label="Chọn video"></label><video controls playsinline hidden></video>`;
    const input = this.shadowRoot.querySelector("input");
    input.onchange = () => {
      const file = input.files[0];
      const note = this.shadowRoot.querySelector("span");
      const preview = this.shadowRoot.querySelector("video");
      video = file && file.size <= 14 * 1024 * 1024 ? file : null;
      // No file means the picker was emptied, not that one was too big.
      note.textContent = video ? file.name : file ? "Video quá lớn (tối đa 14 MB)" : "Chọn video (MP4, MOV, WebM; tối đa 14 MB)";
      view.sendGlobalEvent("picked", ["video", Boolean(video)]);
      URL.revokeObjectURL(preview.src);
      preview.hidden = !video;
      if (video) preview.src = URL.createObjectURL(video);
    };
    video = null;
    pickers.add(this);
  }
  disconnectedCallback() {
    pickers.delete(this);
  }
});

customElements.define("lk-player", class extends HTMLElement {
  static observedAttributes = ["src", "poster"];
  attributeChangedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" }).innerHTML = `<style>video{width:100%;aspect-ratio:1;object-fit:cover;border-radius:26px;background:#1d2133}</style><video controls playsinline preload="metadata" aria-label="Video khoảnh khắc"></video>`;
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

const handlers = {
  api: ({ path, body }) => request(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined),
  // Multipart upload of the picked files. A binary reply (optimized video, thumbnail) is downloaded.
  post: async ({ path, fields, files }) => {
    const picked = { image: [photo, "moment.jpg"], video: [video, video?.name] };
    // A cover alone would be posted as a photo.
    if (files.includes("video") && !video) return { status: 400, data: { error: "Chưa chọn video" } };
    const form = new FormData();
    for (const kind of files) if (picked[kind][0]) form.set(kind, ...picked[kind]);
    if (![...form.keys()].length) return { status: 400, data: { error: "Chưa chọn tệp" } };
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
  confirm: ({ text }) => confirm(text),
  warm: (urls) => {
    for (const url of urls) if (url.startsWith("https://")) new Image().src = url;
    return true;
  },
  // Live chat: one EventSource at a time. "open" also fires after a reconnect, so missed messages get reloaded.
  listen: ({ peer }) => {
    live?.close();
    live = new EventSource(`/api/chat/stream?peer=${encodeURIComponent(peer)}`);
    live.onopen = live.onmessage = () => view.sendGlobalEvent("chat", []);
    return true;
  },
  unlisten: () => {
    live?.close();
    return true;
  },
};

const view = document.createElement("lynx-view");
const wide = matchMedia("(min-width: 900px)");
view.globalProps = { wide: wide.matches };
view.nativeModulesMap = {
  bridge: URL.createObjectURL(new Blob(["export default (_, send) => ({ call(name, data, done) { Promise.resolve(send(name, data)).then(done); } });"], { type: "text/javascript" })),
};
view.onNativeModulesCall = (name, data) => handlers[name]?.(data);
view.addEventListener("error", (event) => console.error("lynx", event.detail?.error));
view.setAttribute("url", "/main.web.bundle");
document.body.append(view);
wide.addEventListener("change", () => {
  view.updateGlobalProps({ wide: wide.matches });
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
