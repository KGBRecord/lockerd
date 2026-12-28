import { expect, test } from "bun:test";
import { defaults } from "../src/app/dates";

test("filter defaults are the last 30 days and the current ISO week", () => {
  expect(defaults(new Date(2026, 11, 28, 0, 30))).toEqual({ start: "2026-11-28", end: "2026-12-28", week: "53", year: "2026" });
  expect(defaults(new Date(2027, 0, 1))).toMatchObject({ week: "53", year: "2026" });
  expect(defaults(new Date(2027, 0, 4))).toMatchObject({ week: "1", year: "2027" });
});
