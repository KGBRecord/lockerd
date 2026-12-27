// Browser side of the Lynx app: mounts <lynx-view>, does HTTP for it, and owns the photo picker.
import "/lynx-web/static/js/client.js";

let photo = null;
const pickers = new Set();

customElements.define("lk-photo", class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      label{position:relative;display:grid;place-items:center;aspect-ratio:1;overflow:hidden;text-align:center;border:1.5px dashed #4a5170;border-radius:44px;cursor:pointer;color:#eef0f7;font:15px "Be Vietnam Pro",system-ui;background:radial-gradient(circle at 72% 22%,#f3d98b33 0 9%,transparent 30%),linear-gradient(165deg,#222949,#141726 70%);animation:breathe 5s ease-in-out infinite;transition:transform .3s}
      label:hover,label.over{transform:scale(1.02)} label:focus-within{outline:2px solid #f3d98b;outline-offset:3px}
      input{position:absolute;inset:0;opacity:0;cursor:pointer} img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover} [hidden]{display:none}
      @keyframes breathe{50%{box-shadow:0 0 70px -8px #f3d98b55;border-color:#8a90b8}} @media(prefers-reduced-motion:reduce){label{animation:none;transition:none}}
    </style><label><span><b>Chọn ảnh</b><br>hoặc kéo thả vào đây</span><img alt="Ảnh sẽ đăng" hidden><input type="file" accept="image/*" aria-label="Chọn ảnh"></label>`;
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
    if (!bitmap) return void (note.textContent = "Trình duyệt không đọc được ảnh này");
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(side, 1080);
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    photo = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.9));
    const preview = this.shadowRoot.querySelector("img");
    URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(photo);
    preview.hidden = false;
    note.hidden = true;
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
  post: ({ caption, audience, to }) => {
    if (!photo) return { status: 400, data: { error: "Chưa có ảnh" } };
    const form = new FormData();
    form.set("image", photo, "moment.jpg");
    form.set("caption", caption);
    form.set("audience", audience);
    for (const uid of to) form.append("to", uid);
    return request("/api/moments", { method: "POST", body: form });
  },
  // The library stores avatars as WebP. A browser that cannot encode it (Safari) falls back to PNG.
  avatar: async () => {
    if (!photo) return { status: 400, data: { error: "Chưa có ảnh" } };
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
