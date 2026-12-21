import { primitivePath } from "./primitives.js";

const round = (n) => Math.round(n * 100) / 100;
function twips(token) {
  if (token[0] !== "#") return Number(token) / 20;
  const [whole, fraction = ""] = token.slice(1).split(".");
  // CS5 uses signed 24.8 hexadecimal coordinates.
  return (
    (((parseInt(whole, 16) << 8) >> 8) +
      parseInt(fraction.padEnd(2, "0"), 16) / 256) /
    20
  );
}
function paths(source, limit, check) {
  const result = [];
  let points;
  for (const [, op, args] of source
    .replace(/S\d+/g, "")
    .matchAll(/([!|\[])([^!|\[]+)/g)) {
    const v = args.trim().split(/\s+/).map(twips);
    check(
      v.length === (op === "[" ? 4 : 2) &&
        v.every(Number.isFinite) &&
        --limit.segments >= 0,
    );
    if (op === "!") {
      if (!points || points.at(-1)[0] !== v[0] || points.at(-1)[1] !== v[1]) {
        points = [v];
        result.push(points);
      }
    } else if (op === "|") {
      check(points);
      points.push(v);
    } else {
      check(points);
      const [x, y] = points.at(-1),
        [cx, cy, u, w] = v;
      const count = Math.min(
        12,
        Math.max(
          1,
          Math.ceil(Math.sqrt(Math.hypot(x + u - 2 * cx, y + w - 2 * cy))),
        ),
      );
      for (let j = 1; j < count; j++) {
        const t = j / count,
          s = 1 - t;
        points.push([
          s * s * x + 2 * s * t * cx + t * t * u,
          s * s * y + 2 * s * t * cy + t * t * w,
        ]);
      }
      points.push([u, w]);
    }
  }
  return result;
}
// Adobe stores oriented boundaries in pieces, often one segment per Edge.
// Follow endpoints so holes retain their opposite winding.
function join(paths) {
  const starts = new Map(),
    result = [];
  for (const line of paths) {
    const key = line[0].join();
    if (!starts.has(key)) starts.set(key, []);
    starts.get(key).push(line);
  }
  for (const group of starts.values())
    while (group.length) {
      const poly = group.pop().slice(),
        start = poly[0].join();
      while (poly.at(-1).join() !== start) {
        const next = starts.get(poly.at(-1).join())?.pop();
        if (!next) break;
        for (let i = 1; i < next.length; i++) poly.push(next[i]);
      }
      if (poly.length > 2)
        result.push(poly.map(([x, y]) => [round(x), round(y)]));
    }
  return result;
}
function box() {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  return {
    add(x, y) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    },
    finish() {
      return left === Infinity
        ? { w: 1, h: 1 }
        : {
            left,
            top,
            w: Math.max(1, right - left),
            h: Math.max(1, bottom - top),
          };
    },
  };
}
function rebase(p, v) {
  const angle = (p.rotation * Math.PI) / 180,
    dx = (v.left + (p.shearX ?? 0) * v.top) * p.scaleX,
    dy = v.top * p.scaleY;
  p.x += dx * Math.cos(angle) - dy * Math.sin(angle);
  p.y += dx * Math.sin(angle) + dy * Math.cos(angle);
}

export function createShapeReader(num, check) {
  // Detailed multi-frame exports can exceed a million edge commands.
  // Count commands across the entire document, including symbol timelines.
  const limit = { segments: 1048576 };
  function color(node) {
    const c = node?.getAttribute("color") ?? "#000000",
      a = node ? num(node, "alpha", 1) : 1;
    check(/^#[a-f\d]{6}$/i.test(c) && a >= 0 && a <= 1);
    return a === 1
      ? c
      : c +
          Math.round(255 * a)
            .toString(16)
            .padStart(2, "0");
  }
  const origins = new WeakMap();
  function shape(el, title) {
    const bounds = box(),
      art = [],
      def = { title, frames: 1, art };
    const fills = new Map(),
      strokes = new Map();
    const fill = el.querySelector(":scope > fill");
    const stroke = el.querySelector(":scope > stroke");
    const primitive = el.localName === "DOMOvalObject" ||
      (el.localName === "DOMRectangleObject" && (fill || stroke));
    if (primitive) {
      const w = num(el, "objectWidth"), h = num(el, "objectHeight");
      check(w > 0 && h > 0);
      origins.set(el, { left: num(el, "x"), top: num(el, "y") });
      Object.assign(def, { w, h, fill: "#000000", fillOpacity: 0 });
      if (el.localName === "DOMOvalObject") {
        def.kind = "ellipse";
        def.oval = {
          start: num(el, "startAngle"),
          end: num(el, "endAngle", 360),
          inner: Math.min(99, Math.max(0, num(el, "innerRadius"))),
        };
        def.openPath = el.getAttribute("closePath") === "false";
      } else {
        def.kind = "rect";
        def.corners = ["topLeft", "topRight", "bottomRight", "bottomLeft"].map(
          corner => num(el, corner + "Radius", num(el, "topLeftRadius")),
        );
        def.independent = new Set(def.corners).size > 1;
      }
      if (fill) fills.set("1", { item: fill, lines: [] });
      if (stroke) strokes.set("1", { item: stroke, lines: [] });
    }
    for (const item of el.querySelectorAll("FillStyle"))
      fills.set(item.getAttribute("index"), { item, lines: [] });
    for (const item of el.querySelectorAll("StrokeStyle"))
      strokes.set(item.getAttribute("index"), { item, lines: [] });
    for (const edge of el.querySelectorAll("Edge")) {
      const segments = paths(edge.getAttribute("edges") ?? "", limit, check);
      for (const line of segments) {
        if (line.length < 2) continue;
        fills.get(edge.getAttribute("fillStyle1"))?.lines.push(line);
        fills
          .get(edge.getAttribute("fillStyle0"))
          ?.lines.push([...line].reverse());
        strokes.get(edge.getAttribute("strokeStyle"))?.lines.push(line);
        for (const [x, y] of line) bounds.add(x, y);
      }
    }
    for (const { item, lines } of fills.values()) {
      const stops = item.querySelectorAll("GradientEntry"),
        ink = color(stops[0] ?? item.querySelector("SolidColor"));
      if (stops.length && fills.size === 1) {
        const m = item.querySelector("Matrix") ?? item;
        def.gradient = item.querySelector("RadialGradient")
          ? "radial"
          : "linear";
        def.angle = (Math.atan2(num(m, "b"), num(m, "a", 1)) * 180) / Math.PI;
        def.gradientStops = [...stops].map((node,i) => ({
          offset: Math.min(1, Math.max(0, num(node, "ratio", i / Math.max(1, stops.length-1)))),
          color: color(node).slice(0,7),
          alpha: num(node, "alpha", 1),
        })).sort((a,b) => a.offset - b.offset);
        def.fill = def.gradientStops[0].color;
        def.endColor = def.gradientStops.at(-1).color;
      }
      if (primitive) {
        def.fill = ink.slice(0, 7);
        def.fillOpacity = stops.length ? 1 : num(item.querySelector("SolidColor") ?? item, "alpha", 1);
      } else if (el.localName === "DOMRectangleObject") {
        const x = num(el, "x"),
          y = num(el, "y"),
          w = num(el, "objectWidth"),
          h = num(el, "objectHeight");
        bounds.add(x, y);
        bounds.add(x + w, y + h);
        art.push(["rect", x, y, w, h, ink, num(el, "topLeftRadius")]);
      } else {
        const polys = join(lines);
        if (polys.length) art.push(["paint", 0, 0, polys, 0, ink]);
      }
    }
    for (const { item, lines } of strokes.values()) {
      const width = num(item.querySelector("SolidStroke") ?? item, "weight", 1),
        ink = color(item.querySelector("SolidColor"));
      if (primitive) {
        def.outline = width;
        def.lineColor = ink.slice(0, 7);
        def.lineOpacity = num(item.querySelector("SolidColor") ?? item, "alpha", 1);
      }
      for (const line of lines) art.push(["stroke", 0, 0, line, width, ink]);
    }
    if (primitive) {
      art.push(["vector", 0, 0, def.w, def.h, def.fill, primitivePath(def)]);
      return def;
    }
    return Object.assign(def, bounds.finish());
  }
  return { shape, origins };
}

export { box, round, rebase };
