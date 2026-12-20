import { pose, placementMatrix } from "./player.js";

export function createMotionGuides(session, { symbol, motionTable }) {
  // Follow the same midpoint quadratic segments as the pencil artwork.
  function guideTable(guide, def, at = 1) {
    const m = placementMatrix(pose(guide, at), guide);
    const points = def.points.map(([x, y]) =>
      m.transformPoint({ x: x * def.w, y: y * def.h }),
    );
    if (def.pencilMode && !def.quadratic) return pathDistances(points);
    const path = [];
    let start = points[0];
    path.push(start);
    for (let i = 1; i < points.length - 1; i++) {
      const c = points[i],
        b = points[i + 1];
      const end = def.quadratic
        ? b
        : { x: (c.x + b.x) / 2, y: (c.y + b.y) / 2 };
      for (let j = 1; j <= 16; j++) {
        const t = j / 16,
          s = 1 - t;
        path.push({
          x: s * s * start.x + 2 * s * t * c.x + t * t * end.x,
          y: s * s * start.y + 2 * s * t * c.y + t * t * end.y,
        });
      }
      start = end;
    }
    path.push(points.at(-1));
    return pathDistances(path);
  }
  function pathDistances(points) {
    const path = [];
    function append({ x, y }) {
      if (!path.length) {
        path.push([x, y, 0]);
        return;
      }
      const [px, py, d] = path.at(-1),
        length = Math.hypot(x - px, y - py);
      if (length) path.push([x, y, d + length]);
    }
    points.forEach(append);
    return path;
  }
  // Bake only position between fixed keys, leaving other channels on their
  // original clock. Rebuild after edits without resampling a previous bake.
  function refreshRoving(p) {
    delete p.rovingSpans;
    if (!p.keys || p.motionPath || p.motionGuide) return;
    const times = Object.keys(p.keys).map(Number);
    let start = 0;
    const spans = [];
    for (let i = 1; i < times.length; i++) {
      const key = p.keys[times[i]];
      if (
        key.rove &&
        i < times.length - 1 &&
        key.tween &&
        p.keys[times[i - 1]].tween
      )
        continue;
      if (i > start + 1) {
        const path = motionTable(p, times.slice(start, i + 1));
        if (path.length > 1)
          spans.push({ first: times[start], last: times[i], path });
      }
      start = i;
    }
    if (spans.length) p.rovingSpans = spans;
  }
  function updateGuides() {
    const tables = new Map();
    for (const p of session.items) {
      refreshRoving(p);
      delete p.guideWidths;
      delete p.guideColors;
      if (!p.motionGuide) continue;
      const source = session.items.find(
        (layer) =>
          layer.name === p.motionGuide && layer.guide && symbol(layer).points,
      );
      if (!source) {
        delete p.motionGuide;
        delete p.motionPath;
        continue;
      }
      if (!tables.has(source))
        tables.set(source, guideTable(source, symbol(source)));
      const d = symbol(source);
      if (p.followWidth && d.profile === "custom")
        p.guideWidths = d.widthPoints;
      if (p.followColor && d.fill) {
        const stops = d.gradientStops ?? [
          { offset: 0, color: d.fill },
          { offset: 1, color: d.gradient ? (d.endColor ?? "#ffffff") : d.fill },
        ];
        p.guideColors = stops.map(({ offset, color, alpha = 1 }) => {
          const rgb = parseInt(color.slice(1), 16);
          return [offset, rgb >> 16, (rgb >> 8) & 255, rgb & 255, alpha];
        });
      }
      const path = tables.get(source);
      if (path.length > 1) p.motionPath = path;
      else delete p.motionPath;
    }
  }
  return { guideTable, pathDistances, updateGuides };
}
