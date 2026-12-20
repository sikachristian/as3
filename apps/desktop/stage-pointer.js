import { pose } from "./player.js";

export function setupStagePointer(
  session,
  {
    $,
    clone,
    current,
    checkpoint,
    choose,
    cancelBone,
    finishBone,
    bounds,
    highlight,
    onionRange,
    paint,
    mergeDrawing,
    mergePaint,
    primitiveDefaults,
    polyBox,
    updateArt,
    move,
    refresh,
    point,
    selectionOutline,
    redrawSelection,
    extendSelection,
    finishSelection,
    fittedPencil,
    extendStroke,
    captureFrames,
    replaceFrames,
    applyLinearGradient,
    startGradient,
    brushMove,
    finishBrush,
    penMove,
    penUp,
    pullTarget,
    pullPreview,
    finishPull,
  },
) {
  function boxAt(e) {
    if (session.tool === "polystar") {
      $("sketch").setAttribute("hidden", "");
      return polyBox(e);
    }
    if (session.drag.points) {
      extendStroke(e);
      if (session.drag.pencil) {
        const path = fittedPencil(session.drag);
        session.drag.points = path;
        if (session.drag.samples)
          session.drag.samples = path.map((pt) => pt.slice(2));
      }
      $("sketch").setAttribute("hidden", "");
      let x = Infinity,
        y = Infinity,
        right = -Infinity,
        bottom = -Infinity;
      for (const [a, b] of session.drag.points) {
        x = Math.min(x, a);
        right = Math.max(right, a);
        y = Math.min(y, b);
        bottom = Math.max(bottom, b);
      }
      return { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
    }
    const { x, y } = point(e);
    const w = Math.max(8, Math.abs(x - session.drag.x)),
      h =
        session.tool === "circle"
          ? w
          : Math.max(8, Math.abs(y - session.drag.y));
    if (["rect", "ellipse", "circle"].includes(session.tool)) {
      const a = e.shiftKey ? Math.max(w, h) : w;
      const b = e.shiftKey ? a : h;
      const centered = e.altKey;
      return {
        x: centered || x < session.drag.x ? session.drag.x - a : session.drag.x,
        y: centered || y < session.drag.y ? session.drag.y - b : session.drag.y,
        w: centered ? 2 * a : a,
        h: centered ? 2 * b : b,
        visible: true,
      };
    }
    return {
      x: Math.min(x, session.drag.x),
      y: Math.min(y, session.drag.y),
      w,
      h,
      visible: true,
    };
  }
  $("surface").onpointermove = (e) => {
    if (session.boneDrag) {
      const { x, y } = point(e, false);
      session.boneDrag.line.setAttribute("x2", x);
      session.boneDrag.line.setAttribute("y2", y);
      return;
    }
    if (session.selectionGesture) return extendSelection(e);
    if (session.pen) return penMove(e);
    if (session.tool === "brush" || session.tool === "eraser")
      return brushMove(e);
    if (!session.drag) {
      if (session.tool === "select") {
        const target = pullTarget(e);
        $("surface").style.cursor = target
          ? target.vertex
            ? "move"
            : "grab"
          : "default";
      }
      return;
    }
    if (session.drag.pull) return pullPreview(e);
    if (session.tool === "polystar") {
      $("polyPreview").setAttribute("points", polyBox(e).preview);
      return;
    }
    if (session.drag.points) {
      extendStroke(e);
      const preview = session.drag.pencil
        ? fittedPencil(session.drag)
        : session.drag.points;
      $("sketch").firstElementChild.setAttribute(
        "points",
        preview.map(([x, y]) => [x, y]).join(" "),
      );
      return;
    }
    if (session.tool === "select") {
      const pos = point(e),
        b = bounds(
          current(),
          session.drag.group ? session.drag.origin : undefined,
        );
      highlight({
        ...b,
        x: b.x + pos.x - session.drag.x,
        y: b.y + pos.y - session.drag.y,
      });
    } else highlight(boxAt(e));
  };
  $("surface").onpointercancel = () => {
    if (session.drag?.pull) {
      selectionOutline("");
      $("surface").style.cursor = "default";
    }
    if (session.boneDrag) return cancelBone();
    if (session.selectionGesture) return choose("select");
    $("brushPreview").removeAttribute("d");
    if (session.pen?.drag) {
      session.pen.nodes = session.pen.drag.before;
      session.pen.index = session.pen.drag.index;
      delete session.pen.drag;
    }
    session.drag = null;
    $("sketch").setAttribute("hidden", "");
    paint();
  };
  $("surface").onpointerup = (e) => {
    if (session.boneDrag) return finishBone(e);
    if (session.selectionGesture) {
      if (session.selectionGesture.polygon) return;
      extendSelection(e);
      return finishSelection();
    }
    if (session.pen) return penUp();
    if (!session.drag) return;
    if (session.drag.pull) return finishPull(e);
    if (session.drag.brush) return finishBrush();
    checkpoint(
      session.tool === "select" ? "Move artwork" : "Draw " + session.tool,
    );
    if (session.tool === "select") {
      const { x, y } = point(e);
      if (session.drag.moving) {
        const { moving } = session.drag;
        for (const layer of moving) {
          const pos = pose(layer, session.frame);
          move(layer, pos.x + x - session.drag.x, pos.y + y - session.drag.y);
        }
        session.drag = null;
        return redrawSelection(moving);
      }
      if (session.drag.group) {
        const [a, b] = onionRange();
        for (const layer of session.drag.group) {
          const keys = captureFrames(layer, a, b);
          for (const v of Object.values(keys)) {
            v.x += x - session.drag.x;
            v.y += y - session.drag.y;
          }
          replaceFrames(layer, a, b, keys);
        }
      } else
        move(
          current(),
          session.drag.origin.x + x - session.drag.x,
          session.drag.origin.y + y - session.drag.y,
        );
    } else {
      const { x, y, w, h, phase } = boxAt(e),
        id = session.tool + crypto.randomUUID().slice(0, 6);
      const d = { kind: session.tool, w, h, frames: 1, fill: $("paint").value };
      if (session.drag.recognized && session.drag.recognized !== "line") {
        d.kind = session.drag.recognized;
        d.recognized = true;
        d.fillOpacity = 0;
        d.lineColor = d.fill;
        d.outline = session.drag.pencil.width;
      } else if (session.drag.points) {
        if (session.drag.recognized === "line") d.kind = "line";
        d.stroke = session.drag.pencil?.width ?? 4;
        if (session.drag.pencil) d.pencilMode = session.drag.pencil.mode;
        if (session.drag.samples) {
          d.profile = "pressure";
          d.samples = session.drag.samples;
        }
        d.points = session.drag.points.map(([a, b]) => [
          (a - x) / w,
          (b - y) / h,
        ]);
      }
      if (
        session.tool === "ellipse" ||
        !mergeDrawing.classList.contains("active")
      ) {
        Object.assign(d, clone(primitiveDefaults.get(session.tool)));
        if (d.openPath) d.outline = 1;
      }
      if (session.tool === "polystar")
        Object.assign(d, session.polyTool, { phase });
      if (
        session.doc.paintDefaults &&
        ["rect", "ellipse", "circle", "polystar"].includes(session.tool)
      ) {
        const { lineColor, outline, fillOpacity, lineOpacity } =
          session.doc.paintDefaults;
        if (fillOpacity !== 1) d.fillOpacity = fillOpacity;
        if (outline) Object.assign(d, { outline, lineColor, lineOpacity });
      }
      if (session.drawGradient) applyLinearGradient(d);
      if (session.tool === "button") d.button = "Button";
      if (session.tool === "output" || session.tool === "input") {
        d.field = session.tool;
        const end = point(e);
        if (end.x === session.drag.x && end.y === session.drag.y) {
          d.extending = true;
          d.h = 24;
        }
        d.text = session.tool === "output" ? "Text" : "";
        d.ink = "#16212c";
        d.fill = "#ffffff";
      }
      updateArt(d);
      const p = { name: id, symbol: id, x, y };
      if (
        ["rect", "circle"].includes(session.tool) &&
        !session.drawGradient &&
        !d.outline &&
        d.fillOpacity === undefined &&
        session.frame === 1 &&
        mergeDrawing.classList.contains("active")
      )
        mergePaint(p, d);
      if (p.symbol === id) session.scene.symbols[id] = d;
      if (session.frame > 1)
        p.keys = {
          1: { x, y, visible: false },
          [session.frame]: { x, y, visible: true },
        };
      session.items.push(p);
      session.selected = session.items.length - 1;
      if (session.drawGradient) {
        session.drag = null;
        return startGradient(p);
      }
      choose("select");
    }
    session.drag = null;
    refresh();
  };
}
