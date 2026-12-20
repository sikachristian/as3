export function offsetPlacement(p, x, y, clone) {
  // Moving registration opposite the local offset preserves the transform
  // around the old pivot, including animated scale and rotation.
  const layer = clone(p);
  layer.pivotX = (p.pivotX ?? 0) - x;
  layer.pivotY = (p.pivotY ?? 0) - y;
  const delta = { x, y };
  for (const k of ["x", "y"]) {
    layer[k] = (p[k] ?? 0) + delta[k];
    for (const key of Object.values(layer.keys ?? {}))
      if (key[k] != null) key[k] += delta[k];
    if (layer.track?.[0] === k) {
      layer.track[3] += delta[k];
      layer.track[4] += delta[k];
    }
  }
  return layer;
}
// Remove the pixel stair steps from the supersampled contours while keeping
// each counter as a separate loop with the winding returned by Trace Bitmap.
export function simplifyOutline(poly, width, height) {
  const points = poly.map(([x, y]) => [x * width, y * height]);
  const keep = new Set([0]);
  const ranges = [[0, points.length]];
  while (ranges.length) {
    const [a, b] = ranges.pop();
    const [x, y] = points[a],
      [u, v] = points[b % points.length];
    const dx = u - x,
      dy = v - y;
    // Keep three noncollinear points even on a subpixel dot.
    let error = keep.size < 3 ? 0 : 1,
      split = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const t = Math.max(
        0,
        Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)),
      );
      const distance = (px - x - dx * t) ** 2 + (py - y - dy * t) ** 2;
      if (distance > error) {
        error = distance;
        split = i;
      }
    }
    if (split < 0) continue;
    keep.add(split);
    ranges.push([a, split], [split, b]);
  }
  return poly.filter((_, i) => keep.has(i));
}
