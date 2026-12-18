const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++)
    value = (value >>> 1) ^ ((value & 1) * 0xedb88320);
  return value;
});
export function checksum(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return ~crc >>> 0;
}

// PNGs are already compressed. Store each payload once in a ZIP32 archive.
export function bundle(files) {
  const parts = [],
    directory = [];
  let offset = 0,
    size = 0;
  const word = (...nums) => Uint8Array.from(nums.flatMap((n) => [n, n >>> 8]));
  const long = (...nums) => word(...nums.flatMap((n) => [n, n >>> 16]));
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path);
    const fields = [
      word(20, 0, 0, 0, 33),
      long(checksum(bytes), bytes.length, bytes.length),
      word(name.length, 0),
    ];
    parts.push(long(0x04034b50), ...fields, name, bytes);
    directory.push(
      long(0x02014b50),
      word(20),
      ...fields,
      word(0, 0, 0),
      long(0, offset),
      name,
    );
    offset += 30 + name.length + bytes.length;
    size += 46 + name.length;
  }
  return new Blob([
    ...parts,
    ...directory,
    long(0x06054b50),
    word(0, 0, files.length, files.length),
    long(size, offset),
    word(0),
  ]);
}
