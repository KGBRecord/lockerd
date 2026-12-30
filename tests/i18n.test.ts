import { expect, test } from "bun:test";
import { rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getLang } from "../src/server/lang";
import { sessions, touch } from "../src/server/guard";
import { accountRoutes } from "../src/server/routes/account";
import { getSeen, getUi, setSeen } from "../src/server/lang";
import { en, pickLang, say, tr } from "../src/web/i18n.js";

const VI = /[À-ỹĐđ]/;
const root = new URL("../", import.meta.url).pathname;

// The Vietnamese text is the key, so the Vietnamese dictionary is what the sources say.
test("the Vietnamese in the sources and the English dictionary have the same keys", async () => {
  const used = new Set<string>();
  const unwrapped: string[] = [];
  for (const file of [...new Bun.Glob("src/{app,server}/**/*.{ts,tsx}").scanSync(root), "src/web/host.js"]) {
    let code = (await Bun.file(join(root, file)).text()).replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\/| \/\/ .*$/gm, "");
    // Wrapped texts first: inside a template attribute their quotes would confuse the next pass.
    code = code.replace(/\bt\("((?:[^"\\\n]|\\.)*)"/g, (_, key) => (used.add(key), "t("));
    code = code.replace(/"((?:[^"\\\n]|\\.)*)"/g, (all, text) => (VI.test(text) || Object.hasOwn(en, text) ? (used.add(text), '""') : all));
    if (file.startsWith("src/server/"))
      code = code.replace(/`([^`\n]*)`/g, (all, text) => {
        if (!VI.test(text)) return all;
        let n = 0;
        used.add(text.replace(/\$\{[^}]*\}/g, () => `{${n++}}`));
        return '""';
      });
    unwrapped.push(...code.split("\n").filter((line) => VI.test(line)).map((line) => `${file}: ${line.trim()}`));
  }
  expect(unwrapped).toEqual([]);
  expect([...used].filter((key) => !Object.hasOwn(en, key))).toEqual([]);
  expect(Object.keys(en).filter((key) => !used.has(key))).toEqual([]);
});

test("translates filled-in messages and picks a language", () => {
  expect(say("en", "Ảnh quá lớn (tối đa 14 MB)")).toBe("Photo is too large (max 14 MB)");
  expect(say("en", "Không đọc được dữ liệu từ Locket (mất kết nối)")).toBe("Could not read data from Locket (connection lost)");
  expect([say("vi", "Đã lưu."), say("en", "INVALID_PASSWORD"), tr("vi", "Ảnh|tab")]).toEqual(["Đã lưu.", "INVALID_PASSWORD", "Ảnh"]);
  const person = (language: string) => ({ language, userAgent: "Mozilla/5.0" });
  expect([pickLang(null, person("vi-VN")), pickLang(null, person("fr")), pickLang("vi", person("fr"))]).toEqual(["vi", "en", "vi"]);
  expect(pickLang(null, { language: "en-US", userAgent: "Googlebot/2.1" })).toBe("vi");
});

test("an account keeps its own language on disk, and only its own session writes it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "lang-"));
  process.env.SESSION_DIR = folder;
  for (const uid of ["one", "two"]) {
    const client = { session: { uid } } as never;
    sessions.set(`sid-${uid}`, client);
    touch(client);
  }
  const ask = (uid: string, body?: object) => {
    const req = new Request("http://127.0.0.1/api/me/lang", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) as Bun.BunRequest;
    Object.defineProperty(req, "cookies", { value: new Bun.CookieMap(`sid=sid-${uid}`) });
    return accountRoutes["/api/me/lang"][body ? "POST" : "GET"](req);
  };
  try {
    expect(await (await ask("one")).json()).toEqual({ lang: null });
    expect((await ask("one", { lang: "en" })).status).toBe(200);
    expect((await ask("two", { lang: "vi", uid: "one" })).status).toBe(200);
    expect((await ask("one", { lang: "fr" })).status).toBe(400);
    expect((await ask("nobody", { lang: "vi" })).status).toBe(401);
    delete process.env.SESSION_DIR;
    expect(getLang("one")).toBeNull(); // memory only
    process.env.SESSION_DIR = folder; // reopened from the file
    expect([getLang("one"), getLang("two")]).toEqual(["en", "vi"]);
  } finally {
    delete process.env.SESSION_DIR;
    sessions.delete("sid-one");
    sessions.delete("sid-two");
    rmSync(folder, { recursive: true, force: true });
  }
});

test("read receipts stay off until that account turns them on", () => {
  expect(getSeen("seen-a")).toBe(false);
  setSeen("seen-a", true);
  expect([getSeen("seen-a"), getSeen("seen-b")]).toEqual([true, false]);
  setSeen("seen-a", false);
  expect(getSeen("seen-a")).toBe(false);
});

test("each account chooses v1 or v2 for itself, v1 by default", async () => {
  for (const uid of ["ui-a", "ui-b"]) {
    const client = { session: { uid } } as never;
    sessions.set(`sid-${uid}`, client);
    touch(client);
  }
  const ask = (uid: string, body?: object) => {
    const req = new Request("http://127.0.0.1/api/me/ui", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) as Bun.BunRequest;
    Object.defineProperty(req, "cookies", { value: new Bun.CookieMap(`sid=sid-${uid}`) });
    return accountRoutes["/api/me/ui"][body ? "POST" : "GET"](req);
  };
  try {
    expect(await (await ask("ui-a")).json()).toEqual({ ui: "v1" });
    expect((await ask("ui-a", { ui: "v2", uid: "ui-b" })).status).toBe(200);
    expect([getUi("ui-a"), getUi("ui-b")]).toEqual(["v2", "v1"]);
    expect((await ask("ui-a", { ui: "v3" })).status).toBe(400);
    expect((await ask("nobody", { ui: "v2" })).status).toBe(401);
    expect((await ask("ui-a", { ui: "v1" })).status).toBe(200);
    expect(getUi("ui-a")).toBe("v1");
  } finally {
    sessions.delete("sid-ui-a");
    sessions.delete("sid-ui-b");
  }
});
