function measure(d) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const op of d.art) {
    left = Math.min(left, op[1]);
    right = Math.max(right, op[1] + op[3]);
    top = Math.min(top, op[2]);
    bottom = Math.max(bottom, op[2] + op[4]);
  }
  if (!Number.isFinite(left)) return;
  Object.assign(d, {
    left,
    top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  });
}
function bounds(d, symbols) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const p of d.children) {
    const c = symbols[p.symbol],
      angle = ((p.rotation ?? 0) * Math.PI) / 180;
    for (const x of [c.left, c.left + c.w])
      for (const y of [c.top, c.top + c.h]) {
        const localX = x + (p.shearX ?? 0) * y;
        const u =
            p.x +
            localX * (p.scaleX ?? 1) * Math.cos(angle) -
            y * (p.scaleY ?? 1) * Math.sin(angle),
          v =
            p.y +
            localX * (p.scaleX ?? 1) * Math.sin(angle) +
            y * (p.scaleY ?? 1) * Math.cos(angle);
        l = Math.min(l, u);
        r = Math.max(r, u);
        t = Math.min(t, v);
        b = Math.max(b, v);
      }
  }
  if (!Number.isFinite(l)) return;
  Object.assign(d, {
    left: l,
    top: t,
    w: Math.max(1, r - l),
    h: Math.max(1, b - t),
  });
}

export function buildSymbols({
  index,
  symbols,
  images,
  references,
  width,
  height,
  limits,
}) {
  let serial = 0,
    points = 0,
    omitted = 0;
  const libraryIds = new Set(index.keys()),
    missing = new Map();
  const visiting = new Set(),
    unresolved = [],
    emptySymbols = [];
  function build(id, depth = 0) {
    if (visiting.has(id) || depth > 16 || !index.has(id)) return null;
    if (symbols[id]) return symbols[id];
    visiting.add(id);
    const { title, layers } = index.get(id);
    const d = { title, frames: 1, art: [], children: [], labels: {} };
    let complexity = 1;
    const timeline =
      layers.length <= 128 &&
      (layers.some((l) => l.row.length > 1) ||
        (id !== "scene" && layers.some((l) => l.hidden || l.mask)));
    let activeMask, maskParent;
    for (const { row, label, hidden, locked, mask, parent } of layers) {
      const base = d.children.length;
      const simple = label && !/^(Layer|Camada)\s*\d*$/i.test(label);
      for (const [
        ri,
        { frame, duration, items, tween, frameLabel },
      ] of row.entries()) {
        if (frame > 2000) continue;
        if (frameLabel && !(frameLabel in d.labels))
          d.labels[frameLabel] = frame;
        const last = Math.min(2000, frame + duration - 1);
        d.frames = Math.max(d.frames, last);
        for (const {
          ref,
          art,
          media,
          field,
          label: instance,
          first,
          mode,
          ...t
        } of items) {
          let symbol;
          if (media) {
            symbol = "bitmap" + references.get(media);
          } else if (ref) {
            symbol = "clip" + ref;
            if (!libraryIds.has(symbol)) {
              // Keep timing and transforms editable without inventing artwork.
              missing.set(ref, (missing.get(ref) ?? 0) + 1);
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              symbols[symbol] ??= {
                title: "Missing symbol " + ref,
                missingReference: ref,
                left: 0,
                top: 0,
                w: 1,
                h: 1,
                frames: 1,
                art: [],
                children: [],
              };
            } else if (!build(symbol, depth + 1)) {
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              omitted++;
              continue;
            }
          } else if (field) {
            symbol = "text" + ++serial;
            symbols[symbol] = {
              ...field,
              title: instance || (simple ? label : title) + " Text " + frame,
            };
          } else {
            const cost = art.reduce((n, a) => n + a[6].length + 54, 0);
            if (
              points + cost > (limits.vectorBytes ?? 64 * 1024 * 1024) ||
              cost > 16 * 1024 * 1024
            ) {
              omitted++;
              continue;
            }
            points += cost;
            symbol = "drawing" + ++serial;
            const shape = (symbols[symbol] = {
              title: (simple ? label : title) + " Artwork " + frame,
              frames: 1,
              inlineArt: true,
              art,
            });
            measure(shape);
            if (art.some((op) => op.tile)) {
              // Apply a tile only to its own contour. Other colors and
              // outlines in the same Flash shape keep their drawing order.
              shape.children = [];
              shape.art = [];
              for (const op of art) {
                const tile = op.tile;
                delete op.tile;
                const part = "drawing" + ++serial;
                const def = (symbols[part] = {
                  title: shape.title + " Part",
                  inlineArt: true,
                  frames: 1,
                  art: [op],
                });
                measure(def);
                if (tile) {
                  const image = images.get(references.get(tile.media));
                  if (image && tile.scaleY > 0) {
                    def.bitmapFill = {
                      source: "bitmap" + references.get(tile.media),
                      x: tile.x,
                      y: tile.y,
                      w: (image.w * tile.scaleX) / 20,
                      h: (image.h * tile.scaleY) / 20,
                      rotation: tile.rotation,
                      skew: tile.skew,
                      locked: false,
                    };
                  } else {
                    omitted++;
                    def.art = [];
                  }
                }
                shape.children.push({
                  name: "instance" + serial,
                  symbol: part,
                  x: 0,
                  y: 0,
                });
              }
            }
          }
          const child = symbols[symbol];
          const size = child.complexity || 1;
          if (
            complexity + size > (limits.placements ?? 250000) ||
            d.children.length >= 4096
          ) {
            omitted++;
            continue;
          }
          complexity += size;
          const placement = {
            name: instance || "instance" + ++serial,
            symbol,
            ...t,
            show: [frame, last],
          };
          if (ref && child.frames > 1) {
            placement.sync = ["loop", "once", "single"][mode] || "loop";
            placement.start = Math.min(first + 1, child.frames);
          }
          const next = row[ri + 1]?.items[0];
          if (
            tween &&
            duration > 1 &&
            items.length === 1 &&
            ref &&
            next?.ref === ref &&
            frame + duration <= 2000
          ) {
            const transform = ({ x, y, scaleX, scaleY, alpha, rotation }) => ({
              x,
              y,
              scaleX,
              scaleY,
              alpha,
              rotation,
            });
            const end = transform(next);
            end.rotation -= 360 * Math.round((end.rotation - t.rotation) / 360);
            const start = transform(t);
            for (const key in end)
              end[key] -= (end[key] - start[key]) / duration;
            placement.keys = {
              [frame]: { ...start, visible: true, tween: true },
              [last]: { ...end, visible: true },
              [last + 1]: { visible: false },
            };
          }
          if (simple) placement.layerName = label;
          if (!timeline) {
            if (hidden && !mask) placement.hidden = true;
            if (locked) placement.locked = true;
          }
          d.children.push(placement);
        }
      }
      // Keep long exposure sheets in linked layer timelines, avoiding a full
      // grid of a separate row for every placement in the document timeline.
      if (timeline || (d.children.length - base) * d.frames > 1400) {
        const children = d.children.splice(base);
        const symbol = "layer" + ++serial;
        const layer = (symbols[symbol] = {
          title: label || title + " Layer",
          children,
          frames: d.frames,
          art: [],
          left: 0,
          top: 0,
          w: width,
          h: height,
        });
        if (children.length) bounds(layer, symbols);
        const track = {
          symbol,
          name: "instance" + serial,
          x: 0,
          y: 0,
          sync: "once",
          start: 1,
        };
        if (timeline) {
          track.layerName = label || layer.title;
          track.keys = {};
          for (const { frame, items } of row)
            if (frame <= d.frames)
              track.keys[frame] = {
                x: 0,
                y: 0,
                scaleX: 1,
                scaleY: 1,
                alpha: 1,
                rotation: 0,
                visible: items.length > 0,
              };
          if (locked) track.locked = true;
          if (hidden && !mask) track.hidden = true;
          if (mask) {
            // First masked layer is serialized just before its parent.
            activeMask = track.name;
            maskParent = undefined;
            if (d.children.length) d.children.at(-1).mask = activeMask;
          } else if (
            activeMask &&
            parent &&
            (!maskParent || parent === maskParent)
          ) {
            maskParent = parent;
            track.mask = activeMask;
          } else activeMask = undefined;
        }
        d.children.push(track);
      }
    }
    visiting.delete(id);
    if (
      !d.children.length &&
      id !== "scene" &&
      layers.length &&
      layers.every((layer) => layer.row.every((key) => !key.items.length)) &&
      index.get(id).blank
    ) {
      // Blank symbols can have a real duration and be targeted by scripts.
      emptySymbols.push(id);
      Object.assign(d, { left: 0, top: 0, w: 1, h: 1 });
      return (symbols[id] = d);
    }
    if (!d.children.length) {
      index.delete(id);
      return null;
    }
    d.complexity = complexity;
    bounds(d, symbols);
    return (symbols[id] = d);
  }
  const root = build("scene");
  for (const id of index.keys()) if (id !== "scene") build(id);
  return { root, libraryIds, missing, unresolved, emptySymbols, omitted };
}

export { measure, bounds };
