// Adobe SWF 19, chapters 1–4, 7 and 8. Multi-byte integers are little
// endian. Bit fields run from the most significant bit to the least.
const u16 = (n) => [n & 255, (n >>> 8) & 255];
const u32 = (n) => [...u16(n), ...u16(n >>> 16)];
function bits(...fields) {
  const bytes = [];
  let index = 0;
  for (const [count, value] of fields)
    for (let shift = count - 1; shift >= 0; shift--, index++) {
      bytes[index >> 3] |= ((value >>> shift) & 1) << (7 - (index & 7));
    }
  return bytes;
}
function tag(code, body = []) {
  // Control and rectangle tags here always fit a short record header.
  return Uint8Array.of(...u16(code * 64 + body.length), ...body);
}
function check(ok) {
  if (!ok)
    throw Error(
      "Invalid or unsupported SWF. Image import accepts small FWS or CWS movies containing DefineBitsJPEG2 assets.",
    );
}
export function bitmapMovie(w, h, fps, files) {
  const x = w * 20,
    y = h * 20;
  const rect = bits([5, 18], [18, 0], [18, x], [18, 0], [18, y]);
  const chunks = [
    Uint8Array.of(...rect, ...u16(fps * 256), ...u16(files.length)),
    tag(69, [0, 0, 0, 0]),
  ];
  // One clipped bitmap fill, scaled from pixels to twips, no outlines.
  const matrix = bits(
    [1, 1],
    [5, 22],
    [22, 20 << 16],
    [22, 20 << 16],
    [1, 0],
    [5, 0],
  );
  // StraightEdgeRecord stores NumBits - 2 in four bits (maximum 17
  // signed bits). Two half edges span up to 6,553 pixels at 20 twips/px.
  const edges = bits(
    [6, 2],
    [1, 1],
    ...[y, x, -y, -x].flatMap((delta, i) => [
      [7, 0x7e],
      [1, 1 - (i % 2)],
      [17, delta / 2],
      [7, 0x7e],
      [1, 1 - (i % 2)],
      [17, delta / 2],
    ]),
    [6, 0],
  );
  for (const [i, [, png]] of files.entries()) {
    const id = 2 * i + 1;
    chunks.push(
      Uint8Array.of(...u16(21 * 64 + 63), ...u32(png.length + 2), ...u16(id)),
      png,
      tag(32, [
        ...u16(id + 1),
        ...rect,
        1,
        0x41,
        ...u16(id),
        ...matrix,
        0,
        0x10,
        ...edges,
      ]),
      tag(26, [i ? 7 : 6, 1, 0, ...u16(id + 1), 0]),
      tag(1),
    );
  }
  chunks.push(tag(0));
  const body = new Blob(chunks);
  return new Blob([Uint8Array.of(70, 87, 83, 8, ...u32(body.size + 8)), body]);
}
// Recover embedded images in definition order. Never execute movie actions or
// assume an arbitrary display list can be reconstructed from its dictionary.
export async function swfImages(file) {
  check(file.size >= 12 && file.size <= 16000000);
  const header = new DataView(await file.slice(0, 8).arrayBuffer());
  const sig = header.getUint8(0),
    size = header.getUint32(4, true) - 8;
  check(
    [67, 70].includes(sig) &&
      header.getUint16(1) === 0x5753 &&
      size > 0 &&
      size <= 16000000,
  );
  let stream = file.slice(8).stream();
  if (sig === 67)
    stream = stream.pipeThrough(new DecompressionStream("deflate"));
  const body = new Uint8Array(size);
  let pos = 0;
  for await (const chunk of stream) {
    check(pos + chunk.length <= size);
    body.set(chunk, pos);
    pos += chunk.length;
  }
  check(pos === size);
  const data = new DataView(body.buffer);
  // Signed, bit-packed RECT coordinates describe the movie, independently
  // of the native dimensions of the bitmaps in its library.
  const n = body[0] >>> 3;
  pos = Math.ceil((5 + 4 * n) / 8);
  check(n > 0 && pos + 4 <= size);
  let bit = 5;
  function coordinate() {
    let value = 0;
    for (let i = 0; i < n; i++, bit++)
      value = value * 2 + ((body[bit >> 3] >> (7 - (bit % 8))) & 1);
    return value >= 2 ** (n - 1) ? value - 2 ** n : value;
  }
  const left = coordinate(),
    right = coordinate(),
    top = coordinate(),
    bottom = coordinate();
  const width = Math.ceil((right - left) / 20),
    height = Math.ceil((bottom - top) / 20);
  check(width > 0 && height > 0 && Math.max(width, height) <= 8192);
  const fps = Math.max(
    1,
    Math.min(120, Math.round(data.getUint16(pos, true) / 256)),
  );
  pos += 4;
  const images = [];
  let total = 0;
  while (pos < size) {
    const record = data.getUint16(pos, true),
      kind = record >>> 6;
    pos += 2;
    let len = record & 63;
    if (len === 63) {
      len = data.getUint32(pos, true);
      pos += 4;
    }
    check(pos + len <= size);
    if (kind === 0) break;
    if (kind === 21) {
      total += len;
      check(len > 2 && total <= 2400000 && images.length < 96);
      let raw = "";
      for (let i = pos + 2; i < pos + len; i += 32768)
        raw += String.fromCharCode(
          ...body.subarray(i, Math.min(i + 32768, pos + len)),
        );
      images.push(btoa(raw));
    }
    pos += len;
  }
  check(images.length);
  return { fps, images, width, height };
}
