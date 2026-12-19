import { artwork } from "./artwork.js";

export function decodeBitmap(encoded) {
  return createImageBitmap(
    new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
  );
}

export async function loadImages(scene, clips, images) {
  // A vector skin source is fixed for the lifetime of this player. Rasterize
  // it once, even when several limbs reference the same library symbol.
  const textures = new Map();
  for (const clip of clips) {
    const source = scene.symbols[clip.placement.ik?.skin?.source];
    if (source) {
      if (source.bitmap) {
        if (!images.has(source.bitmap))
          images.set(source.bitmap, await decodeBitmap(source.bitmap));
        clip._texture = images.get(source.bitmap);
      } else {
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
      for (const data of clip.def.video) {
        if (!images.has(data)) images.set(data, await decodeBitmap(data));
        clip._video.push(images.get(data));
      }
    }
    const key = clip.def.bitmapFill
      ? scene.symbols[clip.def.bitmapFill.source].bitmap
      : clip.def.bitmap;
    if (key) {
      if (!images.has(key)) images.set(key, await decodeBitmap(key));
      if (clip.def.bitmapFill) clip._tile = images.get(key);
      else clip.bitmap = images.get(key);
    }
  }
}
