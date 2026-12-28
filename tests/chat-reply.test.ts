import { expect, test } from "bun:test";
import { repliesIn } from "../src/server/routes/chat";

const doc = (id: string, fields: object) => ({ name: `conversations/c/messages/${id}`, fields });

test("keeps which photo a message answers and only https thumbnails", () => {
  const replies = repliesIn({
    documents: [
      doc("a", { reply_moment: { stringValue: "m1" }, thumbnail_url: { stringValue: "https://example.com/1.webp" } }),
      doc("b", { reply_moment: { nullValue: null } }),
      doc("c", { reply_moment: { stringValue: "m2" }, thumbnail_url: { stringValue: "javascript:alert(1)" }, deleted_moment: { booleanValue: true } }),
    ],
  });
  expect(Object.fromEntries(replies)).toEqual({ a: { thumbnail: "https://example.com/1.webp", deleted: false }, c: { thumbnail: null, deleted: true } });
  expect(repliesIn({ error: {} }).size).toBe(0);
});
