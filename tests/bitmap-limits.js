import assert from "node:assert/strict";
import {
  bitmapSize,
  createPlayer,
  projectBitmaps,
} from "../packages/runtime/index.js";

// Tiny header fixtures exercise the limits without allocating pixel buffers.
const pngHeader = (w, h) => {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, w);
  view.setUint32(20, h);
  return bytes;
};
const jpegHeader = Uint8Array.of(
  255, 216, 255, 192, 0, 11, 8, 0, 16, 0, 32, 1, 1, 17, 0,
);
const gifFrame = Uint8Array.of(
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 0, 0, 0,
  44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0, 59,
);
assert.deepEqual(bitmapSize(pngHeader(32, 16)), [32, 16]);
assert.deepEqual(bitmapSize(jpegHeader), [32, 16]);
assert.deepEqual(bitmapSize(gifFrame), [1, 1]);
assert.throws(() => bitmapSize(pngHeader(8193, 1)), /8,192/);
assert.throws(() => bitmapSize(pngHeader(8000, 4001)), /32 megapixels/);
const outsideGif = gifFrame.slice();
outsideGif[15] = 1;
assert.throws(() => bitmapSize(outsideGif), /Invalid or unsupported/);
assert.throws(() => bitmapSize(Uint8Array.of(255, 216, 255, 218)), /Invalid/);

const invalid = (bytes) =>
  assert.throws(() => bitmapSize(bytes), /Invalid or unsupported/);
invalid(null);
invalid("bad_encoding!");
invalid(Buffer.alloc(25));
assert.throws(() => bitmapSize(""), /48 MiB/);
assert.throws(() => bitmapSize(new Uint8Array()), /48 MiB/);
const huge = "A".repeat(64 * 1024 * 1024 + 1);
assert.throws(() => bitmapSize(huge), /48 MiB/);
assert.deepEqual(bitmapSize(pngHeader(8192, 1).buffer), [8192, 1]);
assert.throws(() => bitmapSize(pngHeader(0, 1)), /8,192/);
assert.throws(() => bitmapSize(pngHeader(1, 0)), /8,192/);

// Skip metadata, standalone and padding markers before a progressive frame.
const jpeg = (...markers) => Uint8Array.of(255, 216, ...markers);
const metadata = [255, 225, 0, 5, 1, 2, 3];
assert.deepEqual(
  bitmapSize(
    jpeg(...metadata, 255, 1, 255, 208, 255, 255, 194, ...jpegHeader.slice(4)),
  ),
  [32, 16],
);
for (const tail of [
  [17],
  [255],
  [255, 0],
  [255, 217],
  [255, 218],
  [255, 192, 0],
  [255, 192, 0, 1],
  [255, 192, 0, 10],
  [255, 192, 0, 2],
  [255, 196, 0, 2],
])
  invalid(jpeg(...metadata, ...tail));
const tall = jpegHeader.slice();
tall[7] = 33;
assert.throws(() => bitmapSize(tall), /8,192/);

const screen = gifFrame.slice(0, 13);
const frame = gifFrame.slice(13, -1);
const gif = (...parts) => Uint8Array.of(...screen, ...parts);
const palette = [0, 0, 0, 255, 255, 255];
const local = [...frame.slice(0, 9), 128, ...palette, ...frame.slice(10)];
assert.deepEqual(bitmapSize(gif(33, 254, 1, 65, 0, ...local, 59)), [1, 1]);
for (const tail of [
  [],
  [59],
  [2],
  [33, 254],
  [33, 254, 10, 0],
  [44],
  [...frame.slice(0, 10)],
  [...frame],
  [...frame.slice(0, 5), 0, 0, 1, 0, 0],
  [...frame.slice(0, 7), 0, 0, 0],
])
  invalid(gif(...tail));
const overTime = gif(
  ...Array(1201)
    .fill([...frame])
    .flat(),
  59,
);
assert.throws(() => bitmapSize(overTime), /1,200 GIF drawings/);
const overArea = gif(
  ...Array(5)
    .fill([...frame])
    .flat(),
  59,
);
new DataView(overArea.buffer).setUint16(6, 8000, true);
new DataView(overArea.buffer).setUint16(8, 4000, true);
assert.throws(() => bitmapSize(overArea), /128 megapixels/);

const png = (w, h, tag = 0) =>
  Buffer.from([...pngHeader(w, h), tag]).toString("base64");
// The binary reader can recover wide backgrounds from legacy projects.
// The player must accept these while retaining bounds on videos and imports.
const panorama = png(10280, 1320);
assert.throws(() => bitmapSize(panorama), /8,192/);
assert.equal(projectBitmaps({ background: { bitmap: panorama } }).size, 1);
assert.equal(projectBitmaps({ vertical: { bitmap: png(1024, 16384) } }).size, 1);
assert.throws(() => projectBitmaps({ v: { video: [panorama] } }), /8,192/);
for (const image of [png(16385, 1), png(16384, 1025), png(0, 10000), png(10000, 0)])
  assert.throws(() => projectBitmaps({ still: { bitmap: image } }), /16,384/);
const bitmap = png(8000, 4000);
const video = Array.from({ length: 4 }, (_, n) => png(8000, 4000, n));
assert.equal(projectBitmaps({ still: { bitmap }, clip: { video } }).size, 4);
const rejectLibrary = async (symbols, message) => {
  // A rejected project must never reach application code or native decoding.
  const project = {
    scene: { version: 1, symbols },
    link: () => assert.fail("linked"),
  };
  await assert.rejects(createPlayer({ project }), message);
};
await rejectLibrary(
  { clip: { video: [...video, png(1, 1)] } },
  /128 megapixels/,
);
await rejectLibrary({ clip: { video: [1] } }, /Invalid project image/);
await rejectLibrary({ clip: { video: [""] } }, /Invalid project image/);
await rejectLibrary({ clip: { video: "bad" } }, /1,200 frames/);
await rejectLibrary(
  { clip: { video: Array(1201).fill(bitmap) } },
  /1,200 frames/,
);
await rejectLibrary({ still: { bitmap: huge } }, /64 MiB/);
await rejectLibrary(
  {
    still: { bitmap },
    clip: { video: Array.from({ length: 1200 }, (_, i) => png(i + 1, 1)) },
  },
  /1,200 assets/,
);
console.log("Bitmap headers, bounds and aggregate project limits passed");
