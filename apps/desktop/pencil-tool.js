import { curveLimit } from "./motion-curves.js";
import { pose, placementMatrix } from "./player.js";

export function createPencilTool(
  session,
  {
    $,
    note,
    symbol,
    checkpoint,
    resolvedPoses,
    contextMatrix,
    button,
    field,
    updateArt,
    options,
    guideTable,
    refresh,
    point,
    hasArtwork,
  },
) {
  function penSample(e) {
    return [e.pressure, Math.min(1, Math.hypot(e.tiltX, e.tiltY) / 90)];
  }
  function pathCommands(box, d) {
    const strength = d.pathStrength ?? 50;
    const input = field(
      "Path strength",
      strength,
      (n) => (d.pathStrength = Math.max(1, Math.min(100, n))),
      "number",
    );
    Object.assign(input, { min: 1, max: 100 });
    for (const command of ["Smooth", "Straighten", "Optimize"])
      button(box, command, () => {
        // Legacy strokes store quadratic controls. Sample the visible curve
        // before simplifying it rather than using its off-curve handles.
        const points =
          d.pencilMode || d.profile || d.samples
            ? d.points.map(([x, y]) => [x * d.w, y * d.h])
            : guideTable({}, d);
        const before = d.points.length - 1;
        const path = pencilTrace({
          pencil: { mode: command.toLowerCase(), strength, width: d.stroke },
          points,
          samples: d.samples,
          editing: true,
        });
        checkpoint(command);
        d.points = path.map(([x, y]) => [x / d.w, y / d.h]);
        if (d.samples) d.samples = path.map((pt) => pt.slice(2));
        d.pencilMode ??= "ink";
        updateArt(d);
        refresh();
        note(
          command + " · " + before + " → " + (path.length - 1) + " segments",
        );
      });
  }
  // Recognition is opt-in per document. Express drawing tolerances in screen
  // pixels, independent of stage magnification and edit-in-place zoom.
  const drawingLevels = {
    off: "Off",
    strict: "Strict",
    normal: "Normal",
    tolerant: "Tolerant",
  };
  function drawingSettings(pencil, set) {
    for (const [key, label] of [
      ["recognizeLines", "Recognize lines"],
      ["recognizeShapes", "Recognize shapes"],
      ["connectLines", "Connect lines"],
    ]) {
      options(label, pencil[key] ?? "off", drawingLevels, (value) =>
        set(key, value),
      );
    }
    options(
      "Click accuracy",
      pencil.accuracy ?? "default",
      { default: "Default", ...drawingLevels },
      (value) => set("accuracy", value),
    );
  }
  function drawingTolerance(level) {
    const pixels = { strict: 2, normal: 5, tolerant: 10 }[level];
    if (!pixels) return 0;
    const m = contextMatrix();
    return (
      (pixels * session.scene.width) /
      $("surface").getBoundingClientRect().width /
      Math.hypot(m.a, m.b)
    );
  }
  function fitPrimitive(points, tolerance) {
    if (points.length < 5) return;
    const [x, y] = points[0],
      [u, v] = points.at(-1);
    if (Math.hypot(x - u, y - v) > 2 * tolerance) return;
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity,
      length = 0;
    for (const [i, [a, b]] of points.entries()) {
      left = Math.min(left, a);
      right = Math.max(right, a);
      top = Math.min(top, b);
      bottom = Math.max(bottom, b);
      if (i) length += Math.hypot(a - points[i - 1][0], b - points[i - 1][1]);
    }
    const w = right - left,
      h = bottom - top,
      small = Math.min(w, h);
    if (small < 8) return;
    const error = Math.min(tolerance, small * 0.15);
    const corners = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
      [left, top],
    ];
    // Include segment midpoints to distinguish corner-to-corner diagonals.
    const samples = [];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [c, d] = points[i];
      samples.push([a, b], [(a + c) / 2, (b + d) / 2]);
    }
    if (
      corners.every(([a, b]) =>
        points.some(([x, y]) => Math.hypot(x - a, y - b) <= error * 1.5),
      ) &&
      samples.every(
        ([x, y]) => Math.min(x - left, right - x, y - top, bottom - y) <= error,
      )
    )
      return { kind: "rect", path: corners };
    if (points.length < 8 || length < 1.3 * (w + h) || length > 2.2 * (w + h))
      return;
    const cx = (left + right) / 2,
      cy = (top + bottom) / 2;
    if (
      !samples.every(
        ([x, y]) =>
          (Math.abs(Math.hypot(((x - cx) * 2) / w, ((y - cy) * 2) / h) - 1) *
            small) /
            2 <=
          error,
      )
    )
      return;
    const circle = Math.abs(w - h) <= 2 * error;
    const rx = circle ? (w + h) / 4 : w / 2,
      ry = circle ? rx : h / 2;
    return {
      kind: circle ? "circle" : "ellipse",
      path: Array.from({ length: 65 }, (_, i) => [
        cx + rx * Math.cos((i * Math.PI) / 32),
        cy + ry * Math.sin((i * Math.PI) / 32),
      ]),
    };
  }
  function drawingTargets() {
    const poses = resolvedPoses(),
      lines = [];
    for (const [i, p] of session.items.entries()) {
      const d = symbol(p);
      if (!d.points || p.hidden || p.locked || !poses[i].visible || p.erasures)
        continue;
      const line = guideTable(
        { ...poses[i], pivotX: p.pivotX, pivotY: p.pivotY, shearX: p.shearX },
        d,
      );
      for (let j = 1; j < line.length; j++) lines.push([line[j - 1], line[j]]);
    }
    return lines;
  }
  function snapEndpoint(pt, lines, tolerance) {
    let distance = tolerance;
    const [x, y] = pt;
    for (const [[a, b], [u, v]] of lines) {
      const dx = u - a,
        dy = v - b;
      const t = curveLimit(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy));
      const px = a + t * dx,
        py = b + t * dy;
      const error = Math.hypot(px - x, py - y);
      if (error <= distance) {
        pt[0] = px;
        pt[1] = py;
        distance = error;
      }
    }
  }
  function fittedPencil(gesture) {
    const { pencil, points } = gesture;
    const shape = drawingTolerance(pencil.recognizeShapes);
    const line = drawingTolerance(pencil.recognizeLines);
    const join = drawingTolerance(pencil.connectLines);
    gesture.recognized = null;
    if (shape && !gesture.samples) {
      const primitive = fitPrimitive(points, shape);
      if (primitive) {
        gesture.recognized = primitive.kind;
        return primitive.path;
      }
    }
    let path = pencilTrace(gesture);
    if (line) {
      const corners = pencilTrace({
        ...gesture,
        editing: true,
        pencil: {
          ...pencil,
          mode: "straighten",
          strength:
            (10 * line * $("surface").getBoundingClientRect().width) /
            session.scene.width,
        },
      });
      if (corners.length <= 3 || corners.length < points.length) path = corners;
      if (path.length === 2 && !gesture.samples) gesture.recognized = "line";
    }
    if (join) {
      const a = path[0],
        b = path.at(-1);
      if (path.length === 2) {
        if (Math.abs(a[0] - b[0]) <= join) b[0] = a[0];
        else if (Math.abs(a[1] - b[1]) <= join) b[1] = a[1];
      }
      gesture.targets ??= drawingTargets();
      snapEndpoint(a, gesture.targets, join);
      snapEndpoint(b, gesture.targets, join);
      if (path.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) <= join) {
        b[0] = a[0];
        b[1] = a[1];
      }
    }
    return path;
  }
  function clickArtwork(p, d, local, accuracy) {
    const x = local.x + (d.left ?? 0),
      y = local.y + (d.top ?? 0);
    const tolerance = drawingTolerance(accuracy);
    if (!tolerance) return hasArtwork(p, "normal", x, y);
    const matrix = placementMatrix(pose(p, session.frame), p);
    const dx = tolerance / Math.hypot(matrix.a, matrix.b),
      dy = tolerance / Math.hypot(matrix.c, matrix.d);
    return hasArtwork(p, "normal", x, y, [
      [
        [x - dx, y - dy],
        [x + dx, y - dy],
        [x + dx, y + dy],
        [x - dx, y + dy],
      ],
    ]);
  }
  function pencilSettings() {
    return { mode: "smooth", strength: 50, width: 4, ...session.doc.pencil };
  }
  // Use the same processed centerline for the live sketch and committed art.
  // A sample carries pressure and tilt alongside its position, so simplification
  // and smoothing cannot desynchronize the pen data from the vertices.
  function pencilTrace({ points, samples, pencil, editing }) {
    let path = points.map(([x, y], i) => [x, y, ...(samples?.[i] ?? [])]);
    const { mode, strength } = pencil;
    if (mode === "ink" || path.length < 3 || !strength) return path;
    const scale =
      session.scene.width / $("surface").getBoundingClientRect().width;
    const tolerance = (scale * strength) / 50;
    const first = path[0],
      last = path.at(-1);
    const closed =
      path.length > 3 &&
      Math.hypot(last[0] - first[0], last[1] - first[1]) <=
        (editing ? 0 : 8 * tolerance);
    if (closed) {
      last[0] = first[0];
      last[1] = first[1];
    }
    const original = path;
    if (mode === "smooth") {
      // Corner cutting keeps endpoints fixed and rounds abrupt changes.
      const amount = strength / 200;
      for (let pass = 0; pass < 2; pass++) {
        const out = [first];
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1],
            b = path[i];
          for (const t of [amount, 1 - amount])
            out.push(a.map((v, k) => v + (b[k] - v) * t));
        }
        out.push(path.at(-1));
        path = out;
      }
    }
    // Iterative Douglas-Peucker retains bends without recursive stack growth.
    const limit = mode === "smooth" ? tolerance * 0.6 : tolerance * 5;
    const keep = new Set([0, path.length - 1]);
    const stack = [[0, path.length - 1]];
    while (stack.length) {
      const [left, right] = stack.pop();
      const [x, y] = path[left],
        [u, v] = path[right],
        dx = u - x,
        dy = v - y;
      let max = limit,
        split;
      for (let i = left + 1; i < right; i++) {
        const a = path[i][0] - x,
          b = path[i][1] - y;
        const t = Math.min(
          1,
          Math.max(0, (a * dx + b * dy) / (dx * dx + dy * dy || 1)),
        );
        let distance = Math.hypot(a - dx * t, b - dy * t);
        // Keep pressure and tilt peaks even on a geometrically straight line.
        for (let k = 2; k < path[i].length; k++) {
          const expected = path[left][k] * (1 - t) + path[right][k] * t;
          distance = Math.max(
            distance,
            Math.abs(path[i][k] - expected) * Math.max(pencil.width, limit * 6),
          );
        }
        if (distance > max) {
          max = distance;
          split = i;
        }
      }
      if (split) {
        keep.add(split);
        stack.push([left, split], [split, right]);
      }
    }
    const result = path.filter((_, i) => keep.has(i));
    if (closed && result.length < 4) return original;
    if (mode === "straighten") {
      for (let i = 1; i < result.length; i++) {
        const a = result[i - 1],
          b = result[i];
        if (Math.abs(a[1] - b[1]) < limit) b[1] = a[1];
        else if (Math.abs(a[0] - b[0]) < limit) b[0] = a[0];
      }
    }
    if (closed) {
      last[0] = first[0];
      last[1] = first[1];
    }
    return result;
  }
  function extendStroke(e) {
    let { x, y } = point(e);
    if (session.tool === "line") {
      session.drag.points.length = 1;
      if (e.shiftKey) {
        const dx = x - session.drag.x,
          dy = y - session.drag.y;
        const step = Math.PI / 4;
        const angle = Math.round(Math.atan2(dy, dx) / step) * step;
        const length = Math.hypot(dx, dy);
        x = session.drag.x + Math.round(length * Math.cos(angle));
        y = session.drag.y + Math.round(length * Math.sin(angle));
      }
    }
    if (session.drag.pencil) {
      if (e.shiftKey) {
        if (Math.abs(x - session.drag.x) > Math.abs(y - session.drag.y))
          y = session.drag.y;
        else x = session.drag.x;
      }
      const last = session.drag.points.at(-1);
      if (session.drag.points.length > 1 && x === last[0] && y === last[1])
        return;
    }
    session.drag.points.push([x, y]);
    if (session.drag.samples) session.drag.samples.push(penSample(e));
  }
  return {
    penSample,
    pathCommands,
    drawingSettings,
    fittedPencil,
    clickArtwork,
    pencilSettings,
    extendStroke,
  };
}
