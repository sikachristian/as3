// A hint pairs two contour samples. Interpolate the correspondence between
// successive pairs, wrapping at the contour seam. Ignore incomplete pairs.
function matchedContour(points, hints) {
  const anchors = hints.sort(([a], [b]) => a - b);
  if (!anchors.length) return points;
  const n = points.length;
  // Both contours and sorted hints advance monotonically across the seam.
  let next = 0;
  return points.map((_, i) => {
    while (next < anchors.length && anchors[next][0] <= i) next++;
    const [x, a] = anchors.at(next - 1);
    const [y, b] = anchors[next % anchors.length];
    const t = ((i - x + n) % n) / ((y - x + n) % n || n);
    const at = (a + t * ((b - a + n) % n || n)) % n;
    const j = Math.floor(at);
    return points[j].map((v, k) => v + (points[(j + 1) % n][k] - v) * (at - j));
  });
}
// Match winding while retaining the first sample as the seam. Explicit
// hints take priority over automatic corner alignment.
function shapeDestination(from, end) {
  const start = from.shape.points;
  const area = (points) =>
    points.reduce((sum, [x, y], i) => {
      const [a, b] = points[(i + 1) % points.length];
      return sum + x * b - y * a;
    }, 0);
  let points = end.points;
  let hints = (from.hints ?? []).filter(([a, b]) => a !== null && b !== null);
  if (area(start) * area(points) < 0) {
    points = [points[0], ...points.slice(1).reverse()];
    hints = hints.map(([a, b]) => [a, (points.length - b) % points.length]);
  }
  if (from.shapeBlend === "angular" && !hints.length) {
    // A direction change over 15 degrees is a corner. Only pair equal
    // corner counts, preserving cyclic order on asymmetric polygons.
    const corners = (points) =>
      points.flatMap(([x, y], i) => {
        const [a, b] = points.at(i - 1),
          [c, d] = points[(i + 1) % points.length];
        const dot = (x - a) * (c - x) + (y - b) * (d - y);
        return dot <
          Math.cos(Math.PI / 12) *
            Math.hypot(x - a, y - b) *
            Math.hypot(c - x, d - y)
          ? [i]
          : [];
      });
    const left = corners(start),
      right = corners(points);
    if (left.length === right.length) hints = left.map((n, i) => [n, right[i]]);
  }
  return matchedContour(points, hints);
}
export function tweenShape(from, end, u) {
  const start = from.shape,
    destination = shapeDestination(from, end);
  const mix = (x, y) => x + (y - x) * u;
  const color = (a, b) =>
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const shape = {
    kind: "custom",
    points: start.points.map((pt, i) =>
      pt.map((x, j) => mix(x, destination[i][j])),
    ),
    fill: color(start.fill, end.fill),
  };
  if (start.hole || end.hole) shape.hole = mix(start.hole ?? 0, end.hole ?? 0);
  const a = start.style,
    b = end.style;
  if (a && b)
    shape.style = {
      gradient: (u < 0.5 ? a.gradient : b.gradient) || a.gradient || b.gradient,
      endColor: color(
        a.gradient ? a.endColor : start.fill,
        b.gradient ? b.endColor : end.fill,
      ),
      angle: mix(a.angle, b.angle),
      outline: Math.max(0, mix(a.outline, b.outline)),
      lineColor: color(a.lineColor, b.lineColor),
    };
  return shape;
}
