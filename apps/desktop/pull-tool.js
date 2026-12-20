import { gradientAxis, pose, placementMatrix } from "./player.js";

export function createPullTool(
  session,
  {
    $,
    clone,
    symbol,
    checkpoint,
    penNode,
    penPath,
    storePen,
    warpReplace,
    contextMatrix,
    polyGeometry,
    refresh,
    point,
    stageIndex,
    selectionOutline,
  },
) {
  // Selection reshapes the boundary of unselected artwork. Test in screen
  // pixels so corner and edge targets stay usable under zoom and rotation.
  function pullNodes(d) {
    if (d.penClosed) return d.anchors;
    const { w, h } = d;
    if (d.kind === "rect" && !d.radius && !d.corners?.some(Boolean))
      return [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ].map(penNode);
    if (d.kind === "polystar") {
      const g = polyGeometry(d, d.phase);
      return g.points.map(([x, y]) =>
        penNode([((x - g.left) * w) / g.width, ((y - g.top) * h) / g.height]),
      );
    }
    if ((d.kind === "ellipse" || d.kind === "circle") && !d.oval) {
      const rx = w / 2,
        ry = h / 2,
        k = (4 * (Math.SQRT2 - 1)) / 3;
      return [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ].map(([x, y]) => ({
        at: [rx * (1 + x), ry * (1 + y)],
        left: [rx * (1 + x + k * y), ry * (1 + y - k * x)],
        right: [rx * (1 + x - k * y), ry * (1 + y + k * x)],
        smooth: true,
      }));
    }
  }
  function mappedNodes(nodes, m) {
    function map([x, y]) {
      const p = m.transformPoint({ x, y });
      return [p.x, p.y];
    }
    return nodes.map((n) => ({
      at: map(n.at),
      left: map(n.left),
      right: map(n.right),
    }));
  }
  function pullGeometry(p) {
    const d = symbol(p);
    if (
      p.locked ||
      p.hidden ||
      p.erasures ||
      p.ik ||
      (d.openPath && !d.penClosed)
    )
      return;
    const nodes =
      p.mergeDrawing && d.kind === "paint" && d.polygons.length === 1
        ? d.art[0][3][0].map(penNode)
        : pullNodes(d);
    if (!nodes) return;
    const v = pose(p, session.frame);
    const m = placementMatrix(v, p);
    if (!v.visible || v.shape || !Number.isFinite(m.inverse().a)) return;
    return { p, nodes, m, world: mappedNodes(nodes, m) };
  }
  function pullSegment(world, i) {
    const a = world[i],
      b = world[(i + 1) % world.length];
    return [a.at, a.right, b.left, b.at];
  }
  const pullKinds = new Set(["rect", "circle", "ellipse", "polystar", "path"]);
  function pullTarget(e) {
    if (e.shiftKey || $("editRange").classList.contains("active")) return;
    // Imported timelines often contain only nested movie clips. Avoid
    // resolving rigs and running pixel hit tests on every hover in them.
    if (
      !session.items.some(
        (p) => p.mergeDrawing || pullKinds.has(symbol(p).kind),
      )
    )
      return;
    const start = point(e, false);
    const i = stageIndex(start.x, start.y);
    if (i < 0 || session.selectedLayers.has(session.items[i])) return;
    const hit = pullGeometry(session.items[i]);
    if (!hit) return;
    const m = contextMatrix();
    const scale =
      $("surface").getBoundingClientRect().width / session.scene.width;
    const distance = ([x, y]) => {
      const dx = x - start.x,
        dy = y - start.y;
      return scale * Math.hypot(m.a * dx + m.c * dy, m.b * dx + m.d * dy);
    };
    const vertex = hit.world.findIndex((n) => distance(n.at) <= 5);
    if (vertex >= 0) return { ...hit, start, index: vertex, vertex: true };
    let best = Infinity,
      index,
      t;
    // Coarse search followed by refinement avoids approximate nearest
    // control points jumping between adjacent segments on a curved outline.
    for (let j = 0; j < hit.world.length; j++) {
      const [a, b, c, d] = pullSegment(hit.world, j);
      for (let k = 1; k < 32; k++) probe(k / 32);
      if (index === j)
        for (let step = 1 / 64; step >= 1 / 65536; step /= 2) {
          const mid = t;
          probe(mid - step);
          probe(mid + step);
        }
      function probe(u) {
        const v = 1 - u;
        const axis = (k) =>
          v * v * v * a[k] +
          3 * v * v * u * b[k] +
          3 * v * u * u * c[k] +
          u * u * u * d[k];
        const error = distance([axis(0), axis(1)]);
        if (error < best) {
          best = error;
          index = j;
          t = u;
        }
      }
    }
    if (best <= 4) return { ...hit, start, index, t };
  }
  function pullPeers(hit) {
    const peers = [hit];
    if (!hit.p.mergeDrawing) return peers;
    const edge = pullSegment(hit.world, hit.index);
    const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5;
    for (const p of session.items) {
      if (!p.mergeDrawing || p === hit.p) continue;
      const peer = pullGeometry(p);
      if (!peer) continue;
      for (let i = 0; i < peer.world.length; i++) {
        const other = pullSegment(peer.world, i);
        if (hit.vertex) {
          if (!same(edge[0], other[0])) continue;
          peers.push({ ...peer, index: i, vertex: true });
        } else {
          const reverse = same(edge[0], other[3]);
          if (reverse) other.reverse();
          if (!edge.every((a, k) => same(a, other[k]))) continue;
          peers.push({
            ...peer,
            index: i,
            reverse,
            t: reverse ? 1 - hit.t : hit.t,
          });
        }
        break;
      }
    }
    return peers;
  }
  function pullPreview(e) {
    const { start, peers } = session.drag.pull;
    const end = point(e, false);
    const dx = end.x - start.x,
      dy = end.y - start.y;
    const moved =
      Math.hypot(e.clientX - session.drag.x, e.clientY - session.drag.y) >= 3;
    session.drag.pull.moved = moved;
    if (!moved) return selectionOutline("");
    const lines = [];
    for (const peer of peers) {
      const { m, nodes, index, vertex, t } = peer;
      const delta = m.inverse().transformPoint({ x: dx, y: dy, w: 0 });
      const edited = (peer.edited = clone(nodes));
      const a = edited[index],
        b = edited[(index + 1) % nodes.length];
      function shift(node, key, amount) {
        node[key] = [
          node[key][0] + delta.x * amount,
          node[key][1] + delta.y * amount,
        ];
      }
      if (vertex) {
        for (const key of ["at", "left", "right"]) shift(a, key, 1);
      } else {
        // The two free handles contribute the middle Bernstein weights.
        // The least-squares solution moves the grabbed point by delta exactly.
        const u = 3 * t * (1 - t) ** 2,
          v = 3 * t * t * (1 - t),
          norm = u * u + v * v;
        shift(a, "right", u / norm);
        shift(b, "left", v / norm);
        a.smooth = b.smooth = false;
      }
      lines.push(penPath(mappedNodes(edited, m), true));
    }
    selectionOutline(lines.join(""));
  }
  // Test the old geometry before committing a Subselection edit. Equal
  // endpoints alone are insufficient: a different arc can share both ends.
  function mirrorMergeEdit(deleted) {
    const { owner, nodes, index } = session.pen;
    const source = pullGeometry(owner);
    if (!source) return;
    const count = source.nodes.length;
    if (deleted !== undefined) {
      // Remove a shared anchor only if both incident segments match.
      // At a junction a different fill may own one side of the vertex.
      const before = pullPeers({
        ...source,
        index: (deleted + count - 1) % count,
        t: 0.5,
      });
      for (const peer of pullPeers({ ...source, index: deleted, t: 0.5 }).slice(
        1,
      )) {
        const size = peer.nodes.length;
        const step = peer.reverse ? 1 : -1;
        if (
          !before.some(
            (q) =>
              q.p === peer.p && q.index === (peer.index + size + step) % size,
          )
        )
          continue;
        const edited = clone(peer.nodes);
        edited.splice((peer.index + Number(peer.reverse)) % size, 1);
        storePull(peer.p, edited);
      }
      return;
    }
    const old = source.nodes[index],
      next = nodes[index];
    if (nodes.length === count && old.at.some((v, i) => v !== next.at[i])) {
      // Translate all incident tangents, including the unshared sides of
      // adjoining contours that only meet at this vertex.
      for (const peer of pullPeers({ ...source, index, vertex: true }).slice(
        1,
      )) {
        const edited = clone(peer.nodes);
        const delta = peer.m
          .inverse()
          .multiply(source.m)
          .transformPoint({
            x: next.at[0] - old.at[0],
            y: next.at[1] - old.at[1],
            w: 0,
          });
        const node = edited[peer.index];
        for (const key of ["at", "left", "right"])
          node[key] = [node[key][0] + delta.x, node[key][1] + delta.y];
        storePull(peer.p, edited);
      }
      return;
    }
    const inserted = nodes.length > count;
    const previous = (index + count - 1) % count;
    for (const segment of inserted ? [previous] : [previous, index]) {
      const outgoing = segment === index;
      const key = outgoing ? "right" : "left";
      if (!inserted && old[key].every((v, i) => v === next[key][i])) continue;
      for (const peer of pullPeers({ ...source, index: segment, t: 0.5 }).slice(
        1,
      )) {
        const edited = clone(peer.nodes),
          a = edited[peer.index],
          b = edited[(peer.index + 1) % edited.length];
        const matrix = peer.m.inverse().multiply(source.m);
        if (inserted) {
          const [start, mid, end] = mappedNodes(
            [nodes[previous], next, nodes[(index + 1) % nodes.length]],
            matrix,
          );
          a.right = peer.reverse ? end.left : start.right;
          b.left = peer.reverse ? start.right : end.left;
          if (peer.reverse) [mid.left, mid.right] = [mid.right, mid.left];
          edited.splice(peer.index + 1, 0, { ...mid, smooth: true });
        } else {
          const [changed] = mappedNodes([next], matrix);
          if (outgoing !== peer.reverse) {
            a.right = changed[key];
            a.smooth = false;
          } else {
            b.left = changed[key];
            b.smooth = false;
          }
        }
        storePull(peer.p, edited);
      }
    }
  }
  function storePull(p, nodes) {
    const d = clone(symbol(p));
    if (d.gradient) d.gradientAxis = gradientAxis(d);
    for (const key of [
      "corners",
      "oval",
      "radius",
      "primitiveSize",
      "polygons",
      "independent",
    ])
      delete d[key];
    d.kind = "path";
    storePen(d, nodes, true);
    warpReplace(p, d);
  }
  function finishPull(e) {
    pullPreview(e);
    const { p, peers, moved, vertex } = session.drag.pull;
    session.drag = null;
    $("surface").style.cursor = "default";
    if (moved) {
      checkpoint(vertex ? "Move shared vertex" : "Pull edge");
      for (const peer of peers) storePull(peer.p, peer.edited);
    }
    session.selected = session.items.indexOf(p);
    refresh();
  }
  return {
    pullNodes,
    mappedNodes,
    pullTarget,
    pullPeers,
    pullPreview,
    mirrorMergeEdit,
    storePull,
    finishPull,
  };
}
