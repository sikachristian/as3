import assert from "node:assert/strict";
import { matrix, geometry, metadata } from "../apps/desktop/binary-fla.js";

function word(n) {
  return [n & 255, (n >> 8) & 255];
}
function int(n) {
  return [...word(n), ...word(n >> 16)];
}
function view(values) {
  const data = Uint8Array.from(values.flat(Infinity));
  return new DataView(data.buffer);
}
const transform = [0, 65536, 131072, 0, 140, -60].map(int);
const rotated = { x: 7, y: -3, scaleX: 1, scaleY: -2, rotation: 90 };
assert.deepEqual(matrix(view(transform), 0), rotated);
assert.throws(() => matrix(view(Array(24).fill(0)), 0), /Damaged/);

const ink = [16, 32, 48, 255],
  zero = [0, 0, 0, 0];
const plain = [ink, word(0)];
const tiled = [zero, word(64), transform, word(19)];
const ramp = [
  zero,
  word(18),
  transform,
  3,
  zero,
  zero,
  0,
  zero,
  128,
  ink,
  255,
  [1, 2, 3, 255],
];
const line = [ink, word(30), zero];
function decode(revision, fills, lines, edges, max = 100) {
  const data = view([
    int(edges.length),
    word(fills.length),
    fills,
    word(lines.length),
    lines,
    edges,
    0,
    int(1),
    Array(32).fill(0),
  ]);
  const { art, end } = geometry(data, 0, revision, {
    edges: edges.length,
    max,
  });
  assert.equal(end, data.byteLength);
  return art;
}
// 40ths, 16-bit and 32-bit fixed point. A one-twip gap joins only
// filled contours while the stroked outline retains its separate paths.
const paths = decode(
  6,
  [ramp, tiled, [ink, word(32), Array(36).fill(0)]],
  [[line, zero, word(0), tiled]],
  [
    [0xf0, 1, 1, 2, word(400), word(0), 0],
    [0x33, word(2), word(0), word(-2), word(400), 0],
    [0x20, int(-51200), int(0), 0],
    [0x1c, word(0), word(-200), word(0), word(-25600)],
    [0x10, word(0), word(-25600), 0],
  ],
);
assert.equal(paths.length, 3);
const [fill, tile, stroke] = paths;
assert.deepEqual(fill.slice(0, 7), [
  "vector",
  0,
  0,
  10.05,
  10,
  "#102030ff",
  "M0,0L10,0L10,10L0,10Q0,5 0,5L0,0",
]);
assert.deepEqual(fill[7], {
  matrix: [0, 1, 2, 0, 7, -3],
  stops: [
    [0, "#00000000"],
    [128 / 255, "#102030ff"],
    [1, "#010203ff"],
  ],
  radial: true,
  focal: 0,
});
assert.deepEqual(tile.tile, { media: 19, ...rotated, skew: -0 });
assert.match(tile[6], /^M10,0L0,0L0,5/);
assert.equal(stroke[6], "M0,0L10,0M10.05,0L10,10L0,10Q0,5 0,5L0,0");
assert.equal(stroke[8].weight, 1.5);

// Flash 8 has no straight-segment suffix. Style indices can be words.
const wide = [0x70, word(1), word(1), word(0), word(400), word(0)];
const back = [0x30, word(-400), word(0)];
const old = decode(2, [plain], [line], [wide, back]);
assert.equal(old[0][6], "M0,0L10,0L0,0");
assert.equal(old[1][4], 0.1);
assert.deepEqual(decode(2, [plain], [line], [wide], 0), []);
assert.deepEqual(
  decode(2, [plain], [], [[0xf0, 0, 1, 1, word(0), word(40)]]),
  [],
);
const open = decode(
  2,
  [[ink, word(16), transform, 0]],
  [],
  [
    [0xf0, 0, 1, 0, word(40), word(0)],
    [0x33, word(-40), word(0), word(0), word(40)],
  ],
);
assert.equal(open[0][6], "M0,0L1,0M0,0L0,1");
assert.equal(open[0].length, 7);
assert.throws(() => decode(2, [], [], [wide]), /Damaged/);
assert.throws(() => decode(2, [], [], [[0]]), /Damaged/);
assert.throws(
  () => decode(2, [[ink, word(16), transform, 17]], [], [wide]),
  /Damaged/,
);

const text = (s) => [255, 254, 255, s.length, ...Buffer.from(s, "utf16le")];
const html = [
  text("PublishHtmlProperties::Width"),
  text("320"),
  text("PublishHtmlProperties::Height"),
  text("200"),
  text("M 10"),
  text("Audio"),
  text("S 3"),
  text("Clip"),
  Array(20).fill(0),
];
const color = [1, 2, 3, 255, 0, 0, 0, 255, 0, 0, 40, 0, 0, 0, 3, 180];
const meta = (...args) => metadata(Uint8Array.from(args.flat(Infinity)));
assert.deepEqual(meta(), {
  width: 550,
  height: 400,
  bg: "#ffffff",
  fps: 24,
  names: new Map(),
  stageSource: "fallback",
});
const publish = meta(color, html);
assert.deepEqual(publish, {
  width: 320,
  height: 200,
  bg: "#010203",
  fps: 40,
  names: new Map([
    ["M 10", "Audio"],
    ["S 3", "Clip"],
  ]),
  stageSource: "publish",
});
const rect = [-20, 12780, 10, 9610].map(int);
assert.deepEqual(meta(rect, Array(37).fill(0), color, html), {
  ...publish,
  width: 640,
  height: 480,
  stageSource: "document",
});
assert.deepEqual(meta(Array(53).fill(0), color, html), publish);
assert.equal(meta(text("S 1"), Array(20).fill(0)).names.size, 0);
