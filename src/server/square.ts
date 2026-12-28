import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Cuts a video or animated GIF to a square MP4. x and y place the square like CSS object-position (0 to 1).
export async function square(bytes: Buffer, x: number, y: number) {
  const dir = await mkdtemp(join(tmpdir(), "square-"));
  try {
    await Bun.write(join(dir, "in"), bytes);
    const filter = `crop='min(iw,ih)':'min(iw,ih)':(iw-ow)*${x}:(ih-oh)*${y},scale=w='trunc(min(1080,iw)/2)*2':h=ow`;
    const job = Bun.spawn(
      ["ffmpeg", "-v", "error", "-protocol_whitelist", "file", "-i", join(dir, "in"), "-vf", filter, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", join(dir, "out.mp4")],
      { stdout: "ignore", stderr: "ignore", timeout: 120_000 },
    );
    if (await job.exited) throw new Error("ffmpeg could not crop the video");
    return Buffer.from(await Bun.file(join(dir, "out.mp4")).arrayBuffer());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
