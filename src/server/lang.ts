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
  next.run("CREATE TABLE IF NOT EXISTS account_seen (uid TEXT PRIMARY KEY, seen INTEGER NOT NULL CHECK (seen IN (0, 1)))");
  next.run("CREATE TABLE IF NOT EXISTS account_birthdate (uid TEXT PRIMARY KEY, birthdate TEXT NOT NULL)");
  opened?.db.close();
  opened = { path, db: next };
  return next;
}

export const getLang = (uid: string) => db().query<{ lang: Lang }, [string]>("SELECT lang FROM account_lang WHERE uid = ?").get(uid)?.lang ?? null;
export const setLang = (uid: string, lang: Lang) => void db().run("INSERT INTO account_lang (uid, lang) VALUES (?, ?) ON CONFLICT (uid) DO UPDATE SET lang = excluded.lang", [uid, lang]);

// Whether opening a chat tells the other side it was read. Off until the account turns it on.
export const getSeen = (uid: string) => db().query<{ seen: number }, [string]>("SELECT seen FROM account_seen WHERE uid = ?").get(uid)?.seen === 1;
export const setSeen = (uid: string, on: boolean) => void db().run("INSERT INTO account_seen (uid, seen) VALUES (?, ?) ON CONFLICT (uid) DO UPDATE SET seen = excluded.seen", [uid, Number(on)]);

// Locket accepts a birthdate but does not seem to return it, so keep what was saved here.
export const getBirthdate = (uid: string) => db().query<{ birthdate: string }, [string]>("SELECT birthdate FROM account_birthdate WHERE uid = ?").get(uid)?.birthdate ?? null;
export const setBirthdate = (uid: string, birthdate: string) => void db().run("INSERT INTO account_birthdate (uid, birthdate) VALUES (?, ?) ON CONFLICT (uid) DO UPDATE SET birthdate = excluded.birthdate", [uid, birthdate]);
