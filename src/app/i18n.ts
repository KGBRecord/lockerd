import { dateText, say, tr } from "../web/i18n.js";

// The host picks the language and reloads the page to change it, so it is fixed for this run.
export const lang = () => (lynx.__globalProps as { lang?: string }).lang ?? "vi";
export const t = (key: string, ...args: unknown[]) => tr(lang(), key, ...args);
export const msg = (message: string) => say(lang(), message);
export const day = (date: Date, year = false) => dateText(lang(), date, year);
