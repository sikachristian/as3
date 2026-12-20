import { pose, placementMatrix } from "./player.js";

export function createPenTool(
  session,
  {
    $,
    clone,
    note,
    symbol,
    checkpoint,
    choose,
    usesBone,
    drawPathHandles,
    contextMatrix,
    button,
    showInspector,
    duplicateDefinition,
    assetRefs,
    refresh,
    stop,
    point,
    detachSoundLayer,
    getPullTool,
  },
) {
  const penNode = (at) => ({ at, left: at, right: at, smooth: false });

  function penPath(nodes, closed) {
    let svg = "M" + nodes[0].at;
    for (let i = 1; i < nodes.length + Number(closed); i++) {
      const a = nodes[i - 1],
        b = nodes[i % nodes.length];
      svg += "C" + a.right + " " + b.left + " " + b.at;
    }
    return closed ? svg + "Z" : svg;
  }
  function penMatrix() {
    const p = session.pen.owner ?? {};
    return placementMatrix(pose(p, session.frame), p);
  }
  // Only remove a placement when its exposure and stroke can be represented
  // by the receiving path. Keep the source definition available in the Library.
  const penPlacementFields = new Set([
    "symbol",
    "name",
    "layerName",
    "x",
    "y",
    "alpha",
    "show",
    "scaleX",
    "scaleY",
    "rotation",
    "pivotX",
    "pivotY",
    "shearX",
    "shearY",
    "folder",
    "locked",
    "hidden",
  ]);
  function penCandidate(p) {
    const d = symbol(p);
    if (
      !d.anchors ||
      d.penClosed ||
      !d.openPath ||
      p.locked ||
      p.hidden ||
      d.linkage ||
      !Object.keys(p).every((k) => penPlacementFields.has(k)) ||
      session.items.some((q) => q.mask === p.name || usesBone(q, p.name))
    )
      return;
    const v = pose(p, session.frame);
    const m = placementMatrix(v, p);
    if (v.visible && Number.isFinite(m.inverse().a)) return m;
  }
  function matchingStroke(a, b) {
    if (
      (a.alpha ?? 1) !== (b.alpha ?? 1) ||
      JSON.stringify(a.show) !== JSON.stringify(b.show)
    )
      return false;
    const x = symbol(a),
      y = symbol(b);
    return [
      "outline",
      "lineColor",
      "lineOpacity",
      "lineJoin",
      "lineCap",
      "miterLimit",
      "lineScaleMode",
      "pattern",
    ].every((k) => x[k] === y[k]);
  }
  function resumePen(p, fromStart) {
    stop();
    session.selected = session.items.indexOf(p);
    const nodes = clone(symbol(p).anchors);
    session.pen = {
      owner: p,
      nodes,
      fromStart,
      index: fromStart ? 0 : nodes.length - 1,
      closed: false,
      adding: true,
    };
    refresh();
  }
  function joiningNodes(p, fromStart, matrix) {
    const other = symbol(p).anchors;
    const path = getPullTool().mappedNodes(
      other,
      penMatrix().inverse().multiply(matrix),
    );
    for (const [i, node] of path.entries()) node.smooth = other[i].smooth;
    // Reverse the second contour when both selected ends have the same
    // orientation. Incoming and outgoing controls swap roles in that case.
    if (fromStart === !!session.pen.fromStart) {
      path.reverse();
      for (const n of path) [n.left, n.right] = [n.right, n.left];
    }
    const [before, after] = session.pen.fromStart
      ? [path, session.pen.nodes]
      : [session.pen.nodes, path];
    const tip = before.at(-1),
      next = after[0];
    if (Math.hypot(tip.at[0] - next.at[0], tip.at[1] - next.at[1]) < 1e-6) {
      return before
        .slice(0, -1)
        .concat({ ...tip, right: next.right, smooth: false }, after.slice(1));
    }
    return before.concat(after);
  }
  function joinPen(p, fromStart, matrix) {
    session.pen.nodes = joiningNodes(p, fromStart, matrix);
    session.pen.index = session.pen.fromStart
      ? 0
      : session.pen.nodes.length - 1;
    commitPen(p);
  }
  // Keep anchor and tangent hit targets circular in screen space. The
  // circle center follows the path, but its radius ignores its transform.
  function penDotMatrix(svg) {
    const inverse = svg.getScreenCTM().inverse();
    inverse.e = inverse.f = 0;
    return (x, y) =>
      new DOMMatrix().translate(x, y).multiply(inverse).toString();
  }
  function penContacts(svg, position = penDotMatrix(svg)) {
    const owner = session.pen.owner;
    if (!session.pen.adding || (owner && !penCandidate(owner))) return;
    for (const p of session.items) {
      if (p === owner) continue;
      const m = penCandidate(p);
      if (!m || (owner && !matchingStroke(owner, p))) continue;
      for (const start of [true, false]) {
        const n = symbol(p).anchors.at(start ? 0 : -1);
        const pt = m.transformPoint({ x: n.at[0], y: n.at[1] });
        const dot = document.createElementNS(svg.namespaceURI, "circle");
        dot.setAttribute("transform", position(pt.x, pt.y));
        dot.setAttribute("r", 5);
        dot.setAttribute("fill", owner ? "#ffb65f" : "#65e897");
        dot.style.cursor = owner ? "alias" : "crosshair";
        const title = document.createElementNS(svg.namespaceURI, "title");
        title.textContent =
          (owner ? "Join " : "Continue ") +
          p.name +
          (start ? " · start" : " · end");
        dot.setAttribute("aria-label", title.textContent);
        dot.append(title);
        dot.onpointermove = (e) => {
          e.stopPropagation();
          if (owner) {
            const preview = joiningNodes(p, start, m);
            svg
              .querySelector("path")
              .setAttribute("d", penPath(preview, false));
          }
        };
        dot.onpointerdown = (e) => {
          e.stopPropagation();
          if (owner) joinPen(p, start, m);
          else resumePen(p, start);
        };
        svg.append(dot);
      }
    }
  }
  function penOverlay(svg) {
    const { nodes, index, closed } = session.pen;
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    if (!nodes.length) return penContacts(svg);
    const group = document.createElementNS(svg.namespaceURI, "g");
    const matrix = penMatrix(),
      position = penDotMatrix(svg);
    group.setAttribute("transform", matrix.toString());
    svg.append(group);
    const node = (type, attrs, parent = group) => {
      const el = document.createElementNS(svg.namespaceURI, type);
      el.setAttribute("vector-effect", "non-scaling-stroke");
      for (const [key, value] of Object.entries(attrs))
        el.setAttribute(key, value);
      parent.append(el);
      return el;
    };
    node("path", {
      d: penPath(nodes, closed),
      fill: "none",
      stroke: "#15cde4",
      "stroke-width": 1.5,
    });
    if (!session.pen.adding) {
      for (let i = 0; i < nodes.length - 1 + Number(closed); i++) {
        const path = node("path", {
          d: penPath([nodes[i], nodes[(i + 1) % nodes.length]], false),
          fill: "none",
          stroke: "transparent",
          "stroke-width": 10,
          "aria-label": "Insert on segment " + (i + 1),
          "pointer-events": "stroke",
          cursor: "copy",
        });
        path.onpointerdown = (e) => {
          e.stopPropagation();
          insertPenAnchor(i, penLocal(e, false));
        };
      }
    }
    const active = nodes[index];
    node("polyline", {
      points: [active.left, active.at, active.right].join(" "),
    });
    function dot([x, y], i, part, label, fill) {
      const pt = matrix.transformPoint({ x, y });
      const el = node(
        "circle",
        {
          transform: position(pt.x, pt.y),
          r: 5,
          fill,
          "aria-label": label + " " + (i + 1),
        },
        svg,
      );
      el.onpointerdown = (e) => {
        e.stopPropagation();
        penDown(e, i, part);
      };
    }
    for (const side of ["left", "right"])
      if (active[side].join() !== active.at.join())
        dot(
          active[side],
          index,
          side,
          side === "left" ? "Incoming handle" : "Outgoing handle",
          "#ffb65f",
        );
    nodes.forEach((n, i) =>
      dot(n.at, i, "anchor", "Pen anchor", i === index ? "#65e897" : "#ffffff"),
    );
    if (session.pen.owner) penContacts(svg, position);
  }
  function penLocal(e, snap = true) {
    const { x, y } = penMatrix().inverse().transformPoint(point(e, snap));
    return [x, y];
  }
  function penDown(e, i, part) {
    if (i === undefined && !session.pen.adding) return choose("select");
    if (session.pen.adding && session.pen.owner && part === "anchor") {
      if (i === (session.pen.fromStart ? session.pen.nodes.length - 1 : 0))
        return closePen();
      if (i === (session.pen.fromStart ? 0 : session.pen.nodes.length - 1))
        return choose("select");
    }
    const start = penLocal(e);
    if (!Number.isFinite(start[0]))
      return note("Restore the instance scale to edit anchors.");
    $("surface").setPointerCapture(e.pointerId);
    session.pen.drag = {
      before: clone(session.pen.nodes),
      index: session.pen.index,
      start,
      part,
    };
    if (i === undefined) {
      const prev = session.pen.nodes.at(session.pen.fromStart ? 0 : -1);
      if (prev && e.shiftKey) constrainPen(start, prev.at);
      if (session.pen.fromStart) {
        session.pen.nodes.unshift(penNode(start));
        i = 0;
      } else i = session.pen.nodes.push(penNode(start)) - 1;
    }
    session.pen.index = i;
    drawPathHandles();
  }
  function constrainPen(point, origin) {
    // Constrain the visible direction before mapping the vector back into
    // an instance with nonuniform scale, shear or a transformed ancestor.
    const m = contextMatrix().multiply(penMatrix());
    m.e = m.f = 0;
    const { x, y } = m.transformPoint({
      x: point[0] - origin[0],
      y: point[1] - origin[1],
    });
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(y, x) / step) * step;
    const length = Math.hypot(x, y);
    const local = m.inverse().transformPoint({
      x: Math.round(length * Math.cos(angle)),
      y: Math.round(length * Math.sin(angle)),
    });
    point[0] = origin[0] + local.x;
    point[1] = origin[1] + local.y;
  }
  function penMove(e) {
    const { nodes, index, drag } = session.pen;
    if (!drag) {
      if (session.pen.adding && nodes.length) {
        const at = penLocal(e);
        if (!Number.isFinite(at[0])) return;
        if (e.shiftKey)
          constrainPen(at, nodes.at(session.pen.fromStart ? 0 : -1).at);
        const preview = session.pen.fromStart
          ? [penNode(at), ...nodes]
          : [...nodes, penNode(at)];
        $("pathHandles")
          .querySelector("path")
          .setAttribute("d", penPath(preview, false));
      }
      return;
    }
    const local = penLocal(e),
      n = nodes[index];
    const { part, before, start } = drag;
    drag.moved = true;
    if (part === "anchor") {
      for (const key of ["at", "left", "right"])
        n[key] = before[index][key].map((x, i) => x + local[i] - start[i]);
    } else {
      if (e.shiftKey) constrainPen(local, n.at);
      const key = part ?? (session.pen.fromStart ? "left" : "right");
      n[key] = local;
      n.smooth = !e.altKey && (!part || before[index].smooth);
      if (n.smooth)
        n[key === "right" ? "left" : "right"] = n.at.map(
          (x, i) => 2 * x - local[i],
        );
    }
    drawPathHandles();
  }
  function penUp() {
    const gesture = session.pen.drag;
    if (!gesture) return;
    delete session.pen.drag;
    if (gesture.part && !gesture.moved) return showInspector();
    if (session.pen.nodes.length > 1) commitPen();
  }
  function commitPen(join, deleted) {
    checkpoint(join ? "Join Pen paths" : "Edit pen path");
    if (join) {
      detachSoundLayer(join);
      const index = session.items.indexOf(join);
      session.items.splice(index, 1);
      for (const folder of session.root.layerFolders ?? [])
        if (folder.at > index) folder.at--;
      session.selected = session.items.indexOf(session.pen.owner);
    }
    const { nodes, closed } = session.pen;
    if (!session.pen.owner) {
      const id = "pen" + crypto.randomUUID().slice(0, 6);
      const [x, y] = nodes[0].at;
      for (const n of nodes)
        for (const key of ["at", "left", "right"])
          n[key] = [n[key][0] - x, n[key][1] - y];
      session.pen.owner = { name: id, symbol: id, x, y };
      if (session.frame > 1)
        session.pen.owner.show = [session.frame, session.root.frames];
      session.items.push(session.pen.owner);
      session.selected = session.items.length - 1;
      session.scene.symbols[id] = {
        kind: "path",
        frames: 1,
        outline: 2,
        lineColor: $("paint").value,
        fill: $("paint").value,
        openPath: true,
      };
    }
    if (session.pen.adding && assetRefs(session.pen.owner.symbol).length > 1)
      session.pen.owner.symbol = duplicateDefinition(session.pen.owner.symbol);
    if (
      session.pen.owner.mergeDrawing &&
      closed &&
      symbol(session.pen.owner).penClosed
    ) {
      getPullTool().mirrorMergeEdit(deleted);
      getPullTool().storePull(session.pen.owner, nodes);
    } else storePen(symbol(session.pen.owner), nodes, closed);
    refresh();
  }
  function storePen(d, nodes, closed) {
    d.anchors = clone(nodes);
    d.penClosed = closed;
    if (!closed) d.openPath = true;
    const svg = $("pathHandles"),
      path = document.createElementNS(svg.namespaceURI, "path");
    const source = penPath(nodes, closed);
    path.setAttribute("d", source);
    svg.append(path);
    const box = path.getBBox();
    path.remove();
    d.left = box.x;
    d.top = box.y;
    d.w = Math.max(1, box.width);
    d.h = Math.max(1, box.height);
    d.art = [["vector", 0, 0, d.w, d.h, d.fill, source]];
  }
  function closePen() {
    session.pen.closed = true;
    session.pen.adding = false;
    commitPen();
  }
  function insertPenAnchor(i, target) {
    // De Casteljau subdivision preserves the entire curve, even for a click
    // away from the midpoint. Refine the nearest sampled parameter locally.
    const nodes = session.pen.nodes,
      a = nodes[i],
      b = nodes[(i + 1) % nodes.length];
    function split(t) {
      const mix = (u, v) => u.map((x, j) => x + (v[j] - x) * t);
      const p = mix(a.at, a.right),
        q = mix(a.right, b.left),
        r = mix(b.left, b.at);
      const left = mix(p, q),
        right = mix(q, r);
      return {
        p,
        r,
        node: { at: mix(left, right), left, right, smooth: true },
      };
    }
    let t = 0.5;
    if (target) {
      let best = Infinity;
      for (const step of [1 / 64, 1 / 2048, 1 / 65536]) {
        const mid = t;
        for (let k = -32; k <= 32; k++) {
          const u = Math.max(0.001, Math.min(0.999, mid + k * step));
          const [x, y] = split(u).node.at;
          const distance = Math.hypot(target[0] - x, target[1] - y);
          if (distance < best) {
            t = u;
            best = distance;
          }
        }
      }
    }
    const { p, r, node } = split(t);
    a.right = p;
    b.left = r;
    nodes.splice(i + 1, 0, node);
    session.pen.index = i + 1;
    commitPen();
  }
  function penControls(box, p, d) {
    if (session.pen?.owner !== p) {
      button(box, "Edit anchors", () => {
        choose("select");
        choose("pen");
        session.pen = {
          owner: p,
          nodes: clone(d.anchors),
          closed: d.penClosed,
          index: d.anchors.length - 1,
          adding: false,
        };
        refresh();
      });
      return;
    }
    button(box, "Finish Pen", () => choose("select"));
    if (session.pen.closed) {
      button(box, "Reopen path", () => {
        session.pen.closed = false;
        commitPen();
      });
      button(box, d.openPath ? "Fill path" : "Remove path fill", () => {
        checkpoint("Toggle closed path");
        d.openPath = !d.openPath;
        refresh();
      });
    } else {
      for (const fromStart of [false, true])
        button(
          box,
          fromStart ? "Continue from start" : "Continue path",
          () => resumePen(p, fromStart),
          session.pen.adding && !!session.pen.fromStart === fromStart,
        ).title = fromStart
          ? "Extend the first anchor"
          : "Extend the last anchor";
      button(box, "Close Pen path", closePen);
    }
    button(box, "Add anchor", () =>
      insertPenAnchor(
        session.pen.closed
          ? session.pen.index
          : Math.min(session.pen.index, session.pen.nodes.length - 2),
      ),
    );
    button(box, "Delete anchor", () => {
      const deleted = session.pen.index;
      session.pen.nodes.splice(session.pen.index, 1);
      session.pen.index = Math.min(
        session.pen.index,
        session.pen.nodes.length - 1,
      );
      commitPen(undefined, deleted);
    }).disabled = session.pen.nodes.length <= 2;
    const n = session.pen.nodes[session.pen.index];
    if (n.smooth) {
      button(box, "Split handles", () => {
        n.smooth = false;
        commitPen();
      });
    } else {
      button(box, "Convert to smooth", () => {
        const a =
          session.pen.nodes[
            (session.pen.index + session.pen.nodes.length - 1) %
              session.pen.nodes.length
          ];
        const b =
          session.pen.nodes[(session.pen.index + 1) % session.pen.nodes.length];
        const angle = Math.atan2(b.at[1] - a.at[1], b.at[0] - a.at[0]);
        const v = [24 * Math.cos(angle), 24 * Math.sin(angle)];
        n.left = n.at.map((x, i) => x - v[i]);
        n.right = n.at.map((x, i) => x + v[i]);
        n.smooth = true;
        commitPen();
      });
    }
    button(box, "Convert to corner", () => {
      session.pen.nodes[session.pen.index] = penNode(n.at);
      commitPen();
    });
  }
  return {
    penNode,
    penPath,
    penOverlay,
    penDown,
    penMove,
    penUp,
    storePen,
    penControls,
  };
}
