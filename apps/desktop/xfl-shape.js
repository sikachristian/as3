// DOMShape coordinates are twips. Keep curves and winding intact until paint.
function requireShape(ok) {
  if (!ok) throw Error("Unsupported or malformed XFL shape");
}
function numeric(node, name, fallback = 0) {
  const n = Number(node?.getAttribute(name) ?? fallback);
  requireShape(Number.isFinite(n));
  return n;
}
function color(node) {
  const rgb = node.getAttribute("color") ?? "#000000";
  const alpha = numeric(node, "alpha", 1);
  requireShape(/^#[a-f\d]{6}$/i.test(rgb) && alpha >= 0 && alpha <= 1);
  return (
    rgb +
    Math.round(alpha * 255)
      .toString(16)
      .padStart(2, "0")
  );
}
function fill(style) {
  const node = style.firstElementChild;
  if (node?.localName === "SolidColor") return [color(node), null];
  requireShape(["LinearGradient", "RadialGradient"].includes(node?.localName));
  const m = node.querySelector("matrix > Matrix");
  const matrix = ["a", "b", "c", "d", "tx", "ty"].map((name, i) =>
    numeric(m, name, i === 0 || i === 3 ? 1 : 0),
  );
  const [a, b, c, d] = matrix;
  requireShape(a * d !== b * c);
  const stops = Array.from(node.querySelectorAll("GradientEntry"), (entry) => {
    const at = numeric(entry, "ratio");
    requireShape(at >= 0 && at <= 1);
    return [at, color(entry)];
  });
  requireShape(stops.length >= 2);
  return [
    stops[0][1],
    {
      matrix,
      stops,
      radial: node.localName === "RadialGradient",
      focal: numeric(node, "focalPointRatio"),
    },
  ];
}
function readEdges(edge) {
  const raw = edge.getAttribute("edges") ?? "";
  const tokens = raw.match(/[!|\[]|[-+]?(?:\d+(?:\.\d*)?|\.\d+)/g);
  requireShape(tokens && tokens.join("") === raw.replace(/\s/g, ""));
  let i = 0,
    start;
  const point = () => {
    const x = Number(tokens[i++]) / 20,
      y = Number(tokens[i++]) / 20;
    requireShape(Number.isFinite(x) && Number.isFinite(y));
    return [x, y];
  };
  const lines = [];
  while (i < tokens.length) {
    const op = tokens[i++];
    if (op === "!") start = point();
    else {
      requireShape(start && (op === "|" || op === "["));
      const control = op === "[" ? point() : null;
      const end = point();
      lines.push({ start, end, control });
      start = end;
    }
  }
  requireShape(lines.length);
  return lines;
}
function strokeStyle(style) {
  const node = style.firstElementChild;
  requireShape(["SolidStroke", "DashedStroke"].includes(node?.localName));
  requireShape((node.getAttribute("scaleMode") ?? "normal") === "normal");
  const weight = numeric(node, "weight", 1);
  const cap = node.getAttribute("caps") ?? "round",
    join = node.getAttribute("joints") ?? "round";
  const miter = numeric(node, "miterLimit", 3);
  requireShape(
    weight > 0 &&
      miter >= 1 &&
      ["round", "none", "square"].includes(cap) &&
      ["miter", "round", "bevel"].includes(join),
  );
  const dash =
    node.localName === "DashedStroke"
      ? [numeric(node, "dash1", 6), numeric(node, "dash2", 6)]
      : [];
  requireShape(dash.every((v) => v > 0));
  const ink = node.querySelector("fill > SolidColor");
  requireShape(ink);
  return {
    fill: [color(ink), null],
    lines: [],
    stroke: { weight, cap: cap === "none" ? "butt" : cap, join, miter, dash },
  };
}
// Stroke records need their original move commands, including open ends.
// A fresh point object marks each move even if it repeats the previous end.
function strokePath(lines) {
  let path = "",
    origin,
    previous;
  for (const { start, end, control } of lines) {
    if (start !== previous) {
      origin = start.join();
      path += "M" + origin;
    }
    path += (control ? "Q" + control.join() + " " : "L") + end.join();
    previous = end;
    if (end.join() === origin) path += "Z";
  }
  return path;
}
function vector(lines, [solid, gradient], stroke) {
  const from = new Map();
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  function include([x, y]) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  for (const line of lines) {
    const { start, end, control } = line;
    const key = start.join();
    if (!from.has(key)) from.set(key, []);
    from.get(key).push(line);
    include(start);
    include(end);
    if (control)
      for (const axis of [0, 1]) {
        const t =
          (start[axis] - control[axis]) /
          (start[axis] - 2 * control[axis] + end[axis]);
        if (t > 0 && t < 1)
          include(
            start.map(
              (x, i) =>
                x * (1 - t) ** 2 +
                2 * control[i] * (1 - t) * t +
                end[i] * t * t,
            ),
          );
      }
  }
  if (stroke) {
    // Conservative local bounds include square caps and miter protrusions.
    const pad =
      (stroke.weight / 2) *
      Math.max(
        stroke.cap === "square" ? Math.SQRT2 : 1,
        stroke.join === "miter" ? stroke.miter : 1,
      );
    return [
      "vector",
      left - pad,
      top - pad,
      right - left + 2 * pad,
      bottom - top + 2 * pad,
      solid,
      strokePath(lines),
      null,
      stroke,
    ];
  }
  // Fill edges may be shared or reversed. Join fragments by endpoint
  // while retaining the winding of all holes.
  let path = "";
  for (const [first, bucket] of from)
    while (bucket.length) {
      let cursor = first;
      path += "M" + cursor;
      do {
        const line = from.get(cursor)?.pop();
        requireShape(line);
        cursor = line.end.join();
        path += (line.control ? "Q" + line.control.join() + " " : "L") + cursor;
      } while (cursor !== first);
      path += "Z";
    }
  return [
    "vector",
    left,
    top,
    right - left,
    bottom - top,
    solid,
    path,
    gradient,
  ];
}
export function readShape(element) {
  const styles = new Map();
  for (const style of element.querySelectorAll("fills > FillStyle")) {
    const index = numeric(style, "index");
    requireShape(index > 0 && !styles.has(index));
    styles.set(index, { fill: fill(style), lines: [] });
  }
  const strokes = new Map();
  for (const style of element.querySelectorAll("strokes > StrokeStyle")) {
    const index = numeric(style, "index");
    requireShape(index > 0 && !strokes.has(index));
    strokes.set(index, strokeStyle(style));
  }
  for (const edge of element.querySelectorAll("edges > Edge")) {
    const lines = readEdges(edge);
    const index = numeric(edge, "strokeStyle");
    if (index) {
      const owner = strokes.get(index);
      requireShape(owner);
      for (const line of lines) owner.lines.push(line);
    }
    for (const side of [0, 1]) {
      const index = numeric(edge, "fillStyle" + side);
      if (!index) continue;
      const owner = styles.get(index);
      requireShape(owner);
      for (const { start, end, control } of lines)
        owner.lines.push(
          side ? { start, end, control } : { start: end, end: start, control },
        );
    }
  }
  const art = [];
  for (const style of [...styles.values(), ...strokes.values()])
    if (style.lines.length)
      art.push(vector(style.lines, style.fill, style.stroke));
  requireShape(art.length);
  return art;
}
