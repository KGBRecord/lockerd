import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Sessions that survive a restart. Never the password: a refresh token, sealed with a key derived
// from the cookie, under a name derived from it. The files alone open nothing.
// Without SESSION_DIR or systemd's STATE_DIRECTORY, sessions stay in memory only.
export type Saved = { born: number; seen: number; data: { uid: string; email: string; refreshToken: string; installationId: string } };

const folder = () => process.env.SESSION_DIR || process.env.STATE_DIRECTORY || "";
const derive = (label: string, id: string) => createHash("sha256").update(`${label}:${id}`).digest();
const fileOf = (id: string) => join(folder(), `${derive("file", id).toString("hex")}.json`);

export function save(id: string, { born, seen, data }: Saved) {
  if (!folder()) return;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive("key", id), iv);
  const sealed = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
  mkdirSync(folder(), { recursive: true, mode: 0o700 });
  const record = { born, seen, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), sealed: sealed.toString("base64") };
  writeFileSync(`${fileOf(id)}.tmp`, JSON.stringify(record), { mode: 0o600 });
  renameSync(`${fileOf(id)}.tmp`, fileOf(id));
}

export function load(id: string): Saved | undefined {
  if (!folder() || !id) return;
  try {
    const { born, seen, iv, tag, sealed } = JSON.parse(readFileSync(fileOf(id), "utf-8"));
    const decipher = createDecipheriv("aes-256-gcm", derive("key", id), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    const data = JSON.parse(Buffer.concat([decipher.update(Buffer.from(sealed, "base64")), decipher.final()]).toString());
    return { born, seen, data };
  } catch {
    return; // missing, damaged or not ours
  }
}

export function drop(id: string) {
  if (folder()) rmSync(fileOf(id), { force: true });
}

export function prune(expired: (born: number, seen: number) => boolean) {
  if (!folder()) return;
  try {
    for (const name of readdirSync(folder()).filter((n) => n.endsWith(".json"))) {
      const { born, seen } = JSON.parse(readFileSync(join(folder(), name), "utf-8"));
      if (expired(born, seen)) rmSync(join(folder(), name), { force: true });
    }
  } catch {
    // housekeeping only
  }
}
