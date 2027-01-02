import { useState, type ReactNode, useLynxGlobalEventListener } from "@lynx-js/react";
import { call } from "./api";
import { day, lang } from "./i18n";

export type Person = { uid: string; first_name?: string; last_name?: string; username?: string; email?: string; profile_picture_url?: string };
export type Moment = { id?: string; image_url: string; video_url?: string; caption?: string };
export type Friends = { friends: Person[]; incoming: Person[]; outgoing: Person[] };
export type Run = (job: () => Promise<unknown>, done?: string) => Promise<void>;

export const fullName = (p: Person) => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.username || p.uid;

// Short time for today, day and month otherwise.
export function ago(value: string | number | Date | null | undefined) {
  const date = new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) return "";
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (date.toDateString() === new Date().toDateString()) return time;
  return date.getFullYear() === new Date().getFullYear() ? `${day(date)} ${time}` : day(date, true);
}

export function Button(props: { label: string; onTap: () => void; kind?: string }) {
  return (
    <view class={`btn ${props.kind ?? ""}`} bindtap={props.onTap} {...{ tabindex: 0 }} accessibility-element accessibility-label={props.label} accessibility-trait="button" data-button="1">
      <text class="btn-text">{props.label}</text>
    </view>
  );
}

export function Field(props: { label: string; placeholder: string; value?: string; type?: "text" | "email" | "password" | "date"; onInput: (v: string) => void; id?: string; onConfirm?: (v: string) => void }) {
  // Dates use our own calendar (lk-date in the web host), which answers by field label.
  useLynxGlobalEventListener("date", (label: unknown, value: unknown) => {
    "background only";
    if (props.type === "date" && label === props.label) props.onInput(String(value));
  });
  if (props.type === "date")
    return (
      <view class="field">
        <text>{props.label}</text>
        <lk-date label={props.label} value={props.value ?? ""} />
      </view>
    );
  return (
    <view class="field">
      <text>{props.label}</text>
      <input class="input" {...(props.id ? { id: props.id } : {})} {...(props.onConfirm ? { "confirm-type": "send" as const, bindconfirm: (e: { detail: { value: string } }) => props.onConfirm!(e.detail.value) } : {})} type={props.type ?? "text"} placeholder={props.placeholder} {...(props.value === undefined ? {} : { value: props.value })} accessibility-label={props.label} bindinput={(e: { detail: { value: string } }) => props.onInput(e.detail.value)} />
    </view>
  );
}

// Hidden rather than unmounted, so typed values survive closing it.
export function Fold(props: { label: string; kind?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <view class={`fold ${props.kind ?? ""}`}>
      <Button label={props.kind === "menu" ? props.label : `${props.label} ${open ? "▴" : "▾"}`} kind="fold-toggle" onTap={() => setOpen(!open)} />
      <view class={`fold-body ${open ? "" : "gone"}`}>{props.children}</view>
    </view>
  );
}

// The web build draws its own (src/web/ui.tsx).
export function Dropdown(props: { label: string; options: string[][]; value: string; onPick: (id: string) => void }) {
  return (
    <view class="chips">
      {props.options.map(([id, text]) => <Button key={id} label={text!} kind={props.value === id ? "on small" : "small"} onTap={() => props.onPick(id!)} />)}
    </view>
  );
}

export function Section(props: { title: string; note?: string; children: ReactNode }) {
  return (
    <view class="card sec">
      <view class="sec-head">
        <text class="h2">{props.title}</text>
        {props.note ? <text class="mute small">{props.note}</text> : null}
      </view>
      <view class="sec-body">{props.children}</view>
    </view>
  );
}

export function Head(props: { title: string; sub?: string }) {
  return (
    <view class="head">
      <text class="h1">{props.title}</text>
      {props.sub ? <text class="mute">{props.sub}</text> : null}
    </view>
  );
}

export function Row(props: { person: Person; action?: string; onAction?: () => void; children?: ReactNode }) {
  return (
    <view class="row">
      <image class="avatar" mode="aspectFill" src={props.person.profile_picture_url ?? ""} />
      <text class="grow">{fullName(props.person)}</text>
      {props.action && props.onAction ? <Button label={props.action} onTap={props.onAction} /> : null}
      {props.children}
    </view>
  );
}

// Each name is in its own language, so it is never translated.
export function LangPicker() {
  return (
    <view class="chips">
      {[["vi", "VI"], ["en", "EN"]].map(([id, label]) => (
        <Button key={id} label={label!} kind={lang() === id ? "on small" : "small"} onTap={() => { "background only"; call("lang", { lang: id }); }} />
      ))}
    </view>
  );
}
