import { createProjectState } from "./project-state.js";
import { createHistory } from "./project-history.js";
import { setupProjects } from "./project-open.js";
import { createProjectSave } from "./project-save.js";
import { createPublishing } from "./publishing.js";
import { createLibrary } from "./library.js";
import { setupFindReplace } from "./find-replace.js";
import { createFrameMarkers } from "./frame-markers.js";
import { createTransport } from "./transport.js";
import { setupVideoImport } from "./video-import.js";
import { $, clone, note, keepNote } from "./project-chooser.js";
import { createLayerTree } from "./layer-tree.js";
import { createArmatures } from "./armatures.js";
import { createBoneTool } from "./bone-tool.js";
import { createStageGuides } from "./stage-guides.js";
import { createTimelineRuler } from "./timeline-ruler.js";
import { createPlayhead } from "./timeline-playhead.js";
import { createTimelineLayers } from "./timeline-layers.js";
import { createTimelineKeys } from "./timeline-keys.js";
import { createTimelineGrid } from "./timeline-grid.js";
import { createPencilTool } from "./pencil-tool.js";
import { createStageSelection } from "./stage-selection.js";
import { setupStagePointer } from "./stage-pointer.js";
import { createTransformHandles } from "./transform-handles.js";
import { createShapeHints } from "./shape-hints.js";
import { createPenTool } from "./pen-tool.js";
import { createMotionPath } from "./motion-path.js";
import { createGradientTool } from "./gradient-tool.js";
import { createWidthTool } from "./width-tool.js";
import { createWarpTool } from "./warp-tool.js";
import { createFrameRanges } from "./frame-ranges.js";
import { setupSoundEditor } from "./sound-editor.js";
import { customEase, createMotionCurves } from "./motion-curves.js";
import { createMotionPresets } from "./motion-presets.js";
import { createBitmapTools } from "./bitmap-tools.js";
import { createSceneOrder } from "./scene-order.js";
import { createVideoEditor } from "./video-editor.js";
import { createPaintTools } from "./paint-tools.js";
import { createPullTool } from "./pull-tool.js";
import { createCombineTools } from "./combine-objects.js";
import { createInspector } from "./inspector.js";
import { createStagePreview } from "./stage-preview.js";
import { setupActions } from "./actions.js";
import { setupMediaImports } from "./media-import.js";
import { primitivePath } from "./primitives.js";
import { organizeInspector, icon } from "./workspace.js";
import {
  paintPath,
  shapePolygons,
  brushBoundary,
  graphicFrame,
  extendingWidth,
  sceneList,
  createPlayer,
  pose,
  placementMatrix,
  sliceRegions,
} from "./player.js";

const fonts=await (await fetch("/fonts.json")).json();

const typefaces = new Set(fonts);
function loadTypeface({ font, weight = "600" }) {
  return document.fonts.load(weight + ' 18px "' + font + '"');
}

const toolPanels = { polystar: "PolyStar", pencil: "Pencil", brush: "Brush", eraser: "Eraser", inkBottle: "Ink Bottle", bucket: "Paint Bucket" };
function choose(t) {
  session.drawGradient = false;
  $("gradientTool").setAttribute("aria-pressed", "false");
  if (session.drag?.pull) session.drag = null;
  cancelBone();
  session.selectionGesture=null;
  selectionOverlay.firstElementChild.removeAttribute("d");
  $("brushGhost").setAttribute("hidden", "");
  const hadPanel = toolPanels[session.tool] || session.pen;
  if (t === "pen" && session.pen) t = "select";
  session.pen = t === "pen" ? { nodes: [], adding: true, closed: false } : null;
  session.tool = t;
  if (toolPanels[session.tool]) $("propertiesTab").click();
  if (hadPanel || toolPanels[session.tool]) showInspector();
  if (t !== "select" || hadPanel) {
    session.freeOwner = null;
    session.gradientOwner = undefined;
    session.widthOwner = undefined;
    session.editingStroke = null;
    $("pathHandles").replaceChildren();
  }
  $("joints").style.display =
    t === "bone" || (t === "select" && $("bones").checked) ? "block" : "none";
  document
    .querySelectorAll("[data-tool]")
    .forEach((el) => el.classList.toggle("active", el.dataset.tool === t));
  $("surface").style.cursor = t === "select" ? "default" : "crosshair";
  if (session.pen) drawPathHandles();
}
document
  .querySelectorAll("[data-tool]")
  .forEach((el) => (el.onclick = () => choose(el.dataset.tool)));

const skewSlope = (angle) =>
  Math.tan((Math.max(-89, Math.min(89, angle)) * Math.PI) / 180);
const roundedTransform = (n) => +n.toFixed(5);
function transformPoint(p) {
  const d = symbol(p);
  return (
    p.transformPoint ?? [
      (d.left ?? 0) + (d.w ?? session.scene.width * 0.22) / 2,
      (d.top ?? 0) + (d.h ?? session.scene.height * 0.15) / 2,
    ]
  );
}
function anchoredTransform(p, v, patch) {
  const [x, y] = transformPoint(p);
  const fixed = placementMatrix(v, p).transformPoint({ x, y });
  const moved = placementMatrix({ ...v, ...patch }, p).transformPoint({ x, y });
  const target = p.keys ? (p.keys[session.frame] ??= clone(v)) : p;
  Object.assign(patch, {
    x: roundedTransform(v.x + fixed.x - moved.x),
    y: roundedTransform(v.y + fixed.y - moved.y),
  });
  if (target.channels)
    target.channels = [...new Set([...target.channels, ...Object.keys(patch)])];
  Object.assign(target, patch);
}
// Four cubic boundaries define a Coons patch. Re-sample the original
// contours on each edit so repeated changes never accumulate drift.

function bounds(p, v = resolvedPoses()[session.items.indexOf(p)]) {
  const d = symbol(p);
  const w = d.w ?? session.scene.width * 0.22,
    h = d.h ?? session.scene.height * 0.15;
  const matrix = placementMatrix(v, p);
  const delta = matrix.transformPoint({ x: d.left ?? 0, y: d.top ?? 0 });
  matrix.e = matrix.f = 0;
  return { ...v, w, h, matrix, x: delta.x, y: delta.y };
}
// Store the exact parent instance and playhead for each in-place edit.
function contextStack() {
  const levels = [];
  for (let i = session.path.length - 1; session.contexts[i]; i--) levels.unshift(session.contexts[i]);
  return levels;
}
function contextMatrix() {
  const m = new DOMMatrix();
  for (const level of contextStack())
    m.multiplySelf(new DOMMatrix(level.matrix));
  return m;
}
function editInPlace() {
  const p = current(),
    v = resolvedPoses()[session.selected];
  const m = new DOMMatrix()
    .translate(offset("width"), offset("height"))
    .multiply(placementMatrix(v, p));
  if (!Number.isFinite(m.inverse().a))
    return note("A flattened instance cannot be edited in place.");
  session.contexts[session.path.length] = {
    name: p.name,
    frame: session.frame,
    selected: session.selected,
    x: offset("width"),
    y: offset("height"),
    matrix: [m.a, m.b, m.c, m.d, m.e, m.f],
  };
  navigate([...session.path, p.symbol]);
}
function offset(axis) {
  return session.path.length === 1 || session.contexts[session.path.length - 1]
    ? 0
    : Math.round(session.scene[axis] / (session.root.autoBounds ? 2 : 4));
}
const textGrip = $("textGrip");
textGrip.ondblclick = (event) => {
  event.stopPropagation();
  checkpoint("Toggle automatic text size");
  const d = symbol(current());
  d.extending = !d.extending;
  refresh();
};
textGrip.onpointerdown = (event) => {
  event.stopPropagation();
  stop();
  const p = current(),
    d = symbol(p),
    box = bounds(p),
    inverse = box.matrix.inverse();
  if (!Number.isFinite(inverse.a)) return;
  const start = point(event, false);
  textGrip.setPointerCapture(event.pointerId);
  let size;
  textGrip.onpointermove = (move) => {
    const end = point(move, false);
    const diff = inverse.transformPoint({
      x: end.x - start.x,
      y: end.y - start.y,
    });
    size = {
      w: Math.max(8, Math.round(box.w + diff.x)),
      h: Math.max(8, Math.round(box.h + diff.y)),
    };
    highlight({ ...box, ...size });
  };
  textGrip.onpointerup = textGrip.onpointercancel = (end) => {
    textGrip.onpointerup =
      textGrip.onpointercancel =
      textGrip.onpointermove =
        null;
    if (!size) return;
    if (end.type === "pointerup") {
      checkpoint("Resize text field");
      Object.assign(d, size, { extending: false });
    }
    refresh();
  };
};
const sliceEdges = ["Left", "Top", "Right", "Bottom"];
function sliceLimit(grid, d, index, value) {
  const length = index % 2 ? d.h : d.w;
  const opposite = grid[(index + 2) % 4];
  return Math.max(
    1,
    Math.min(Math.floor(length - opposite - 1), Math.round(value)),
  );
}
// Native form controls and video chrome cannot be partitioned into
// canvas regions. Exclude these subtrees, even inside a group.
function canSlice(d) {
  function canvasOnly(def) {
    return (
      !def.field &&
      !def.button &&
      !def.video &&
      !def.stateButton &&
      (def.children ?? []).every((p) => !p.scale9 && canvasOnly(symbol(p)))
    );
  }
  return d.w >= 3 && d.h >= 3 && canvasOnly(d);
}
function sliceSettings(box, p, d) {
  if (!canSlice(d)) return;
  button(box, p.scale9 ? "Disable nine-slice" : "Enable nine-slice", () => {
    checkpoint("Toggle nine-slice scaling");
    if (p.scale9) delete p.scale9;
    else
      p.scale9 = [d.w, d.h, d.w, d.h].map((n) =>
        Math.max(1, Math.round(n / 4)),
      );
    refresh();
  }).className = "wide";
  if (!p.scale9) return;
  sliceEdges.forEach((name, i) => {
    const input = field(
      name + " slice",
      p.scale9[i],
      (n) => (p.scale9[i] = sliceLimit(p.scale9, d, i, n)),
      "number",
    );
    input.min = 1;
    input.max = sliceLimit(p.scale9, d, i, Infinity);
    input.title =
      "Fixed border in source pixels. Drag the dashed guides on stage.";
  });
}
function sliceGuides(p, b) {
  for (const line of $("selection").querySelectorAll(".sliceGuide"))
    line.remove();
  if (!p?.scale9 || !b?.visible || p.locked || session.tool !== "select") return;
  const d = symbol(p);
  const cells = sliceRegions({
    placement: p,
    def: d,
    scaleX: b.scaleX,
    scaleY: b.scaleY,
  });
  if (!cells) return;
  const first = cells[0],
    last = cells.at(-1);
  const widths = [first.width, first.height, last.width, last.height];
  sliceEdges.forEach((name, i) => {
    const vertical = !(i % 2);
    const line = document.createElement("span");
    const side = name.toLowerCase();
    const length = vertical ? d.w : d.h;
    const scale = Math.abs(vertical ? b.scaleX : b.scaleY);
    line.title = "Drag " + side + " slice";
    line.className = "sliceGuide " + (vertical ? "sliceX" : "sliceY");
    line.style[side] = (100 * widths[i]) / length + "%";
    line.onpointerdown = (start) => {
      start.stopPropagation();
      stop();
      line.setPointerCapture(start.pointerId);
      const inverse = b.matrix.inverse();
      function margin(event) {
        const pt = point(event, false);
        const local = inverse.transformPoint({ x: pt.x - b.x, y: pt.y - b.y });
        const distance = vertical ? local.x : local.y;
        return sliceLimit(
          p.scale9,
          d,
          i,
          (i < 2 ? distance : length - distance) * scale,
        );
      }
      line.onpointermove = (e) =>
        (line.style[side] = (100 * margin(e)) / (scale * length) + "%");
      line.onpointercancel = () => highlight(b);
      line.onpointerup = (e) => {
        checkpoint("Move nine-slice guide");
        p.scale9[i] = margin(e);
        refresh();
      };
    };
    $("selection").append(line);
  });
}
function highlight(b) {
  const target = current();
  sliceGuides(target, b);
  textGrip.hidden = !(target && !target.locked && symbol(target).field);
  if (!textGrip.hidden)
    textGrip.classList.toggle("extending", !!symbol(target).extending);

  $("selection").hidden = !b?.visible;
  $("selectionInfo").textContent =
    b?.visible && current()
      ? current().name +
        "　/　X " +
        Math.round(b.x) +
        "　Y " +
        Math.round(b.y) +
        "　W " +
        Math.round(b.w) +
        "　H " +
        Math.round(b.h)
      : "";
  if (b)
    Object.assign($("selection").style, {
      transformOrigin: "0 0",
      transform: b.matrix?.toString() ?? "none",
      left: (100 * (b.x + offset("width"))) / session.scene.width + "%",
      top: (100 * (b.y + offset("height"))) / session.scene.height + "%",
      width: (100 * b.w) / session.scene.width + "%",
      height: (100 * b.h) / session.scene.height + "%",
    });
  paintRulers();
}

function splitter(handle, panel, axis, property, min, max) {
  handle.onpointerdown = (start) => {
    const initial =
      panel.getBoundingClientRect()[axis === "clientX" ? "width" : "height"];
    handle.setPointerCapture(start.pointerId);
    handle.onpointermove = (move) => {
      const delta = (move[axis] - start[axis]) * (axis === "clientX" ? 1 : -1);
      $("work").style.setProperty(
        property,
        Math.max(min, Math.min(max(), initial + delta)) + "px",
      );
    };
    handle.onpointerup = handle.onpointercancel = (end) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      if (end.type === "pointercancel")
        $("work").style.setProperty(property, initial + "px");
    };
  };
}
splitter(
  $("timelineGrip"),
  document.querySelector(".timeline"),
  "clientY",
  "--timeline-height",
  110,
  () => innerHeight - 300,
);

const { session, symbol, current, snapshot, restoreSnapshot, bind, serializeProject, missingVideo, canvasScene } = createProjectState({
  setPlaybackRange: range => setPlaybackRange(range),
});
const stagePreview = createStagePreview({ $, canvasScene, contextStack, offset });
function paint(moving = false) {
  if (!moving) layout();
  const enabled = $("onion").classList.contains("active");
  $("ghosts").hidden = !enabled;
  const [first, last] = onionRange();
  // The ruler and loop markers are static during ordinary playback.
  if (!moving || enabled) {
    const header = $("rows").firstElementChild;
    for (let f = 1; f < header.children.length; f++) {
      const cell = header.children[f];
      cell.classList.toggle("ghostSpan", enabled && f >= first && f <= last);
      const edge = enabled && (f === first || f === last);
      cell.classList.toggle("ghostEdge", edge);
      const loopEdge = session.playbackRange?.includes(f);
      cell.classList.toggle("loopSpan", !!session.playbackRange && f >= session.playbackRange[0] && f <= session.playbackRange[1]);
      cell.classList.toggle("loopEdge", !!loopEdge);
      cell.onpointerdown = edge || loopEdge ? markerStart : scrubStart;
    }
  }
  stagePreview.draw({
    doc: session.doc, path: session.path, frame: session.frame, images: session.images, moving, enabled, first, last,
    settings: session.doc.onion ?? onionDefaults,
  });
  jointOverlay();
  drawHints();
  drawPathHandles();
  highlight(current() && !current().hidden && bounds(current()));
}
function button(parent, text, click, active = false) {
  const el = document.createElement("button");
  el.textContent = text;
  el.onclick = click;
  el.classList.toggle("active", active);
  parent.append(el);
  return el;
}
function field(title, value, change, type = "text") {
  const label = document.createElement("label"),
    input = document.createElement("input");
  label.textContent = title;
  input.type = type;
  input.value = value;
  label.classList.toggle("wide", type === "text");
  input.onchange = () =>
    editInspector(change, type === "number" ? Number(input.value) : input.value, "Set " + title);
  label.append(input);
  $("properties").append(label);
  return input;
}
const numeric = (obj, key, title) =>
  field(
    title,
    obj[key],
    (v) =>
      (session.root.art[0][key === "width" ? 3 : 4] = obj[key] =
        Math.max(1, Math.min(8192, Math.round(v)))),
    "number",
  );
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
          !["kind", "frames", "w", "h", "fill", "polygons", "art"].includes(k),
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
// Keep primitive parameters editable while storing ordinary vector paths for
// masks, playback and conversion. Positive radii round out, negative ones cut in.
const primitiveDefaults = new Map();
// One set of vertices drives the draft polygon, final path and inspector.

function polyGeometry({ style, sides, pointSize }, phase) {
  sides = Math.max(3, Math.min(32, Math.round(sides)));
  const count = style === "star" ? 2 * sides : sides;
  const points = Array.from({ length: count }, (_, i) => {
    const t = (phase * Math.PI) / 180 + (i * 2 * Math.PI) / count;
    const r = style === "star" && i % 2 ? pointSize : 1;
    return [r * Math.cos(t), r * Math.sin(t)];
  });
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return {
    points,
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}
function polyControls(d, p) {
  function change(key, value) {
    const next = { ...d, [key]: value };
    if (p) {
      // Preserve the drag center, including when an odd number of sides
      // changes the distance from the center to the bounding box.
      const before = polyGeometry(d, d.phase),
        after = polyGeometry(next, next.phase);
      const rx = d.w / before.width,
        ry = d.h / before.height;
      const pos = pose(p, session.frame);
      const delta = placementMatrix(pos, p).transformPoint({
        x: rx * (after.left - before.left),
        y: ry * (after.top - before.top),
        w: 0,
      });
      move(p, pos.x + delta.x, pos.y + delta.y);
      d.w = rx * after.width;
      d.h = ry * after.height;
      Object.assign(session.polyTool, {
        style: next.style,
        sides: next.sides,
        pointSize: next.pointSize,
      });
    }
    d[key] = value;
    if (p) updateArt(d);
  }
  options(
    "PolyStar style",
    d.style,
    { polygon: "Polygon", star: "Star" },
    (v) => change("style", v),
  );
  const sides = field(
    "Number of sides",
    d.sides,
    (n) => change("sides", Math.max(3, Math.min(32, Math.round(n)))),
    "number",
  );
  Object.assign(sides, { min: 3, max: 32 });
  if (d.style === "star") {
    const depth = field(
      "Star point size",
      d.pointSize,
      (v) => change("pointSize", Math.max(0, Math.min(1, v))),
      "number",
    );
    Object.assign(depth, { min: 0, max: 1, step: 0.01 });
  }
  if (p)
    field(
      "First point angle",
      d.phase,
      (n) => change("phase", n % 360),
      "number",
    );
}
function polyBox(e) {
  const { x, y } = point(e);
  const radius = Math.max(4, Math.hypot(x - session.drag.x, y - session.drag.y));
  const phase = (Math.atan2(y - session.drag.y, x - session.drag.x) * 180) / Math.PI;
  const { points, left, top, width, height } = polyGeometry(session.polyTool, phase);
  return {
    x: session.drag.x + left * radius,
    y: session.drag.y + top * radius,
    w: width * radius,
    h: height * radius,
    phase,
    preview: points
      .map(([u, v]) => [session.drag.x + u * radius, session.drag.y + v * radius])
      .join(" "),
  };
}
function primitiveSvg(d) {
  if (d.kind === "polystar") {
    const { points, left, top, width, height } = polyGeometry(d, d.phase);
    return (
      "M" +
      points
        .map(([x, y]) => [
          ((x - left) * d.w) / width,
          ((y - top) * d.h) / height,
        ])
        .join("L") +
      "Z"
    );
  }
  return primitivePath(d);
}
function primitiveControls(box, d) {
  const rect = d.kind === "rect";
  const store = () => {
    const params = rect
      ? { corners: d.corners, independent: d.independent }
      : { oval: d.oval, openPath: d.openPath };
    primitiveDefaults.set(d.kind, clone(params));
    updateArt(d);
  };
  if (rect) {
    const corners = d.corners ?? Array(4).fill(d.radius ?? 0);
    const names = d.independent
      ? ["Top left", "Top right", "Bottom right", "Bottom left"]
      : ["Corner radius"];
    names.forEach((name, i) =>
      field(
        name,
        corners[i],
        (n) => {
          if (d.independent) corners[i] = n;
          else corners.fill(n);
          d.corners = corners;
          store();
        },
        "number",
      ),
    );
    button(box, d.independent ? "Lock corners" : "Unlock corners", () => {
      checkpoint("Toggle corner lock");
      d.independent = !d.independent;
      d.corners = d.independent ? corners : corners.fill(corners[0]);
      store();
      refresh();
    });
  } else {
    const oval = d.oval ?? { start: 0, end: 360, inner: 0 };
    for (const [key, title, max] of [
      ["start", "Start angle", 360],
      ["end", "End angle", 360],
      ["inner", "Inner radius %", 99],
    ])
      field(
        title,
        oval[key],
        (n) => {
          oval[key] = Math.max(0, Math.min(max, n));
          d.oval = oval;
          store();
        },
        "number",
      );
    button(box, d.openPath ? "Close path" : "Open path", () => {
      checkpoint("Open or close oval");
      d.oval = oval;
      d.openPath = !d.openPath;
      if (d.openPath && !d.outline) d.outline = 1;
      store();
      refresh();
    });
  }
  button(box, "Reset primitive", () => {
    checkpoint("Reset primitive");
    if (d.primitiveSize) [d.w, d.h] = d.primitiveSize;
    delete d.primitiveSize;
    delete d.corners;
    delete d.independent;
    delete d.radius;
    delete d.oval;
    delete d.openPath;
    primitiveDefaults.delete(d.kind);
    updateArt(d);
    refresh();
  });
  button(box, "Convert to path", () => {
    checkpoint("Convert to path");
    const nodes = pullNodes(d);
    if (nodes) {
      d.anchors = nodes;
      d.penClosed = true;
    }
    if (rect) d.corners ??= Array(4).fill(d.radius ?? 0);
    else d.oval ??= { start: 0, end: 360, inner: 0 };
    updateArt(d);
    d.kind = "path";
    delete d.primitiveSize;
    delete d.radius;
    delete d.corners;
    delete d.independent;
    delete d.oval;
    refresh();
  });
}
function updateArt(d) {
  if (d.kind === "path") d.art[0][5] = d.fill;
  if (d.corners || d.oval || d.kind === "polystar") {
    d.art = [["vector", 0, 0, d.w, d.h, d.fill, primitiveSvg(d)]];
    return;
  }
  if (d.combined) {
    let start = 0;
    d.art = d.combined.map(({count,fill,stroke,ink}) => {
      const loops = d.polygons.slice(start, start + count);
      start += count;
      return ["paint", 0, 0, loops.map(poly => poly.map(([x,y]) => [x*d.w,y*d.h])), 0, fill, stroke, ink];
    });
    return;
  }
  if (d.kind === "paint")
    d.art = [
      [
        "paint",
        0,
        0,
        d.polygons.map((poly) => poly.map(([a, b]) => [a * d.w, b * d.h])),
        0,
        d.fill + (d.traceAlpha ?? ""),
      ],
    ];
  if (d.kind === "rect" || d.kind === "ellipse")
    d.art = [[d.kind, 0, 0, d.w, d.h, d.fill, d.radius ?? 0]];
  if (d.points && d.profile === "custom") {
    d.art = [["paint", 0, 0, [widthOutline(d)], 0, d.fill]];
    return;
  }
  if (d.points)
    d.art = [
      [
        "stroke",
        0,
        0,
        d.points.map(([x, y]) => [x * d.w, y * d.h]),
        d.stroke,
        d.fill,
        0,
        d.profile,
        d.samples,
        d.quadratic,
        !!d.pencilMode && !d.quadratic,
      ],
    ];
  if (d.kind === "circle")
    d.art = [["circle", d.w / 2, d.w / 2, d.w / 2, d.fill]];
}
function move(p, x, y) {
  if (p.keys) {
    const v = pose(p, session.frame);
    if (v.channels) v.channels = [...new Set([...v.channels, "x", "y"])];
    p.keys[session.frame] = { ...v, x, y, visible: true };
  } else {
    p.x = x;
    p.y = y;
  }
}
function options(title, initial, choices, apply) {
  const label = document.createElement("label"),
    select = document.createElement("select");
  label.textContent = title;
  label.className = "wide";
  for (const [key, name] of Object.entries(choices))
    select.add(new Option(name, key));
  if (title === "Typeface") {
    const group = document.createElement("optgroup");
    group.label = "Google Fonts · Most popular";
    for (const name of typefaces) group.append(new Option(name, name));
    select.append(group);
  }
  select.setAttribute("aria-label", title);
  select.value = initial;
  select.onchange = () => editInspector(apply, select.value, "Set " + title);
  label.append(select);
  $("properties").append(label);
}
async function framePicker(grid, p, start, keyed = false) {
  const copy = canvasScene();
  copy.root = p.symbol;
  const d = copy.symbols[p.symbol],
    container = document.createElement("div");
  copy.width = 144;
  copy.height = 96;
  const player = await createPlayer({
    container,
    images: session.images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    const w = d.w ?? session.scene.width,
      h = d.h ?? session.scene.height;
    const scale = Math.min(136 / w, 88 / h);
    player.root.scaleX = player.root.scaleY = scale;
    player.root.x = (144 - w * scale) / 2 - (d.left ?? 0) * scale;
    player.root.y = (96 - h * scale) / 2 - (d.top ?? 0) * scale;
    grid.replaceChildren();
    for (let i = start; i < Math.min(start + 9, d.frames + 1); i++) {
      player.root.enter(i);
      player.resize();
      const label = Object.keys(d.labels ?? {}).find(
        (key) => d.labels[key] === i,
      );
      const text = label ? i + " · " + label : String(i);
      const tile = button(
        grid,
        text,
        () => {
          checkpoint("Pick graphic frame");
          if (keyed) {
            p.sync = "single";
            (p.drawings ??= {})[session.frame] = i;
          } else {
            delete p.videoHold;
            p.start = i;
          }
          refresh();
        },
        i === (keyed ? graphicFrame(p, session.frame, d.frames) : p.start ?? 1),
      );
      if (p.sync && p.videoTrim)
        tile.disabled = i < p.videoTrim[0] || i > p.videoTrim[1];
      tile.title = "Choose frame " + text;
      const thumb = document.createElement("canvas");
      thumb.width = 144;
      thumb.height = 96;
      thumb
        .getContext("2d")
        .drawImage(container.querySelector("canvas"), 0, 0, 144, 96);
      tile.prepend(thumb);
    }
    if (start > 1)
      button(grid, "Earlier", () => framePicker(grid, p, start - 9, keyed));
    if (start + 9 <= d.frames)
      button(grid, "Later", () => framePicker(grid, p, start + 9, keyed));
  } finally {
    player.destroy();
  }
}

function showInspector() {
  inspect();
  organizeInspector(
    toolPanels[session.tool] ?? current()?.name,
    session.path.length,
    current() && symbol(current()),
  );
}
function editInspector(change, value, label = "Edit motion curve") {
  if (toolPanels[session.tool]) {
    change(value);
    if (session.tool === "pencil" || session.tool === "brush" || session.tool === "eraser" || session.tool === "bucket" || session.tool === "inkBottle") autosave();
    showInspector();
    return;
  }
  checkpoint(label);
  change(value);
  refresh();
}

const interval = (a, b) =>
  Array.from({ length: Math.abs(b - a) + 1 }, (_, j) => Math.min(a, b) + j);

// Keep the playback display list flat. The editor stores folder headers at
// insertion positions and records the containing folder on each direct child.
const timelineTracks = () =>
  Array.from($("rows").querySelectorAll(":scope > .track")).sort(
    (a, b) => a.dataset.index - b.dataset.index,
  );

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
    const end = def.quadratic ? b : { x: (c.x + b.x) / 2, y: (c.y + b.y) / 2 };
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
    if (key.rove && i < times.length - 1 && key.tween && p.keys[times[i - 1]].tween)
      continue;
    if (i > start + 1) {
      const path = motionTable(p, times.slice(start, i + 1));
      if (path.length > 1) spans.push({ first: times[start], last: times[i], path });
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
    if (p.followWidth && d.profile === "custom") p.guideWidths = d.widthPoints;
    if (p.followColor && d.fill) {
      const stops = d.gradientStops ?? [
        { offset: 0, color: d.fill },
        { offset: 1, color: d.gradient ? d.endColor ?? "#ffffff" : d.fill },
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
function refresh(mode) {
  if (session.drag?.pull) choose("select");
  cancelBone();
  if (
    session.pen?.owner &&
    (session.pen.owner !== current() || !symbol(session.pen.owner).anchors || session.pen.owner.hidden || session.pen.owner.locked)
  )
    choose("select");
  for (const d of Object.values(session.scene.symbols))
    if (d.extending) d.w = extendingWidth(d, d.text);
  updateGuides();
  if (session.root.autoBounds && session.items.length) {
    const { x, y, w, h } = layerBounds(session.items);
    Object.assign(session.root, { left: x, top: y, w, h });
  }
  const crumbs = $("crumbs");
  crumbs.replaceChildren();
  session.path.forEach((id, index) => {
    const el = button(
      crumbs,
      index === 0
        ? sceneList(session.scene.symbols[session.scene.root]).findLast(
            (s) => s.start <= (session.path.length === 1 ? session.frame : 1),
          ).name
        : "›  " + (session.scene.symbols[id].title ?? id),
      () => navigate(session.path.slice(0, index + 1)),
    );
    el.disabled = index === session.path.length - 1;
  });
  $("surface").classList.toggle(
    "isolated",
    session.path.length > 1 && !session.contexts[session.path.length - 1],
  );
  $("surface").classList.toggle("centerOrigin", !!session.root.autoBounds);
  $("name").value = session.doc.name;
  const soundCue = cueAt(session.frame, "");
  $("cue").value = soundCue?.id ? "custom" : (soundCue ?? 0);
  $("cue").disabled = !!session.root.stateButton && session.frame === 4;
  updateHistory();
  $("duration").textContent = "/ " + session.root.frames + "  ·  " + session.scene.fps + " fps";
  $("frame").max = session.root.frames;
  $("frame").value = session.frame;
  readMarker();
  if (mode === "playhead") {
    movePlayhead();
    $("rows").querySelector(".layerHead > button").textContent =
      sceneList(session.root).findLast(s => s.start <= session.frame).name;
    showInspector();
    paint(true);
    autosave();
    return;
  }
  renderLibrary();

  showInspector();
  timeline();
  paint();
  autosave();
}
$("frame").onchange = (e) => {
  session.frame = Math.max(1, Math.min(session.root.frames, Math.round(+e.target.value)));
  refreshPlayhead();
};

let registration;
for (const vertical of ["Top", "Middle", "Bottom"]) {
  for (const horizontal of ["left", "center", "right"]) {
    const index = $("registration").childElementCount;
    const tile = button($("registration"), "", () => {
      registration = index;
      for (const b of $("registration").children)
        b.classList.toggle("active", b === tile);
    });
    tile.type = "button";
    tile.setAttribute("aria-label", vertical + " " + horizontal);
  }
}
function symbolMode() {
  return $("clipType").value === "loop" ? "loop" : "";
}
function finishConversion() {
  if ($("clipType").value === "button") {
    const p = current(),
      base = symbol(p);
    const id = "button" + crypto.randomUUID().slice(0, 8);
    session.scene.symbols[id] = {
      ...base,
      stateButton: true,
      frames: 4,
      labels: { Up: 1, Over: 2, Down: 3, Hit: 4 },
      children: [
        {
          name: "face",
          symbol: p.symbol,
          x: 0,
          y: 0,
          keys: {
            1: { visible: true },
            2: { visible: true },
            3: { visible: true },
            4: { visible: true },
          },
        },
      ],
    };
    base.title += " artwork";
    p.symbol = id;
  }
  refresh();
}
function layerBounds(layers, poses = resolvedPoses()) {
  const corners = [];
  for (const layer of layers) {
    const b = bounds(layer, poses[session.items.indexOf(layer)]);
    for (const x of [0, b.w])
      for (const y of [0, b.h]) {
        const pt = b.matrix.transformPoint({ x, y });
        corners.push({ x: b.x + pt.x, y: b.y + pt.y });
      }
  }
  const xs = corners.map((c) => c.x),
    ys = corners.map((c) => c.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  return { x, y, w, h };
}
function groupLayers(layers) {
  const { x, y, w, h } = layerBounds(layers);
  const symbol = "group" + crypto.randomUUID().slice(0, 8);
  const origin = {
    pivotX: (w * (registration % 3)) / 2,
    pivotY: (h * Math.floor(registration / 3)) / 2,
    sync: symbolMode(),
  };
  const name = current().name;
  const children = clone(layers);
  for (const child of children) {
    child.x ??= 0;
    child.y ??= 0;
    for (const v of [child, ...Object.values(child.keys ?? {})]) {
      if (v.x !== undefined) v.x -= x;
      if (v.y !== undefined) v.y -= y;
    }
    if (child.track && ["x", "y"].includes(child.track[0])) {
      const offset = child.track[0] === "x" ? x : y;
      child.track[3] -= offset;
      child.track[4] -= offset;
    }
  }
  session.scene.symbols[symbol] = {
    frames: session.root.frames,
    title: $("clipName").value,
    w,
    h,
    children,
    registration: origin,
  };
  const front = session.items.indexOf(layers.at(-1));
  session.selected = front - layers.length + 1;
  for (const layer of layers) session.items.splice(session.items.indexOf(layer), 1);
  session.items.splice(session.selected, 0, { name, symbol, x, y, ...origin });
  finishConversion();
}
function openSymbolDialog(empty) {
  $("symbolHeading").textContent = empty ? "New symbol" : "Convert to symbol";
  $("registrationLabel").hidden = $("registration").hidden = empty;
  $("clipType").value = "";
  $("groupBox").hidden = empty || session.items.length === 1;
  $("symbolDialog").showModal();
  $("clipName").select();
}
$("newSymbol").onclick = () => {
  stop();
  $("clipName").value = "Symbol " + Object.keys(session.scene.symbols).length;
  openSymbolDialog(true);
};
$("symbolForm").onsubmit = (event) => {
  event.preventDefault();
  if ($("registration").hidden) {
    $("symbolDialog").close();
    checkpoint("Create symbol");
    const id = "symbol" + crypto.randomUUID().slice(0, 8);
    const stateButton = $("clipType").value === "button";
    session.scene.symbols[id] = {
      title: $("clipName").value,
      autoBounds: true,
      frames: stateButton ? 4 : 1,
      stateButton,
      labels: stateButton ? { Up: 1, Over: 2, Down: 3, Hit: 4 } : {},
      registration: { sync: symbolMode() },
      children: [],
    };
    navigate([...session.path, id]);
    return;
  }
  const layers = session.items.filter(
    (item, i) => $("members").children[i].firstChild.checked,
  );
  if (layers.length > 1) {
    const names = new Set(layers.map((p) => p.name));
    for (const layer of session.items) {
      for (const ref of [
        layer.mask,
        layer.motionGuide,
        ...armatureReferences.map((key) => layer.ik?.[key]),
      ]) {
        if (ref && names.has(layer.name) !== names.has(ref)) {
          $("groupError").textContent =
            "Include the entire rig or mask in the selection.";
          return;
        }
      }
    }
  }
  $("symbolDialog").close();
  checkpoint("Convert to symbol");
  if (layers.length > 1) return groupLayers(layers);
  const p = current(),
    d = symbol(p),
    id = "symbol" + crypto.randomUUID().slice(0, 6);
  const { w, h } = bounds(p);
  const left = d.left ?? 0,
    top = d.top ?? 0;
  const pivotX = left + ((registration % 3) * w) / 2,
    pivotY = top + (Math.floor(registration / 3) * h) / 2;
  const sync = symbolMode();
  session.scene.symbols[id] = {
    frames: 1,
    labels: {},
    title: $("clipName").value,
    w,
    h,
    left,
    top,
    registration: { pivotX, pivotY, sync },
    children: [
      {
        name: "content",
        symbol: p.symbol,
        x: 0,
        y: 0,
        start: p.start,
        sync: p.sync,
        videoTrim: p.videoTrim,
        videoHold: p.videoHold,
        videoCues: p.videoCues,
      },
    ],
  };
  // Compensate in parent coordinates before replacing the transform origin.
  const snapshots = Object.keys(p.keys ?? {}).map((f) => [
    p.keys[f],
    pose(p, +f),
  ]);
  snapshots.push([p, pose({ ...p, keys: undefined }, 1)]);
  for (const [key, v] of snapshots) {
    const anchor = placementMatrix(v, p).transformPoint({
      x: pivotX,
      y: pivotY,
    });
    key.x = anchor.x - pivotX;
    key.y = anchor.y - pivotY;
  }
  Object.assign(p, { symbol: id, pivotX, pivotY, sync });
  delete p.start;
  delete p.videoTrim;
  delete p.videoHold;
  delete p.videoCues;
  finishConversion();
};
function insert(mode) {
  if (session.root.stateButton && mode === "extend") return;
  if (mode !== "extend" && current()?.locked) return;
  if (mode === "convert") {
    if (!current()) return;
    stop();
    $("clipName").value = current().name + " clip";
    $("clipType").value = "";
    $("registration").firstElementChild.click();
    $("groupBox").open = false;

    $("groupError").textContent = "";
    $("members").replaceChildren();
    for (const layer of session.items) {
      const label = document.createElement("label"),
        check = document.createElement("input");
      check.type = "checkbox";
      check.checked = layer === current() || (session.selectedLayers.has(layer) && !layer.locked);
      check.disabled = layer === current() || !!layer.locked;
      label.append(check, layer.name);
      $("members").append(label);
    }
    openSymbolDialog(false);
    return;
  }
  checkpoint({ extend: "Insert frame", key: "Insert keyframe", empty: "Insert blank keyframe", tween: "Create tween" }[mode]);
  if (mode === "extend") {
    session.root.frames++;
    for (const p of session.items) {
      if (p.drawings) shiftAfter(p.drawings);
      if (p.syncOffsets) shiftAfter(p.syncOffsets);
      if (p.keys) shiftAfter(p.keys);
      if (p.frameMarkers) shiftAfter(p.frameMarkers);
      if (p.show) p.show = p.show.map((f) => (f > session.frame ? f + 1 : f));
      if (p.track) for (const i of [1, 2]) if (p.track[i] > session.frame) p.track[i]++;
    }
    if (session.root.sceneStarts) shiftAfter(session.root.sceneStarts);
    shiftAfter(session.actions);
    if (session.root.cues) shiftAfter(session.root.cues);
    for (const n in session.root.labels) if (session.root.labels[n] > session.frame) session.root.labels[n]++;
    session.frame++;
  } else if (current()) {
    const p = current(),
      v = pose(p, session.frame);
    if (!p.keys) {
      const [first, last] = p.show ?? [1, session.root.frames];
      const keys = { [first]: pose(p, first) };
      if (last < session.root.frames) keys[last + 1] = pose(p, last + 1);
      p.keys = keys;
    }
    delete p.track;
    delete v.channels;
    p.keys[session.frame] = {
      ...v,
      visible: mode !== "empty",
      tween: mode === "tween",
    };
  }
  refresh();
}
for (const id of ["extend", "key", "empty", "convert", "tween"])
  $(id).onclick = () => insert(id);

document.onkeydown = (e) => {
  if (!$("work").hidden && !document.querySelector("dialog[open]") &&
      (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if ($("save").disabled) return;
    e.target.blur?.();
    return $(e.shiftKey ? "saveAs" : "save").click();
  }
  if (
    $("work").hidden ||
    document.querySelector("dialog[open]") ||
    e.target.matches("input,textarea")
  )
    return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
    e.preventDefault();
    return $("findReplace").click();
  }
  if (session.guideDrag && e.key === "Escape") return renderGuides();
  if ((e.ctrlKey || e.metaKey) && e.key === "'") {
    e.preventDefault();
    return $("grid").click();
  }
  if (session.tool === "bone" && e.key === "Escape") return choose("select");
  if (session.drag?.pull && e.key === "Escape") return $("surface").onpointercancel();
  if (session.selectionGesture && e.key==="Escape") return choose("select");
  if (session.selectionGesture?.polygon && e.key==="Enter") {
    e.preventDefault();
    return finishSelection();
  }
  if (session.pen && ["Escape", "Enter"].includes(e.key)) {
    e.preventDefault();
    return choose("select");
  }
  if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
      !e.target.matches("select,[contenteditable=true]")) {
    if (e.key === "l") choose("lasso");
    if (e.key === "p") choose("pen");
    if (e.key === "b") choose("brush");
    if (e.key === "e") choose("eraser");
    if (e.key === "s") choose("inkBottle");
    if (e.key === "k") choose("bucket");
    if (e.key === "i") choose("eyedropper");
    const transport = { Home: "rewind", End: "last", ",": "back", ".": "forward", Enter: "once" }[e.key];
    if (transport && !(e.key === "Enter" && e.target.closest("button,a"))) {
      e.preventDefault();
      if (!e.repeat || transport !== "once") controlPlayback(transport);
      return;
    }
  }
  if (e.key === "j" && !e.ctrlKey && !e.metaKey && !e.altKey)
    mergeDrawing.click();
  if (e.key === "q" && !e.ctrlKey && !e.metaKey && !e.altKey)
    $("freeTransform")?.click();
  if (e.key === "y") choose("pencil");
  if (e.key === "v") choose("select");
  const mode = { F5: "extend", F6: "key", F7: "empty", F8: "convert" }[e.key];
  if (mode) {
    e.preventDefault();
    if (mode === "convert" && (e.ctrlKey || e.metaKey)) $("newSymbol").click();
    else if (mode === "extend" && e.shiftKey) removeFrame();
    else if (mode === "key" && e.shiftKey) clearKey();
    else insert(mode);
  }
};

const transportMenu = document.createElement("dialog");
transportMenu.setAttribute("aria-label", "Playback controls");
document.body.append(transportMenu);

function point(e, snap = true) {
  const rect = $("surface").getBoundingClientRect(),
    m = contextMatrix();
  const local = m
    .inverse()
    .transformPoint({
      x: ((e.clientX - rect.left) * session.scene.width) / rect.width,
      y: ((e.clientY - rect.top) * session.scene.height) / rect.height,
    });
  if (!snap) return {
    x: Math.round(local.x) - offset("width"),
    y: Math.round(local.y) - offset("height"),
  };
  const scale = rect.width / session.scene.width;
  return {
    x: snappedCoordinate("x",local.x,offset("width"),scale,m),
    y: snappedCoordinate("y",local.y,offset("height"),scale,m),
  };
}
// Context clicks must not start dragging, drawing or scrubbing.
const stageMenu = document.createElement("dialog");
stageMenu.id = "stageMenu";
stageMenu.setAttribute("aria-label", "Stage commands");
document.body.append(stageMenu);
const macControlClick = (e) => e.ctrlKey && /Mac/.test(navigator.platform);
for (const id of ["mat", "rows"])
  $(id).addEventListener(
    "pointerdown",
    (e) => {
      if (e.button === 2 || macControlClick(e)) e.stopPropagation();
    },
    true,
  );
for (const menu of [
  stageMenu,
  transportMenu,
  $("frameMenu"),
  $("layerMenu"),
  $("folderMenu"),
  $("timelineMenu"),
  $("libraryMenu"),
]) {
  menu.classList.add("contextPopup");
  menu.addEventListener("click", (e) => {
    if (e.target !== menu) return;
    const b = menu.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      menu.close();
  });
  menu.addEventListener("contextmenu", (e) => {
    if (!e.target.closest("input")) {
      e.preventDefault();
      menu.close();
    }
  });
  menu.addEventListener("keydown", (e) => {
    if (
      e.target.matches("input") ||
      !["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)
    )
      return;
    const choices = Array.from(menu.querySelectorAll("button:enabled")).filter(
      (el) => el.getClientRects().length,
    );
    if (!choices.length) return;
    e.preventDefault();
    const n = choices.indexOf(document.activeElement);
    const k =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? choices.length - 1
          : (n + (e.key === "ArrowUp" ? -1 : 1) + choices.length) %
            choices.length;
    choices[k].focus();
  });
}
function showContext(menu, event) {
  event.preventDefault();
  menu.style.left = menu.style.top = "0px";
  menu.showModal();
  menu.scrollTop = 0;
  const box = menu.getBoundingClientRect();
  const origin = event.target.getBoundingClientRect();
  const x = event.clientX || origin.left,
    y = event.clientY || origin.bottom;
  menu.style.left = Math.max(6, Math.min(x, innerWidth - box.width - 6)) + "px";
  menu.style.top =
    Math.max(6, Math.min(y, innerHeight - box.height - 6)) + "px";
}
$("mat").oncontextmenu = (e) => {
  e.preventDefault();
  stop();
  const { x, y } = point(e, false);
  session.selected = $("surface").contains(e.target) ? stageIndex(x, y) : -1;
  const p = current();
  const chosen = session.selectedRows.includes(session.selected) ? new Set(session.selectedRows.map(i => session.items[i])) : session.selectedLayers;
  refresh();
  stageMenu.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = p?.name ?? "Stage";
  stageMenu.append(heading);
  function command(label, fn, disabled = false) {
    button(stageMenu, label, () => {
      stageMenu.close();
      fn();
    }).disabled = disabled;
  }
  const tree = folderTree();
  function find(node) {
    if (node.value === p) return node;
    for (const c of node.children ?? []) {
      const match = find(c);
      if (match) return match;
    }
  }
  const node = p ? find(tree) : tree;
  function edit(op) {
    session.folderSelection = { tree, node, branches: p ? [node] : [] };
    layerCommand(op);
  }
  if (p) {
    const d = symbol(p);
    if (!d.field && !d.button && !d.video && !d.inlineArt)
      command("Edit in place", editInPlace);
    command("Convert to symbol", () => insert("convert"));
    command("Copy", () => edit("Copy"));
    command("Cut", () => edit("Cut"));
    command("Duplicate", () => edit("Duplicate"));
    command("Delete", () => edit("Delete"));
    if (chosen.has(p) && chosen.size > 1) combineMenu(stageMenu, () => chosen);
  } else {
    command("Undo", () => $("undo").click(), !canUndo());
    command("Redo", () => $("redo").click(), !canRedo());
    command("New symbol", () => $("newSymbol").click());
  }
  command("Paste", () => edit("Paste"), !session.layerClipboard);
  command("Actions", () => openActions(false));
  command("Test Movie", () => compile(false));
  showContext(stageMenu, e);
};
// Swatches are copied into a draft. Cancel leaves the drawing defaults,
// any shared shape definition and the document palette untouched.
function colorDialog() {
  stop();
  const dialog = $("swatchDialog");
  const p = current(), d = p && symbol(p);
  const selected = $("swatchSelection");
  selected.disabled = !d || !!p.locked ||
    !["rect","circle","ellipse","polystar","path","paint"].includes(d.kind);
  selected.checked = !selected.disabled;
  const palette = clone(session.doc.swatches ?? []);
  const target = $("swatchTarget");
  let index = -1;
  const get = key => ({
    color: $(key+"Chip").value,
    opacity: $(key+"Opacity").valueAsNumber / 100,
  });
  const set = (key, {color,opacity}) => {
    $(key+"Hex").value = $(key+"Chip").value = color;
    $(key+"Opacity").value = Math.round(opacity * 100);
  };
  function update() {
    const style = selected.checked ? d : session.doc.paintDefaults;
    set("fill",{color:selected.checked ? d.fill : $("paint").value,opacity:style?.fillOpacity ?? 1});
    set("line",{color:style?.lineColor ?? "#000000",opacity:style?.lineOpacity ?? 1});
    $("swatchWidth").value = style?.outline ?? 0;
  }
  function grid() {
    $("swatchGrid").replaceChildren();
    $("swatchDuplicate").disabled = $("swatchRemove").disabled = index < 0;
    palette.forEach((entry,i)=>{
      const tile = document.createElement("button");
      tile.type="button";
      tile.title=entry.color + " · " + Math.round(entry.opacity*100) + "%";
      tile.style.setProperty("--chip",entry.color);
      tile.style.setProperty("--opacity",entry.opacity);
      tile.setAttribute("aria-pressed",String(index===i));
      tile.onclick=()=>{
        index=i;
        set(target.value,entry);
        grid();
      };
      $("swatchGrid").append(tile);
    });
  }
  for (const key of ["fill","line"]) {
    const chip=$(key+"Chip"), hex=$(key+"Hex");
    chip.oninput=()=>{hex.value=chip.value;target.value=key;};
    hex.oninput=()=>{
      target.value=key;
      if (hex.validity.valid) chip.value="#"+hex.value.replace("#","");
    };
  }
  $("swatchAdd").onclick=()=>{
    if (!$("swatchForm").reportValidity()) return;
    index=palette.push(get(target.value))-1;
    grid();
  };
  $("swatchDuplicate").onclick=()=>{
    index=palette.push(clone(palette[index]))-1;
    grid();
  };
  $("swatchRemove").onclick=()=>{
    palette.splice(index,1);
    index=-1;
    grid();
  };
  $("defaultColors").onclick=()=>{
    set("fill",{color:"#ffffff",opacity:1});
    set("line",{color:"#000000",opacity:1});
    $("swatchWidth").value=1;
  };
  $("swapColors").onclick=()=>{
    const fill=get("fill");
    set("fill",get("line"));
    set("line",fill);
  };
  selected.onchange=update;
  $("swatchForm").onsubmit=e=>{
    e.preventDefault();
    const fill=get("fill"), line=get("line");
    checkpoint("Edit swatches");
    session.doc.swatches=palette;
    session.doc.paintDefaults={
      fill:fill.color, fillOpacity:fill.opacity, lineColor:line.color,
      lineOpacity:line.opacity, outline:$("swatchWidth").valueAsNumber,
    };
    $("paint").value=fill.color;
    if (selected.checked) {
      Object.assign(d,session.doc.paintDefaults);
      for (const key of ["gradient","gradientStops","gradientFocal","gradientAxis","bitmapFill","traceAlpha"])
        delete d[key];
      updateArt(d);
    }
    dialog.close();
    refresh();
  };
  update();
  grid();
  dialog.showModal();
}
$("swatchButton").onclick=colorDialog;

function stageIndex(x,y, at = session.frame) {
    const poses = resolvedPoses(at);
    return session.items.findLastIndex((p, i) => {
      if (p.locked || p.hidden || symbol(p).boneControl) return false;
      const b = bounds(p, poses[i]),
        local = b.matrix.inverse().transformPoint({ x: x - b.x, y: y - b.y });
      const d = symbol(p);
      const accuracy = session.doc.pencil?.accuracy ?? "default";
      if ((accuracy !== "default" && (d.points || d.outline)) || d.recognized)
        return b.visible && Number.isFinite(local.x) && clickArtwork(p, d, local, accuracy);
      if (d.brushClip?.parents || p.erasures || d.lineCap || d.lineJoin || d.lineScaleMode || d.profile === "custom")
        return b.visible && hasArtwork(p, "normal", local.x + (d.left ?? 0), local.y + (d.top ?? 0));
      if (!b.shape && (d.oval || d.corners || d.kind === "path" || d.kind === "polystar")) {
        const probe = document.createElement("canvas").getContext("2d");
        const path = new Path2D(d.art[0][6]);
        local.x += d.left ?? 0;
        local.y += d.top ?? 0;
        probe.lineWidth = d.outline;
        return (
          b.visible &&
          ((!d.openPath && probe.isPointInPath(path, local.x, local.y)) ||
            (d.outline && probe.isPointInStroke(path, local.x, local.y)))
        );
      }
      if (b.shape || d.kind === "paint") {
        const polygons = b.shape
          ? shapePolygons(b.shape, d)
          : d.art.flatMap(op => op[3]);
        const probe = document.createElement("canvas").getContext("2d");
        return (
          b.visible &&
          (!d.brushClip || probe.isPointInPath(brushBoundary(d.brushClip), local.x, local.y)) &&
          probe.isPointInPath(paintPath(polygons), local.x, local.y)
        );
      }
      if (d.pencilMode && !d.quadratic) {
        const path = new Path2D();
        for (const pt of d.art[0][3]) path.lineTo(...pt);
        const probe = document.createElement("canvas").getContext("2d");
        probe.lineWidth = d.stroke + 8;
        return b.visible && probe.isPointInStroke(path, local.x, local.y);
      }
      if (d.quadratic) {
        const path = new Path2D(),
          [a, c, z] = d.art[0][3];
        path.moveTo(...a);
        path.quadraticCurveTo(...c, ...z);
        const probe = document.createElement("canvas").getContext("2d");
        probe.lineWidth = d.stroke + 8;
        return b.visible && probe.isPointInStroke(path, local.x, local.y);
      }
      return (
        b.visible &&
        local.x >= 0 &&
        local.x <= b.w &&
        local.y >= 0 &&
        local.y <= b.h
      );
    });
}

const selectionOverlay = $("selectionOverlay");
function selectionOutline(pts) {
  selectionOverlay.setAttribute("viewBox",[-offset("width"),-offset("height"),session.scene.width,session.scene.height].join(" "));
  selectionOverlay.firstElementChild.setAttribute("d",pts);
}

const { controlPlayback, setPlaybackRange, stop } = createTransport(session, {
  canvasScene, paint, button, refresh, transportMenu, showContext, stopScrubbing: () => stopScrubbing(), movePlayhead: () => movePlayhead(), refreshPlayhead: () => refreshPlayhead(),
});
const { updateHistory, showHistory, recordStep, checkpoint, undo, canUndo, canRedo, resetHistory } = createHistory(session, {
  snapshot, restoreSnapshot, choose, button, refresh, stop,
});
const { download, autosave } = createProjectSave(session, {
  checkpoint, serializeProject, canvasScene, refresh, stop,
});
const { readMarker, markCell, markerRange, writeMarkers, retimeMarkers, duplicateMarkers, shiftAfter, removeFrame, clearKey } = createFrameMarkers(session, {
  symbol, current, checkpoint, refresh,
});
setupFindReplace(session, {
  typefaces, loadTypeface, checkpoint, refresh, stop,
});
const { folderTree, saveTree } = createLayerTree(session, {
  current, refresh,
});
const { resolvedPoses, boneReferences, armatureReferences, releaseBranches, branchControls, usesBone, shiftArmaturePose, boneTiming, keyJoint, degrees } = createArmatures(session, {
  $, clone, note, checkpoint, choose, button, field, options, folderTree, saveTree, refresh, retimeMarkers,
});
const { slideFields, cancelBone, beginBone, finishBone, jointOverlay } = createBoneTool(session, {
  $, note, symbol, current, snapshot, recordStep, checkpoint, restoreSnapshot, resolvedPoses, usesBone, keyJoint, degrees, offset, paint, button, field, options, refresh, stop, point, stageMenu, showContext, stageIndex,
});
const { layout, paintRulers, renderGuides, snappedCoordinate } = createStageGuides(session, {
  $, checkpoint, contextMatrix, offset, refresh, stop, point,
});
const { framePitch, fittingTimeline, updateRuler, rulerObserver, previewCell, updatePreviews } = createTimelineRuler(session, {
  $, canvasScene, timelineTracks, layerBounds,
});
const { stopScrubbing, scrubStart, movePlayhead, refreshPlayhead, markerStart, onionRange, onionDefaults } = createPlayhead(session, {
  $, note, checkpoint, paint, framePitch, refresh, setPlaybackRange, stop,
});
const { cuesAt, cueAt, writeCue, detachSoundLayer, soundUses, soundType, showAudio, resetSound } = setupSoundEditor(session, {
  $, clone, note, current, checkpoint, serializeProject, button, refresh, stop,
});
const { openProject } = setupProjects(session, {
  typefaces, loadTypeface, showHistory, bind, choose, missingVideo, stagePreview, primitiveDefaults, refresh, stop, resetSound, resetHistory,
});
const { saveLegacy, quickMovie, chooseMovie, renderMovie, rasterize, exportSvg, renderJob } = createPublishing(session, {
  serializeProject, missingVideo, openProject, canvasScene, download, stop,
});
const { reverseEase, reverseFrames, captureFrames, replaceFrames, frameSounds, captureTrack, clearSounds, placeSounds, blockedSounds, soundConflict, pasteLayer, drawingRange } = createFrameRanges(session, {
  clone, symbol, interval, markerRange, writeMarkers, cueAt, writeCue,
});
const { keySilhouette, shapeControls, shapeHintControls, drawHints } = createShapeHints(session, {
  $, note, symbol, current, checkpoint, button, field, options, refresh, stop, point,
});
const { fitVideo, trimVideo, videoMarkers } = createVideoEditor(session, {
  $, checkpoint, download, button, field, refresh,
});
const { hasSoundtrack, soundtrackHint, chooseVideo } = setupVideoImport(session, {
  checkpoint, place: (...args) => place(...args), refresh, cueAt, writeCue, soundUses, fitVideo,
});
const { place, navigate, recursive, duplicateDefinition, assetRefs, renderLibrary } = createLibrary(session, {
  symbol, current, checkpoint, bind, choose, serializeProject, canvasScene, editInPlace, button, refresh, stop, point, showContext, previewCell, soundType, showAudio, hasSoundtrack, soundtrackHint, chooseVideo,
});
const { motionTable, motionControls, drawMotion } = createMotionPath(session, {
  $, clone, note, current, checkpoint, choose, paint, button, showInspector, guideTable, pathDistances, refresh, stop, point,
});
const { gradientShapes, applyLinearGradient, startGradient, gradientControls, gradientGeometry, setGradientAxis, drawGradientHandles } = createGradientTool(session, {
  $, note, symbol, current, snapshot, restoreSnapshot, recordStep, checkpoint, choose, resolvedPoses, paint, button, field, updateArt, showInspector, refresh, stop, point,
});
const { widthOutline, enableWidths, widthInspector, drawWidthHandles } = createWidthTool(session, {
  $, current, snapshot, restoreSnapshot, recordStep, checkpoint, choose, resolvedPoses, paint, button, field, updateArt, options, guideTable, refresh, stop, point,
});
const { graphSpan, propertyGraph, splitSpin, spinControls, motionChannel, curveEditor } = createMotionCurves(session, {
  clone, note, checkpoint, refreshPlayhead, paint, button, field, options, showInspector, editInspector, interval, reverseEase, refresh, stop,
});
const { layerSwitches, layerCommand, folderRows } = createTimelineLayers(session, {
  $, clone, note, symbol, current, checkpoint, boneReferences, armatureReferences, releaseBranches, button, interval, timelineTracks, folderTree, saveTree, recursive, refresh, duplicateMarkers, stop, showContext, selectionOverlay, detachSoundLayer,
});
const { frameMenu, keyControls } = createTimelineKeys(session, {
  $, clone, note, symbol, current, checkpoint, shiftArmaturePose, onionRange, button, interval, framePitch, timelineTracks, recursive, refresh, markerRange, writeMarkers, retimeMarkers, removeFrame, clearKey, stop, showContext, cueAt, reverseEase, reverseFrames, captureFrames, replaceFrames, frameSounds, captureTrack, clearSounds, placeSounds, blockedSounds, soundConflict, pasteLayer, drawingRange, splitSpin,
});
const { timeline } = createTimelineGrid(session, {
  $, current, splitter, button, frameMenu, keyControls, layerSwitches, fittingTimeline, updateRuler, rulerObserver, updatePreviews, timelineTracks, folderRows, refresh, markCell, setPlaybackRange, stop, showContext, cuesAt, cueAt,
});
const { motionTransfer, builtInMotion, colorEffectControls, filters } = createMotionPresets(session, {
  clone, note, symbol, checkpoint, download, gradientControls, transformPoint, button, field, options, replaceFrames, refresh, inspect: () => inspect(),
});
const { traceVertices, textBreakControls, bitmapTools, strokeOptions } = createBitmapTools(session, {
  $, clone, note, symbol, checkpoint, choose, button, field, updateArt, options, refresh,
});
const { sceneOrderControls } = createSceneOrder(session, {
  $, clone, note, symbol, checkpoint, button, captureFrames, refresh, setPlaybackRange, stop,
});
const { paintControls, usePaintTool, eraserSettings, eraserControls, hasArtwork, brushSettings, brushControls, brushMove, finishBrush } = createPaintTools(session, {
  $, clone, note, symbol, current, checkpoint, choose, autosave, resolvedPoses, contextMatrix, offset, button, field, paintShape, updateArt, options, showInspector, refresh, stageIndex,
});
const { drawingContours, combineMenu, subtractConvex, pieces } = createCombineTools(session, {
  note, symbol, checkpoint, usesBone, button, paintShape, primitiveSvg, updateArt, folderTree, saveTree, detachSoundLayer,
});
const { warpAllowed, warpReplace, warpSettings, warpHandles } = createWarpTool(session, {
  clone, checkpoint, roundedTransform, button, updateArt, assetRefs, refresh, drawingContours,
});
const { penNode, penPath, penOverlay, penDown, penMove, penUp, storePen, penControls } = createPenTool(session, {
  $, clone, note, symbol, checkpoint, choose, usesBone, drawPathHandles: () => drawPathHandles(), contextMatrix, button, showInspector, duplicateDefinition, assetRefs, refresh, stop, point, detachSoundLayer, getPullTool: () => pullTool,
});
const pullTool = createPullTool(session, {
  $, clone, symbol, checkpoint, penNode, penPath, storePen, warpReplace, contextMatrix, polyGeometry, refresh, point, stageIndex, selectionOutline,
});
const { pullNodes, mappedNodes, pullTarget, pullPeers, pullPreview, mirrorMergeEdit, storePull, finishPull } = pullTool;
const { penSample, pathCommands, drawingSettings, fittedPencil, clickArtwork, pencilSettings, extendStroke } = createPencilTool(session, {
  $, note, symbol, checkpoint, resolvedPoses, contextMatrix, button, field, updateArt, options, guideTable, refresh, point, hasArtwork,
});
const { redrawSelection, extendSelection, finishSelection } = createStageSelection(session, {
  $, note, current, checkpoint, choose, resolvedPoses, usesBone, beginBone, bounds, offset, onionRange, move, refresh, layerBounds, stop, point, stageIndex, selectionOutline, penSample, pencilSettings, usePaintTool, eraserSettings, brushSettings, brushMove, penDown, pullTarget, pullPeers,
});
setupStagePointer(session, {
  $, clone, current, checkpoint, choose, cancelBone, finishBone, bounds, highlight, onionRange, paint, mergeDrawing, mergePaint, primitiveDefaults, polyBox, updateArt, move, refresh, point, selectionOutline, redrawSelection, extendSelection, finishSelection, fittedPencil, extendStroke, captureFrames, replaceFrames, applyLinearGradient, startGradient, brushMove, finishBrush, penMove, penUp, pullTarget, pullPreview, finishPull,
});
const { freeSettings, drawPathHandles } = createTransformHandles(session, {
  $, clone, symbol, current, snapshot, recordStep, checkpoint, restoreSnapshot, choose, degrees, skewSlope, roundedTransform, transformPoint, anchoredTransform, bounds, paint, button, field, updateArt, options, updateGuides, refresh, stop, point, drawMotion, drawGradientHandles, drawWidthHandles, traceVertices, warpAllowed, warpSettings, warpHandles, penOverlay,
});
combineMenu($("layerMenu"), () => session.selectedLayers);
const inspect = createInspector(session, {
  $, typefaces, loadTypeface, clone, note,
  symbol, current, checkpoint, choose, saveLegacy,
  quickMovie, chooseMovie, renderMovie, rasterize, exportSvg,
  resolvedPoses, armatureReferences, releaseBranches, branchControls, usesBone,
  boneTiming, keyJoint, degrees, keySilhouette, shapeControls,
  shapeHintControls, penControls, motionControls, gradientShapes, gradientControls,
  gradientGeometry, setGradientAxis, enableWidths, widthInspector, anchoredTransform,
  freeSettings, slideFields, bounds, editInPlace, canSlice,
  sliceSettings, paint, button, field, numeric,
  polyControls, primitiveControls, updateArt, move, options,
  framePicker, customEase, graphSpan, propertyGraph, spinControls,
  motionChannel, curveEditor, motionTransfer, builtInMotion, colorEffectControls,
  filters, textBreakControls, bitmapTools, sceneOrderControls, fitVideo,
  trimVideo, videoMarkers, strokeOptions, navigate, recursive,
  duplicateDefinition, refresh, writeMarkers, duplicateMarkers, detachSoundLayer,
  clearKey, paintControls, eraserControls, brushControls, pathCommands,
  drawingSettings, pencilSettings, hasSoundtrack, soundtrackHint, chooseVideo,
});
const { openActions, compile } = setupActions(session, {
  $, note, current, checkpoint, missingVideo, download, refresh, stop,
  undoDraft: undo,
  keepNote,
});

setupMediaImports(session, { $, note, checkpoint, place, refresh });


export { openProject, renderJob, stop };
