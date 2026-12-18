export const Endian = Object.freeze({
  BIG_ENDIAN: "bigEndian",
  LITTLE_ENDIAN: "littleEndian",
});
export class EOFError extends Error {
  constructor(
    message = "Error #2030: End of file was encountered.",
    id = 2030,
  ) {
    super(message);
    this.name = "EOFError";
    this.errorID = id;
  }
}

// A ByteArray has a logical length independent of its cursor and storage capacity.
export class ByteArray {
  constructor() {
    this._endian = Endian.BIG_ENDIAN;
    this._position = 0;
    this._length = 0;
    this._bytes = new Uint8Array(0);
    this._view = new DataView(this._bytes.buffer);
    const index = (key) => typeof key === "string" && String(key >>> 0) === key;
    return new Proxy(this, {
      get(target, key) {
        return index(key)
          ? target._bytes.subarray(0, target.length)[key]
          : target[key];
      },
      set(target, key, value) {
        if (index(key)) {
          target._reserve(Number(key) + 1);
          target._bytes[key] = value;
        } else target[key] = value;
        return true;
      },
    });
  }
  get endian() {
    return this._endian;
  }
  set endian(value) {
    if (value !== Endian.BIG_ENDIAN && value !== Endian.LITTLE_ENDIAN)
      throw new RangeError("Invalid endian");
    this._endian = value;
  }
  get position() {
    return this._position;
  }
  set position(value) {
    this._position = value >>> 0;
  }
  get length() {
    return this._length;
  }
  set length(value) {
    value >>>= 0;
    if (value < this.length) {
      this._bytes.fill(0, value, this.length);
      this._length = value;
      this.position = Math.min(value, this.position);
    } else this._reserve(value);
  }
  get bytesAvailable() {
    return Math.max(0, this.length - this.position);
  }
  _reserve(end) {
    if (end > 0xffffffff) throw new RangeError("ByteArray length overflow");
    if (end > this._bytes.length) {
      const next = new Uint8Array(
        Math.max(64, end, Math.min(0xffffffff, this._bytes.length * 2)),
      );
      next.set(this._bytes);
      this._bytes = next;
      this._view = new DataView(next.buffer);
    }
    this._length = Math.max(this.length, end);
  }
  clear() {
    this._length = this._position = 0;
    this._bytes = new Uint8Array(0);
    this._view = new DataView(this._bytes.buffer);
  }
  _take(n) {
    if (n > this.bytesAvailable) throw new EOFError();
    const at = this.position;
    this.position += n;
    return at;
  }
  _put(data, at) {
    this._reserve(at + data.length);
    this._bytes.set(data, at);
  }
  readBytes(bytes, offset = 0, length = 0) {
    const n = length >>> 0 || this.bytesAvailable;
    const at = this._take(n);
    bytes._put(this._bytes.subarray(at, at + n), offset >>> 0);
  }
  writeBytes(bytes, offset = 0, length = 0) {
    const at = Math.min(bytes.length, offset >>> 0);
    const n = Math.min(bytes.length - at, length >>> 0 || bytes.length);
    this._put(bytes._bytes.subarray(at, at + n), this.position);
    this.position += n;
  }
  writeUTF(value) {
    const data = new TextEncoder().encode(value);
    if (data.length > 65535)
      throw new RangeError("UTF-8 string exceeds 65535 bytes");
    this.writeShort(data.length);
    this._put(data, this.position);
    this.position += data.length;
  }
  writeUTFBytes(value) {
    const data = new TextEncoder().encode(value);
    this._put(data, this.position);
    this.position += data.length;
  }
  readUTF() {
    return this.readUTFBytes(this.readUnsignedShort());
  }
  readUTFBytes(length) {
    const n = length >>> 0,
      at = this._take(n);
    return new TextDecoder().decode(this._bytes.subarray(at, at + n));
  }
  toString() {
    return new TextDecoder().decode(this._bytes.subarray(0, this.length));
  }
  readBoolean() {
    return this.readByte() !== 0;
  }
  writeBoolean(value) {
    this.writeByte(Number(!!value));
  }
  _read(method, size) {
    return this._view[method](
      this._take(size),
      this.endian === Endian.LITTLE_ENDIAN,
    );
  }
  _write(method, size, value) {
    this._reserve(this.position + size);
    this._view[method](
      this.position,
      value,
      this.endian === Endian.LITTLE_ENDIAN,
    );
    this.position += size;
  }
  readByte() {
    return this._read("getInt8", 1);
  }
  writeByte(value) {
    this._write("setInt8", 1, value);
  }
  readUnsignedByte() {
    return this._read("getUint8", 1);
  }
  readShort() {
    return this._read("getInt16", 2);
  }
  writeShort(value) {
    this._write("setInt16", 2, value);
  }
  readUnsignedShort() {
    return this._read("getUint16", 2);
  }
  readInt() {
    return this._read("getInt32", 4);
  }
  writeInt(value) {
    this._write("setInt32", 4, value);
  }
  readUnsignedInt() {
    return this._read("getUint32", 4);
  }
  writeUnsignedInt(value) {
    this._write("setUint32", 4, value);
  }
  readFloat() {
    return this._read("getFloat32", 4);
  }
  writeFloat(value) {
    this._write("setFloat32", 4, value);
  }
  readDouble() {
    return this._read("getFloat64", 8);
  }
  writeDouble(value) {
    this._write("setFloat64", 8, value);
  }
}
