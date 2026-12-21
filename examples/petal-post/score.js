// Original four-voice chip score. Render the loops and cues once, then
// embed them as ordinary PCM sounds for flash.media.Sound to play offline.
import { random } from "./pixels.js";
const rate = 12000;
const triangle = (t) => 1 - 4 * Math.abs((t % 1) - 0.5);
const pulse = (t) => (t % 1 < 0.34 ? 0.65 : -0.35);
const pitch = (m) => 440 * 2 ** ((m - 69) / 12);
function wave(data) {
  const bytes = Buffer.alloc(44 + data.length);
  bytes.write("RIFF");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate, 28);
  bytes.writeUInt16LE(1, 32);
  bytes.writeUInt16LE(8, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(data.length, 40);
  data.forEach(
    (s, i) =>
      (bytes[44 + i] = Math.min(255, Math.max(0, Math.round(128 + 126 * s)))),
  );
  return bytes.toString("base64");
}
function note(out, start, length, m, vol, osc, slide = 0) {
  const span = Math.floor(length * rate);
  const f = pitch(m);
  for (let i = 0; i < span; i++) {
    const a = i / span;
    const env = Math.min(i / 72, 1) * (1 - a) ** 1.25;
    const index = (i + Math.floor(start * rate)) % out.length;
    out[index] += osc(f * (i / rate) * (1 + a * slide)) * vol * env;
  }
}
const melodies = [
  "02475424 13587653 64247210 24675421",
  "47242-57 38631353 24645764 23514210",
  "04240457 86853513 20464207 56452421",
  "72457420 63135642 45796457 86354120",
  "64074624 35785313 02047564 61352120",
  "0479b974 358a8531 24697424 35421040",
];
function music(k) {
  const r = random(9846);
  const grid = [0.18, 0.2, 0.165, 0.21, 0.175, 0.264][k],
    out = new Float32Array(Math.round(grid * 64 * rate));
  const roots = [0, 3, 5, 4, 0, 3, 1, 4],
    scale = k === 4 ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const semis = (i) => scale[i % 7] + Math.floor(i / 7) * 12;
  const base = [60, 62, 65, 60, 62, 60][k],
    melody = melodies[k].replaceAll(" ", "");
  for (let i = 0; i < 64; i++) {
    const t = i * grid,
      root = roots[i >> 3],
      j = parseInt(melody[i % 32], 16);
    if (Number.isFinite(j)) {
      const m = base + semis(i >= 32 && i % 4 === 1 ? j + 2 : j);
      note(out, t, grid * 1.65, m, 0.18, triangle);
      note(out, t, 0.9 * grid, m + 12, 0.076, pulse);
      note(out, t + grid * 1.5, grid * 1.2, m, 0.037, triangle);
    }
    if (i % 2 === 0)
      note(
        out,
        t,
        grid * 2,
        base - 24 + semis(root + (i % 8 === 4 ? 4 : 0)),
        0.22,
        triangle,
      );
    if (i % 2)
      note(out, t, grid, base - 12 + semis(root + ((i + 1) % 6)), 0.08, pulse);
    if (k < 5) {
      if (i % 4 === 0) note(out, t, 0.14, 35, 0.19, triangle, -0.42);
      note(
        out,
        t,
        i % 4 === 2 ? 0.095 : 0.045,
        52,
        i % 4 === 2 ? 0.052 : 0.028,
        () => r(2048) / 1024 - 1,
      );
    }
  }
  return wave(out);
}
export function sounds() {
  const library = {};
  for (let k = 0; k < 6; k++)
    library["song" + k] = {
      name:
        [
          "Peachrise",
          "Water bells",
          "Honey hop",
          "Starlight",
          "Before dawn",
          "For Sarah",
        ][k] + ".wav",
      bytes: music(k),
    };
  const cues = {
    jump: [60, 67],
    coin: [83, 91],
    pop: [67, 54],
    ouch: [56, 47, 41],
    spring: [55, 62, 71, 78],
    bloom: [65, 69, 72, 77],
    letter: [72, 79, 83, 84, 88],
    stamp: [60, 67, 72],
    goal: [60, 64, 67, 72, 76, 79, 84],
    boom: [55, 50, 48, 43],
  };
  for (const [id, pitches] of Object.entries(cues)) {
    const beat = id === "goal" || id === "letter" ? 0.11 : 0.058;
    const out = new Float32Array(
      Math.ceil((beat * pitches.length + 0.16) * rate),
    );
    pitches.forEach((m, i) => {
      note(
        out,
        i * beat,
        beat + 0.085,
        m,
        0.26,
        triangle,
        id === "jump" ? 0.37 : 0,
      );
      note(out, i * beat, 0.11, m + 12, 0.115, pulse);
    });
    library[id] = { name: id + ".wav", bytes: wave(out) };
  }
  return library;
}
