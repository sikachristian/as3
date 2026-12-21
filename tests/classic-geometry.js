import assert from "node:assert/strict";
import { geometry } from "../packages/compiler/classic-geometry.js";
import {
  classicLibrary,
  nativeInstance,
} from "../packages/compiler/classic-library.js";

for (const version of [1, 2]) {
  const lib = classicLibrary(version),
    { get, set } = lib;
  const table = (data) => {
    const out = new Map();
    for (const [key, value] of Object.entries(data)) set(out, key, value);
    return out;
  };
  const { Point, Matrix, Rectangle, ColorTransform, flash } = geometry(
    lib,
    table,
  );
  assert.equal(get(get(flash, "geom"), "Point"), Point);
  const call = (obj, k, ...args) => get(obj, k)(...args);
  const xy = (p) => [get(p, "x"), get(p, "y")];
  const dim = (r) => [...xy(r), get(r, "width"), get(r, "height")];
  const p = Point(3, 4),
    zero = Point();
  assert.equal(get(p, "length"), 5);
  assert(nativeInstance(p, Point));
  assert.equal(get(p, "constructor"), undefined);
  assert.equal(get(p, "__proto__"), undefined);
  assert.deepEqual(xy(call(Point, "polar", 10, 0)), [10, 0]);
  assert.equal(call(Point, "distance", p, zero), 5);
  assert.deepEqual(xy(call(Point, "interpolate", p, zero, 0.5)), [1.5, 2]);
  set(p, "x", "6");
  set(p, "y", 8);
  assert.equal(get(p, "length"), 10);
  call(p, "normalize", 5);
  assert.deepEqual(xy(p), [3, 4]);
  const q = call(p, "clone");
  call(q, "offset", 3, -2);
  assert.deepEqual(xy(call(p, "add", q)), [9, 6]);
  assert.deepEqual(xy(call(q, "subtract", p)), [3, -2]);
  call(q, "copyFrom", p);
  assert(call(q, "equals", p));
  assert.equal(call(q, "toString"), "(x=3, y=4)");
  call(q, "setTo", 1, 2);

  const m = Matrix();
  assert.equal(call(m, "toString"), "(a=1, b=0, c=0, d=1, tx=0, ty=0)");
  call(m, "scale", 2, 3);
  call(m, "translate", 4, 5);
  assert.deepEqual(xy(call(m, "transformPoint", p)), [10, 17]);
  assert.deepEqual(xy(call(m, "deltaTransformPoint", p)), [6, 12]);
  const inverse = call(m, "clone");
  call(inverse, "invert");
  call(m, "concat", inverse);
  assert(call(Point, "distance", call(m, "transformPoint", q), q) < 1e-10);
  call(m, "rotate", Math.PI / 2);
  assert.equal(get(m, "b"), 1);
  call(m, "identity");
  assert.equal(get(m, "a"), 1);
  call(m, "setTo", 1, 1, 0, 1, 22, 10);
  assert.equal(get(m, "tx"), 22);
  call(m, "createBox", 3, 2, 0, 5, 4);
  assert.equal(get(m, "a"), 3);
  call(m, "createGradientBox", 640, 400);
  assert.equal(get(m, "ty"), 200);

  const r = Rectangle(2, 3, 8, 9);
  assert.deepEqual(xy(get(r, "topLeft")), [2, 3]);
  assert.deepEqual(xy(get(r, "bottomRight")), [10, 12]);
  assert.deepEqual(xy(get(r, "size")), [8, 9]);
  set(r, "topLeft", q);
  set(r, "size", Point(9, 6));
  assert.deepEqual(dim(r), [1, 2, 9, 6]);
  set(r, "bottomRight", Point(10, 10));
  assert(call(r, "containsPoint", p));
  assert(!call(r, "contains", 10, 10));
  const other = Rectangle(7, 5, 9, 10);
  assert(call(r, "intersects", other));
  const common = call(r, "intersection", other);
  assert.deepEqual(dim(common), [7, 5, 3, 5]);
  assert(call(r, "containsRect", common));
  assert.deepEqual(dim(call(r, "union", other)), [1, 2, 15, 13]);
  call(other, "copyFrom", r);
  assert(call(r, "equals", other));
  call(other, "offsetPoint", q);
  call(other, "inflate", 1, 2);
  assert.deepEqual(dim(other), [1, 2, 11, 12]);
  call(other, "setEmpty");
  assert(call(other, "isEmpty"));
  call(other, "setTo", 0, 0, 10, 10);
  call(other, "inflatePoint", q);
  call(other, "offset", 1, 2);
  assert.equal(
    call(call(other, "clone"), "toString"),
    "(x=0, y=0, w=12, h=14)",
  );

  const color = ColorTransform();
  assert(nativeInstance(color, ColorTransform));
  assert.equal(get(color, "redMultiplier"), 1);
  assert.equal(get(color, "greenOffset"), 0);
  set(color, "alphaMultiplier", 0.75);
  set(color, "alphaOffset", 8);
  set(color, "rgb", 0x12abef);
  assert.equal(get(color, "rgb"), 0x12abef);
  assert.deepEqual(
    ["red", "green", "blue"].map((c) => get(color, c + "Offset")),
    [18, 171, 239],
  );
  assert.deepEqual(
    ["red", "green", "blue"].map((c) => get(color, c + "Multiplier")),
    [0, 0, 0],
  );
  assert.equal(get(color, "alphaMultiplier"), 0.75);
  set(color, "redMultiplier", 0.25);
  set(color, "blueOffset", 23);
  call(color, "concat", ColorTransform(0.5, 1, 2, 0.5, 1, -5, 0, 3));
  assert.equal(get(color, "redMultiplier"), 0.125);
  assert.equal(get(color, "alphaMultiplier"), 0.375);
  assert.equal(get(color, "rgb"), 0x0aa62e);
  assert.match(call(color, "toString"), /alphaOffset=7\)$/);
}
console.log(
  "AS1 / AS2 Point, Rectangle, Matrix and ColorTransform operations passed",
);
