import assert from "node:assert/strict";
import {
  readBinaryFla,
  recoverStreams,
  records,
  readPcm,
  recoveredFiles,
  measure,
  bounds,
} from "../apps/desktop/binary-fla.js";
import { field, frame, action } from "./binary-actions.js";
import { classicTextFile, record } from "./binary-text.js";
import { videoRecord } from "./binary-video.js";
const zero = (n) => Buffer.alloc(n),
  join = (...a) => Buffer.concat(a),
  bytes = (...a) => Buffer.from(a);
const stage = (...a) => join(...a, zero(96));
const source = new File([classicTextFile()], "Caption.fla");
const captions = await readBinaryFla(source, "");
assert.equal(captions.scene.symbols.text1.text, "Live caption");
const base = (rev, len = 80) => {
  const b = zero(len);
  b[0] = 5;
  b[14] = rev;
  b[17] = b[29] = 1;
  return b;
};
function ref(id, mode = 0, label = "") {
  const b = base(22, 135);
  b[41] = mode;
  b[45] = 1;
  b.set(field(""), 68);
  b[72] = id;
  b.set(field(label), 108);
  return b;
}
function bitmap(id) {
  const b = base(2, 41);
  b[39] = id;
  return join(Buffer.from("CPicBitmap"), b);
}
function video(id) {
  const b = base(4, 70);
  b.writeInt32LE(940, 43);
  b.writeInt32LE(600, 51);
  b[68] = id;
  return join(Buffer.from("CPicVideoStream"), b);
}
function layer(label, mask = 0, parent = 0) {
  const b = base(11, 15),
    end = zero(40);
  end[1] = end[2] = 1;
  end[19] = mask;
  end[20] = parent;
  return join(b, field(label), end);
}
function shape(media = 0) {
  const b = base(6, 40);
  b[39] = 5;
  const transform = zero(24);
  transform[2] = transform[14] = 20;
  const fill = media
    ? join(bytes(66, 0), transform, bytes(media, 0))
    : bytes(0, 0);
  return join(
    b,
    bytes(1, 0, 0, 0, 1, 0, 30, 60, 90, 255),
    fill,
    bytes(0, 0, 0xf0, 0, 1, 0, 40, 0, 40, 0, 0),
    zero(5),
  );
}
const empty = base(3, 53);
empty[39] = 5;
const sheet = (page, streams = [], limits, contents = zero(2)) =>
  recoverStreams(
    new Map([["Contents", contents], ["Page 1", page], ...streams]),
    "Example.fla",
    "",
    limits,
  );
const wave = join(
  field("Media 1"),
  field("song.wav"),
  zero(2),
  field("source"),
  zero(97),
  bytes(15, 0, 1, 0, 0, 0),
);
const raw = bytes(255, 216, 0, 1);
const wav = readPcm(wave, "Media 1", raw);
assert.deepEqual(Buffer.from(wav.bytes, "base64").subarray(44), raw);
assert.equal(wav.duration, 1 / 44100);
for (const b of [zero(0), zero(6)])
  assert.equal(readPcm(wave, "Media 1", b), undefined);
assert.equal(
  readPcm(join(field("Media 1"), field("other"), zero(16)), "Media 1", raw),
  undefined,
);
assert.equal(readPcm(wave.subarray(0, -5), "Media 1", raw), undefined);
const still = bytes(255, 216, 255, 192, 0, 8, 8, 0, 1, 0, 2, 255, 217);
const library = [
  ["Media 1", raw],
  ["M 2", still],
  ["M 3", videoRecord()],
  ["Media 4", bytes(3, 4)],
  ["M 5", bytes(3, 5)],
  ["Page 2", zero(0)],
];
const sound = frame(29, "start", "stop();", 1);
const tween = frame(24, "", "");
tween[3] = 1;
const frames = stage(
  ref(1, 3, "runner"),
  tween,
  ref(1),
  frame(24, "", ""),
  layer("Run"),
  shape(),
  sound,
  layer("Mask", 4),
  bitmap(2),
  sound,
  layer("Image", 0, 2),
  ref(2),
  frame(24, "", "", 8),
  layer("Other", 0, 2),
  frame(29, "", ""),
  layer("Blank"),
  video(3),
  video(8),
  action,
  shape(2),
  shape(5),
  bitmap(5),
  ref(8),
  ref(8),
  ref(9),
  layer("End"),
);
const movie = await sheet(
  frames,
  [
    ...library,
    ["S 1", stage(shape(), frame(29, "", ""))],
    ["S 2", stage(ref(2))],
    ["S 9", stage(ref(9), shape())],
    ["S 7", stage(zero(49), empty, frame(29, "", ""))],
  ],
  {},
  wave,
);
assert.equal(movie.scene.symbols.scene.labels.start, 1);
assert.equal(
  movie.scene.symbols.scene.children[0].mask,
  movie.scene.symbols.scene.children[1].name,
);
assert.equal(movie.legacy.videoPlacements.length, 1);
assert.equal(movie.legacy.scripts.length, 3);
assert.equal(movie.legacy.importReport.missingReferences[8], 2);
assert.ok(movie.scene.symbols.scene.cues[1]);
assert.ok(movie.legacy.emptySymbols.includes("clip7"));
assert.ok(
  Object.values(movie.scene.symbols).some(
    (x) => x.bitmapFill?.source === "bitmap2",
  ),
);
const archive = recoveredFiles(movie);
assert.ok(archive.some(([n]) => n.endsWith(".flv")));
assert.ok(archive.some(([n]) => n.endsWith(".bin")));
assert.equal(recoveredFiles(captions).length, 1);
const fallback = await sheet(zero(0), [["S 3", stage(shape(), layer("Base"))]]);
assert.ok(fallback.legacy.warnings.some((w) => w.includes("preview")));
await assert.rejects(sheet(zero(0)), /No readable/);
const many = await sheet(stage(...Array.from({ length: 9 }, () => shape())));
assert.equal(many.scene.symbols.scene.children.length, 9);
for (const limit of [
  { placements: 1 },
  { vectorBytes: 1 },
  { audioBytes: 1 },
  { media: 0 },
]) {
  const doc = await sheet(stage(shape(), bitmap(2)), library, limit, wave);
  assert.ok(doc.legacy.recovery.omitted > 0);
}
const bad = base(14);
bad.set(field(""), 63);
const invalid = ref(1);
invalid[17] = 0;
const badVideo = video(1);
badVideo[32] = 0;
const badBitmap = bitmap(2);
badBitmap[27] = 0;
const allowance = {
  fields: 4,
  characters: 400,
  edges: 200,
  max: 200,
  media: new Map([[2, 2]]),
  videoPlacements: [],
  skips: 0,
};
const rows = records(
  stage(
    bad,
    badBitmap,
    badVideo,
    ref(0),
    invalid,
    empty,
    bytes(25, 2, 0),
    zero(10),
    shape(),
    bytes(25, 3, 0),
    zero(12),
    record(13, ["word"], ""),
    layer("Field"),
  ),
  allowance,
  "A",
  [],
  "A",
);
assert.ok(rows.length && allowance.skips >= 4);
const hold = frame(29, "", "");
hold.writeUInt16LE(2001, 1);
const long = await sheet(stage(shape(), hold, shape(), tween, layer("Long")));
assert.equal(long.scene.symbols.scene.frames, 2000);
measure({ art: [] });
bounds({ children: [] }, {});
await import("./binary-streams.js");
await import("./binary-geometry.js");
const standalone = bytes(0, 0, 0, 0, 0, 0, 0, 128, 0, 0, 0, 128);
const parse = (b) => records(b, allowance, "test", [], "test");
const placed = parse(stage(ref(1), action));
assert.match(placed[0].row[0].items[0].actionSource, /Preserve this/);
assert.deepEqual(parse(stage(action)), []);
const broken = shape();
broken[17] = 0;
parse(
  stage(
    bytes(26),
    zero(20),
    standalone,
    zero(25),
    bitmap(12),
    broken,
    layer(""),
  ),
);
parse(empty);
const noFill = shape();
noFill[56] = 0;
parse(noFill);
const tooMany = shape();
tooMany.writeUInt32LE(300000, 40);
parse(tooMany);
const emptyLayer = layer("");
parse(emptyLayer);
const tiled = shape(2);
const mixed = join(
  tiled.subarray(0, 44),
  bytes(2, 0),
  tiled.subarray(46, 78),
  bytes(1, 2, 3, 255, 0, 0),
  tiled.subarray(78),
);
mixed[89] = 2;
const mixedDoc = await sheet(stage(mixed), library);
assert.ok(Object.values(mixedDoc.scene.symbols).some((d) => d.bitmapFill));
const fieldOnly = record(14, ["sample"], "");
const named = await sheet(
  stage(fieldOnly, layer("Caption"), fieldOnly, layer("Layer 2")),
);
assert.ok(
  Object.values(named.scene.symbols).some((d) =>
    d.title?.startsWith("Caption Text"),
  ),
);
const short = join(shape(), layer("Z").subarray(0, 37));
parse(short);
const open = layer("");
open[21] = 0;
const testMask = await sheet(
  stage(shape(), tween, shape(), layer("First", 4), shape(), open),
);
assert.ok(testMask.scene.symbols.scene.frames > 1);
const nested = await sheet(stage(ref(1)), [
  ["S 1", stage(shape(), hold, shape(), tween)],
]);
assert.ok(nested.scene.symbols.clip1);
const settings = join(
  field("PublishHtmlProperties::Width"),
  field("180"),
  field("PublishHtmlProperties::Height"),
  field("180"),
  zero(50),
);
const published = await sheet(stage(shape()), [], {}, settings);
assert.equal(published.scene.width, 180);
const rect = zero(53);
rect.writeInt32LE(3000, 4);
rect.writeInt32LE(1000, 12);
const measured = await sheet(
  stage(shape()),
  [],
  {},
  join(rect, bytes(1, 2, 3, 255, 0, 0, 0, 255, 0, 0, 40, 0, 0, 0, 3, 180)),
);
assert.equal(measured.scene.width, 150);
movie.scene.symbols.bitmap2.bitmap = "iVBORw==";
movie.scene.sounds.other = {};
assert.ok(recoveredFiles(movie).some(([n]) => n.endsWith(".png")));

const sheared = ref(1);
sheared.writeInt32LE(32768, 23);
const skewed = await sheet(stage(sheared), [["S 1", stage(shape())]]);
assert.equal(skewed.scene.symbols.scene.children[0].shearX, 0.5);
const single = await sheet(stage(shape(), layer("Hidden")));
assert.equal(single.scene.symbols.scene.children[0].hidden, true);
const late = await sheet(stage(shape(), hold));
assert.equal(late.scene.symbols.scene.frames, 2000);

import { previewExposures } from "../apps/desktop/preview-frames.js";
import { graphicFrame } from "../packages/runtime/index.js";
const clone = {
  root: "stage",
  symbols: {
    stage: {
      children: [
        { symbol: "track", sync: "loop" },
        { symbol: "track", start: 3 },
        { symbol: "track" },
        { symbol: "track" },
      ],
    },
    track: {
      frames: 4,
      children: [1, 2, 3, 4].map((n) => ({ symbol: "cell", show: [n, n] })),
    },
    cell: { frames: 1 },
  },
};
previewExposures(clone, 2, graphicFrame, 100);
assert.equal(clone.symbols.track.children.length, 4);
previewExposures(clone, 2, graphicFrame, 65000);
assert.deepEqual(
  clone.symbols.track.children.map((c) => c.show[0]),
  [1, 2, 3],
);
const highlight = ref(1);
highlight[80] = 14;
const blended = await sheet(stage(highlight), [["S 1", stage(shape())]]);
assert.equal(blended.scene.symbols.scene.children[0].blendMode, "hardlight");

// The source has an owner and local artwork, but no assembly for its two slots.
const owner = zero(4096);
join(ref(2), ref(2)).copy(owner);
const titles = (leaf) =>
  join(
    field("Symbol 1"),
    field("Owner"),
    field("Symbol 2"),
    field("Assembly"),
    field("Symbol 3"),
    field(leaf),
  );
function companionFile(body, { leaf = "Tile", different = false } = {}) {
  // Reuse the text fixture's CFB header and FAT. Replace the page stream
  // with the owner and allocate one additional stream for the assembly.
  const bytes = join(classicTextFile(), zero(4096));
  titles(leaf).copy(bytes, 3 * 512);
  for (const n of [1, 2]) {
    const pos = 1024 + (n + 1) * 128;
    const name = "Symbol " + n;
    bytes.write(name, pos, "utf16le");
    bytes.writeUInt16LE(2 * name.length + 2, pos + 64);
    bytes[pos + 66] = 2;
    bytes.writeUInt32LE(n === 1 ? 10 : 18, pos + 116);
    bytes.writeUInt32LE(4096, pos + 120);
  }
  for (let n = 18; n < 26; n++)
    bytes.writeUInt32LE(n === 25 ? 0xfffffffe : n + 1, 512 + 4 * n);
  owner.copy(bytes, 11 * 512);
  if (different) bytes[11 * 512 + 4] ^= 1;
  body.copy(bytes, 19 * 512);
  return new File([bytes], "Reference.fla");
}
const paired = (body, options) =>
  sheet(
    stage(shape(), ref(1)),
    [
      ["Symbol 1", owner],
      ["Symbol 3", stage(shape())],
    ],
    { companion: companionFile(body, options) },
    titles("Tile"),
  );
const linked = await paired(ref(3));
assert.deepEqual(linked.legacy.importReport.linked, [
  { id: "clip2", title: "Assembly", file: "Reference.fla", placements: 2 },
]);
assert.equal(linked.scene.symbols.clip2.children[0].symbol, "clip3");
assert.deepEqual(linked.legacy.importReport.missingReferences, {});
for (const [body, options] of [
  [ref(3), { different: true }],
  [ref(3), { leaf: "Different" }],
  [ref(1)],
  [ref(4)],
  [zero(4096)],
  [shape()],
  [bitmap(1)],
  [join(ref(3), frame(24, "", "stop();"))],
  [join(ref(3), frame(24, "", "", 1))],
  [join(ref(3), video(2))],
  [join(ref(3), bitmap(4))],
  [join(zero(4024), ref(3))],
]) {
  const rejected = await paired(body, options);
  assert.deepEqual(rejected.legacy.importReport.missingReferences, { 2: 2 });
  assert.deepEqual(rejected.legacy.importReport.linked, []);
}
