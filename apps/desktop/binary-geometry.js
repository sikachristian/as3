export function check(ok) {
  if (!ok) throw Error("Damaged or unsupported binary FLA record.");
}
// Quantize endpoints to Flash twips before joining adjacent contours.
// Rounding a half-tenth to either side of the decimal tears filled paths.
const round = (n) => Math.round(n * 20) / 20;
function matrix(v, i) {
  const n = (k) => v.getInt32(i + k, true);
  const a = n(0) / 65536,
    b = n(4) / 65536,
    c = n(8) / 65536,
    d = n(12) / 65536;
  const scaleX = Math.hypot(a, b);
  check(
    scaleX > 0.00001 &&
      scaleX < 1000 &&
      Math.abs(n(16)) + Math.abs(n(20)) < 20000000,
  );
  // Decompose the affine matrix as rotation × scale × horizontal shear.
  // Omitting the projection of column two onto column one distorts poses.
  const shearX = (a * c + b * d) / (scaleX * scaleX);
  return {
    ...(shearX ? { shearX } : {}),
    x: n(16) / 20,
    y: n(20) / 20,
    scaleX,
    scaleY: (a * d - b * c) / scaleX,
    rotation: (Math.atan2(b, a) * 180) / Math.PI,
  };
}
// Flash stores relative line and quadratic segments with three different
// coordinate precisions. A straight segment has an extra flag from CS3 on.
function geometry(v, start, revision, allowance) {
  let i = start;
  const byte = () => v.getUint8(i++),
    word = () => v.getUint16((i += 2) - 2, true);
  const count = v.getUint32(i, true);
  i += 4;
  check(count > 0 && count < 300000);
  function color() {
    let rgb = "#";
    for (let j = 0; j < 4; j++) rgb += byte().toString(16).padStart(2, "0");
    return rgb;
  }
  const gradients = new Map(),
    tiles = new Map();
  function fill(id) {
    let c = color();
    const flags = word();
    if (flags & 16) {
      const matrix = Array.from(
        { length: 6 },
        (_, k) => v.getInt32(i + 4 * k, true) / (k < 4 ? 65536 : 20),
      );
      i += 24;
      const stops = byte();
      if (revision > 2) i += 8;
      const colors = [];
      check(stops <= 16);
      for (let k = 0; k < stops; k++) {
        const offset = byte() / 255;
        const stop = color();
        colors.push([offset, stop]);
        if (!k || c.endsWith("00")) c = stop;
      }
      if (
        id &&
        colors.length &&
        matrix[0] * matrix[3] !== matrix[1] * matrix[2]
      )
        gradients.set(id, {
          matrix,
          stops: colors,
          radial: !!(flags & 2),
          focal: 0,
        });
    } else if (flags & 32) i += 36;
    else if (flags & 64) {
      // The six matrix coefficients are followed by a 16-bit media ID.
      const transform = matrix(v, i);
      const shear =
        (v.getInt32(i, true) * v.getInt32(i + 8, true) +
          v.getInt32(i + 4, true) * v.getInt32(i + 12, true)) /
        4294967296;
      i += 24;
      const media = word();
      if (id)
        tiles.set(id, {
          media,
          ...transform,
          skew:
            (Math.atan(shear / (transform.scaleX * transform.scaleY)) * 180) /
            Math.PI,
        });
    }
    return c;
  }
  const fills = [null],
    lines = [null],
    nf = word();
  check(nf < 2048);
  for (let k = 0; k < nf; k++) fills.push(fill(k + 1));
  const nl = word();
  check(nl < 2048);
  for (let k = 0; k < nl; k++) {
    const c = color(),
      width = word() / 20;
    i += 4;
    if (revision > 2) {
      i += 6;
      fill();
    }
    lines.push([c, Math.max(0.5, width)]);
  }
  const coord = (t) =>
    t === 0
      ? 0
      : t === 2
        ? v.getInt32((i += 4) - 4, true) / 5120
        : v.getInt16((i += 2) - 2, true) / (t === 1 ? 5120 : 40);
  let x = 0,
    y = 0,
    f0 = 0,
    f1 = 0,
    ls = 0;
  const edges = new Map();
  function add(key, segment) {
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push(segment);
  }
  for (let n = 0; n < count; n++) {
    check(--allowance.edges >= 0);
    const flags = byte();
    check(flags & 48);
    if (flags & 64) {
      const index = flags & 128 ? byte : word;
      ls = index() & 32767;
      f0 = index() & 32767;
      f1 = index() & 32767;
      check(ls <= nl && f0 <= nf && f1 <= nf);
    }
    x += coord(flags & 3);
    y += coord(flags & 3);
    const t = (flags >> 2) & 3,
      cx = x + coord(t),
      cy = y + coord(t),
      dx = coord((flags >> 4) & 3),
      dy = coord((flags >> 4) & 3);
    if (!t && revision >= 5) i++;
    if (n < allowance.max) {
      const points = [[round(x), round(y)]];
      if (t) points.push([round(cx), round(cy)]);
      points.push([round(x + dx), round(y + dy)]);
      if (f0 && f0 !== f1) add(f0, points);
      if (f1 && f0 !== f1) add(f1, [...points].reverse());
      if (ls) add(-ls, [...points]);
    }
    x += dx;
    y += dy;
  }
  const art = [];
  for (const [key, segments] of edges) {
    const starts = new Map();
    let svg = "",
      l = Infinity,
      r = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const seg of segments) {
      const from = seg[0].join();
      if (!starts.has(from)) starts.set(from, []);
      starts.get(from).push(seg);
    }
    function take(x, y) {
      const list = starts.get([x, y].join());
      while (list?.at(-1)?.used) list.pop();
      return list?.pop();
    }
    function continuation([x, y]) {
      const exact = take(x, y);
      if (exact || key < 0) return exact;
      // Independent quantization in adjacent curves can leave a one-twip gap.
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const next = take(round(x + dx / 20), round(y + dy / 20));
        if (next) return next;
      }
    }
    for (const seg of segments) {
      if (seg.used) continue;
      svg += "M" + seg[0];
      let part = seg;
      while (part && !part.used) {
        part.used = true;
        for (const [a, b] of part) {
          l = Math.min(l, a);
          r = Math.max(r, a);
          top = Math.min(top, b);
          bottom = Math.max(bottom, b);
        }
        svg +=
          part.length === 3 ? "Q" + part[1] + " " + part[2] : "L" + part[1];
        const end = part.at(-1);
        if (key > 0 && end[0] === seg[0][0] && end[1] === seg[0][1]) break;
        part = continuation(end);
      }
    }
    const op = [
      "vector",
      l,
      top,
      Math.max(0.1, r - l),
      Math.max(0.1, bottom - top),
      key < 0 ? lines[-key][0] : fills[key],
      svg,
    ];
    if (key < 0)
      op.push(null, {
        weight: lines[-key][1],
        cap: "round",
        join: "round",
        miter: 3,
        dash: [],
      });
    if (gradients.has(key)) op.push(gradients.get(key));
    if (tiles.has(key)) op.tile = tiles.get(key);
    art.push(op);
  }
  // Inline artwork precedes the frame duration. Skip the cubic table
  // after the edge terminator when present.
  const end = i + 5 + v.getUint32(i + 1, true) * 32;
  return { art, end };
}

export { matrix, geometry };
