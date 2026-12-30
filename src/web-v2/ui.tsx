// /v2: the app's own screens with its UI replaced by React Bits components. build.ts bundles this.
// React Bits (c) 2026 David Haz, MIT + Commons Clause: react-bits/LICENSE.md
import "./shim.js";
import "@lynx-js/web-elements/all";
import "host";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "../app/App";
import { call } from "../app/api";
import { lang, t as shared } from "../app/i18n";
import { fullName, type Person } from "../app/ui";
import Aurora from "./react-bits/Backgrounds/Aurora/Aurora";
import ParticleText from "./react-bits/TextAnimations/ParticleText/ParticleText";
import Galaxy from "./react-bits/Backgrounds/Galaxy/Galaxy";
import Lightfall from "./react-bits/Backgrounds/Lightfall/Lightfall";
import SoftAurora from "./react-bits/Backgrounds/SoftAurora/SoftAurora";
import Silk from "./react-bits/Backgrounds/Silk/Silk";
import CircularGallery from "./react-bits/Components/CircularGallery/CircularGallery";
import SplashCursor from "./react-bits/Animations/SplashCursor/SplashCursor";
import SplitText from "./react-bits/TextAnimations/SplitText/SplitText";
import ClickSpark from "./react-bits/Animations/ClickSpark/ClickSpark";
import Dock from "./react-bits/Components/Dock/Dock";
import SpotlightCard from "./react-bits/Components/SpotlightCard/SpotlightCard";
import SpecularButton from "./react-bits/Components/SpecularButton/SpecularButton";
import TiltedCard from "./react-bits/Components/TiltedCard/TiltedCard";
import CurvedInput from "./react-bits/Components/CurvedInput/CurvedInput";
import Counter from "./react-bits/Components/Counter/Counter";
import GlareHover from "./react-bits/Animations/GlareHover/GlareHover";
import ShinyText from "./react-bits/TextAnimations/ShinyText/ShinyText";
import RubberSegment from "./react-bits/Micro/RubberSegment/RubberSegment";
import JellyRadio from "./react-bits/Micro/JellyRadio/JellyRadio";
import SquishSwitch from "./react-bits/Micro/SquishSwitch/SquishSwitch";
import SpringCheck from "./react-bits/Micro/SpringCheck/SpringCheck";
import SwipeToast from "./react-bits/Micro/SwipeToast/SwipeToast";
import LatticeLoader from "./react-bits/Micro/LatticeLoader/LatticeLoader";
import HoldButton from "./react-bits/Micro/HoldButton/HoldButton";
import SlingButton from "./react-bits/Micro/SlingButton/SlingButton";
import WakeSlider from "./react-bits/Micro/WakeSlider/WakeSlider";

export { lang } from "../app/i18n";
export { Field, fullName, ago, type Person, type Run } from "../app/ui";

const INK = "#f0f0f0", PANEL = "#1d1d1d", DARK = "#1b1b1b";
// Texts only /v2 has. Kept here so the Lynx bundle of / does not change.
const EN: Record<string, string> = {
  "Bạc": "Silver",
  "Xám": "Gray",
  "Giữ nút để xác nhận.": "Press and hold to confirm.",
  "Giới thiệu lockerd": "About lockerd",
  "Khoảnh khắc Locket, ngay trên web.": "Your Locket moments, on the web.",
};
const t = (key: string, ...args: (string | number)[]) => (lang() === "en" && EN[key]) || shared(key, ...args);

// The page stays black and white; the accent setting offers grays instead of colors.
export const ACCENTS = [["", "Trắng"], ["#c8c8c8", "Bạc"], ["#9a9a9a", "Xám"]] as const;
export const accentLabel = (label: string) => t(label);
const TAB_IDS = ["upload", "photos", "chat", "friends", "settings"];

// --- replacements for the app's ui.tsx ---
export function Button({ label, onTap, kind = "" }: { label: string; onTap: () => void; kind?: string }) {
  const cls = `rb-btn ${kind}`;
  if (/primary|logout/.test(kind))
    return <SpecularButton className={cls} size="md" radius={999} tint={/off/.test(kind) ? "#5b5b5b" : "#d9d9d9"} tintOpacity={/logout/.test(kind) ? 0.08 : /off/.test(kind) ? 0.3 : 1} textColor={/logout/.test(kind) || /off/.test(kind) ? INK : DARK} lineColor="#ffffff" autoAnimate={!calm} onClick={onTap}>{label}</SpecularButton>;
  return (
    <button type="button" className={cls} onClick={onTap} aria-pressed={/\bon\b/.test(kind) || undefined}>
      <GlareHover borderRadius="999px" glareOpacity={0.35} className="rb-glare">{label}</GlareHover>
    </button>
  );
}

type Options = readonly (readonly [string, string])[];
// Short sets slide (RubberSegment); long ones wrap (JellyRadio), so no option is ever clipped.
export function Seg({ options, value, onPick, label, wrap }: { options: Options; value: string; onPick: (v: string) => void; label: string; wrap?: boolean }) {
  const items = options.map(([id, text]) => ({ value: id || "-", label: text }));
  const pick = (v: string) => onPick(v === "-" ? "" : v);
  return wrap
    ? <JellyRadio ariaLabel={label} items={items} value={value || "-"} onChange={pick} size="md" chipColor={PANEL} activeColor="#d9d9d9" activeTextColor={DARK} textColor={INK} />
    : <RubberSegment aria-label={label} items={items} value={value || "-"} onChange={pick} size="lg" trackColor={PANEL} thumbColor="#d9d9d9" textColor={INK} activeTextColor={DARK} radius={24} />;
}

export function LangPicker() {
  return <Seg label="Language" options={[["vi", "VI"], ["en", "EN"]]} value={lang()} onPick={(id) => call("lang", { lang: id })} />;
}

export function UiPicker({ onPick }: { onPick: (ui: string) => void }) {
  return <Seg label={t("Giao diện")} options={[["v1", "v1"], ["v2", "v2"]]} value="v2" onPick={onPick} />;
}

export function Head({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="head">
      <SplitText key={title} tag="h1" className="h1" text={title} splitType="words" delay={60} trigger="load" textAlign="left" />
      {sub ? <p className="mute">{sub}</p> : null}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <SpotlightCard className={`rb-card ${className}`} spotlightColor="#d9d9d9" intensity={0.12}>{children}</SpotlightCard>;
}

export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card className="sec">
      <x-view class="sec-head"><h2 className="h2">{title}</h2>{note ? <p className="mute small">{note}</p> : null}</x-view>
      <x-view class="sec-body">{children}</x-view>
    </Card>
  );
}

export function Row({ person, action, onAction, children }: { person: Person; action?: string; onAction?: () => void; children?: ReactNode }) {
  return (
    <Card className="person">
      <x-view class="row">
        <img className="avatar" alt="" src={person.profile_picture_url ?? ""} />
        <span className="grow">{fullName(person)}</span>
        {action && onAction ? <Button label={action} onTap={onAction} /> : null}
        {children}
      </x-view>
    </Card>
  );
}

export function Fold({ label, kind = "", children }: { label: string; kind?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <x-view class={`fold ${kind}`}>
      <Button label={kind === "menu" ? label : `${label} ${open ? "▴" : "▾"}`} kind="fold-toggle" onTap={() => setOpen(!open)} />
      <x-view class={`fold-body ${open ? "" : "gone"}`}>{children}</x-view>
    </x-view>
  );
}

export function Pick({ label, on, src, onTap }: { label: string; on: boolean; src?: string; onTap: () => void }) {
  return <SpringCheck className="rb-check" checked={on} onChange={onTap} strike="none" doneOpacity={1} fillColor="#d9d9d9" color={INK} fontSize={15} boxSize={24} label={<span className="who"><img className="avatar" alt="" src={src ?? ""} />{label}</span>} />;
}

export function Switch({ label, on, onTap }: { label: string; on: boolean; onTap: () => void }) {
  return <label className="rb-switch"><span>{label}</span><SquishSwitch ariaLabel={`${label}: ${t(on ? "Bật" : "Tắt")}`} checked={on} onChange={onTap} trackColor="#303030" trackOnColor="#d9d9d9" thumbColor="#f0f0f0" thumbOnColor={DARK} /></label>;
}

export function Tile({ src, label, badge, onTap }: { src: string; label: string; badge?: string; onTap?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { // TiltedCard takes no ARIA props
    const card = box.current?.querySelector(".tilted-card");
    card?.setAttribute("role", "button");
    card?.setAttribute("aria-label", label);
  });
  return <div ref={box} className="rb-tile"><TiltedCard imageSrc={src} altText={label} containerWidth="100%" containerHeight="100%" imageWidth="100%" imageHeight="100%" radius={24} rotateAmplitude={calm ? 0 : 12} scaleOnHover={calm ? 1 : 1.04} showTooltip={false} intro={false} gyroscope={false} shadow={0.35} onClick={onTap} overlayContent={badge ? <span className="shot-badge">{badge}</span> : null} displayOverlayContent={Boolean(badge)} /></div>;
}

export function Send({ label, onTap }: { label: string; onTap: () => void }) {
  return <SlingButton ariaLabel={label} onSend={onTap} size={44} padColor="#d9d9d9" iconColor={DARK} accentColor="#d9d9d9" wellColor={PANEL} />;
}

export function Search({ label, onInput, onSubmit }: { label: string; onInput: (v: string) => void; onSubmit: () => void }) {
  return (
    <div className="rb-search">
      <span>{label}</span>
      <CurvedInput type="text" ariaLabel={label} placeholder="username" onChange={onInput} onSubmit={onSubmit} showButton={false} showIcon={false} width="100%" bend={0} height={52} fontSize={16} placeholderColor="#a3a3a3" backgroundColor="#121212" borderColor="#303030" textColor={INK} buttonColor="#d9d9d9" iconColor="#d9d9d9" />
    </div>
  );
}

export const Count = ({ value }: { value: number }) => <Counter value={value} fontSize={16} />;

// The pickers live in the app's own custom elements; their native ranges are driven by WakeSlider.
export function Picker({ tag: Tag, ...props }: { tag: "lk-photo" | "lk-video"; class?: string }) {
  const host = useRef<HTMLElement>(null);
  const [ranges, setRanges] = useState<{ i: HTMLInputElement; label: string; min: number; max: number; step: number; value: number }[]>([]);
  useEffect(() => {
    const timer = setInterval(() => {
      const shadow = host.current?.shadowRoot;
      if (!shadow) return;
      if (!shadow.querySelector("#rb-range")) shadow.append(Object.assign(document.createElement("style"), { id: "rb-range", textContent: "input[type=range]{display:none!important}.adjust>label{display:none!important}.tools{flex-wrap:wrap}" }));
      const next = [...shadow.querySelectorAll<HTMLInputElement>("input[type=range]")].filter((i) => !i.hidden && !i.closest("[hidden]") && !(i.closest(".adjust") && /compact|round/.test(host.current!.className)))
        .map((i) => ({ i, label: i.getAttribute("aria-label") ?? i.closest("label")?.textContent?.trim() ?? "", min: +i.min, max: +i.max, step: +i.step, value: +i.value }));
      setRanges((old) => (old.length === next.length && old.every((o, n) => o.i === next[n]!.i && o.value === next[n]!.value && o.label === next[n]!.label) ? old : next));
    }, 150);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="rb-picker">
      <Tag ref={host as never} {...props} />
      {ranges.map(({ i, label, ...r }) => (
        <div className="rb-range" key={label}>
          <span>{label}</span>
          <WakeSlider ariaLabel={label} {...r} height={36} bars={28} fillColor="#d9d9d9" trackColor="#303030" onChange={(v) => { i.value = String(v); i.dispatchEvent(new Event("input")); }} />
        </div>
      ))}
    </div>
  );
}

// --- shell: nav, status ---
export function Nav({ tabs, tab, go, unread, wide, me, onOut, icons }: { tabs: readonly (readonly [string, string])[]; tab: string; go: (id: never) => void; unread: number; wide: boolean; me: Person | null; onOut: () => void; icons: Record<string, string> }) {
  return (
    <nav className="nav">
      {wide ? <ShinyText text="● lockerd" className="brand" color="#d9d9d9" speed={3} disabled={calm} /> : null}
      <div className="dock-slot">
        <Dock
          position={wide ? "left" : "bottom"} baseItemSize={52} magnification={calm || !wide ? 52 : 62} gap={wide ? 8 : 4} distance={110} showLabels={false} showIndicators={false} accentColor="#d9d9d9" badgeColor="#a8a8a8" bounce={!calm}
          items={tabs.map(([id, label]) => ({
            label: t(label), active: tab === id, className: `tab ${tab === id ? "on" : ""}`, badge: id === "chat" && unread ? unread : undefined, onClick: () => go(id as never),
            icon: <span className="tab-face"><span className="tab-icon" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[id]}</svg>` }} /><small>{t(label)}</small></span>,
          }))}
        />
      </div>
      {wide ? <lk-repo class="nav-repo" /> : null}
      {wide && me ? (
        <div className="me">
          <img className="avatar" alt="" src={me.profile_picture_url ?? ""} />
          <div className="grow"><b>{fullName(me)}</b>{me.username ? <span className="mute small">@{me.username}</span> : null}</div>
          <button type="button" className="rb-btn me-out" aria-label={t("Đăng xuất")} onClick={onOut}><GlareHover borderRadius="999px" className="rb-glare">⏻</GlareHover></button>
        </div>
      ) : null}
    </nav>
  );
}

export function Status({ text, busy }: { text: string; busy: boolean }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { if (text) setShown((n) => n + 1); }, [text]);
  if (!text) return null;
  return (
    <div className="status">
      {busy ? <LatticeLoader label={text} color="#d9d9d9" showTimer={false} /> : <SwipeToast key={shown} inline title={text} background={PANEL} fuseColor="#d9d9d9" radius={20} closeButton />}
    </div>
  );
}

// The app's confirmation, with HoldButton as the irreversible step. <dialog> keeps focus trap and Escape.
(window as any).lkAsk = (text: string, ok = t("Đồng ý")) => {
  const box = document.body.appendChild(Object.assign(document.createElement("dialog"), { className: "ask" }));
  box.setAttribute("aria-label", text);
  const root = createRoot(box);
  return new Promise<boolean>((done) => {
    box.onclose = () => { done(box.returnValue === "ok"); setTimeout(() => { root.unmount(); box.remove(); }); };
    box.onclick = (e) => e.target === box && box.close("");
    root.render(
      <div>
        <p>{text}</p>
        <p className="mute small">{t("Giữ nút để xác nhận.")}</p>
        <HoldButton className="ask-ok" holdTime={900} size="lg" radius={999} backgroundColor="#282828" fillColor="#eeeeee" fillTextColor="#111111" doneLabel={ok} onHold={() => box.close("ok")}>{ok}</HoldButton>
        <Button label={t("Để sau")} onTap={() => box.close("")} />
      </div>,
    );
    setTimeout(() => { box.showModal(); box.querySelector<HTMLElement>(".rb-btn")?.focus(); });
  });
};

// --- intro, backgrounds, gallery, cursor ---
const COLORS = ["#ffffff", "#8a8a8a", "#d0d0d0"];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function Intro() {
  const [state, set] = useState("on");
  const done = () => { set((s) => (s === "on" ? "leaving" : s)); };
  const app = document.querySelector("lynx-view") as HTMLElement;
  useEffect(() => {
    app.inert = state === "on";
    if (state === "leaving") { const t = setTimeout(() => set("off"), calm ? 0 : 650); return () => clearTimeout(t); }
    if (state !== "on") return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && done();
    const t = setTimeout(done, 2600);
    addEventListener("keydown", key);
    return () => { clearTimeout(t); removeEventListener("keydown", key); };
  }, [state]);
  if (state === "off") return null;
  return (
    <div className={`intro ${state}`} role="dialog" aria-modal="true" aria-label={t("Giới thiệu lockerd")}>
      {calm ? null : <Aurora colorStops={COLORS} height={0.62} layers={2} amplitude={1.2} />}
      <div className="intro-body">
        <div className="intro-ring" aria-hidden="true"><i /></div>
        <div className="intro-title"><h1 className="sr">lockerd</h1><ParticleText text="lockerd" color="#f0f0f0" highlightColor="#d9d9d9" fontSize="clamp(64px, 14vw, 150px)" gatherDuration={1300} stagger={300} /></div>
        <SplitText tag="p" text={t("Khoảnh khắc Locket, ngay trên web.")} splitType="words" effect="blur" delay={110} trigger="load" />
      </div>
    </div>
  );
}

const BACKGROUNDS = [
  <Aurora colorStops={COLORS} height={0.34} brightness={0.55} speed={0.6} />,
  <Galaxy density={1.8} hueShift={0} saturation={0} glowIntensity={0.7} twinkleIntensity={0.5} />,
  <Lightfall colors={["#ffffff", "#8a8a8a"]} backgroundColor="#0f0f0f" speed={0.5} streakCount={4} density={0.8} />,
  <SoftAurora color1="#ffffff" color2="#777777" brightness={0.7} />,
  <Silk color="#333333" sheenColor="#cccccc" speed={3} />,
];
// The gallery draws its photos into WebGL, and Locket's stores send no CORS headers: go through our proxy.
const readable = (src: string) => (/^https:\/\/(firebasestorage\.googleapis\.com|cdn\.locketcamera\.com)\//.test(src) ? `/api/media?url=${encodeURIComponent(src)}` : src);
const root = () => (window as any).lkView as HTMLElement;

// Follows the app's own tab, and offers its photos as a 3D ring.
function Scene() {
  const [tab, setTab] = useState(0);
  const [items, setItems] = useState<{ image: string; text: string }[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => {
      const i = TAB_IDS.indexOf(root().querySelector(".app")?.getAttribute("data-tab") ?? "");
      if (i >= 0) setTab(i);
      const next = [...root().querySelectorAll(".shot")].map((n) => ({ image: readable(n.querySelector("img")?.getAttribute("src") ?? ""), text: n.querySelector(".mute, .h2")?.textContent ?? "" })).filter((x) => x.image);
      setItems((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    }, 150);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  return (
    <>
      <div className="bg" aria-hidden="true" key={tab}>{calm ? null : BACKGROUNDS[tab]}</div>
      {tab === 1 && items.length ? <button className="ring-toggle" onClick={() => setOpen(!open)}>{open ? "✕" : "3D"}<span className="sr"> gallery</span></button> : null}
      {tab === 1 && open ? <div className="ring"><CircularGallery items={items} bend={2} /></div> : null}
    </>
  );
}

function Fx() {
  const spark = useRef<any>(null);
  useEffect(() => {
    const press = (e: PointerEvent) => {
      spark.current?.spark(e.clientX, e.clientY);
    };
    addEventListener("pointerdown", press);
    return () => { removeEventListener("pointerdown", press); };
  }, []);
  return (
    <>
      <Scene />
      {!calm && matchMedia("(pointer: fine)").matches ? <div className="splash" aria-hidden="true"><SplashCursor /></div> : null}
      <div className="sparks" aria-hidden="true"><ClickSpark ref={spark} sparkColor={COLORS} shape="star" sparkRadius={34} /></div>
      <Intro />
    </>
  );
}

const view = (window as any).lkView as HTMLElement;
const page = view.appendChild(document.createElement("div"));
for (const [k, v] of Object.entries({ part: "page", "lynx-default-overflow-visible": "true", "lynx-default-display-linear": "false", "lynx-enable-css-inheritance": "true" })) page.setAttribute(k, v);
createRoot(page).render(<App />);
createRoot(document.body.appendChild(document.createElement("div"))).render(<Fx />);

