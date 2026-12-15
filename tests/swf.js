import assert from "node:assert/strict";
import { bitmapMovie } from "../apps/desktop/swf.js";

// Read the actual declared field widths, independently of the writer.
// SWF 19, RECT, MATRIX, SHAPEWITHSTYLE and StraightEdgeRecord.
function fields(bytes) {
  let offset = 0;
  return (width, signed = false) => {
    let value = 0;
    for (let i = 0; i < width; i++, offset++)
      value = 2 * value + ((bytes[offset >> 3] >> (7 - (offset % 8))) & 1);
    return signed && value >= 2 ** (width - 1) ? value - 2 ** width : value;
  };
}
function validate(data, w, h, count) {
  function rect(start) {
    const read = fields(data.subarray(start));
    const n = read(5);
    assert.deepEqual(
      Array.from({ length: 4 }, () => read(n, true)),
      [0, w * 20, 0, h * 20],
    );
    return start + Math.ceil((5 + n * 4) / 8);
  }
  const stage = rect(8);
  assert.equal(data.readUInt16LE(stage + 2), count);
  const tags = [];
  let pos = stage + 4,
    tick = 0;
  while (pos < data.length) {
    const header = data.readUInt16LE(pos);
    pos += 2;
    const kind = header >>> 6;
    let length = header & 63;
    if (length === 63) {
      length = data.readUInt32LE(pos);
      pos += 4;
    }
    tags.push(kind);
    if (kind === 32) {
      const fill = rect(pos + 2);
      assert.equal(data[fill], 1);
      assert.equal(data[fill + 1], 0x41);
      assert.equal(data.readUInt16LE(fill + 2), 2 * tick + 1);
      const read = fields(data.subarray(fill + 4, pos + length));
      assert.equal(read(1), 1);
      const scaleBits = read(5);
      assert.deepEqual(
        [read(scaleBits, true), read(scaleBits, true)],
        [20 * 65536, 20 * 65536],
      );
      assert.equal(read(1), 0);
      assert.equal(read(5), 0);
      assert.equal(read(8), 0);
      assert.equal(read(8), 16);
      assert.equal(read(6), 2);
      assert.equal(read(1), 1);
      let x = 0,
        y = 0;
      const path = [];
      while (read(1)) {
        assert.equal(read(1), 1);
        const width = read(4) + 2;
        assert.equal(read(1), 0);
        if (read(1)) y += read(width, true);
        else x += read(width, true);
        path.push([x, y]);
      }
      assert.equal(read(5), 0);
      assert.deepEqual(path, [
        [0, h * 10],
        [0, h * 20],
        [w * 10, h * 20],
        [w * 20, h * 20],
        [w * 20, h * 10],
        [w * 20, 0],
        [w * 10, 0],
        [0, 0],
      ]);
    }
    if (kind === 26) {
      assert.equal(data[pos], tick ? 7 : 6);
      assert.equal(data.readUInt16LE(pos + 1), 1);
      assert.equal(data.readUInt16LE(pos + 3), 2 * ++tick);
    }
    pos += length;
  }
  assert.deepEqual(tags, [69, ...Array(count).fill([21, 32, 26, 1]).flat(), 0]);
}
export async function checkMovie(file) {
  validate(file, 80, 40, 12);
  const wide = bitmapMovie(6553, 1, 24, [["frame", new Uint8Array(2)]]);
  validate(Buffer.from(await wide.arrayBuffer()), 6553, 1, 1);
}
