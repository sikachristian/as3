import assert from "node:assert/strict";
import {
  frameMetadata,
  instanceAction,
} from "../apps/desktop/binary-actions.js";
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const marker = Buffer.from([255, 254, 255]);
function field(text) {
  const size = Buffer.alloc(
    text.length < 255 ? 1 : text.length < 65535 ? 3 : 7,
    255,
  );
  size.writeUIntLE(
    text.length,
    size.length === 1 ? 0 : size.length === 3 ? 1 : 3,
    size.length === 7 ? 4 : size.length === 3 ? 2 : 1,
  );
  return Buffer.concat([marker, size, Buffer.from(text, "utf16le")]);
}
function frame(revision, label, source, sound = 0) {
  const header = Buffer.alloc(sound ? 26 : 18);
  header[0] = revision;
  header[1] = 2;
  header[4] = revision === 24 ? 6 : 38;
  header[7] = sound;
  const middle = Buffer.alloc(revision === 24 ? 16 : 20);
  middle[0] = revision === 24 ? 4 : 5;
  middle[4] = 1;
  return Buffer.concat([
    header,
    Buffer.from("ffffff3fffff", "hex"),
    field(label),
    middle,
    field(source),
  ]);
}
const source = "\uFEFF  trace('👋');\r\n// Preserve this\r ";
for (const [version, label, text, sound] of [
  [24, "入口", source, 0],
  [26, "", " ", 2],
  [29, "cue", "x".repeat(255), 0],
  [29, "cue2", "y".repeat(65535), 0],
]) {
  const b = frame(version, label, text, sound);
  assert.deepEqual(frameMetadata(view(b), 0), {
    duration: 2,
    label,
    source: text,
    end: b.length,
  });
}
const good = frame(29, "", "");
assert.equal(frameMetadata(view(frame(26, "", "x").subarray(0, -1)), 0), null);
for (let n = 0; n < good.length; n++)
  assert.equal(frameMetadata(view(good.subarray(0, n)), 0), null);
for (const [p, value] of [
  [0, 25],
  [1, 0],
  [2, 16],
  [3, 3],
  [4, 5],
  [18, 0],
  [22, 0],
  [24, 0],
  [26, 0],
  [28, 0],
  [32, 0],
  [48, 0],
]) {
  const b = Buffer.from(good);
  b[p] = value;
  assert.equal(frameMetadata(view(b), 0), null);
}
const badOld = frame(24, "", "");
badOld[4] = 1;
for (const b of [
  badOld,
  frame(26, "a".repeat(4097), ""),
  frame(29, "", "\ud800"),
])
  assert.equal(frameMetadata(view(b), 0), null);
const action = Buffer.concat([
  Buffer.from("0100000b04000000010000000000000000000000", "hex"),
  field(source),
  Buffer.from("00fffeff00", "hex"),
]);
assert.deepEqual(instanceAction(view(action), 20), {
  text: source,
  end: action.length - 5,
});
assert.equal(instanceAction(view(action), 0), null);
assert.equal(instanceAction(view(action.subarray(0, -1)), 20), null);
for (const p of [0, 4, 8, 20, 23, action.length - 5, action.length - 1]) {
  const b = Buffer.from(action);
  b[p] = p === 23 ? 0 : b[p] ^ 1;
  assert.equal(instanceAction(view(b), 20), null);
}
console.log("Binary FLA frame labels and inactive ActionScript records passed");

export { field, frame, action };
