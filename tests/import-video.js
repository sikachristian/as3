import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { importVideo } from "../tools/import-video.js";

function clip(withAudio) {
  return execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=green:s=64x32:r=30:d=1",
    ...(withAudio
      ? [
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=880:duration=1",
          "-c:a",
          "libopus",
        ]
      : []),
    "-c:v",
    "libvpx",
    "-f",
    "webm",
    "pipe:1",
  ]);
}
const webm = clip(true);
await assert.rejects(importVideo(webm, 0, false), /1–120 fps/);
await assert.rejects(
  importVideo(Buffer.from("FLV"), 12, false),
  /Could not decode/,
);
const video = importVideo(webm, 24, true);
await assert.rejects(importVideo(webm, 24, false), /Another video/);
const { w, h, sound, video: frames } = await video;
assert.deepEqual([w, h], [64, 32]);
assert(frames.length >= 24 && frames.length <= 25);
assert(Math.abs(sound.duration - 1) < 0.02);
const wav = Buffer.from(sound.bytes, "base64");
assert.equal(wav.readUInt32LE(40), wav.length - 44);
assert.equal(sound.peaks.length, 128);
assert(sound.peaks.some((peak) => peak > 0.01));
const silent = clip(false);
await assert.rejects(
  importVideo(silent, 12, true),
  /deselecting Import soundtrack/,
);
assert.equal((await importVideo(silent, 12, false)).video.length, 12);
console.log(
  "WebM resampling, soundtrack extraction, import limits and missing audio passed",
);
