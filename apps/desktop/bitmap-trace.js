// Store clockwise pixel boundaries. The shared edges of adjacent pixels
// disappear, and the remaining inner loops wind opposite to the outer loop.
function traceContours(edges, w, h, fit, corners) {
  const result = [],
    stride = w + 1,
    steps = [1, stride, -1, -stride];
  while (edges.size) {
    const first = edges.values().next().value;
    let vertex = Math.floor(first / 4),
      dir = first % 4;
    const ring = [];
    do {
      edges.delete(4 * vertex + dir);
      vertex += steps[dir];
      const next = [(dir + 1) % 4, dir, (dir + 3) % 4].find((i) =>
        edges.has(4 * vertex + i),
      );
      if (next !== dir)
        ring.push([vertex % stride, Math.floor(vertex / stride)]);
      dir = next;
    } while (dir !== undefined);
    // The start edge may have fallen in the middle of a straight run.
    const [a, b] = ring.at(-1),
      [c, d] = ring[0],
      [e, f] = ring.at(-2);
    if ((a - e) * (d - b) === (b - f) * (c - a)) ring.pop();
    const poly = [];
    for (const [i, pt] of ring.entries()) {
      const prev = ring.at(i - 1),
        next = ring[(i + 1) % ring.length];
      const len = Math.min(
        Math.hypot(prev[0] - pt[0], prev[1] - pt[1]),
        Math.hypot(next[0] - pt[0], next[1] - pt[1]),
      );
      if (!fit || len > corners) poly.push(pt);
      else
        for (const neighbor of [prev, next]) {
          const distance = Math.hypot(neighbor[0] - pt[0], neighbor[1] - pt[1]);
          const t = Math.min(0.4, fit / distance);
          poly.push(pt.map((v, j) => v + t * (neighbor[j] - v)));
        }
    }
    result.push(poly.map(([x, y]) => [x / w, y / h]));
  }
  return result;
}
export function traceRegions(
  { width: w, height: h, data },
  seeds,
  threshold,
  minimum,
  fit,
  corners,
) {
  const n = w * h,
    queue = new Uint32Array(n),
    labels = new Int32Array(n),
    regions = [];
  const complex =
    "Too many contours. Increase Color Threshold or Minimum Area.";
  function flood(seed) {
    if (labels[seed] || !data[4 * seed + 3]) return;
    let tail = 1,
      adjacent = -1;
    queue[0] = seed;
    const id = regions.length + 1,
      color = [0, 0, 0, 0];
    labels[seed] = id;
    function visit(j) {
      if (labels[j]) {
        if (labels[j] !== id && labels[j] > 0) adjacent = labels[j];
        return;
      }
      if (!data[4 * j + 3]) return;
      for (let k = 0; k < 4; k++)
        if (Math.abs(data[4 * j + k] - data[4 * seed + k]) > threshold) return;
      labels[j] = id;
      queue[tail++] = j;
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      for (let k = 0; k < 4; k++) color[k] += data[4 * i + k];
      if (i % w > 0) visit(i - 1);
      if (i % w < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < n) visit(i + w);
    }
    if (tail < minimum) {
      for (let j = 0; j < tail; j++) labels[queue[j]] = adjacent;
      return;
    }
    if (regions.length >= 256) throw new Error(complex);
    const hex = color.map((v) =>
      Math.round(v / tail)
        .toString(16)
        .padStart(2, "0"),
    );
    regions.push({
      fill: "#" + hex.slice(0, 3).join(""),
      alpha: hex[3],
      edges: new Set(),
    });
  }
  if (seeds) seeds.forEach(flood);
  else for (let i = 0; i < n; i++) flood(i);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const id = labels[i];
    if (id <= 0) continue;
    const { edges } = regions[id - 1],
      x = i % w,
      v = i + Math.floor(i / w);
    if (labels[i - w] !== id) edges.add(4 * v);
    if (x === w - 1 || labels[i + 1] !== id) edges.add(4 * (v + 1) + 1);
    if (labels[i + w] !== id) edges.add(4 * (v + w + 2) + 2);
    if (x === 0 || labels[i - 1] !== id) edges.add(4 * (v + w + 1) + 3);
    if (edges.size > 65536) throw new Error(complex);
  }
  return regions.map(({ edges, fill, alpha }) => {
    const polygons = traceContours(edges, w, h, fit, corners);
    for (const poly of polygons) total += poly.length;
    if (total > 32768) throw new Error(complex);
    return { fill, traceAlpha: alpha, polygons };
  });
}
