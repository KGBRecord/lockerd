// The interface: the app's own screens with its UI replaced by React Bits components. build.ts bundles this.
// React Bits (c) 2026 David Haz, MIT + Commons Clause: react-bits/LICENSE.md
import "./shim.js";
import "@lynx-js/web-elements/all";
import "./host.js";
import { createRoot } from "react-dom/client";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { App } from "../app/App";
import { call } from "../app/api";
import { lang, t as shared } from "../app/i18n";
import { fullName, type Person } from "../app/ui";
import ParticleText from "./react-bits/TextAnimations/ParticleText/ParticleText";
import DriftWall from "./react-bits/Components/DriftWall/DriftWall";
import MagicBento from "./react-bits/Components/MagicBento/MagicBento";
import TargetCursor from "./react-bits/Animations/TargetCursor/TargetCursor";
import LiquidChrome from "./react-bits/Backgrounds/LiquidChrome/LiquidChrome";
import TiltedCard from "./react-bits/Components/TiltedCard/TiltedCard";
import GlareHover from "./react-bits/Animations/GlareHover/GlareHover";
import RubberSegment from "./react-bits/Micro/RubberSegment/RubberSegment";
import SquishSwitch from "./react-bits/Micro/SquishSwitch/SquishSwitch";
import SpringCheck from "./react-bits/Micro/SpringCheck/SpringCheck";
import SwipeToast from "./react-bits/Micro/SwipeToast/SwipeToast";
import LatticeLoader from "./react-bits/Micro/LatticeLoader/LatticeLoader";
import HoldButton from "./react-bits/Micro/HoldButton/HoldButton";
import WakeSlider from "./react-bits/Micro/WakeSlider/WakeSlider";
import ClickSpark from "./react-bits/Animations/ClickSpark/ClickSpark";
import AnimatedContent from "./react-bits/Animations/AnimatedContent/AnimatedContent";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import BlurText from "./react-bits/TextAnimations/BlurText/BlurText";
import BorderGlow from "./react-bits/Components/BorderGlow/BorderGlow";
import PulseHeart from "./react-bits/Micro/PulseHeart/PulseHeart";
import SwipeRow from "./react-bits/Micro/SwipeRow/SwipeRow";

export { lang } from "../app/i18n";
export { Field, fullName, ago, type Person, type Run } from "../app/ui";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const touch = matchMedia("(pointer: coarse)").matches;
// iOS only shows :active styles when something listens for touches.
addEventListener("touchstart", () => {}, { passive: true });
const INK = "#f0f0f0", PANEL = "#333333", DARK = "#1b1b1b";
// Texts only these components have.
const EN: Record<string, string> = {
  "Để sau": "Not now",
  "Bạc": "Silver",
  "Xám": "Gray",
  "Giữ nút để xác nhận.": "Press and hold to confirm.",
  "Giới thiệu lockerd": "About lockerd",
  "Lật ảnh": "Flip photo",
  "Tường ảnh": "Photo wall",
  "Đóng tường ảnh": "Close photo wall",
  "Thả tim": "Send a heart",
  "Khoảnh khắc Locket.": "Your Locket moments.",
};
const t = (key: string, ...args: (string | number)[]) => (lang() === "en" && EN[key]) || shared(key, ...args);

// The page stays black and white; the accent setting offers grays instead of colors.
export const ACCENTS = [["", "Trắng"], ["#c8c8c8", "Bạc"], ["#9a9a9a", "Xám"]] as const;
export const accentLabel = (label: string) => t(label);

// --- replacements for the app's ui.tsx ---
export function Button({ label, onTap, kind = "" }: { label: string; onTap: () => void; kind?: string }) {
  return (
    <button type="button" className={`rb-btn ${kind}`} onClick={onTap} aria-pressed={/\bon\b/.test(kind) || undefined}>
      <GlareHover borderRadius="999px" glareOpacity={0.35} className="rb-glare">{label}</GlareHover>
    </button>
  );
}

type Options = readonly (readonly [string, string])[];
// Short sets slide (RubberSegment); long ones wrap as native radios, so no option is ever clipped.
export function Seg({ options, value, onPick, label, wrap }: { options: Options; value: string; onPick: (v: string) => void; label: string; wrap?: boolean }) {
  const name = useId();
  if (wrap) return (
    <div className="wrap-seg" role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => <label key={id}><input type="radio" name={name} checked={id === value} onChange={() => onPick(id)} /><span>{text}</span></label>)}
    </div>
  );
  const items = options.map(([id, text]) => ({ value: id || "-", label: text }));
  return <RubberSegment aria-label={label} items={items} value={value || "-"} onChange={(v) => onPick(v === "-" ? "" : v)} size="lg" trackColor={PANEL} thumbColor="#ffffff" textColor={INK} activeTextColor={DARK} radius={24} />;
}

export function LangPicker() {
  return <Seg label="Language" options={[["vi", "VI"], ["en", "EN"]]} value={lang()} onPick={(id) => call("lang", { lang: id })} />;
}

// Nothing animates behind the intro: nobody sees it, and it makes the intro stutter.
function useAfterIntro() {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.querySelector(".intro:not(.leaving)")) { setClear(true); clearInterval(timer); } }, 100);
    return () => clearInterval(timer);
  }, []);
  return clear;
}
const titled = new Set<string>(); // titles that already blurred in
export function Head({ title, sub }: { title: string; sub?: string }) {
  const [first, setFirst] = useState(() => !calm && !titled.has(title));
  const clear = useAfterIntro();
  useEffect(() => void (clear && titled.add(title)), [title, clear]);
  return (
    <div className="head">
      {first && clear ? <div className="h1" role="heading" aria-level={1}><BlurText text={title} delay={30} stepDuration={0.14} blur={6} distance={10} onAnimationComplete={() => setFirst(false)} /></div> : <h1 className="h1">{title}</h1>}
      {sub ? <p className="mute">{sub}</p> : null}
    </div>
  );
}

// Cards and list rows slide in the first time their tab is open: those on screen one after another,
// the rest as they scroll into view. One observer, so a batch of entries is the stagger order.
let screen = "";
const visited = new Set<string>();
const waiting = new Map<Element, (delay: number) => void>();
const inView = new IntersectionObserver((entries) => {
  let order = 0;
  for (const e of entries) if (e.isIntersecting) { waiting.get(e.target)?.(Math.min(order++, 6) * 0.025); waiting.delete(e.target); inView.unobserve(e.target); }
});
export function Reveal({ children, phone }: { children: ReactNode; phone?: boolean }) {
  const [fresh] = useState(() => !calm && !visited.has(screen) && !(phone && matchMedia("(min-width: 900px)").matches));
  const [delay, setDelay] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    waiting.set(el, setDelay);
    inView.observe(el);
    return () => { waiting.delete(el); inView.unobserve(el); };
  }, []);
  if (!fresh) return <>{children}</>;
  // Until seen, "scroll" leaves it in the start pose: ScrollTrigger is disabled, so nothing plays or ticks.
  // Changing to "mount" plays it without remounting the children.
  return (
    <div ref={box} className="rb-reveal">
      <AnimatedContent trigger={delay === null ? "scroll" : "mount"} delay={delay ?? 0} distance={14} duration={0.22} scale={0.98}>{children}</AnimatedContent>
    </div>
  );
}

// Every panel and row is a one-cell MagicBento, so forms and buttons inside work as written.
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  const row = /contact-card|friend|person/.test(className);
  // Panels rise in once per tab; rows are revealed by Swipe. Not on short screens: MagicBento waits for
  // 15% of a panel to be visible, which a tall one on a landscape phone never reaches.
  const [intro] = useState(() => !calm && !row && !visited.has(screen) && innerHeight >= 600);
  const cell = <MagicBento items={[{ content: <div className={`rb-card ${className}`}>{children}</div> }]} columns={1} radius={row ? 22 : 28} glowColor="#ffffff" textAutoHide={false} intro={intro} className={`rb-bento ${className.match(/\b(note|squeeze|audience|login|bar)\b/)?.[0] ?? ""}`} style={{ gridAutoRows: "auto" }} />;
  return row && !/contact-card|friend/.test(className) ? <Reveal>{cell}</Reveal> : cell;
}

export function Dropdown({ label, options, value, onPick }: { label: string; options: string[][]; value: string; onPick: (id: string) => void }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const chosen = options.find(([key]) => key === value)?.[1] ?? options[0]?.[1];
  return (
    <div className="dropdown">
      <button type="button" className="dropdown-toggle" popoverTarget={id} aria-label={`${label}: ${chosen}`}><span>{chosen}</span><span aria-hidden="true">▾</span></button>
      <div id={id} ref={menu} popover="auto" className="more-menu dropdown-menu" onToggle={(e) => {
        if ((e as unknown as ToggleEvent).newState !== "open") return;
        const box = (menu.current!.previousElementSibling as HTMLElement).getBoundingClientRect();
        Object.assign(menu.current!.style, { top: `${box.bottom + 6}px`, left: `${box.left}px`, width: `${box.width}px`, maxHeight: `${innerHeight - box.bottom - 100}px` });
      }}>
        {options.map(([key, text]) => <button type="button" key={key} aria-current={key === value} onClick={() => { menu.current!.hidePopover(); onPick(key!); }}>{text}</button>)}
      </div>
    </div>
  );
}

export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card className="sec">
      <x-view class="sec-head"><h2 className="h2">{title}</h2>{note ? <p className="mute small">{note}</p> : null}</x-view>
      <x-view class="sec-body">{children}</x-view>
    </Card>
  );
}

// One line: who, one action, and the rest behind ⋯.
export function Row({ person, action, onAction, more }: { person: Person; action?: string; onAction?: () => void; more?: [string, () => void][] }) {
  return (
    <Card className="person">
      <x-view class="row">
        <img className="avatar" alt="" src={person.profile_picture_url ?? ""} />
        <div className="grow"><b>{fullName(person)}</b>{person.username ? <span className="mute small">@{person.username}</span> : null}</div>
        {action && onAction ? <Button label={action} kind={more ? "fill" : ""} onTap={onAction} /> : null}
        {more ? <More label={`${t("Tuỳ chọn")}: ${fullName(person)}`} items={more} /> : null}
      </x-view>
    </Card>
  );
}

// The native popover gives Escape, outside tap and focus return; only the position is ours.
export function More({ label, items }: { label: string; items: [string, () => void][] }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const place = (button: HTMLElement) => {
    const at = button.getBoundingClientRect(), style = menu.current!.style;
    const up = at.bottom + items.length * 44 + 20 > innerHeight;
    style.top = up ? "auto" : `${at.bottom + 6}px`;
    style.bottom = up ? `${innerHeight - at.top + 6}px` : "auto";
    style.right = `${innerWidth - at.right}px`;
    addEventListener("scroll", () => menu.current?.hidePopover(), { capture: true, once: true });
  };
  return (
    <>
      <button type="button" className="row-more" aria-label={label} popoverTarget={id} onClick={(e) => place(e.currentTarget)}>⋯</button>
      <div ref={menu} id={id} popover="auto" className="more-menu">
        {items.map(([text, run]) => <button type="button" key={text} onClick={() => { menu.current!.hidePopover(); run(); }}>{text}</button>)}
      </div>
    </>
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

// ScrollTrigger (imported by AnimatedContent) keeps a frame loop running from registration on. We reveal
// with our own IntersectionObserver and the mount trigger, so switch it off.
ScrollTrigger.disable();
export function Tile({ src, label, badge, note, onTap }: { src: string; label: string; badge?: string; note?: string; onTap?: () => void }) {
  const [flip, setFlip] = useState(false);
  // A card (and its picture) is built only near the screen; until then a lazy <img> holds the place.
  const spot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setNear(true); watch.disconnect(); } }, { rootMargin: "200px" });
    watch.observe(spot.current!);
    return () => watch.disconnect();
  }, []);
  // No gyroscope: iOS asks for motion access on every visit.
  return (
    <div className="rb-tile" ref={spot}>
      {!near ? <button type="button" className="tile-wait" aria-label={label} onClick={onTap}><img src={src} alt="" loading="lazy" /></button> : <TiltedCard imageSrc={src} altText={label} containerWidth="100%" containerHeight="100%" imageWidth="100%" imageHeight="100%" radius={24} rotateAmplitude={calm ? 0 : 14} scaleOnHover={calm ? 1 : 1.04} showTooltip={false} intro={false} gyroscope={false} glare={calm ? 0 : 0.7} shadow={calm ? 0 : 0.5} backContent={note ? <p className="shot-back">{note}</p> : null} flipOnClick={false} flipped={flip} onClick={onTap} overlayContent={badge ? <span className="shot-badge">{badge}</span> : null} displayOverlayContent={Boolean(badge) && !flip} />}
      {note ? <button type="button" className="flip-toggle" aria-label={t("Lật ảnh")} aria-pressed={flip} onClick={() => setFlip(!flip)}>i</button> : null}
    </div>
  );
}

// Swipe (or the hidden keyboard toggle) reveals actions the row already has elsewhere.
type Act = { id: string; label: string; icon?: string; onSelect: () => void };
export function Swipe({ actions, label, phoneOnly, children }: { actions: Act[]; label: string; phoneOnly?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const press = useRef({ x: 0, y: 0, open: false });
  const [round, setRound] = useState(0); // the first action collapses its row: bring it back
  const [wide, setWide] = useState(() => matchMedia("(min-width: 900px)").matches);
  useEffect(() => {
    const query = matchMedia("(min-width: 900px)"), on = () => setWide(query.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, []);
  const off = !actions.length || Boolean(phoneOnly && wide);
  useEffect(() => {
    // Pointer capture would send every click to the surface instead of the row and its buttons.
    const surface = box.current?.querySelector<HTMLElement>(".swipe-row__surface");
    if (surface) surface.setPointerCapture = () => {};
    box.current?.querySelector(".swipe-row__toggle")?.setAttribute("aria-label", shared("Tuỳ chọn"));
  });
  if (off) return <Reveal>{children}</Reveal>;
  return (
    <Reveal>
    <div
      ref={box}
      className="rb-swipe"
      onPointerDownCapture={(e) => (press.current = { x: e.clientX, y: e.clientY, open: Boolean(box.current?.querySelector(".swipe-row[data-open]")) })}
      // a drag, or a tap that closes the open row, must not also open the chat
      onClickCapture={(e) => {
        const from = press.current, el = e.target as HTMLElement;
        // Run the action here: SwipeRow's own click collapses the row, as if it were deleted.
        const button = el.closest(".swipe-row__action");
        const action = button && actions.find((a) => button.textContent === `${a.icon ?? ""}${a.label}`);
        if (action) { e.stopPropagation(); setRound((n) => n + 1); action.onSelect(); return; }
        if (!e.detail || !el.closest(".swipe-row__surface")) return;
        if (from.open || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) { e.stopPropagation(); e.preventDefault(); }
      }}
    >
      <SwipeRow key={round} label={label} actions={actions.map(({ id, label, icon }) => ({ id, label, icon }))} actionWidth={68} radius={22} fullSwipe={false} rowColor="transparent" drawerColor="#2c2c2c" actionColor="#d9d9d9">{children}</SwipeRow>
    </div>
    </Reveal>
  );
}

export function Heart({ onLike }: { onLike: () => Promise<boolean> }) {
  const [liked, setLiked] = useState(false);
  // No un-react for moments, so one tap locks it; a failed send unlocks.
  return <PulseHeart className="rb-heart" liked={liked} disabled={liked} showCount={false} size={22} label={t("Thả tim")} likedColor="#f0f0f0" idleColor="#a0a0a0" pillColor="#212121" onChange={() => { setLiked(true); onLike().then((ok) => ok || setLiked(false)); }} />;
}

// One sweep the first time, then it only follows the pointer: no standing frame loop.
let swept = false;
function Glow({ children }: { children: ReactNode }) {
  const clear = useAfterIntro();
  const [first] = useState(() => !calm && !swept);
  useEffect(() => void (clear && (swept = true)), [clear]);
  return <BorderGlow className="rb-glow" animated={first && clear} glowColor="0 0 85" colors={["#ffffff", "#bbbbbb", "#777777"]} backgroundColor="#0f0f0f" glowRadius={14} fillOpacity={0.25}>{children}</BorderGlow>;
}

// The pickers live in the app's own custom elements; their native ranges are driven by WakeSlider.
// @property inside a shadow root is ignored, so register the ring angle on the document.
try { CSS.registerProperty({ name: "--spin", syntax: "<angle>", inherits: false, initialValue: "0deg" }); } catch {}

export function Picker({ tag: Tag, ...props }: { tag: "lk-photo" | "lk-video"; class?: string }) {
  const host = useRef<HTMLElement>(null);
  const [ranges, setRanges] = useState<{ i: HTMLInputElement; label: string; min: number; max: number; step: number; value: number }[]>([]);
  useEffect(() => {
    const scan = () => {
      const shadow = host.current?.shadowRoot;
      if (!shadow) return;
      if (!shadow.querySelector("#rb-range")) shadow.append(Object.assign(document.createElement("style"), { id: "rb-range", textContent: "input[type=range]{display:none!important}.adjust>label{display:none!important}.cutter input[type=range]{display:block!important}.tools{flex-wrap:wrap} span b,.shoot{border:2px solid transparent!important;background:linear-gradient(var(--bg),var(--bg)) padding-box,conic-gradient(from var(--spin),#555 0 60%,#fff 80%,#555) border-box!important;animation:spin 2.4s linear infinite} span b{--bg:#e8e8e8} label{border:0!important} :host>label::after{content:'';position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;background:conic-gradient(from var(--spin),#333 0 60%,#fff 80%,#333);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:spin 3.6s linear infinite} .adjust label{border:0!important;background:none!important;animation:none} .adjust label::after{display:none} .shoot{margin-top:18px!important} .shoot{--bg:#151515} @keyframes spin{to{--spin:360deg}} @media (prefers-reduced-motion:reduce){label::after,span b,.shoot{animation:none}}" }));
      const next = [...shadow.querySelectorAll<HTMLInputElement>("input[type=range]")].filter((i) => !i.hidden && !i.closest("[hidden]") && !i.closest(".cutter") && !(i.closest(".adjust") && /compact|round/.test(host.current!.className)))
        .map((i) => ({ i, label: i.getAttribute("aria-label") ?? i.closest("label")?.textContent?.trim() ?? "", min: +i.min, max: +i.max, step: +i.step, value: +i.value }));
      setRanges((old) => (old.length === next.length && old.every((o, n) => o.i === next[n]!.i && o.value === next[n]!.value && o.label === next[n]!.label) ? old : next));
    };
    scan(); // at once, or the sliders pop in after the screen
    const timer = setInterval(scan, 150);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="rb-picker">
      {props.class === "frame" ? <Glow><Tag ref={host as never} {...props} /></Glow> : <Tag ref={host as never} {...props} />}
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
  screen = tab; // Nav renders before the screen below it
  useEffect(() => { // the refresh button steps aside once the page scrolls, or it covers a row's buttons
    const view = root(), at = view.shadowRoot ?? view;
    const mark = (e: Event) => { const page = e.target as HTMLElement; if (page.classList.contains("page")) page.closest(".app")?.toggleAttribute("data-scrolled", page.scrollTop > 8); };
    at.querySelector(".app")?.removeAttribute("data-scrolled");
    at.addEventListener("scroll", mark, true);
    return () => at.removeEventListener("scroll", mark, true);
  }, [tab]);
  useEffect(() => { // rows that come back later, like the list behind a closed thread, do not replay
    const timer = setTimeout(() => visited.add(tab), 1500);
    return () => { clearTimeout(timer); visited.add(tab); };
  }, [tab]);
  return (
    <nav className="nav">
      {wide ? <span className="brand">● lockerd</span> : null}
      <div className="tabbar" style={{ "--tab": tabs.findIndex(([id]) => id === tab) } as never}>
        {tabs.map(([id, label]) => (
          <button type="button" key={id} className={`tab ${tab === id ? "on" : ""}`} aria-label={t(label)} aria-current={tab === id ? "page" : undefined} onClick={() => go(id as never)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[id]! }} />
            {id === "chat" && unread ? <span className="tab-badge">{unread}</span> : null}
          </button>
        ))}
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

// --- intro, gallery, cursor ---

function Intro() {
  const [state, set] = useState("on");
  const done = () => { set((s) => (s === "on" ? "leaving" : s)); };
  const app = document.querySelector("lynx-view") as HTMLElement;
  useEffect(() => {
    app.inert = state === "on";
    // The backdrop is the intro's picture: a translucent intro over the tab would show both at once.
    app.style.visibility = state === "on" ? "hidden" : "";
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
      <div className="intro-body">
        <div className="intro-ring" aria-hidden="true"><i /></div>
        <div className="intro-title"><h1 className="sr">lockerd</h1><ParticleText text="lockerd" color="#f0f0f0" highlightColor="#d9d9d9" fontSize="clamp(64px, 14vw, 150px)" gatherDuration={1300} stagger={300} /></div>
        <p>{t("Khoảnh khắc Locket.")}</p>
      </div>
    </div>
  );
}

const root = () => (window as any).lkView as HTMLElement;

// Offers the photos tab's pictures as a drifting wall. Mounted only while open; rAF stops in hidden pages.
// ponytail: newest 60 photos, and the grid behind stays live; page the wall if people want older ones in it.
function Wall() {
  const [shots, setShots] = useState(false);
  const [items, setItems] = useState<{ image: string; title: string }[] | null>(null);
  useEffect(() => {
    const check = () => setShots(Boolean(root().querySelector('.app[data-tab="photos"] .stack .shot img')));
    const watch = new MutationObserver(check);
    watch.observe(root(), { subtree: true, childList: true, attributeFilter: ["data-tab"] });
    check();
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!shots) setItems(null);
  }, [shots]);
  useEffect(() => {
    if (!items) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setItems(null);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [items]);
  const read = () => [...root().querySelectorAll(".shot")].flatMap((n) => {
    const image = n.querySelector("img")?.getAttribute("src");
    return image ? [{ image, title: n.querySelector(".tilted-card, .tile-wait")?.getAttribute("aria-label") ?? "" }] : [];
  }).slice(0, 60);
  // Columns of equal height, or the shorter ones leave holes.
  const even = (all: ReturnType<typeof read>) => all.slice(0, Math.max(Math.min(all.length, size.columns), all.length - (all.length % size.columns)));
  // A tile opens its photo through the grid's own tap action.
  const open = (e: { target: EventTarget }) => {
    const src = (e.target as HTMLElement).closest("[data-tile-id]")?.querySelector("img")?.getAttribute("src");
    if (!src) return;
    const image = [...root().querySelectorAll(".shot-open img")].find((i) => i.getAttribute("src") === src);
    setItems(null);
    // Enter, not click(): the card ignores a click after any scroll gesture was cancelled.
    const card = image?.closest(".tilted-card");
    if (card) card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    else image?.closest("button")?.click(); // not built yet: still the placeholder
  };
  const size = matchMedia("(min-width: 900px)").matches ? { columns: 6, tileWidth: 220, tileHeight: 220, gap: 18 } : { columns: 3, tileWidth: Math.ceil(innerWidth / 3) - 12, tileHeight: Math.ceil(innerWidth / 3 * 1.25), gap: 12, turn: 0 };
  return (
    <>
      {shots ? <button type="button" className="ring-toggle" aria-label={t(items ? "Đóng tường ảnh" : "Tường ảnh")} aria-pressed={Boolean(items)} onClick={() => setItems(items ? null : even(read()))}>{items ? "✕" : "▦"}</button> : null}
      {items ? (
        <div className="ring" onClick={open} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } }}>
          <DriftWall items={items} {...size} radius={20} dim={0.9} fade={0.35} overlayColor="#060606" />
        </div>
      ) : null}
    </>
  );
}

// Corner brackets that lock onto what the mouse is over. No idle spin, so no frame loop at rest.
const pointerFx = !calm && matchMedia("(hover: hover) and (pointer: fine)").matches;

function Fx() {
  return (
    <>
      {/* Mounted once, so tab switches never rebuild it. Half resolution, no pointer ripples; it stops
          in hidden pages by itself, and is one still frame under reduced motion. */}
      <div className="backdrop" aria-hidden="true"><LiquidChrome color="#ffffff" speed={calm ? 0 : 0.08} detail={3} exposure={0.8} interactive={false} intro={!calm} maxDevicePixelRatio={0.5} /></div>
      <Wall />
      {/* The system cursor stays: modal <dialog>s paint above this one. */}
      {pointerFx ? <TargetCursor targetSelector="button, [role=button], label, .rb-card" spinDuration={0} hideDefaultCursor={false} blendMode="normal" showLabel={false} cornerSize={10} thickness={2} padding={4} /> : null}
      <Intro />
    </>
  );
}

const view = (window as any).lkView as HTMLElement;
const page = view.appendChild(document.createElement("div"));
for (const [k, v] of Object.entries({ part: "page", "lynx-default-overflow-visible": "true", "lynx-default-display-linear": "false", "lynx-enable-css-inheritance": "true" })) page.setAttribute(k, v);
createRoot(page).render(<ClickSpark sparkColor="#f0f0f0" sparkSize={touch ? 14 : 7} sparkRadius={touch ? 38 : 18} sparkCount={touch ? 8 : 6} sparkWidth={touch ? 2.5 : 1.5} duration={touch ? 450 : 350} disabled={calm}><App /></ClickSpark>);
createRoot(document.body.appendChild(document.createElement("div"))).render(<Fx />);

