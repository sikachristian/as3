import assert from "node:assert/strict";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { geometry } from "../packages/compiler/classic-geometry.js";
import { classicFilters } from "../packages/compiler/classic-filters.js";
import { bitmapData } from "../packages/compiler/classic-bitmap.js";
import { MovieClip } from "../packages/runtime/display-list.js";

// The DOM-independent checks exercise the actual RGBA buffer math. This
// surface implements identity transfers. Rendered exports use OffscreenCanvas.
class Surface {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    const bytes = new Uint8ClampedArray(width * height * 4);
    this.ctx = {
      canvas: this,
      bytes,
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img) => bytes.set(img.data),
      getImageData: () => ({ data: bytes.slice() }),
      drawImage: (input) => bytes.set(input.ctx.bytes),
      transform() {},
      save() {},
      restore() {},
      beginPath() {},
      rect() {},
      clip() {},
    };
  }
  getContext() {
    return this.ctx;
  }
}

const lib = classicLibrary(2),
  { globals, get, set } = lib;
const table = (o) => new Map(Object.entries(o));
const byScope = new WeakMap();
const types = geometry(lib, table, byScope, new WeakMap());
for (const [k, v] of Object.entries(types)) set(globals, k, v);
const { Point, Rectangle, ColorTransform, Matrix } = types;
const p = Point(0, 0);
const library = new Map();
let charge = 0;
const filters = classicFilters(lib, table, () => {
  throw Error("Unexpected lookup");
});
const record = bitmapData(
  lib,
  table,
  {
    charge: (n) => {
      charge += n;
    },
  },
  byScope,
  filters,
  library,
);
const bitmap = get(globals, "BitmapData");
const before = globalThis.OffscreenCanvas,
  scale = globalThis.devicePixelRatio;
globalThis.OffscreenCanvas = Surface;
globalThis.devicePixelRatio = 1;
try {
  const a = bitmap(3, 2, true, 0xff000000),
    b = bitmap(3, 2, true, 0xff000000);
  const r = get(a, "rectangle"),
    at = (x, y) => get(a, "getPixel32")(x, y);
  const call = (name, ...args) => get(a, name)(...args);
  const red = 0xffff0000,
    blue = 0xff0000ff,
    green = 0xff00ff00;
  call("fillRect", r, red);
  call("copyChannel", a, r, p, 1, 4);
  assert.equal(at(0, 0), 0xffff00ff);
  assert.throws(() => call("copyChannel", a, r, p, 0, 1), /channel/);
  assert.throws(() => call("copyChannel", a, r, p, 1, 0), /channel/);
  call("merge", b, r, p, 128, 128, 128, 128);
  assert.equal(at(0, 1), 0xff7f007f);
  call("paletteMap", b, r, p, [0x110000], [0x7700], null, null);
  assert.equal(at(1, 1), 0xff117700);
  assert.equal(call("threshold", b, r, p, ">", 0, green), 6);
  assert.equal(at(2, 1), green);
  assert.equal(call("threshold", b, r, p, "<", 0, blue, 0xffffffff, true), 0);
  assert.equal(at(2, 1), 0xff000000);
  for (const op of [">=", "<=", "==", "!="]) call("threshold", b, r, p, op, 0);
  assert.throws(() => call("threshold", a, r, p, "~=", 1), /threshold/);
  call("noise", 10, 12, 12);
  assert.equal(at(0, 0), 0xff0c0c0c);
  call("noise", 10, 3, 3, 1);
  assert.equal(at(0, 0), 0xff030000);
  call("noise", 10, 4, 4, 8, true);
  assert.equal(at(0, 0), 0x04040404);
  call("noise", 17);
  const first = at(0, 0);
  call("noise", 17);
  assert.equal(at(0, 0), first);
  call("fillRect", r, 0);
  call("fillRect", Rectangle(1, 0, 1, 2), red);
  call("floodFill", 0, 1, blue);
  call("floodFill", 0, 1, blue);
  call("floodFill", -1, 2, blue);
  assert.deepEqual([at(0, 0), at(1, 0), at(2, 0)], [blue, red, 0]);
  call("floodFill", 2, 0, red);
  const rect = call("getColorBoundsRect", 0xffffffff, blue);
  assert.deepEqual(
    ["x", "y", "width", "height"].map((k) => get(rect, k)),
    [0, 0, 1, 2],
  );
  assert.equal(get(call("getColorBoundsRect", 0xffffffff, green), "width"), 0);
  assert(call("hitTest", p, 1, Point(0, 0)));
  assert(!call("hitTest", p, 1, Point(-1, 4)));
  assert(call("hitTest", p, 1, Rectangle(0, 0, 3, 2)));
  assert(call("hitTest", p, 1, b, p));
  get(b, "fillRect")(r, 0);
  assert(!call("hitTest", p, 1, b, p, 5));
  call("copyPixels", b, r, p, b, p, true);
  assert.equal(at(0, 0), blue);
  call("fillRect", r, 0);
  call("copyPixels", b, r, p, null, null, true);
  assert.equal(at(0, 0), 0);
  const opaque = bitmap(3, 2, false, 0);
  get(opaque, "floodFill")(2, 1, 0x55);
  assert.equal(get(opaque, "getPixel32")(0, 0), 0xff000055);
  get(opaque, "colorTransform")(r, ColorTransform(1, 1, 1, 0));
  assert.equal(get(opaque, "getPixel32")(0, 0), 0xff000055);
  get(b, "fillRect")(r, green);
  call("draw", b);
  assert.equal(at(1, 1), green);
  call("colorTransform", Rectangle(-3, 0, 2, 2), ColorTransform());
  call("colorTransform", r, ColorTransform(1, 0, 1, 1, 255));
  assert.equal(at(1, 0), red);
  call(
    "draw",
    b,
    Matrix(),
    ColorTransform(1, 0, 1, 1, 0, 0, 255),
    "add",
    r,
    true,
  );
  assert.equal(at(1, 0), blue);
  const clip = new MovieClip(),
    scope = new Map();
  byScope.set(scope, clip);
  call("draw", scope, null, null, null);
  assert.equal(at(0, 0), 0);
  get(opaque, "draw")(a);
  assert.equal(get(opaque, "getPixel32")(0, 0), 0xff000000);
  const filter = get(globals, "ColorMatrixFilter")();
  get(filter, "matrix")[9] = -255;
  get(filter, "matrix")[14] = 255;
  call("applyFilter", b, r, p, filter);
  assert.equal(at(2, 1), blue);
  call("applyFilter", b, Rectangle(), p, filter);
  call("applyFilter", b, r, p, get(globals, "BlurFilter")(0, 0));
  assert.equal(at(2, 1), green);
  library.set("photo", record(a).surface);
  const load = get(bitmap, "loadBitmap"),
    image = load("photo");
  assert.equal(get(image, "getPixel32")(1, 0), green);
  assert.equal(load("unknown"), null);
  assert(charge > 20);
  call("perlinNoise", 3, 2, 2, 29, false, true);
  const sample = at(1, 0);
  call("perlinNoise", 3, 2, 2, 29, false, true);
  assert.equal(at(1, 0), sample);
  call("perlinNoise", 2, 3, 2, 6, true, false, 9, false, [Point(1, 2)]);
  assert.equal(at(1, 1) & 0xffff, 0);
  call("perlinNoise", 3, 3, 2, 17, true, true, 7, true);
  assert.equal(at(1, 1) & 255, (at(1, 1) >> 8) & 255);
  for (const args of [
    [NaN, 1, 2],
    [0, 1, 2],
    [1, 0, 2],
    [1, 1, 0],
    [1, 1, 17],
  ])
    assert.throws(() => call("perlinNoise", ...args), /frequency/);
  for (const [w, h] of [
    [0, 1],
    [1, 0],
    [3000, 3],
    [1, 3000],
  ])
    assert.throws(
      () => call("pixelDissolve", a, Rectangle(0, 0, w, h), p),
      /dissolve/,
    );
  call("fillRect", r, red);
  const firstSeed = call("pixelDissolve", a, r, p);
  call("pixelDissolve", a, r, p, firstSeed, 5);
  assert.equal(
    get(call("getColorBoundsRect", 0xffffffff, 0, false), "width"),
    0,
  );
  call("pixelDissolve", b, r, p, 0, 6);
  assert.equal(at(2, 1), green);
} finally {
  if (before === undefined) delete globalThis.OffscreenCanvas;
  else globalThis.OffscreenCanvas = before;
  if (scale === undefined) delete globalThis.devicePixelRatio;
  else globalThis.devicePixelRatio = scale;
}
console.log(
  "Classic ARGB, drawing, filtering, threshold, color, flood fill, noise and alpha tests passed",
);
