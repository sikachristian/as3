// Recover only embedded image data. No file paths from the archive are opened.
function check(ok) {
  if (!ok) throw Error("Invalid binary FLA bitmap");
}
function dimensions(w, h) {
  check(w > 0 && h > 0 && w <= 16384 && h <= 16384 && w * h <= 16777216);
}
function encode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
// Inspect the frame header before submitting compressed images to the browser.
export function jpegSize(raw, view) {
  for (let i = 2; i + 9 < raw.length;) {
    check(raw[i] === 255);
    const marker = raw[i + 1],
      length = view.getUint16(i + 2);
    check(length >= 2 && i + length + 2 <= raw.length);
    if (marker >= 192 && marker <= 194)
      return [view.getUint16(i + 7), view.getUint16(i + 5)];
    i += length + 2;
  }
  throw Error("Missing JPEG frame");
}
// Use the browser/Node compression streams so a headless import can retain
// the same lossless PNGs as an editor import without platform image codecs.
const crcTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let n = 0; n < 8; n++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
function chunk(type, data) {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < out.length - 4; i++)
    crc = crcTable[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  view.setUint32(out.length - 4, ~crc);
  return out;
}
async function png(rgba, w, h) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, w);
  view.setUint32(4, h);
  header.set([8, 6], 8);
  const stride = w * 4,
    rows = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const begin = y * stride,
      start = begin + y;
    rows[start] = 1; // PNG Sub predictor.
    rows.set(rgba.subarray(begin, begin + 4), start + 1);
    for (let x = 4; x < stride; x++)
      rows[start + 1 + x] = rgba[begin + x] - rgba[begin + x - 4];
  }
  const stream = new Blob([rows])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const file = new Blob([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk("IHDR", header),
    chunk("IDAT", data),
    chunk("IEND", new Uint8Array()),
  ]);
  return new Uint8Array(await file.arrayBuffer());
}
export async function argb(raw, view, w, h) {
  const indexed = raw[1] === 3;
  const colors = indexed ? view.getUint16(25, true) : 0;
  const stride = view.getUint16(2, true);
  const marker = indexed ? 27 + 4 * colors : 25;
  check(
    stride === (indexed ? Math.ceil(w / 4) * 4 : 4 * w) && raw[marker] === 1,
  );
  if (indexed) check(colors > 0 && colors <= 256);
  const portions = [];
  let i = marker + 1;
  for (;;) {
    const length = view.getUint16(i, true);
    i += 2;
    if (!length) break;
    check(i + length <= raw.length && portions.length < 65536);
    portions.push(raw.subarray(i, i + length));
    i += length;
  }
  const reader = new Blob(portions)
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const rgba = new Uint8ClampedArray(w * h * 4);
  const decoded = indexed ? new Uint8Array(stride * h) : rgba;
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      check(offset + value.length <= decoded.length);
      decoded.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel();
  }
  check(offset === decoded.length);
  if (indexed) {
    // Indexed rows are padded to a multiple of four bytes. Their palette
    // begins immediately after the two-byte entry count.
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const index = decoded[y * stride + x];
        check(index < colors);
        const start = 27 + index * 4;
        rgba.set(raw.subarray(start, start + 4), 4 * (y * w + x));
      }
  }
  // A,R,G,B channels are premultiplied. PNG expects straight RGBA.
  for (let p = 0; p < rgba.length; p += 4) {
    const alpha = rgba[p],
      scale = alpha ? 255 / alpha : 0;
    rgba[p] = rgba[p + 1] * scale;
    rgba[p + 1] = rgba[p + 2] * scale;
    rgba[p + 2] = rgba[p + 3] * scale;
    rgba[p + 3] = alpha;
  }
  return png(rgba, w, h);
}
function titles(contents) {
  const names = new Map(),
    decode = new TextDecoder("utf-16le");
  for (let i = 0; i + 4 < contents.length; i++) {
    if (
      contents[i] !== 255 ||
      contents[i + 1] !== 254 ||
      contents[i + 2] !== 255 ||
      contents[i + 4] !== 77
    )
      continue;
    const at = i + 4 + contents[i + 3] * 2;
    const stream = decode.decode(contents.subarray(i + 4, at));
    if (
      contents[at] === 255 &&
      contents[at + 1] === 254 &&
      contents[at + 2] === 255
    )
      names.set(
        stream,
        decode
          .decode(contents.subarray(at + 4, at + 4 + contents[at + 3] * 2))
          .split(/[\\/]/)
          .at(-1),
      );
  }
  return names;
}
export async function readLegacyBitmaps(files) {
  const names = titles(files.get("Contents")),
    images = new Map(),
    references = new Map(),
    order = [];
  // In a compacted library the CFB directory still lists media in slot
  // order, even when original stream numbers are no longer contiguous.
  // Count non-image media as slots too, and prefer exact stream IDs.
  for (const name of files.keys()) {
    const key = /^(?:Media|M) (\d+)/.exec(name);
    if (!key) continue;
    const id = Number(key[1]);
    references.set(id, id);
    if (name.startsWith("M ")) order.push(id);
  }
  let pixels = 64000000,
    bytes = 48000000,
    skipped = 0;
  for (const [name, raw] of files) {
    const key = /^(?:Media|M) (\d+)/.exec(name);
    if (!key) continue;
    const jpeg = raw[0] === 255 && raw[1] === 216;
    if (!jpeg && !(raw[0] === 3 && (raw[1] === 5 || raw[1] === 3))) continue;
    try {
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const [w, h] = jpeg
        ? jpegSize(raw, view)
        : [view.getUint16(4, true), view.getUint16(6, true)];
      dimensions(w, h);
      check(images.size < 256 && (pixels -= w * h) >= 0);
      let data = raw;
      if (jpeg) {
        // Legacy JPEG streams can end with the 16-byte stage rectangle.
        if (raw.at(-18) === 255 && raw.at(-17) === 217)
          data = raw.subarray(0, -16);
        check(data.at(-2) === 255 && data.at(-1) === 217);
        if (typeof createImageBitmap === "function") {
          const img = await createImageBitmap(
            new Blob([data], { type: "image/jpeg" }),
          );
          img.close();
        }
      } else data = await argb(raw, view, w, h);
      check(data.length <= bytes);
      bytes -= data.length;
      images.set(Number(key[1]), {
        title: names.get(name) || "Bitmap " + key[1],
        kind: "bitmap",
        bitmap: encode(data),
        w,
        h,
        left: 0,
        top: 0,
        frames: 1,
        art: [],
      });
    } catch {
      skipped++;
    }
  }
  if (!names.size)
    order.forEach((id, i) => {
      if (!references.has(i + 1) && images.has(id)) references.set(i + 1, id);
    });
  return { images, skipped, references };
}
// CPicBitmap is introduced by its class name, then referenced by a
// high-bit class index in subsequent placements of the same stream.
export function bitmapPlacement(bytes, i, view) {
  if (
    i < 2 ||
    i + 41 > bytes.length ||
    bytes[i] !== 5 ||
    bytes[i + 1] > 2 ||
    bytes[i + 14] !== 2
  )
    return 0;
  if (bytes[i - 1] < 128 && !(bytes[i - 2] === 97 && bytes[i - 1] === 112))
    return 0;
  return view.getUint16(i + 39, true);
}
