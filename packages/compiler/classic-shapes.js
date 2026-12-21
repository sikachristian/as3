// Track the geometric extent of script paths separately from authored art.
// Canvas Path2D has no bounds API. A quadratic's interior extrema occur
// where its derivative crosses zero, not at the control point itself.
function extrema(from, control, to) {
  const t = (from - control) / (from - 2 * control + to);
  if (!(t > 0 && t < 1)) return [Math.min(from, to), Math.max(from, to)];
  const peak = (1 - t) ** 2 * from + 2 * (1 - t) * t * control + t * t * to;
  return [Math.min(from, to, peak), Math.max(from, to, peak)];
}
export function drawingExtent(clip) {
  return clip._drawingBounds ?? clip.def;
}
export function drawingStep(clip, method, values) {
  if (method === "clear") {
    delete clip._drawingBounds;
    return;
  }
  if (method !== "lineTo" && method !== "curveTo") return;
  const { cx, cy, stroke } = clip.graphics;
  const [x, y, ex = x, ey = y] = values;
  const [l, r] = extrema(cx, x, ex),
    [t, b] = extrema(cy, y, ey);
  const pad = (stroke?.width ?? 0) / 2;
  const old = drawingExtent(clip);
  const ox = old.left ?? 0,
    oy = old.top ?? 0;
  const left = Math.min(l - pad, old.w === undefined ? Infinity : ox);
  const top = Math.min(t - pad, old.h === undefined ? Infinity : oy);
  const right = Math.max(r + pad, old.w === undefined ? -Infinity : ox + old.w);
  const bottom = Math.max(
    b + pad,
    old.h === undefined ? -Infinity : oy + old.h,
  );
  clip._drawingBounds = { left, top, w: right - left, h: bottom - top };
}
