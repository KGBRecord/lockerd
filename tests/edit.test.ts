import { expect, test } from "bun:test";
import { bitrate, TARGET_BYTES } from "../src/web/edit.js";

test("the bitrate keeps a clip under the target size", () => {
  for (const seconds of [20, 60, 120]) expect(((bitrate(seconds) + 128_000) * seconds) / 8).toBeLessThanOrEqual(TARGET_BYTES + 1);
  expect(bitrate(1)).toBe(2_500_000);
});
