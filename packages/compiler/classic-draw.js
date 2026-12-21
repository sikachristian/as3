import { createRenderer } from "../runtime/renderer.js";
import { BlendMode } from "../runtime/display-list.js";
import {
  placementMatrix,
  sliceRegions,
  artwork,
  maskPath,
} from "../runtime/artwork.js";
import { drawClassicText } from "../runtime/text.js";
import { blends, softwareFilters } from "../runtime/canvas-filters.js";
import { blend } from "./classic-filters.js";
import { number } from "./classic-library.js";

// BitmapData.draw() samples the source in its local coordinate system.
// Suppress only the top-level placement and native form controls. Reuse the
// movie renderer for child masks, vector paths, text and animated children.
function paintClip(ctx, clip) {
  const render = createRenderer({
    ctx,
    canvas: ctx.canvas,
    BlendMode,
    placementMatrix,
    sliceRegions,
    artwork,
    drawClassicText,
    maskPath,
    updateControls() {},
  });
  render(
    {
      ...clip,
      placement: {},
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      shearX: 0,
      shearY: 0,
      visible: true,
      _shown: true,
      alpha: 1,
      blendMode: BlendMode.NORMAL,
      mask: null,
      _plane: null,
      _colorEffect: null,
    },
    true,
  );
}
const channels = ["red", "green", "blue", "alpha"];
export function drawMethods({
  byScope,
  filters,
  get,
  vm,
  record,
  rec,
  rect,
  int,
  handle,
  transparent,
}) {
  const { surface, width, height } = rec;
  const ctx = surface.getContext("2d");
  function scratch() {
    record(handle);
    vm.charge(8 + Math.ceil((width * height) / 128));
    return new OffscreenCanvas(width, height).getContext("2d");
  }
  function refresh() {
    const data = ctx.getImageData(0, 0, width, height);
    if (!transparent) {
      for (let i = 3; i < data.data.length; i += 4) data.data[i] = 255;
      ctx.putImageData(data, 0, 0);
    }
    rec.image.data.set(data.data);
  }
  function applyColor(target, transform) {
    const multipliers = channels.map((k) =>
      number(get(transform, k + "Multiplier")),
    );
    const offsets = channels.map((k) => number(get(transform, k + "Offset")));
    for (let i = 0; i < target.length; i += 4)
      for (let c = 0; c < 4; c++)
        target[i + c] = target[i + c] * multipliers[c] + offsets[c];
  }
  function colorTransform(r, change) {
    record(handle);
    const [x, y, w, h] = rect(r);
    const left = Math.max(x, 0),
      top = Math.max(y, 0),
      right = Math.min(width, x + w),
      bottom = Math.min(height, y + h);
    if (right <= left || bottom <= top) return;
    vm.charge(1 + Math.ceil(((right - left) * (bottom - top)) / 256));
    const data = rec.image.data;
    for (let row = top; row < bottom; row++) {
      const part = data.subarray(
        (row * width + left) * 4,
        (row * width + right) * 4,
      );
      applyColor(part, change);
      if (!transparent) for (let i = 3; i < part.length; i += 4) part[i] = 255;
    }
    ctx.putImageData(rec.image, 0, 0, left, top, right - left, bottom - top);
  }
  function draw(
    source,
    matrix,
    transform,
    mode = "normal",
    clipRect,
    smoothing = false,
  ) {
    const stage = scratch();
    const clip = byScope.get(source);
    const blendMode = blend(mode ?? "normal");
    stage.imageSmoothingEnabled = !!smoothing;
    if (matrix)
      stage.transform(
        ...["a", "b", "c", "d", "tx", "ty"].map((k) => number(get(matrix, k))),
      );
    if (clip) paintClip(stage, clip);
    else stage.drawImage(record(source).surface, 0, 0);
    if (transform) {
      const pixels = stage.getImageData(0, 0, width, height);
      applyColor(pixels.data, transform);
      stage.putImageData(pixels, 0, 0);
    }
    ctx.save();
    if (clipRect) {
      ctx.beginPath();
      ctx.rect(...rect(clipRect));
      ctx.clip();
    }
    ctx.globalCompositeOperation = blends[blendMode] ?? blendMode;
    ctx.drawImage(stage.canvas, 0, 0);
    ctx.restore();
    refresh();
  }
  function applyFilter(source, r, point, filter) {
    const stage = scratch();
    const [x, y, w, h] = rect(r);
    const dx = int(get(point, "x")),
      dy = int(get(point, "y"));
    const fx = filters.effect(filter);
    if (w <= 0 || h <= 0) return;
    stage.drawImage(record(source).surface, x, y, w, h, dx, dy, w, h);
    softwareFilters(stage, fx);
    // Replace the filtered region, including fully transparent output.
    const out = stage.getImageData(0, 0, width, height);
    const padX = Math.ceil((fx.radius ?? 0) * 3 + Math.abs(fx.x ?? 0));
    const padY = Math.ceil((fx.radiusY ?? 0) * 3 + Math.abs(fx.y ?? 0));
    ctx.putImageData(
      out,
      0,
      0,
      dx - padX,
      dy - padY,
      w + padX * 2,
      h + padY * 2,
    );
    refresh();
  }
  return { draw, colorTransform, applyFilter };
}
