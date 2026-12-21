import { artwork } from "./artwork.js";

const maxBitmapBytes = 48 * 1024 * 1024;
const maxBitmapEncoded = 64 * 1024 * 1024;
const maxBitmapSide = 8192;
const maxBitmapPixels = 32000000;
function invalidBitmap() {
  throw Error("Invalid or unsupported PNG, JPEG or GIF image.");
}
function bitmapBytes(source) {
  let bytes;
  if (typeof source === "string") {
    if (!source || source.length > maxBitmapEncoded)
      throw Error("Image exceeds the 48 MiB encoded limit.");
    try {
      // Avoid allocating an intermediate array of individual characters.
      const raw = atob(source);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    } catch {
      invalidBitmap();
    }
  } else if (source instanceof ArrayBuffer) bytes = new Uint8Array(source);
  else if (ArrayBuffer.isView(source))
    bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  else invalidBitmap();
  if (!bytes.length || bytes.length > maxBitmapBytes)
    throw Error("Image exceeds the 48 MiB encoded limit.");
  return bytes;
}
function jpegBitmapSize(bytes) {
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at++] !== 0xff) invalidBitmap();
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (
      marker === 0 ||
      marker === undefined ||
      marker === 0xd9 ||
      marker === 0xda
    )
      invalidBitmap();
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (at + 2 > bytes.length) invalidBitmap();
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) invalidBitmap();
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      if (length < 7) invalidBitmap();
      return [
        (bytes[at + 5] << 8) | bytes[at + 6],
        (bytes[at + 3] << 8) | bytes[at + 4],
      ];
    }
    at += length;
  }
  invalidBitmap();
}
function gifBlocks(bytes, at) {
  for (;;) {
    if (at >= bytes.length) invalidBitmap();
    const length = bytes[at++];
    if (!length) return at;
    if (at + length > bytes.length) invalidBitmap();
    at += length;
  }
}
function checkedBitmapSize(w, h, embedded) {
  // Older FLAs often use one long panning background. Match the binary
  // reader's narrower pixel budget for these embedded stills. Direct image
  // imports, video frames and animated GIFs retain the regular side limit.
  if (embedded && Math.max(w, h) > maxBitmapSide) {
    if (w && h && Math.max(w, h) <= 16384 && w * h <= 16777216) return [w, h];
    throw Error(
      "Wide project images must fit within 16,384 px per side and 16,777,216 pixels.",
    );
  }
  if (!w || !h || Math.max(w, h) > maxBitmapSide || w * h > maxBitmapPixels)
    throw Error("Choose an image under 8,192 px per side and 32 megapixels.");
  return [w, h];
}
function gifBitmapSize(bytes, view) {
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  if (!/^GIF8[79]a$/.test(signature) || bytes.length < 14) invalidBitmap();
  const w = view.getUint16(6, true),
    h = view.getUint16(8, true);
  checkedBitmapSize(w, h);
  let at = 13;
  if (bytes[10] & 0x80) at += 6 << (bytes[10] & 7);
  let frames = 0;
  for (;;) {
    if (at >= bytes.length) invalidBitmap();
    if (bytes[at] === 0x3b) break;
    if (bytes[at] === 0x21) {
      at = gifBlocks(bytes, at + 2);
      continue;
    }
    if (bytes[at] !== 0x2c || at + 10 > bytes.length) invalidBitmap();
    const x = view.getUint16(at + 1, true),
      y = view.getUint16(at + 3, true),
      width = view.getUint16(at + 5, true),
      height = view.getUint16(at + 7, true),
      packed = bytes[at + 9];
    if (!width || !height || x + width > w || y + height > h) invalidBitmap();
    frames++;
    at += 10;
    if (packed & 0x80) at += 6 << (packed & 7);
    if (at >= bytes.length) invalidBitmap();
    at = gifBlocks(bytes, at + 1);
  }
  if (!frames) invalidBitmap();
  if (frames > 1200 || frames * w * h > 128000000)
    throw Error("Choose at most 1,200 GIF drawings and 128 megapixels total.");
  return [w, h];
}
export function bitmapSize(source) {
  return imageSize(source, false);
}
function imageSize(source, embedded) {
  const bytes = bitmapBytes(source);
  if (bytes.length < 10) invalidBitmap();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) === 0xffd8)
    return checkedBitmapSize(...jpegBitmapSize(bytes), embedded);
  if (
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  )
    return checkedBitmapSize(view.getUint32(16), view.getUint32(20), embedded);
  return gifBitmapSize(bytes, view);
}
// Validate the entire library before the editor or player starts decoding.
// The cache is keyed by payload, so repeated frames need only one allocation.
export function projectBitmaps(symbols, assets = {}) {
  const unique = new Set();
  let encoded = 0,
    pixels = 0;
  function include(bitmap, still) {
    if (typeof bitmap !== "string" || !bitmap)
      throw Error("Invalid project image data.");
    if (unique.has(bitmap)) return;
    unique.add(bitmap);
    encoded += bitmap.length;
    if (unique.size > 1200 || encoded > maxBitmapEncoded)
      throw Error(
        "Project images exceed 1,200 assets or 64 MiB of embedded data.",
      );
    const [w, h] = imageSize(bitmap, still);
    pixels += w * h;
    if (pixels > 128000000)
      throw Error("Project images exceed 128 megapixels.");
  }
  for (const def of Object.values(symbols)) {
    if (def.bitmap) include(def.bitmap, true);
    if (def.video) {
      if (!Array.isArray(def.video) || def.video.length > 1200)
        throw Error("A video may contain up to 1,200 frames.");
      for (const bitmap of def.video) include(bitmap);
    }
  }
  for (const file of Object.values(assets))
    if (file.mime.startsWith("image/")) include(file.data);
  return unique;
}
export function decodeBitmap(encoded) {
  const bytes = bitmapBytes(encoded);
  imageSize(bytes, true);
  return createImageBitmap(new Blob([bytes]));
}

export async function loadImages(scene, clips, images, preload = []) {
  // A vector skin source is fixed for the lifetime of this player. Rasterize
  // it once, even when several limbs reference the same library symbol.
  const textures = new Map();
  const decoded = [];
  async function loadBitmap(data) {
    if (!images.has(data)) {
      const image = await decodeBitmap(data);
      images.set(data, image);
      decoded.push([data, image]);
    }
    return images.get(data);
  }
  try {
    for (const bitmap of preload) await loadBitmap(bitmap);
    for (const clip of clips) {
      const source = scene.symbols[clip.placement.ik?.skin?.source];
      if (source) {
        if (source.bitmap) clip._texture = await loadBitmap(source.bitmap);
        else {
          if (!textures.has(source)) {
            const texture = new OffscreenCanvas(
              Math.ceil(source.w),
              Math.ceil(source.h),
            );
            const g = texture.getContext("2d");
            g.translate(-(source.left ?? 0), -(source.top ?? 0));
            artwork(g, { def: source });
            textures.set(source, texture.transferToImageBitmap());
          }
          clip._texture = textures.get(source);
        }
      }
      if (clip.def.video) {
        clip._video = [];
        for (const data of clip.def.video)
          clip._video.push(await loadBitmap(data));
      }
      const key = clip.def.bitmapFill
        ? scene.symbols[clip.def.bitmapFill.source].bitmap
        : clip.def.bitmap;
      if (key) {
        const image = await loadBitmap(key);
        if (clip.def.bitmapFill) clip._tile = image;
        else clip.bitmap = image;
      }
    }
  } catch (error) {
    for (const [data, image] of decoded) {
      if (images.get(data) === image) images.delete(data);
      image.close();
    }
    throw error;
  }
}
