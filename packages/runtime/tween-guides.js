function cubic(a, b, c, d, u) {
  const v = 1 - u;
  return (
    v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d
  );
}

// Channels often share the time axis but have different output handles.
// Retain only the last inversion, keyed by numeric values so editing a
// curve in place or seeking to another segment cannot reuse stale timing.
let lastTime;
function solveTime(t, x0, x1, x2, x3) {
  if (
    lastTime &&
    lastTime.t === t &&
    lastTime.x0 === x0 &&
    lastTime.x1 === x1 &&
    lastTime.x2 === x2 &&
    lastTime.x3 === x3
  )
    return lastTime.u;
  let lo = 0,
    hi = 1;
  for (let j = 0; j < 30; j++) {
    const u = (lo + hi) / 2;
    if (cubic(x0, x1, x2, x3, u) < t) lo = u;
    else hi = u;
  }
  const u = (lo + hi) / 2;
  lastTime = { t, x0, x1, x2, x3, u };
  return u;
}

// The time axis of a cubic Bezier is monotone when both control times are in [0,1].
export function easeAt(mode, t) {
  if (Array.isArray(mode)) {
    if (t === 0 || t === 1) return t;
    let i = 0;
    while (i + 4 < mode.length && t > mode[i + 4]) i += 6;
    const x0 = mode[i - 2] ?? 0,
      y0 = mode[i - 1] ?? 0;
    const x3 = mode[i + 4] ?? 1,
      y3 = mode[i + 5] ?? 1;
    const u = solveTime(t, x0, mode[i], mode[i + 2], x3);
    return cubic(y0, mode[i + 1], mode[i + 3], y3, u);
  }
  if (mode === "in") return t * t;
  if (mode === "out") return t * (2 - t);
  if (mode === "smooth") return t * t * (3 - 2 * t);
  return t;
}
// Link the entire keyed span to an arc-length table baked by the editor.
// No guide artwork has to be published with the movie.
function guideSample(table, t) {
  // Equal offsets make hard stops. Use the last color at the boundary.
  let i = 0;
  while (i + 1 < table.length && table[i + 1][0] <= t) i++;
  const [start, ...values] = table[i];
  if (!table[i + 1] || t <= start) return values;
  const [end, ...next] = table[i + 1];
  return values.map(
    (v, j) => v + (next[j] - v) * ((t - start) / (end - start)),
  );
}
export function guidePose(v, p, frames, f) {
  if (frames.length < 2 || f < frames[0]) return;
  const first = frames[0],
    end = frames.at(-1);
  const t = easeAt(
    p.rovingPath ? "linear" : p.keys[first].ease,
    Math.min(1, (f - first) / (end - first)),
  );
  const path = p.motionPath;
  const progress = Math.max(0, Math.min(1, p.reversePath ? 1 - t : t));
  const distance = progress * path.at(-1)[2];
  if (p.guideWidths) {
    const [scale] = guideSample(p.guideWidths, progress);
    v.scaleX *= scale;
    v.scaleY *= scale;
  }
  if (p.guideColors) {
    const [r, g, b, opacity] = guideSample(p.guideColors, progress);
    v.colorEffect = { mode: "advanced", values: [0, 0, 0, 100, r, g, b, 0] };
    v.alpha *= opacity;
  }
  let lo = 1,
    hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (path[mid][2] < distance) lo = mid + 1;
    else hi = mid;
  }
  const [x, y, start] = path[lo - 1],
    [a, b, finish] = path[lo];
  const u = (distance - start) / (finish - start);
  v.x = x + (a - x) * u;
  v.y = y + (b - y) * u;
  if (p.orientPath)
    v.rotation =
      (Math.atan2(b - y, a - x) * 180) / Math.PI + (p.reversePath ? 180 : 0);
}
