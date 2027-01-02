import { expect, test } from "bun:test";
import { isoDay } from "../src/web/dates";

test("a day stays in the browser's own time zone", () => {
  expect(isoDay(new Date(2026, 11, 28, 0, 30))).toBe("2026-12-28");
});
