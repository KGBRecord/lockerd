import { expect, test } from "bun:test";
import { square } from "../src/server/square";

const run = (...args: string[]) => Bun.spawnSync(["ffmpeg", "-v", "error", ...args]).stdout;

test.skipIf(!Bun.which("ffmpeg"))("cuts the chosen square out of a wide clip", async () => {
  // Left half red, right half blue.
  const gif = Buffer.from(run("-f", "lavfi", "-i", "color=red:s=100x100:d=0.4", "-f", "lavfi", "-i", "color=blue:s=100x100:d=0.4", "-filter_complex", "hstack", "-f", "gif", "-"));
  for (const [x, red] of [[0, true], [1, false]] as const) {
    const out = `${process.env.TMPDIR ?? "/tmp"}/square-test-${x}.mp4`;
    await Bun.write(out, await square(gif, x, 0.5));
    const pixels = run("-i", out, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-");
    expect(pixels.length).toBe(100 * 100 * 3);
    expect(pixels[0]! > 200).toBe(red);
    await Bun.file(out).delete();
  }
});
