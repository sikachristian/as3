import assert from "node:assert/strict";
import { ByteArray, Endian, EOFError } from "../packages/runtime/index.js";

export function checkBytes() {
  for (const endian of [Endian.BIG_ENDIAN, Endian.LITTLE_ENDIAN]) {
    const b = new ByteArray();
    assert.equal(b.endian, Endian.BIG_ENDIAN);
    b.endian = endian;
    b.writeShort(-300);
    b.writeInt(-2147483648);
    b.writeUnsignedInt(0xffffffff);
    b.writeByte(-128);
    b.writeByte(255);
    b.writeFloat(1.5);
    b.writeDouble(Math.PI);
    b.writeBoolean(false);
    b.writeBoolean(true);
    b.writeUTF("é🪐");
    assert.deepEqual(
      [b[0], b[1], b[2], b[3], b[4], b[5]],
      endian === Endian.BIG_ENDIAN
        ? [254, 212, 128, 0, 0, 0]
        : [212, 254, 0, 0, 0, 128],
    );
    assert.equal(b.length, 34);
    assert.equal(b.bytesAvailable, 0);
    b.position = 0;
    assert.equal(b.readShort(), -300);
    assert.equal(b.readInt(), -2147483648);
    assert.equal(b.readUnsignedInt(), 4294967295);
    assert.equal(b.readByte(), -128);
    assert.equal(b.readUnsignedByte(), 255);
    assert.equal(b.readFloat(), 1.5);
    assert.equal(b.readDouble(), Math.PI);
    assert.equal(b.readBoolean(), false);
    assert.equal(b.readBoolean(), true);
    assert.equal(b.readUTF(), "é🪐");
    assert.throws(
      () => b.readShort(),
      (e) => e instanceof EOFError && e.errorID === 2030,
    );
    assert.equal(b.position, 34);
    b.length = 1;
    assert.equal(b.position, 1);
    assert.equal(b[1], undefined);
    b.length = 4;
    assert.equal(b.readUnsignedShort(), 0);
    b.clear();
    assert.equal(b.length, 0);
    assert.equal(b.position, 0);
    assert.equal(b.endian, endian);
    b[65] = 257;
    assert.equal(b[65], 1);
    assert.equal(b.position, 0);
    b.position = 0xffffffff;
    assert.throws(() => b.writeByte(1), RangeError);
    assert.throws(() => (b.endian = "invalid"), RangeError);
    assert.throws(() => b.writeUTF("界".repeat(22000)), RangeError);
  }
  const src = new ByteArray(),
    dest = new ByteArray();
  src.writeUTFBytes("abc");
  src.position = 1;
  src.readBytes(dest, 2, 1);
  assert.equal(dest.position, 0);
  assert.equal(dest[2], 98);
  src.readBytes(dest);
  assert.equal(dest[0], 99);
  assert.equal(src.bytesAvailable, 0);
  dest.clear();
  dest.writeBytes(src);
  dest.writeBytes(src, 1, 80);
  assert.equal(dest.toString(), "abcbc");
  assert.equal(src.position, 3);
  dest.position = 1;
  dest.writeBytes(dest, 0, 3);
  assert.equal(dest.toString(), "aabcc");
  dest.position = 9;
  assert.equal(dest.bytesAvailable, 0);
  dest.writeShort(55);
  assert.equal(dest[8], 0);
}
