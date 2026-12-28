import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error the library ships no types for its session module
import { SessionManager } from "../node_modules/locket.js/lib/session";
import { end, IDLE_MS, resume, sessions, touch } from "../src/server/guard";
import { createClient } from "../src/server/locket";

const id = crypto.randomUUID();
const signIn = () => {
  const client = createClient();
  Object.assign(client.session, { uid: "u1", email: "me@example.com", refreshToken: "secret-refresh", idToken: "t", expiresAt: 0 });
  sessions.set(id, client);
  touch(client, id);
};

test("a session survives a restart, sealed, and dies with logout, age or a refused token", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sessions-"));
  process.env.SESSION_DIR = dir;
  const refresh = spyOn(SessionManager.prototype, "refresh").mockResolvedValue(undefined);
  try {
    signIn();
    const stored = readdirSync(dir);
    expect(stored).toHaveLength(1);
    const text = readFileSync(join(dir, stored[0]!), "utf-8");
    for (const secret of ["secret-refresh", "me@example.com", id]) expect(text + stored[0]).not.toContain(secret);

    sessions.clear(); // the restart
    const [a, b] = await Promise.all([resume(id), resume(id)]);
    expect(a?.session.refreshToken).toBe("secret-refresh");
    expect(a).toBe(b!);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(await resume(crypto.randomUUID())).toBeUndefined();

    sessions.clear();
    refresh.mockRejectedValueOnce(new Error("Token refresh request failed: offline"));
    expect(await resume(id)).toBeUndefined();
    expect(readdirSync(dir)).toHaveLength(1);

    process.env.ALLOWED_EMAILS = "other@example.com";
    expect(await resume(id)).toBeUndefined();
    delete process.env.ALLOWED_EMAILS;
    expect(readdirSync(dir)).toHaveLength(0);

    signIn();
    sessions.clear();
    const later = spyOn(Date, "now").mockReturnValue(Date.now() + IDLE_MS + 1);
    expect(await resume(id)).toBeUndefined();
    later.mockRestore();
    expect(readdirSync(dir)).toHaveLength(0);

    signIn();
    sessions.clear();
    refresh.mockRejectedValueOnce(new Error("Token refresh failed: TOKEN_EXPIRED"));
    expect(await resume(id)).toBeUndefined();
    expect(readdirSync(dir)).toHaveLength(0);

    signIn();
    end(id);
    expect(await resume(id)).toBeUndefined();
  } finally {
    refresh.mockRestore();
    sessions.clear();
    delete process.env.SESSION_DIR;
    delete process.env.ALLOWED_EMAILS;
    rmSync(dir, { recursive: true, force: true });
  }
});
