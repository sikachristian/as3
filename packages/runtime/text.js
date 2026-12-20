// Measure in stage pixels, independent of browser zoom and preview scale.
let textMeasure;
export function extendingWidth(def, text) {
  textMeasure ??= document.createElement("canvas").getContext("2d");
  const size = def.size ?? 18;
  textMeasure.font =
    (def.weight ?? "600") + " " + size + "px " + (def.font ?? "system-ui");
  const padding = def.field === "input" ? size * 2 : 0;
  const value = def.mode === "password" ? "•".repeat(text.length) : text;
  let width = 0;
  for (const line of value.split("\n"))
    width = Math.max(
      width,
      textMeasure.measureText(line).width + line.length * (def.spacing ?? 0),
    );
  return Math.ceil(Math.max(8, width + padding + 2));
}
// Classic bitmap text is rasterized at stage resolution, then transformed
// with nearest-neighbor sampling. Keep the live string on the field.
function classicText(ctx, clip, bitmap) {
  const d = clip.def;
  const font = d.font ?? "system-ui",
    decl = d.weight + " " + d.size + "px ";
  ctx.font = decl + font;
  ctx.fillStyle = d.ink;
  ctx.textAlign = d.align;
  ctx.fontKerning = d.kerning === false ? "none" : "auto";
  if (bitmap && font.startsWith('"')) {
    // Distinguish a missing local face from a glyph-compatible installed
    // face by changing only the final generic family.
    const probe = "Wi08.";
    const width = ctx.measureText(probe).width;
    ctx.font = decl + font.replace(/, sans-serif$/, ", monospace");
    if (ctx.measureText(probe).width !== width) {
      // Match the nominal sans-serif cap height in whole pixels, using
      // common small-screen typefaces where available.
      ctx.font = decl + "sans-serif";
      const target = Math.round(ctx.measureText("H").actualBoundingBoxAscent);
      const fallback = "Geneva, Tahoma, sans-serif";
      ctx.font = decl + fallback;
      const cap = ctx.measureText("H").actualBoundingBoxAscent;
      const size = Math.max(1, Math.round((d.size * target) / cap));
      ctx.font = d.weight + " " + size + "px " + fallback;
    } else ctx.font = decl + font;
  }
  ctx.letterSpacing = (d.spacing ?? 0) + "px";
  const x =
    ctx.textAlign === "center" ? d.w / 2 : ctx.textAlign === "right" ? d.w : 0;
  const lines = clip.text.split("\n");
  ctx.textBaseline = bitmap ? "alphabetic" : "middle";
  const cap = bitmap ? ctx.measureText("H").actualBoundingBoxAscent : 0;
  lines.forEach((line, i) => {
    const y = ((i + 0.5) * d.h) / lines.length;
    ctx.fillText(line, x, bitmap ? Math.floor(y + cap / 2) : y, d.w);
  });
}
function drawClassicText(ctx, clip) {
  const d = clip.def,
    w = Math.ceil(d.w),
    h = Math.ceil(d.h);
  if (!d.bitmapText || w * h > 1048576) return classicText(ctx, clip, false);
  if (clip._bitmapLabel?.text !== clip.text) {
    const canvas = new OffscreenCanvas(w, h);
    const g = canvas.getContext("2d");
    classicText(g, clip, true);
    const image = g.getImageData(0, 0, w, h);
    for (let i = 3; i < image.data.length; i += 4)
      image.data[i] = image.data[i] >= 128 ? 255 : 0;
    g.putImageData(image, 0, 0);
    // Restore exact ink after unpremultiplying the original mask.
    g.globalCompositeOperation = "source-in";
    g.fillRect(0, 0, w, h);
    clip._bitmapLabel = { text: clip.text, canvas };
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(clip._bitmapLabel.canvas, 0, 0);
}

export { drawClassicText };
