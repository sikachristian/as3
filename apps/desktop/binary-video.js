// Flash embedded VP6 (M stream, revision 3). Each slot holds one timeline
// frame, even when the previous picture is held. The VP6 crop byte already
// belongs to the packet. Add only FLV framing, preserving the coded bytes.
export function readBinaryVideo(bytes) {
  if (bytes.length < 97 || bytes.length > 32 * 1024 * 1024) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const uint = (at) => view.getUint32(at, true);
  if (bytes[0] !== 3 || uint(1) !== 4) return;
  const fps = view.getFloat64(5, true);
  const width = uint(29),
    height = uint(33);
  if (!(
    fps >= 1 &&
    fps <= 120 &&
    width &&
    height &&
    width <= 4080 &&
    height <= 4080
  ))
    return;
  let at = 75,
    size = 0,
    frames = 0;
  const tags = [];
  while (bytes[at] === 1) {
    if (at + 17 > bytes.length || frames >= 65536) return;
    const offset = uint(at + 1),
      length = uint(at + 5),
      flags = uint(at + 13);
    if (offset !== size || uint(at + 9) !== 1 || length > 0xfffffe) return;
    if (length) {
      if (flags !== 4 && flags !== 5) return;
      tags.push({
        offset,
        length,
        key: flags === 5,
        time: Math.round((frames * 1000) / fps),
      });
      size += length;
    } else if (flags) return;
    frames++;
    at += 17;
  }
  if (
    !tags[0]?.key ||
    bytes[at] !== 0 ||
    at + 5 + size > bytes.length ||
    uint(at + 1) !== size
  )
    return;
  const start = at + 5;
  for (const { offset, length, key } of tags) {
    const i = start + offset;
    if (length < (key ? 7 : 2) || bytes[i + 1] < 128 !== key) return;
    if (
      key &&
      (16 * bytes[i + 4] - (bytes[i] >> 4) !== width ||
        16 * bytes[i + 3] - (bytes[i] & 15) !== height)
    )
      return;
  }
  const flv = new Uint8Array(13 + size + 16 * tags.length);
  const dest = new DataView(flv.buffer);
  flv.set([70, 76, 86, 1, 1, 0, 0, 0, 9]);
  let pos = 13;
  for (const { offset, length, key, time } of tags) {
    dest.setUint32(pos, 0x09000000 + length + 1);
    dest.setUint32(pos + 4, (time << 8) | (time >>> 24));
    flv[pos + 11] = key ? 0x14 : 0x24;
    flv.set(bytes.subarray(start + offset, start + offset + length), pos + 12);
    dest.setUint32(pos + 12 + length, 12 + length);
    pos += 16 + length;
  }
  return { width, height, fps, frames, packets: tags.length, flv };
}
