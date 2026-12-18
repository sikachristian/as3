import { pose } from "./player.js";

export function createStageSelection(
  session,
  {
    $,
    note,
    current,
    checkpoint,
    choose,
    resolvedPoses,
    usesBone,
    beginBone,
    bounds,
    offset,
    onionRange,
    move,
    refresh,
    layerBounds,
    stop,
    point,
    stageIndex,
    selectionOutline,
    penSample,
    pencilSettings,
    usePaintTool,
    eraserSettings,
    brushSettings,
    brushMove,
    penDown,
    pullTarget,
    pullPeers,
  },
) {
  // Selection gestures use timeline coordinates, even inside a transformed symbol.
  // Preserve the result through one timeline redraw so row commands see the same set.

  function selectionCorners(p, value) {
    const b = bounds(p, value);
    return [
      [0, 0],
      [b.w, 0],
      [b.w, b.h],
      [0, b.h],
    ].map(([x, y]) => {
      const q = b.matrix.transformPoint({ x, y });
      return [q.x + b.x, q.y + b.y];
    });
  }
  const outlinePath = (points) => "M" + points.join("L") + "Z";
  function redrawSelection(layers) {
    session.stagePicked = new Set(layers);
    session.selected = session.items.indexOf(layers.at(-1));
    refresh();
    const poses = resolvedPoses();
    selectionOutline(
      layers
        .map((p) =>
          outlinePath(selectionCorners(p, poses[session.items.indexOf(p)])),
        )
        .join(""),
    );
  }
  $("alignObjects").onclick = () => {
    stop();
    const poses = resolvedPoses();
    const layers = session.items.filter(
      (p, i) =>
        session.selectedLayers.has(p) &&
        poses[i].visible &&
        !p.locked &&
        !p.hidden,
    );
    if (!layers.length) return note("Select visible unlocked layers to align.");
    $("alignStage").checked = layers.length === 1;
    $("alignMessage").textContent = "";
    $("sequenceDrawings").onclick = () => {
      const duration = $("holdDrawing").valueAsNumber;
      const message = $("alignMessage");
      if (
        layers.length < 2 ||
        session.root.stateButton ||
        layers.some(
          (p) =>
            p.keys ||
            p.track ||
            p.ik ||
            p.guide ||
            p.mask ||
            session.items.some((q) => q.mask === p.name || usesBone(q, p.name)),
        )
      ) {
        message.textContent =
          "Choose at least two unkeyed drawings without masks, guides or bones.";
        return;
      }
      const last = session.frame + duration * layers.length - 1;
      if (!Number.isInteger(duration) || duration < 1 || last > 2000) {
        message.textContent = "Use whole frames and end by frame 2,000.";
        return;
      }
      checkpoint("Distribute to frames");
      const order = layers.slice();
      if (!!session.root.frontFirst !== $("reverseDrawings").checked)
        order.reverse();
      session.root.frames = Math.max(session.root.frames, last);
      for (const [i, p] of order.entries()) {
        const start = session.frame + i * duration;
        p.show = [start, start + duration - 1];
      }
      $("alignDialog").close();
      redrawSelection([order[0]]);
    };
    $("alignApply").onclick = () => {
      const [axis, mode] = $("alignChoice").value.split("-");
      const extent = axis === "x" ? "w" : "h";
      const stage = $("alignStage").checked;
      if (
        (!stage && layers.length < 2) ||
        (mode === "space" && layers.length < 2)
      ) {
        $("alignMessage").textContent =
          "Select two or more layers, or align one object to the stage.";
        return;
      }
      const bounds = stage
        ? { x: 0, y: 0, w: session.scene.width, h: session.scene.height }
        : layerBounds(layers, poses);
      const entries = layers.map((p) => ({
        p,
        v: poses[session.items.indexOf(p)],
        b: layerBounds([p], poses),
      }));
      entries.sort((a, b) => a.b[axis] - b.b[axis]);
      const total = entries.reduce((sum, entry) => sum + entry.b[extent], 0);
      const gap = (bounds[extent] - total) / Math.max(1, entries.length - 1);
      let cursor = bounds[axis];
      checkpoint("Align or distribute");
      for (const { p, v, b } of entries) {
        const size = b[extent];
        const destination =
          mode === "space"
            ? cursor
            : bounds[axis] + Number(mode) * (bounds[extent] - size);
        const pos = { x: v.x, y: v.y };
        pos[axis] += destination - b[axis];
        move(p, pos.x, pos.y);
        cursor += gap + size;
      }
      $("alignDialog").close();
      redrawSelection(layers);
    };
    $("alignDialog").showModal();
  };
  function beginSelection(e) {
    const { x, y } = point(e, false);
    if (session.selectionGesture?.polygon) {
      session.selectionGesture.points.push([x, y]);
      selectionOutline(outlinePath(session.selectionGesture.points));
      return;
    }
    const polygon = session.tool === "lasso" && e.altKey;
    session.selectionGesture = { polygon, points: [[x, y]], add: e.shiftKey };
    if (!polygon) $("surface").setPointerCapture(e.pointerId);
    selectionOutline("");
  }
  function extendSelection(e) {
    const { x, y } = point(e, false);
    const { points, polygon } = session.selectionGesture;
    if (polygon) return selectionOutline(outlinePath([...points, [x, y]]));
    if (session.tool === "marquee") {
      const [a, b] = points[0];
      points.splice(1, 3, [x, b], [x, y], [a, y]);
    } else points.push([x, y]);
    selectionOutline(outlinePath(points));
  }
  function finishSelection() {
    const { points, add } = session.selectionGesture;
    session.selectionGesture = null;
    const region = new Path2D(outlinePath(points));
    const probe = document.createElement("canvas").getContext("2d");
    const poses = resolvedPoses();
    const layers = session.items.filter((p, i) => {
      if (p.hidden || p.locked || !poses[i].visible) return false;
      if (add && session.selectedLayers.has(p)) return true;
      const corners = selectionCorners(p, poses[i]);
      const boundsPath = new Path2D(outlinePath(corners));
      if (
        corners.some(([x, y]) => probe.isPointInPath(region, x, y)) ||
        points.some(([x, y]) => probe.isPointInPath(boundsPath, x, y))
      )
        return true;
      // A narrow strip may cross two edges without enclosing a corner.
      const side = ([x, y], [u, v], [a, b]) =>
        (u - x) * (b - y) - (v - y) * (a - x);
      return corners.some((a, n) => {
        const b = corners[(n + 1) % 4];
        return points.some((c, m) => {
          const d = points[(m + 1) % points.length];
          return (
            side(a, b, c) * side(a, b, d) < 0 &&
            side(c, d, a) * side(c, d, b) < 0
          );
        });
      });
    });
    choose("select");
    redrawSelection(layers);
  }
  $("surface").onpointerdown = (e) => {
    if (session.tool === "marquee" || session.tool === "lasso") {
      stop();
      return beginSelection(e);
    }
    stop();
    if (session.tool === "bone") return beginBone(e);
    if (session.pen) return penDown(e);
    if (["inkBottle", "bucket", "eyedropper"].includes(session.tool))
      return usePaintTool(point(e, false));
    if (session.tool === "brush" || session.tool === "eraser") {
      $("surface").setPointerCapture(e.pointerId);
      const erasing = session.tool === "eraser";
      const brush = erasing ? eraserSettings() : brushSettings();
      session.drag = { brush, polys: [], preview: "" };
      $("brushPreview").setAttribute(
        "fill",
        erasing ? "#ffffffaa" : $("paint").value,
      );
      return brushMove(e);
    }
    const { x, y } = point(e);
    let group,
      moving,
      originFrame = session.frame;
    if (session.tool === "select") {
      const hit = pullTarget(e);
      if (hit) {
        $("surface").setPointerCapture(e.pointerId);
        $("surface").style.cursor = "grabbing";
        session.drag = {
          x: e.clientX,
          y: e.clientY,
          pull: { ...hit, peers: pullPeers(hit) },
        };
        return;
      }
      const editing = $("editRange").classList.contains("active");
      session.selected = stageIndex(x, y);
      // An exposed onion skin can be the only visible drawing at this point.
      // Test the most recently painted skin first. Leave the playhead in place.
      if (editing && session.selected < 0) {
        const [first, last] = onionRange();
        for (let at = last; at >= first; at--) {
          if (at === session.frame) continue;
          session.selected = stageIndex(x, y, at);
          if (session.selected >= 0) {
            originFrame = at;
            break;
          }
        }
      }
      if (
        !editing &&
        session.selected >= 0 &&
        session.selectedLayers.size > 1 &&
        session.selectedLayers.has(current())
      ) {
        moving = session.items.filter(
          (p) => session.selectedLayers.has(p) && !p.locked && !p.hidden,
        );
        session.stagePicked = new Set(moving);
      }
      if (session.selected >= 0 && editing) {
        const targets = session.selectedRows.includes(session.selected)
          ? session.selectedRows.map((i) => session.items[i])
          : Array.from(session.selectedLayers);
        group = targets.includes(current())
          ? targets.filter((p) => !p.locked && !p.hidden)
          : [current()];
      }
      refresh();
      if (session.selected < 0) return;
    }
    $("surface").setPointerCapture(e.pointerId);
    session.drag = { x, y, group, moving };
    if (session.tool === "pencil" || session.tool === "line") {
      session.drag.points = [[x, y]];
      if (session.tool === "pencil") {
        session.drag.pencil = pencilSettings();
        if (e.pointerType === "pen") session.drag.samples = [penSample(e)];
      }
    }
    if (session.drag.points || session.tool === "polystar") {
      $("sketch").setAttribute(
        "viewBox",
        [
          -offset("width"),
          -offset("height"),
          session.scene.width,
          session.scene.height,
        ].join(" "),
      );
      $("sketch").firstElementChild.setAttribute("stroke", $("paint").value);
      $("sketch").firstElementChild.setAttribute(
        "stroke-width",
        session.drag.pencil?.width ?? 4,
      );
      $("sketch").firstElementChild.setAttribute(
        "points",
        session.drag.points ? x + "," + y : "",
      );
      const preview = $("polyPreview");
      preview.setAttribute("points", "");
      preview.setAttribute("fill", $("paint").value);
      preview.setAttribute("stroke", session.polyTool.lineColor);
      preview.setAttribute("stroke-width", session.polyTool.outline);
      $("sketch").removeAttribute("hidden");
    }
    if (session.tool === "select")
      session.drag.origin = pose(current(), originFrame);
  };
  return { redrawSelection, extendSelection, finishSelection };
}
