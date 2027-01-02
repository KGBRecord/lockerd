import { expect, test } from "bun:test";
import { diffFriends } from "../src/web/lost";

const a = { uid: "a", name: "An" };
const b = { uid: "b", name: "Bình" };

test("records who disappeared, once, and forgets them when they return", () => {
  const first = diffFriends([], [], [a, b], "1/1");
  expect(first.lost).toEqual([]);
  const second = diffFriends(first.known, first.lost, [a], "2/1");
  expect(second.lost).toEqual([{ ...b, at: "2/1" }]);
  expect(diffFriends(second.known, second.lost, [a], "3/1").lost).toEqual(second.lost);
  expect(diffFriends(second.known, second.lost, [a, b], "4/1").lost).toEqual([]);
});

test("an empty list or a nameless profile loses nothing", () => {
  expect(diffFriends([a, b], [], [], "1/1")).toEqual({ known: [a, b], lost: [] });
  expect(diffFriends([a], [], [{ uid: "a", name: "" }], "1/1").known).toEqual([a]);
});
