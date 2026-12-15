import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { compareMovies } from "../tools/compare-movies.js";

const movie = (name, filter, hz = 440, rate = 4) => {
  const file = "coverage/compare-" + name + ".mov";
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=red:s=16x16:d=1:r=" + rate,
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=" + hz + ":duration=1:sample_rate=44100",
    "-vf",
    filter,
    "-c:v",
    "png",
    "-threads:v",
    "1",
    "-pix_fmt",
    "rgba",
    "-c:a",
    "pcm_s16le",
    "-y",
    file,
  ]);
  return file;
};
const source = movie("original", "null");
const same = compareMovies(source, movie("same", "null"));
assert(same.equal);
assert.deepEqual(same.reference, { frames: 4, samplesPerChannel: 44100 });
const changed = compareMovies(
  source,
  movie("changed", "negate=enable='between(n,1,2)'", 880),
);
assert.equal(changed.equal, false);
assert.deepEqual(changed.pixelFrames, { count: 2, ranges: [[2, 3]] });
assert.equal(changed.timingFrames.count, 0);
assert.equal(changed.audioBlocks.count, 44);
const changedRate = compareMovies(source, movie("retimed", "null", 440, 5));
assert.equal(changedRate.timingFrames.count, 5);
assert.equal(changedRate.audioBlocks.count, 0);
assert.deepEqual(changedRate.pixelFrames.ranges, [[5, 5]]);
console.log(
  "Movie comparison identified changed pixels, timestamps and audio blocks",
);
