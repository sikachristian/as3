import { box, round, rebase } from "./xfl-shapes.js";

// A shape span joins independent drawings, not Library instances. Retain the
// source polygon's vertices when possible by splitting its longest edges.
function silhouette(d) {
  if (d.art.length !== 1 || d.gradient) return;
  const [kind, , , paths, , fill] = d.art[0];
  if (kind !== "paint" || paths.length !== 1 || fill.length !== 7) return;
  const polygon = paths[0];
  if (polygon[0].join() !== polygon.at(-1).join() || polygon.length > 97) return;
  const points = polygon.slice(0, -1).map(([x, y]) => [x - d.left, y - d.top]);
  const lengths = points.map(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return Math.hypot(x-u, y-v);
  });
  // Reserve a sample for every corner. Apportion the remaining samples by
  // edge length so two adjacent edges share exactly one corner sample.
  const perimeter = lengths.reduce((sum, n) => sum + n, 0);
  if (!perimeter) return;
  let distance = 0, used = 0;
  const sampled = [];
  for (const [i, [x, y]] of points.entries()) {
    const [u, v] = points[(i + 1) % points.length];
    distance += lengths[i];
    const extras = Math.round(distance / perimeter * (96 - points.length));
    const count = 1 + extras - used;
    used = extras;
    for (let j = 0; j < count; j++)
      sampled.push([x + (u-x)*j/count, y + (v-y)*j/count]);
  }
  return { kind: "custom", fill, points: sampled };
}

export function shapeSpans(frames, children, symbols, num, warnings) {
  const byStart = new Map(children.map(p => [p.show[0], p]));
  const removed = new Set();
  for (const [i, frame] of frames.entries()) {
    if (frame.getAttribute("tweenType") !== "shape") continue;
    const start = num(frame, "index") + 1, end = start + num(frame, "duration", 1);
    const p = byStart.get(start), q = byStart.get(end);
    const single = f => f?.querySelector("elements")?.children.length === 1 &&
      f.querySelector("elements").firstElementChild.localName === "DOMShape";
    if (!single(frame) || !single(frames[i+1]) || !q || q.keys) {
      warnings.add("Shape tweens kept as keyframes");
      continue;
    }
    const d = symbols[p.symbol], target = symbols[q.symbol];
    const first = p.keys?.[start].shape ?? silhouette(d);
    const last = silhouette(target);
    if (!first || !last) {
      warnings.add("Shape tweens kept as keyframes");
      continue;
    }
    function key(source, shape, x, y) {
      shape.points = shape.points.map(([u,v]) => [u / d.w, v / d.h]);
      return { x, y, scaleX: source.scaleX, scaleY: source.scaleY,
        alpha: source.alpha, rotation: source.rotation, shearX: source.shearX ?? 0, visible: true, shape };
    }
    if (!p.keys) {
      rebase(p, d);
      p.keys = { [start]: key(p, first, p.x, p.y) };
      d.kind = "paint";
      d.fill = first.fill;
      d.polygons = [first.points];
      d.art[0][3] = [first.points.map(([x,y]) => [x*d.w, y*d.h])];
      delete d.left;
      delete d.top;
    }
    const from = p.keys[start];
    from.tween = true;
    const ease = Math.max(-1, Math.min(1, num(frame, "acceleration") / 100));
    if (ease) from.ease = [1/3, (1+ease)/3, 2/3, (2+ease)/3];
    if (frame.getAttribute("shapeTweenBlend") === "angular") from.shapeBlend = "angular";
    rebase(q, target);
    p.keys[end] = key(q, last, q.x, q.y);
    p.show[1] = q.show[1];
    p.keys[p.show[1] + 1] = { visible: false };
    byStart.set(end, p);
    removed.add(q);
    delete symbols[q.symbol];
  }
  return children.filter(p => !removed.has(p));
}
// XFL stores parentLayerIndex in front-to-back order. A Studio mask
// references a single placement, so retain the whole mask layer as a
// synchronized Graphic. An empty exposure then clips everything without
// cutting or restarting any of the masked artwork's independent exposures.
export function linkMasks(records, def, symbols, used, allocate, warnings) {
  let preceding;
  for (const [index, record] of records.entries()) {
    const { layer } = record;
    const type = layer.getAttribute("layerType");
    if (type === "mask") {
      preceding = record;
      let name = "maskLayer" + (index + 1);
      while (used.has(name)) name += "_";
      used.add(name);
      record.name = name;
      continue;
    }
    const parent = layer.hasAttribute("parentLayerIndex")
      ? records[Number(layer.getAttribute("parentLayerIndex"))]
      : type === "masked"
        ? preceding
        : undefined;
    const mask = parent?.name ? parent : parent?.mask;
    if (mask) {
      record.mask = mask;
      for (const p of record.children) {
        p.mask = mask.name;
        mask.active = true;
      }
    } else if (type === "masked")
      warnings.add("Masked layer without a mask parent");
  }
  for (const { layer, children, name, active } of records.reverse()) {
    if (!name) {
      def.children.push(...children);
      continue;
    }
    const title = layer.getAttribute("name") || "Mask";
    const symbol = allocate();
    // Layer visibility and locking belong on the outer placement. Unlocking
    // it should allow the user to edit the original contours in place.
    for (const child of children) {
      delete child.hidden;
      delete child.locked;
    }
    symbols[symbol] = { title, frames: def.frames, children, art: [] };
    const p = {
      name,
      symbol,
      sync: "once",
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      alpha: 1,
    };
    if (!active) p.guide = true;
    if (!active || layer.getAttribute("visible") === "false") p.hidden = true;
    if (layer.getAttribute("locked") === "true") p.locked = true;
    def.children.push(p);
  }
}
export function finalizeSymbols(symbols, root, warnings, check) {
  // A single-color vector can be fully edited as Studio paint. Rebase
  // to its top left while preserving the original stage position.
  for (const parent of Object.values(symbols))
    for (const p of parent.children ?? []) {
      const v = symbols[p.symbol];
      // A symbol can be declared after the instance referencing it.
      // Resolve its first frame only once all durations are known.
      if (p.sync && p.start > v.frames) {
        warnings.add("First frame outside symbol timeline: " + p.name);
        p.start = v.frames;
      }
      if (v.art?.length !== 1 || v.art[0][0] !== "paint" || p.keys) continue;
      const [, , , paths, , fill] = v.art[0];
      rebase(p, v);
      for (const path of paths)
        for (const point of path) {
          point[0] = round(point[0] - v.left);
          point[1] = round(point[1] - v.top);
        }
      v.kind = "paint";
      if (!v.gradient) v.fill = fill;
      v.polygons = paths.map((path) =>
        path.map(([x, y]) => [
          Math.round((100000 * x) / v.w) / 100000,
          Math.round((100000 * y) / v.h) / 100000,
        ]),
      );
      delete v.left;
      delete v.top;
    }
  // Long sequences reuse the same complex graphics in many exposures.
  // Measure each definition once while still bounding the expanded scene.
  const measured = new Map();
  function bounds(id, depth) {
    check(depth < 40);
    if (measured.has(id)) {
      const cached = measured.get(id);
      check(depth + cached.height < 40);
      return cached;
    }
    const def = symbols[id];
    const size = { count: 1, height: 0 };
    if (!def.children) return size;
    const b = box();
    for (const p of def.children) {
      const nested = bounds(p.symbol, depth + 1);
      size.count += nested.count;
      size.height = Math.max(size.height, nested.height + 1);
      check(size.count <= 250000);
      const child = symbols[p.symbol],
        angle = (p.rotation * Math.PI) / 180;
      if (p.show?.[0] === 1 && p.show[1] === def.frames) delete p.show;
      for (const x of [0, child.w])
        for (const y of [0, child.h]) {
          const u = ((child.left ?? 0) + x + (p.shearX ?? 0) * ((child.top ?? 0) + y)) * p.scaleX,
            v = ((child.top ?? 0) + y) * p.scaleY;
          b.add(
            p.x + u * Math.cos(angle) - v * Math.sin(angle),
            p.y + u * Math.sin(angle) + v * Math.cos(angle),
          );
        }
    }
    if (def !== root) Object.assign(def, b.finish());
    measured.set(id, size);
    return size;
  }
  for (const id of Object.keys(symbols)) bounds(id, 0);
}
