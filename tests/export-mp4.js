import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { crc32, deflateSync } from "node:zlib";
import { encodeMP4 } from "../tools/export-mp4.js";

function chunk(name, data = Buffer.alloc(0)) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length);
  result.write(name, 4);
  result.set(data, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}
function fixture({
  audio = true,
  width = 31,
  height = 17,
  count = 12,
  fps = 24,
  broken = false,
} = {}) {
  const pcm = Buffer.alloc(audio ? 4 * Math.round((44100 * count) / fps) : 0);
  for (let i = 0; i < pcm.length; i += 4)
    pcm.writeInt16LE(Math.round(Math.sin(i * 0.015) * 20000), i);
  const header = Buffer.alloc(24);
  for (const [i, value] of [width, height, count, pcm.length].entries())
    header.writeUInt32BE(value, i * 4);
  header.writeDoubleBE(fps, 16);
  const parts = [header, pcm];
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6], 8);
  for (let frame = 0; frame < count; frame++) {
    const data = Buffer.alloc((width * 4 + 1) * height);
    for (let row = 0; row < height; row++) {
      for (let x = 0; x < width; x++)
        data.set([frame * 16, 32, 64, 255], row * (width * 4 + 1) + 1 + 4 * x);
    }
    parts.push(
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk("IHDR", ihdr),
      chunk("tEXt", Buffer.from("Author\0Studio")),
      chunk("IDAT", broken ? Buffer.from("bad") : deflateSync(data)),
      chunk("IEND"),
    );
  }
  return Buffer.concat(parts);
}
function probe(input) {
  assert(Buffer.isBuffer(input));
  assert.equal(input.toString("ascii", 4, 8), "ftyp");
  assert(
    input.indexOf("moov") > 0 && input.indexOf("moov") < input.indexOf("mdat"),
  );
  const p = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "pipe",
      "-show_streams",
      "-of",
      "json",
      "pipe:0",
    ],
    { input, timeout: 10000 },
  );
  assert.equal(p.status, 0, p.stderr?.toString());
  return JSON.parse(p.stdout).streams;
}
const valid = fixture({ audio: false, width: 32, height: 18, fps: 29.97 });
for (const [offset, value] of [
  [0, 0],
  [0, 8193],
  [0, 31],
  [4, 0],
  [8, 0],
  [8, 13],
  [8, 11],
  [8, 2001],
  [12, 1],
  [12, 8],
  [12, 0xffffffff],
  [24, 0],
  [32, 0xffffffff],
]) {
  const invalid = Buffer.from(valid);
  invalid.writeUInt32BE(value, offset);
  await assert.rejects(encodeMP4(invalid), /Invalid/);
}
for (const fps of [NaN, Infinity, 0, -1, 121]) {
  const invalid = Buffer.from(valid);
  invalid.writeDoubleBE(fps, 16);
  await assert.rejects(encodeMP4(invalid), /Invalid/);
}
const crc = Buffer.from(valid);
crc[crc.length - 1] ^= 1;
for (const invalid of [
  null,
  Buffer.alloc(23),
  crc,
  valid.subarray(0, -2),
  Buffer.concat([valid, Buffer.of(0)]),
])
  await assert.rejects(encodeMP4(invalid), /Invalid/);
await assert.rejects(encodeMP4(fixture({ broken: true })), /encoding failed/);
const movie = encodeMP4(fixture());
await assert.rejects(encodeMP4(valid), /already running/);
const output = await movie;
const [video, sound] = probe(output);
assert.deepEqual(
  [
    video.codec_name,
    video.pix_fmt,
    video.width,
    video.height,
    video.nb_frames,
    video.avg_frame_rate,
  ],
  ["h264", "yuv420p", 32, 18, "12", "24/1"],
);
assert.deepEqual(
  [sound.codec_name, sound.channels, sound.sample_rate],
  ["aac", 2, "44100"],
);
assert(Math.abs(+sound.duration - 0.5) < 0.025);
// Only the left channel carries a tone. Decode the AAC to catch endian,
// interleaving and mute regressions that a container probe would miss.
const decoded = spawnSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-protocol_whitelist",
    "pipe",
    "-i",
    "pipe:0",
    "-map",
    "0:a:0",
    "-f",
    "s16le",
    "pipe:1",
  ],
  { input: output, timeout: 10000 },
);
assert.equal(decoded.status, 0, decoded.stderr?.toString());
const peaks = [0, 0];
for (let i = 0; i < decoded.stdout.length; i += 2) {
  const channel = (i % 4) / 2;
  peaks[channel] = Math.max(
    peaks[channel],
    Math.abs(decoded.stdout.readInt16LE(i)),
  );
}
assert(peaks[0] > 10000 && peaks[1] < 100);
const [tiny] = probe(
  await encodeMP4(fixture({ width: 1, height: 1, count: 1, audio: false })),
);
assert.deepEqual([tiny.width, tiny.height, tiny.nb_frames], [2, 2, "1"]);
const silent = probe(await encodeMP4(valid));
assert.equal(silent.length, 1);
assert.equal(silent[0].nb_frames, "12");
const [num, den] = silent[0].avg_frame_rate.split("/").map(Number);
assert(Math.abs(num / den - 29.97) < 0.001);
console.log(
  "MP4 stream validation, H.264 padding, fractional fps, silent and AAC exports passed",
);
for (const value of ["abc", "12.3", "0", "600001", "250", "401"]) {
  await assert.rejects(encodeMP4(valid, false, null, value), /Invalid/);
}
await assert.rejects(encodeMP4(valid, false, { loop: true }, "399"), /Invalid/);
const [trimmed] = probe(await encodeMP4(valid, false, null, "390"));
assert.equal(trimmed.nb_frames, "12");
assert.equal(+trimmed.duration, 0.39);
