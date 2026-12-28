import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Browsers other than Safari cannot read an iPhone photo; libheif turns it into a JPEG.
export const isHeic = (b: Buffer) => b.toString("latin1", 4, 8) === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(b.toString("latin1", 8, 12));

export async function heicToJpeg(bytes: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "heic-"));
  try {
    await Bun.write(join(dir, "in.heic"), bytes);
    const job = Bun.spawn(["heif-convert", "-q", "92", join(dir, "in.heic"), join(dir, "out.jpg")], { stdout: "ignore", stderr: "ignore", timeout: 30_000 });
    if (await job.exited) throw new Error("heif-convert could not read the photo");
    // A file holding several pictures comes out numbered; the first is the main one.
    const one = Bun.file(join(dir, "out.jpg"));
    return Buffer.from(await ((await one.exists()) ? one : Bun.file(join(dir, "out-1.jpg"))).arrayBuffer());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
