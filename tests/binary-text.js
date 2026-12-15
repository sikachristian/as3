import assert from "node:assert/strict";
import { readBinaryText } from "../apps/desktop/binary-text.js";

// Generate CPicText records from scratch. No external FLA or font assets.
export function record(rev, strings, name, face = "Sample Bold") {
  const bytes = Buffer.alloc(2048);
  bytes[0] = rev === 13 ? 4 : 5;
  bytes[7] = bytes[11] = 128;
  bytes[14] = rev;
  // 90° rotation and translated origin, with a nonzero local text box.
  for (const [index, value] of [
    0, 65536, -65536, 0, 1600, 500, 40, 1640, 20, 420,
  ].entries())
    bytes.writeInt32LE(value, 15 + 4 * index);
  bytes[58] = strings.length === 0 ? 64 : 0;
  let offset = 63;
  const word = (n) => (offset = bytes.writeUInt16LE(n, offset));
  const utf = (s) => (offset += bytes.write(s, offset, "utf16le"));
  const str = (s) => {
    bytes.set([255, 254, 255, Math.min(255, s.length)], offset);
    offset += 4;
    if (s.length >= 255) word(s.length);
    utf(s);
  };
  str("");
  if (rev === 14) {
    str("abc");
    offset++;
  }
  for (const [index, text] of (strings.length ? strings : [""]).entries()) {
    if (strings.length) word(text.length);
    bytes[offset++] = rev === 13 ? 12 : 15;
    word(index === 0 ? 280 : 340);
    if (rev === 13) {
      bytes[offset++] = face.length;
      utf(face);
    } else {
      str(face);
      str("alternate");
      offset += 4;
    }
    bytes.set([0x31, 0x62, 0x94, 0x80], offset);
    bytes[offset + 11] = 2;
    offset += rev === 13 ? 39 : 48;
    utf(text);
  }
  word(0);
  str(name);
  return bytes.subarray(0, offset);
}
export function checkBinaryText() {
  for (const rev of [13, 14]) {
    const source = record(rev, ["Hello\r", "世界"], "caption");
    const { definition, label, alpha, dx, dy, end } = readBinaryText(source, 0);
    assert.equal(label, "caption");
    assert.equal(end, source.length);
    assert.equal(alpha, 128 / 255);
    assert.deepEqual([dx, dy], [-1, 2]);
    assert.deepEqual(definition, {
      frames: 1,
      field: "output",
      canvasText: true,
      selectable: false,
      text: "Hello\n世界",
      left: 0,
      top: 0,
      w: 80,
      h: 20,
      art: [],
      size: 14,
      ink: "#316294",
      font: '"Sample Bold", sans-serif',
      align: "center",
      weight: 700,
    });
    const empty = readBinaryText(record(rev, [], "unsafe()", "no;font"), 0);
    assert.equal(empty.definition.text, "");
    assert.equal(empty.definition.font, "sans-serif");
    assert.equal(empty.definition.weight, 400);
    assert.equal(empty.label, "");
    assert.throws(
      () => readBinaryText(source.subarray(0, source.length - 1), 0),
      /Unsupported binary/,
    );
    const invalid = Buffer.from(source);
    invalid[14] = 99;
    assert.throws(() => readBinaryText(invalid, 0), /Unsupported binary/);
    const short = Buffer.from(source);
    short.writeInt32LE(20, 43);
    assert.throws(() => readBinaryText(short, 0), /Unsupported binary/);
  }
  const extended = readBinaryText(
    record(14, ["Wide"], "label", "a".repeat(255)),
    0,
  );
  assert.equal(extended.definition.text, "Wide");
  assert.equal(extended.definition.font, "sans-serif");
}

// Minimal CFB with two regular streams. The page contains only text.
export function classicTextFile() {
  const bytes = Buffer.alloc(19 * 512);
  const end = 0xfffffffe;
  const put = (offset, n) => bytes.writeUInt32LE(n, offset);
  bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  bytes.writeUInt16LE(3, 26);
  put(28, 0x0009fffe);
  put(32, 6);
  put(44, 1);
  put(48, 1);
  put(56, 4096);
  put(60, end);
  put(68, end);
  bytes.fill(255, 76, 1024);
  put(76, 0);
  put(512, 0xfffffffd);
  put(516, end);
  for (let i = 2; i < 18; i++)
    put(512 + 4 * i, i === 9 || i === 17 ? end : i + 1);
  for (const [index, name] of ["Root Entry", "Contents", "Page 1"].entries()) {
    const base = 1024 + index * 128;
    bytes.write(name, base, "utf16le");
    bytes.writeUInt16LE(2 * name.length + 2, base + 64);
    bytes[base + 66] = index ? 2 : 5;
    put(base + 116, [end, 2, 10][index]);
    put(base + 120, index ? 4096 : 0);
  }
  const page = Buffer.concat([
    Buffer.from("CPicText"),
    record(13, ["Live ", "caption"], "caption"),
    record(14, [], "placeholder"),
  ]);
  page.copy(bytes, 11 * 512);
  return bytes;
}
