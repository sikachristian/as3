import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const project = JSON.parse(
  readFileSync("examples/Pulse Grid.as3studio", "utf8"),
);
const rate = 44100;
const voices = Object.values(project.scene.sounds).map(({ bytes }) => {
  const wav = Buffer.from(bytes, "base64");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), rate);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString("ascii", 36, 40), "data");
  const samples = Float64Array.from(
    { length: (wav.length - 44) / 2 },
    (_, i) => wav.readInt16LE(44 + i * 2) / 32768,
  );
  assert.equal(samples[0], 0);
  assert.equal(samples.at(-1), 0);
  assert(samples.some((v) => Math.abs(v) > 0.03));
  return samples;
});
assert.equal(voices.length, 5);

// Bound every possible pad combination, even when muting a row removes
// cancellation. Include the loop boundary and the 60 fps step rounding.
for (const bpm of [90, 120, 150]) {
  const fps = project.scene.fps;
  const length =
    Math.ceil((rate * 32 * 15) / bpm) +
    Math.max(...voices.map((v) => v.length));
  const positive = new Float64Array(length);
  const negative = new Float64Array(length);
  let peak = 0;
  for (let step = 0; step < 32; step++) {
    const start = Math.round((Math.ceil((step * 15 * fps) / bpm) * rate) / fps);
    for (const voice of voices) {
      voice.forEach((v, i) => {
        const bus = v > 0 ? positive : negative;
        bus[start + i] += Math.abs(v);
        peak = Math.max(peak, bus[start + i]);
      });
    }
  }
  console.log(
    "Pulse Grid",
    bpm,
    "BPM worst case",
    (20 * Math.log10(peak)).toFixed(2),
    "dBFS",
  );
  assert(peak < 0.85, "Leave headroom for overlapping drum tails");
}
