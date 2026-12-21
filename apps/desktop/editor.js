import { createStageHandles } from "./stage-handles.js";
import { createFields } from "./property-fields.js";
import { createMergeDrawing } from "./merge-drawing.js";
import { createPrimitiveEditor } from "./primitive-editor.js";
import { createMotionGuides } from "./motion-guides.js";
import { createSymbolConversion } from "./symbol-conversion.js";
import { setupCommands } from "./editor-commands.js";
import { createContextMenus } from "./context-menus.js";
import { setupSwatches } from "./swatches.js";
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
import { organizeInspector } from "./workspace.js";
import {
  paintPath,
  shapePolygons,
  brushBoundary,
  extendingWidth,
  sceneList,
  pose,
  placementMatrix,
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
  const ghosts = $("ghosts");
  if (ghosts.hidden === enabled) ghosts.hidden = !enabled;
  const [first, last] = enabled ? onionRange() : [];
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
  // The overlay and selection share one solve. Without a rig only the
  // selected layer needs an editor pose, even on a dense exposure sheet.
  const poses = session.items.some((layer) => layer.ik) ? resolvedPoses() : null;
  jointOverlay(poses);
  drawHints();
  drawPathHandles();
  const selected = current();
  highlight(selected && !selected.hidden && bounds(selected,
    poses ? poses[session.selected] : pose(selected, session.frame),
  ));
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

function refresh(mode) {
  const version = session.doc.actionScriptVersion ?? 3;
  $("ask").disabled = version !== 3;
  $("actions").title = "Edit ActionScript " + version + ".0";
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

const { transportMenu, stageMenu, showContext } = createContextMenus();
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

const { button, field, numeric, options, framePicker } = createFields(session, {
  typefaces, canvasScene, editInspector, refresh, checkpoint: (...args) => checkpoint(...args),
});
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
  $, note, symbol, current, snapshot, recordStep, checkpoint, restoreSnapshot, usesBone, keyJoint, degrees, offset, paint, button, field, options, refresh, stop, point, stageMenu, showContext, stageIndex,
});
const { layout, paintRulers, renderGuides, snappedCoordinate } = createStageGuides(session, {
  $, checkpoint, contextMatrix, offset, refresh, stop, point,
});
const { canSlice, sliceSettings, highlight } = createStageHandles(session, {
  bounds, offset, symbol, current, button, field, refresh, point, stop, checkpoint, paintRulers,
});
const { framePitch, fittingTimeline, updateRuler, rulerObserver, previewCell, updatePreviews } = createTimelineRuler(session, {
  $, canvasScene, timelineTracks, layerBounds,
});
const mountedTracks = new Map();
const { stopScrubbing, scrubStart, movePlayhead, refreshPlayhead, markerStart, onionRange, onionDefaults } = createPlayhead(session, {
  $, note, checkpoint, paint, framePitch, refresh, setPlaybackRange, stop, mountedTracks,
});
const { cuesAt, cueAt, writeCue, detachSoundLayer, soundUses, soundType, showAudio, resetSound } = setupSoundEditor(session, {
  $, clone, note, current, checkpoint, serializeProject, button, refresh, stop,
});
const { primitiveDefaults, polyGeometry, polyControls, polyBox, primitiveSvg, primitiveControls, updateArt } = createPrimitiveEditor(session, {
  button, field, move, options, refresh, point, checkpoint,
  widthOutline: (...args) => widthOutline(...args), pullNodes: (...args) => pullNodes(...args),
});
const { mergeDrawing, paintShape, mergePaint } = createMergeDrawing(session, {
  symbol, updateArt,
  subtractConvex: (...args) => subtractConvex(...args), pieces: (...args) => pieces(...args),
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
const { openSymbolDialog } = createSymbolConversion(session, {
  bounds, symbol, current, button, refresh, layerBounds, stop, checkpoint, armatureReferences, navigate,
});
const { guideTable, pathDistances, updateGuides } = createMotionGuides(session, {
  symbol, motionTable: (...args) => motionTable(...args),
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
  $, current, splitter, button, frameMenu, keyControls, layerSwitches, fittingTimeline, updateRuler, rulerObserver, updatePreviews, mountedTracks, timelineTracks, folderRows, refresh, markCell, setPlaybackRange, stop, showContext, cuesAt, cueAt,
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

setupSwatches(session, { symbol, current, updateArt, refresh, stop, checkpoint });
setupCommands(session, {
  choose, editInPlace, symbol, current, button, mergeDrawing, refresh,
  openSymbolDialog, point, stageMenu, showContext, stageIndex, controlPlayback, stop, checkpoint, canUndo, canRedo,
  shiftAfter, removeFrame, clearKey, folderTree, renderGuides, layerCommand, combineMenu, finishSelection, openActions, compile,
});
setupMediaImports(session, { $, note, checkpoint, place, refresh });

export { openProject, renderJob, stop };
