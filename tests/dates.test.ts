import { expect, test } from "bun:test";
import { defaults, isoDay } from "../src/app/dates";

test("filter defaults are the current ISO week", () => {
  expect(defaults(new Date(2026, 11, 28, 0, 30))).toEqual({ week: "53", year: "2026" });
  expect(isoDay(new Date(2026, 11, 28, 0, 30))).toBe("2026-12-28");
  expect(defaults(new Date(2027, 0, 1))).toMatchObject({ week: "53", year: "2026" });
  expect(defaults(new Date(2027, 0, 4))).toMatchObject({ week: "1", year: "2027" });
});
