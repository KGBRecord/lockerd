/** @jsxImportSource @lynx-js/react */
// Types, small helpers and the one field component; ui.tsx has every other component.
import { useState, useLynxGlobalEventListener } from "@lynx-js/react";
import { call } from "./api";
import { day, lang } from "./lang";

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
