import { expect, test } from "bun:test";
import { createClient } from "../src/server/locket";

test("login and API calls never reach the library author's server", async () => {
  const hosts: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    hosts.push(new URL(url).hostname);
    return Response.json({ idToken: "t", localId: "u", refreshToken: "r", expiresIn: "3600" });
  }) as unknown as typeof fetch;
  try {
    const client = createClient();
    await client.login("a@b.c", "x");
    await client.postApi("getLatestMomentV2", {});
  } finally {
    globalThis.fetch = real;
  }
  expect(hosts).toEqual(["identitytoolkit.googleapis.com", "api.locketcamera.com"]);
});
