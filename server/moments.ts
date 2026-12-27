import { fail, guard } from "./guard";

export const momentsRoutes = {
  "/api/moments": {
    GET: guard(async (req, client) => {
      const pageToken = new URL(req.url).searchParams.get("page");
      return Response.json(await client.moments.getMoments({ limit: 24, pageToken }));
    }),
    POST: guard(async (req, client) => {
      const form = await req.formData();
      const file = form.get("image");
      if (!(file instanceof File) || !file.type.startsWith("image/")) return fail(400, "Cần một tấm ảnh");
      // Anything but an explicit choice stays private.
      const audience = form.get("audience");
      const recipients = form.getAll("to").map(String);
      if (audience === "some" && !recipients.length) return fail(400, "Chưa chọn người nhận");
      await client.moments.post({
        image: Buffer.from(await file.arrayBuffer()),
        caption: String(form.get("caption") ?? ""),
        isPrivate: audience !== "all" && audience !== "some",
        recipients: audience === "some" ? recipients : null,
      });
      return Response.json({ ok: true });
    }),
  },
};
