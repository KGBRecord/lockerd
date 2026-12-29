import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

// Each account's interface language, kept beside the sealed sessions so it survives deploys.
export type Lang = "vi" | "en";
let opened: { path: string; db: Database } | undefined;
function db() {
  const folder = process.env.SESSION_DIR || process.env.STATE_DIRECTORY || "";
  const path = folder ? join(folder, "lang.db") : ":memory:";
  if (opened?.path === path) return opened.db;
  if (folder) mkdirSync(folder, { recursive: true, mode: 0o700 });
  const next = new Database(path, { create: true });
  next.run("CREATE TABLE IF NOT EXISTS account_lang (uid TEXT PRIMARY KEY, lang TEXT NOT NULL CHECK (lang IN ('vi', 'en')))");
  opened?.db.close();
  opened = { path, db: next };
  return next;
}

export const getLang = (uid: string) => db().query<{ lang: Lang }, [string]>("SELECT lang FROM account_lang WHERE uid = ?").get(uid)?.lang ?? null;
export const setLang = (uid: string, lang: Lang) => void db().run("INSERT INTO account_lang (uid, lang) VALUES (?, ?) ON CONFLICT (uid) DO UPDATE SET lang = excluded.lang", [uid, lang]);
