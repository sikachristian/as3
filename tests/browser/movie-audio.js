import assert from "node:assert/strict";

// A stereo waveform with four distinct 50 ms plateaus for trim and loop tests.
function steps() {
  const bytes = Buffer.alloc(44 + 8820 * 4);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(44100, 24);
  bytes.writeUInt32LE(44100 * 4, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  for (let i = 0; i < 8820; i++) {
    const level = 6000 * (1 + Math.floor(i / 2205));
    bytes.writeInt16LE(level, 44 + i * 4);
    bytes.writeInt16LE(-level, 46 + i * 4);
  }
  return bytes.toString("base64");
}

export async function checkMovieAudio(page) {
  const report = await page.evaluate(async (bytes) => {
    const { movieAudio } = await import("/movie-audio.js");
    const render = (cues, frames = 8) =>
      movieAudio({
        fps: 20,
        root: "movie",
        symbols: { movie: { frames, cues } },
        sounds: { a: { bytes }, b: { bytes } },
      });
    const event = {
      id: "a",
      mode: "event",
      start: 0.05,
      end: 0.15,
      volume: 0.5,
      plays: 2,
    };
    const start = { ...event, mode: "start" };
    const stop = { id: "a", mode: "stop" };
    const stream = { ...event, mode: "stream" };
    const levels = (pcm) => {
      const view = new DataView(pcm.buffer);
      return Array.from({ length: 8 }, (_, frame) => {
        const offset = (frame * 2205 + 1000) * 4;
        return [view.getInt16(offset, true), view.getInt16(offset + 2, true)];
      });
    };
    const overlap = await render({
      2: event,
      3: start,
      4: { ...event, volume: 1 },
      5: stop,
      6: { ...start, plays: 1 },
    });
    // 0.2 + 0.1 and 0.3 denote the very same sample boundary.
    const short = { ...start, start: 0, end: 0.1, plays: 1 };
    const adjacent = await render({ 5: short, 7: short });
    const streams = await render({
      1: stream,
      2: { ...event, id: "b", plays: 1 },
      5: stream,
    });
    const full = { ...event, start: 0, end: 0.2, volume: 1, plays: 1 };
    const clipped = await render({ 1: full, 2: full });
    const tone = await render({ 2: 440 });
    let limit;
    try {
      await render({ 1: 440 }, 20000);
    } catch (error) {
      limit = error.message;
    }
    return {
      silent: [
        (await render()).length,
        (await render({ 1: stop })).length,
        (await render({ 1: { ...event, volume: 0 } })).length,
      ],
      size: overlap.length,
      adjacent: levels(adjacent),
      overlap: levels(overlap),
      streams: levels(streams),
      clipped: levels(clipped)[3],
      tone: [
        tone.slice(0, 2205 * 4).some(Boolean),
        tone.slice(2205 * 4).some(Boolean),
      ],
      limit,
    };
  }, steps());
  const { overlap, adjacent, streams, ...rest } = report;
  // Chrome can round a positive 16-bit WAV sample up by one during decode.
  const stereo = (samples, values) =>
    values.forEach((v, i) => {
      const [left, right] = samples[i];
      assert.ok(Math.abs(left - v) <= 1, "left sample at frame " + (i + 1));
      assert.ok(Math.abs(right + v) <= 1, "right sample at frame " + (i + 1));
    });
  stereo(adjacent, [0, 0, 0, 0, 3000, 6000, 3000, 6000]);
  stereo(overlap, [0, 6000, 9000, 18000, 0, 6000, 9000, 0]);
  stereo(streams, [6000, 6000, 9000, 0, 6000, 9000, 6000, 9000]);
  assert.deepEqual(rest, {
    silent: [0, 0, 0],
    size: 8 * 2205 * 4,
    clipped: [32767, -32768],
    tone: [false, true],
    limit: "MP4 audio exceeds the 128 MiB PCM limit.",
  });
}
