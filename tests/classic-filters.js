import assert from "node:assert/strict";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { classicFilters, blend } from "../packages/compiler/classic-filters.js";

const lib = classicLibrary(2),
  { get, set, globals } = lib;
const table = (o) => new Map(Object.entries(o));
const make = (name, ...values) => get(globals, name + "Filter")(...values);
set(globals, "flash", new Map());
const data = {
  width: 2,
  height: 1,
  image: { data: new Uint8ClampedArray([255, 255, 0, 255, 255, 255, 0, 255]) },
};
const { effect, write, read } = classicFilters(lib, table, () => data);

assert(get(get(globals, "flash"), "filters").has("BlurFilter"));
assert.throws(() => effect(make("Bitmap")), /BitmapFilter/);
assert.throws(() => write({}, [new Map()]), /BitmapFilter/);
assert.throws(() => write({}, new Array(9)), /up to 8/);
assert.throws(() => make("ColorMatrix", new Array(257)), /256/);
assert.throws(() => effect(make("ColorMatrix", "matrix")), /length/);
assert.throws(() => effect(make("ColorMatrix", [2, 3])), /length/);
assert.throws(() => effect(make("GradientGlow")), /2 to 15/);
assert.throws(
  () => effect(make("GradientGlow", 4, 45, new Array(16))),
  /2 to 15/,
);
assert.throws(() => blend("other"), /Unsupported blend/);
assert.equal(blend("Add"), "add");
const clip = { placement: { x: 8 } };
const shadow = make("DropShadow", 10, 90, 0x456, 0.3, 4, 6, 1, 1, true, true);
assert.deepEqual(read(clip), []);
const glow = make("Glow");
write(clip, [shadow, glow, make("Blur")]);
set(shadow, "distance", 52);
assert.equal(clip.placement.x, 8);
const [drop, halo, blur] = clip.placement.effect;
assert.equal(drop.color, "#000456");
assert.equal(drop.y, 10);
assert.equal(drop.opacity, 30);
assert.equal(drop.region, "inner");
assert.equal(halo.type, "glow");
assert.equal(halo.region, "outer");
assert.equal(blur.radius, 2);
const copy = read(clip)[0];
set(copy, "distance", 44);
assert.equal(get(read(clip)[0], "distance"), 10);
assert.equal(get(get(copy, "clone")(), "distance"), 44);
write(clip, []);
assert.equal(clip.placement.effect, undefined);
assert.equal(effect(make("Bevel")).gradientStops[1].color, "#ffffff");
for (const name of ["GradientGlow", "GradientBevel"]) {
  const style = effect(make(name, 4, 15, [0, 0xff00ff], [0.4, 0.9], [0, 255]));
  assert.equal(style.type, "gradient" + name.slice(8));
  assert.deepEqual(style.gradientStops[1], {
    color: "#ff00ff",
    alpha: 0.9,
    offset: 1,
  });
}

function apply(fx) {
  const frame = {
    data: new Uint8ClampedArray([32, 15, 16, 255, 64, 32, 15, 128]),
  };
  let output;
  effect(fx).processPixels({
    canvas: { width: 2, height: 1 },
    getImageData: () => frame,
    putImageData: (r) => (output = r),
  });
  return [...output.data];
}
const matrix = make("ColorMatrix");
get(matrix, "matrix")[4] = 5;
assert.deepEqual(apply(matrix), [37, 15, 16, 255, 69, 32, 15, 128]);
assert.throws(() => effect(make("Convolution")), /kernel/);
assert.throws(() => effect(make("Convolution", 2, 0)), /kernel/);
assert.throws(() => effect(make("Convolution", 20, 20)), /kernel/);
assert.throws(
  () =>
    effect(make("Convolution", 1, 1, [1])).processPixels({
      canvas: { width: 9000, height: 9000 },
      getImageData: () => ({}),
    }),
  /pixel budget/,
);
assert.deepEqual(
  apply(make("Convolution", 1, 1, [2], 1)),
  [64, 30, 32, 255, 128, 64, 30, 128],
);
assert.deepEqual(
  apply(make("Convolution", 3, 1, [0, 0, 1], 0, 0, false, false, 0xff0000, 1)),
  [64, 32, 15, 128, 255, 0, 0, 255],
);
assert.deepEqual(
  apply(make("Convolution", 3, 1, [1, 0, -1], 0, 32)),
  [0, 15, 33, 255, 0, 15, 33, 128],
);
const displace = (mode) =>
  apply(
    make(
      "DisplacementMap",
      null,
      table({ x: 0, y: 0 }),
      1,
      0,
      2,
      0,
      mode,
      0x55,
      1,
    ),
  );
assert.deepEqual(displace("wrap"), [64, 32, 15, 128, 32, 15, 16, 255]);
assert.deepEqual(displace("ignore"), [64, 32, 15, 128, 64, 32, 15, 128]);
assert.deepEqual(displace("color"), [64, 32, 15, 128, 0, 0, 85, 255]);
assert.deepEqual(displace("clamp"), [64, 32, 15, 128, 64, 32, 15, 128]);
data.image = null;
assert.deepEqual(displace("wrap"), [32, 15, 16, 255, 64, 32, 15, 128]);
console.log(
  "Classic script filter cloning, descriptor conversion and pixel effects passed",
);
