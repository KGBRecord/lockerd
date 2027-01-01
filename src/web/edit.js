// Trims, squares and shrinks a video in the browser with its own encoder, so a long clip fits the upload cap.
// ponytail: records while playing, so 30 s of video takes 30 s; WebCodecs if people find that too slow.
export const TARGET_BYTES = 5.5 * 1024 * 1024; // under 6 MB the server posts without its slow re-encode
export const bitrate = (seconds) => Math.floor(Math.min(2_500_000, Math.max(250_000, (TARGET_BYTES * 8) / seconds - 128_000)));

const once = (target, type) => new Promise((done, fail) => {
  target.addEventListener(type, done, { once: true });
  target.addEventListener("error", () => fail(new Error(type)), { once: true });
});

// Call straight from a tap: iOS only lets sound play after one.
export async function editVideo(file, { start, end, place, mute }, progress) {
  const source = Object.assign(document.createElement("video"), { src: URL.createObjectURL(file), playsInline: true, preload: "auto", muted: mute });
  const audio = mute ? null : new AudioContext();
  let frame;
  try {
    audio?.resume();
    await source.play(); // unlocks the element while the tap still counts
    source.pause();
    const side = Math.min(source.videoWidth, source.videoHeight);
    const size = Math.min(side, 720) & ~1;
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const g = canvas.getContext("2d");
    const draw = () => g.drawImage(source, (source.videoWidth - side) * place, (source.videoHeight - side) * place, side, side, 0, 0, size, size);
    const seeked = once(source, "seeked");
    source.currentTime = start;
    await seeked;
    draw();
    const stream = canvas.captureStream(30);
    if (audio) {
      const out = audio.createMediaStreamDestination();
      audio.createMediaElementSource(source).connect(out); // not to the speakers
      for (const track of out.stream.getAudioTracks()) stream.addTrack(track);
    }
    const type = ["video/mp4", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate(end - start), audioBitsPerSecond: 128_000 });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const stopped = once(recorder, "stop");
    recorder.start(1000);
    await source.play();
    await new Promise((done, fail) => {
      const tick = () => {
        // A hidden tab stops painting and would record a frozen picture.
        if (document.hidden) return fail(new Error("hidden"));
        draw();
        progress(Math.min(1, (source.currentTime - start) / (end - start)));
        if (source.ended || source.currentTime >= end) return done();
        frame = requestAnimationFrame(tick);
      };
      tick();
    });
    recorder.stop();
    await stopped;
    return new File(parts, type === "video/mp4" ? "moment.mp4" : "moment.webm", { type });
  } finally {
    cancelAnimationFrame(frame);
    source.pause();
    URL.revokeObjectURL(source.src);
    audio?.close();
  }
}
