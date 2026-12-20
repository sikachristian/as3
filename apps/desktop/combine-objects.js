import { contour, pose, placementMatrix } from "./player.js";

export function createCombineTools(
  session,
  {
    note,
    symbol,
    checkpoint,
    usesBone,
    button,
    paintShape,
    primitiveSvg,
    updateArt,
    folderTree,
    saveTree,
    detachSoundLayer,
  },
) {
  // Combine Objects works in timeline coordinates. Cut each edge at every
  // crossing (including overlapping collinear edges), then keep just those
  // fragments whose two sides belong to different result regions.
  function splitBoundaries(contours) {
    const edges = [];
    for (const loop of contours) {
      let a = loop.at(-1);
      for (const b of loop) {
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          square = dx * dx + dy * dy;
        if (square > 1e-12) edges.push({ a, dx, dy, square, cuts: [0, 1] });
        a = b;
      }
    }
    if (edges.length > 3000)
      throw Error("Simplify the artwork to 3,000 edges before combining.");
    const fragments = new Map();
    const snap = (x) => Math.round(x * 1e6) / 1e6;
    for (const { a, dx, dy, square, cuts } of edges) {
      for (const { a: b, dx: u, dy: v } of edges) {
        const x = b[0] - a[0],
          y = b[1] - a[1],
          determinant = dx * v - dy * u;
        if (Math.abs(determinant) > 1e-10) {
          const t = (x * v - y * u) / determinant,
            s = (x * dy - y * dx) / determinant;
          if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
        } else if (Math.abs(x * dy - y * dx) < 1e-9) {
          const t = (x * dx + y * dy) / square;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
      cuts.sort((a, b) => a - b);
      let start;
      for (const t of cuts) {
        const end = [snap(a[0] + dx * t), snap(a[1] + dy * t)];
        if (start && String(start) !== String(end)) {
          const id = [String(start), String(end)].sort().join(";");
          fragments.set(id, [start, end]);
          if (fragments.size > 16000)
            throw Error("Too many crossings. Simplify the outlines first.");
        }
        start = end;
      }
    }
    return fragments.values();
  }
  function filledAt(polys, x, y) {
    let winding = 0;
    for (const loop of polys) {
      let [a, b] = loop.at(-1);
      for (const [c, d] of loop) {
        if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b))
          winding += d > b ? 1 : -1;
        a = c;
        b = d;
      }
    }
    return winding !== 0;
  }
  function boundaryLoops(outgoing) {
    const loops = [];
    while (outgoing.size) {
      const first = outgoing.keys().next().value,
        loop = [];
      let at = first;
      do {
        const next = outgoing.get(at);
        if (!next)
          throw Error("These edges are too close to combine reliably.");
        // Follow the leftmost edge to separate rings that touch at a vertex.
        if (next.length > 1 && loop.length) {
          const [x, y] = next[0][0];
          const dx = x - loop.at(-1)[0],
            dy = y - loop.at(-1)[1];
          const turn = ([, [u, v]]) =>
            Math.atan2(
              dx * (v - y) - dy * (u - x),
              dx * (u - x) + dy * (v - y),
            );
          next.sort((a, b) => turn(a) - turn(b));
        }
        const [a, b] = next.pop();
        if (!next.length) outgoing.delete(at);
        loop.push(a);
        at = String(b);
      } while (at !== first);
      loops.push(loop);
    }
    return loops;
  }
  // Keep both winding directions for holes. A Union has one placement but
  // multiple visible paint regions. Crop and Punch keep each lower placement.
  function booleanFaces(layers, op) {
    const top = layers.at(-1),
      outputs = new Map();
    const joined = op === "Union" || op === "Intersect";
    const contours = [];
    for (const layer of layers) {
      const owner = joined ? top : layer;
      if (!outputs.has(owner)) outputs.set(owner, new Map());
      const styles = outputs.get(owner);
      for (const face of layer.faces) {
        const key = JSON.stringify(face.style);
        if (!styles.has(key))
          styles.set(key, { style: face.style, edges: new Map() });
        face.result = styles.get(key);
        contours.push(...face.loops);
      }
    }
    function regions(x, y) {
      const hit = layers.map(
        (layer) => layer.faces.findLast((f) => filledAt(f.loops, x, y))?.result,
      );
      const visible = hit.filter(Boolean);
      if (op === "Union") return visible.slice(-1);
      if (op === "Intersect")
        return visible.length === layers.length ? visible.slice(-1) : [];
      const front = hit.pop();
      return Boolean(front) === (op === "Crop") ? hit.filter(Boolean) : [];
    }
    function record(a, b, left, right) {
      for (const face of left) {
        if (right.includes(face)) continue;
        const id = String(a);
        if (!face.edges.has(id)) face.edges.set(id, []);
        face.edges.get(id).push([a, b]);
      }
    }
    for (const [a, b] of splitBoundaries(contours)) {
      const x = (a[0] + b[0]) / 2,
        y = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        offset = 1e-5 / Math.hypot(dx, dy);
      const left = regions(x - dy * offset, y + dx * offset),
        right = regions(x + dy * offset, y - dx * offset);
      record(a, b, left, right);
      record(b, a, right, left);
    }
    const result = new Map();
    for (const [layer, styles] of outputs) {
      const regions = [];
      for (const { style, edges } of styles.values()) {
        const loops = boundaryLoops(edges);
        if (loops.length) regions.push({ style, loops });
      }
      if (regions.length) result.set(layer.p, regions);
    }
    return result;
  }
  function drawingContours(d) {
    if (d.kind === "circle" || (d.kind === "ellipse" && !d.oval))
      return [contour("ellipse").map(([x, y]) => [x * d.w, y * d.h])];
    if (d.kind === "rect" && !d.corners && !d.radius)
      return pieces({ x: 0, y: 0 }, d);
    const source =
      d.kind === "rect" && !d.corners
        ? primitiveSvg({ ...d, corners: Array(4).fill(d.radius) })
        : d.art[0][6];
    const paths = source.split(/(?=M)/);
    return paths.map((part) => {
      if (!d.oval && !/z\s*$/i.test(part))
        throw Error("Close the vector path before combining.");
      if (/^M[-0-9., L+e]+Z$/i.test(part)) {
        const values = part
          .match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)
          .map(Number);
        return Array.from({ length: values.length / 2 }, (_, i) =>
          values.slice(i * 2, i * 2 + 2),
        );
      }
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", part);
      const length = path.getTotalLength();
      const count = Math.min(512, Math.max(48, Math.ceil(length / 2)));
      return Array.from({ length: count }, (_, i) => {
        const pt = path.getPointAtLength((i * length) / count);
        return [pt.x, pt.y];
      });
    });
  }
  function drawingOperand(p) {
    const d = symbol(p);
    if (
      !["rect", "circle", "ellipse", "paint", "path", "polystar"].includes(
        d.kind,
      ) ||
      d.openPath ||
      d.bitmapFill ||
      d.gradient ||
      d.brushClip ||
      p.erasures ||
      p.hidden ||
      p.locked ||
      p.keys ||
      p.track ||
      p.mask ||
      p.guide ||
      p.ik ||
      p.show ||
      !d.fill ||
      session.items.some((q) => q.mask === p.name || usesBone(q, p.name))
    )
      throw Error(
        "Select unlocked static drawing objects with closed solid fills.",
      );
    const m = placementMatrix(pose(p, session.frame), p);
    const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    const shapes =
      d.kind === "paint"
        ? d.art
        : [["paint", 0, 0, drawingContours(d), 0, d.fill]];
    return {
      p,
      faces: shapes.map((op, i) => {
        const style = d.combined?.[i] ?? {
          fill: op[5],
          stroke: d.outline ?? 0,
          ink: d.lineColor ?? "#000000",
        };
        return {
          style: {
            fill: style.fill,
            stroke: style.stroke * scale,
            ink: style.ink,
          },
          loops: op[3].map((poly) =>
            poly.map(([x, y]) => {
              const pt = m.transformPoint({ x, y });
              return [pt.x, pt.y];
            }),
          ),
        };
      }),
    };
  }
  function combineObjects(op, selection) {
    const layers = session.items.filter((p) => selection.has(p));
    if (layers.length < 2) return note("Select at least two drawing layers.");
    let results;
    try {
      results = booleanFaces(layers.map(drawingOperand), op);
    } catch (error) {
      return note(error.message);
    }
    if (!results.size)
      return note("No filled area remains. The original shapes were kept.");
    checkpoint(op);
    const tree = folderTree();
    const removed = new Set(layers.filter((p) => !results.has(p)));
    for (const p of removed) detachSoundLayer(p);
    for (const [p, faces] of results) {
      for (const key of [
        "scaleX",
        "scaleY",
        "pivotX",
        "pivotY",
        "rotation",
        "shearX",
        "shearY",
        "transformPoint",
        "mergeDrawing",
      ])
        delete p[key];
      paintShape(
        p,
        faces.flatMap((face) => face.loops),
        faces.at(-1).style.fill.slice(0, 7),
      );
      const d = symbol(p);
      d.traced = true;
      d.combined = faces.map(({ style, loops }) => ({
        ...style,
        count: loops.length,
      }));
      updateArt(d);
    }
    function prune(node) {
      node.children = node.children.filter(
        (child) => !removed.has(child.value),
      );
      for (const child of node.children) if (child.children) prune(child);
    }
    prune(tree);
    session.selected = session.items.indexOf([...results.keys()].at(-1));
    saveTree(tree);
  }
  function combineMenu(parent, selection) {
    const group = document.createElement("b");
    group.textContent = "Combine Objects";
    parent.append(group);
    for (const op of ["Union", "Intersect", "Punch", "Crop"])
      button(parent, op, () => {
        parent.close();
        combineObjects(op, selection());
      });
  }
  // A solid fill is a union of convex pieces in document coordinates. For each
  // counter-clockwise edge, save the exterior fragment and clip the remainder.
  // Drawing all pieces with one nonzero fill avoids antialias seams.
  function subtractConvex(piece, cutter) {
    let inside = piece;
    const outside = [];
    let [ax, ay] = cutter.at(-1);
    for (const [bx, by] of cutter) {
      const side = ([x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      const keep = [],
        drop = [];
      let a = inside.at(-1),
        u = side(a);
      for (const b of inside) {
        const v = side(b);
        if (u < 0 !== v < 0) {
          const t = u / (u - v);
          const crossing = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
          keep.push(crossing);
          drop.push(crossing);
        }
        (v < 0 ? drop : keep).push(b);
        a = b;
        u = v;
      }
      if (!hasArea(keep)) return null;
      if (hasArea(drop)) outside.push(drop);
      inside = keep;
      ax = bx;
      ay = by;
    }
    return outside;
  }
  function hasArea(vertices) {
    let twice = 0;
    for (let i = 1; i < vertices.length - 1; i++) {
      const [x, y] = vertices[0],
        [a, b] = vertices[i],
        [c, d] = vertices[i + 1];
      twice += (a - x) * (d - y) - (b - y) * (c - x);
    }
    return twice > 1e-7;
  }
  function pieces({ x, y }, d) {
    if (d.kind === "paint")
      return d.art[0][3].map((poly) => poly.map(([a, b]) => [x + a, y + b]));
    if (d.kind === "circle") {
      // Target 0.1 stage pixel radial error and bound work for oversized shapes.
      const r = d.w / 2,
        n =
          4 * Math.min(128, Math.ceil(Math.PI / (4 * Math.acos(1 - 0.1 / r))));
      return [
        Array.from({ length: n }, (_, i) => {
          const angle = (2 * Math.PI * i) / n;
          return [x + r + r * Math.cos(angle), y + r + r * Math.sin(angle)];
        }),
      ];
    }
    return [
      [
        [x, y],
        [x + d.w, y],
        [x + d.w, y + d.h],
        [x, y + d.h],
      ],
    ];
  }
  return { drawingContours, combineMenu, subtractConvex, pieces };
}
