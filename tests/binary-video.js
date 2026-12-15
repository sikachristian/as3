import assert from "node:assert/strict";
import { readBinaryVideo } from "../apps/desktop/binary-video.js";

export function videoRecord() {
  // Synthetic packet headers only. Key frame, held frame, inter frame.
  const data = Buffer.alloc(141);
  data[0] = 3;
  data[1] = 4;
  data.writeDoubleLE(24, 5);
  data[29] = 47;
  data[33] = 30;
  for (const [i, [offset, length, flags]] of [
    [0, 7, 5],
    [7, 0, 0],
    [7, 3, 4],
  ].entries()) {
    const base = 75 + i * 17;
    data[base] = 1;
    data[base + 1] = offset;
    data[base + 5] = length;
    data[base + 9] = 1;
    data[base + 13] = flags;
  }
  data[127] = 10;
  data.set([0x12, 0x78, 0x46, 2, 3, 2, 3, 0x12, 0x80, 0], 131);
  return data;
}
export function checkBinaryVideo() {
  const data = videoRecord();
  const { flv, ...meta } = readBinaryVideo(data);
  assert.deepEqual(meta, {
    width: 47,
    height: 30,
    fps: 24,
    frames: 3,
    packets: 2,
  });
  const bytes = Buffer.from(flv);
  assert.equal(
    bytes.subarray(0, 13).toString("hex"),
    "464c5601010000000900000000",
  );
  assert.equal(bytes.readUInt32BE(13), 0x09000008);
  assert.equal(bytes[24], 0x14);
  assert.deepEqual(bytes.subarray(25, 32), data.subarray(131, 138));
  assert.equal(bytes.readUInt32BE(32), 19);
  assert.equal(bytes.readUInt32BE(36), 0x09000004);
  assert.equal(bytes.readUIntBE(40, 3), 83);
  assert.equal(bytes[47], 0x24);
  assert.deepEqual(bytes.subarray(48, 51), data.subarray(138, 141));
  assert.equal(bytes.readUInt32BE(51), 15);
  for (const i of [
    0, 1, 29, 33, 76, 84, 88, 105, 126, 127, 132, 134, 135, 139,
  ]) {
    const bad = Buffer.from(data);
    bad[i] ^= 128;
    assert.equal(readBinaryVideo(bad), undefined, "bad byte " + i);
  }
  const noRate = Buffer.from(data);
  noRate.writeDoubleLE(0, 5);
  assert.equal(readBinaryVideo(noRate), undefined);
  for (const len of [0, 97, 125, 140])
    assert.equal(readBinaryVideo(data.subarray(0, len)), undefined);
}
