import { $, note } from "./project-chooser.js";
import { icon } from "./workspace.js";

export function createMergeDrawing(
  session,
  { symbol, updateArt, subtractConvex, pieces },
) {
  const mergeDrawing = $("mergeDrawing");
  mergeDrawing.append(icon("copy"));
  mergeDrawing.onclick = () => {
    const active = mergeDrawing.classList.toggle("active");
    mergeDrawing.setAttribute("aria-pressed", String(active));
    note(
      active
        ? "Merge Drawing · solid rectangles and circles on frame 1"
        : "Object Drawing",
    );
  };

  function paintShape(p, polys, fill) {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const poly of polys)
      for (const [x, y] of poly) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    p.x = left;
    p.y = top;
    const w = right - left,
      h = bottom - top;
    const d = {
      kind: "paint",
      frames: 1,
      w,
      h,
      fill,
      polygons: polys.map((poly) =>
        poly.map(([x, y]) => [(x - left) / w, (y - top) / h]),
      ),
    };
    updateArt(d);
    // Preserve other placements of the original Library definition.
    p.symbol = "paint" + crypto.randomUUID().slice(0, 6);
    session.scene.symbols[p.symbol] = d;
  }
  function mergePaint(p, d) {
    p.mergeDrawing = true;
    const joined = pieces(p, d),
      cutter = joined[0];
    for (let i = session.items.length - 1; i >= 0; i--) {
      const old = session.items[i],
        source = symbol(old);
      // Only raw paint participates. Keep transformed, annotated and linked
      // placements and other object types intact.
      if (
        !old.mergeDrawing ||
        Object.keys(old).some(
          (k) => !["x", "y", "name", "symbol", "mergeDrawing"].includes(k),
        ) ||
        Object.keys(source).some(
          (k) =>
            !["kind", "frames", "w", "h", "fill", "polygons", "art"].includes(
              k,
            ),
        ) ||
        !["paint", "rect", "circle"].includes(source.kind) ||
        session.items.some((layer) => layer.mask === old.name)
      )
        continue;
      const remaining = [];
      let changed = false;
      for (const poly of pieces(old, source)) {
        const clipped = subtractConvex(poly, cutter);
        if (clipped) {
          changed = true;
          remaining.push(...clipped);
        } else remaining.push(poly);
      }
      if (!changed) continue;
      if (source.fill === d.fill) joined.push(...remaining);
      else if (remaining.length) {
        paintShape(old, remaining, source.fill);
        continue;
      }
      session.items.splice(i, 1);
    }
    if (joined.length > 1) paintShape(p, joined, d.fill);
  }
  return { mergeDrawing, paintShape, mergePaint };
}
