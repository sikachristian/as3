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
import { createStagePreview, seekArtwork } from "./stage-preview.js";
import { bundle } from "./zip.js";
import { setupActions } from "./actions.js";
import { setupMediaImports, readImage } from "./media-import.js";
import { primitivePath } from "./primitives.js";
import { gallery, requestArchive, thumbnail } from "./gallery.js";
import { movieAudio, timelineWav, mixTimeline } from "./movie-audio.js";
import { organizeInspector, icon } from "./workspace.js";
import {
  paintPath,
  shapePolygons,
  brushBoundary,
  graphicFrame,
  extendingWidth,
  publishedCues,
  sceneList,
  frameLabels,
  createPlayer,
  pose,
  decodeBitmap,
  placementMatrix,
  sliceRegions,
} from "./player.js";
const $ = (id) => document.getElementById(id);
const [[station, form], fonts] = await Promise.all(
  ["/starter-projects", "/fonts.json"].map(async url => (await fetch(url)).json()),
);
const typefaces = new Set(fonts);
function loadTypeface({ font, weight = "600" }) {
  return document.fonts.load(weight + ' 18px "' + font + '"');
}
const clone = structuredClone;
let path = [],
  contexts = [],
  actions,
  doc,
  scene,
  root,
  items,
  selected,
  frame,
  tool,
  drag,
  timer,
  copiedPose,
  past = [],
  future = [];
let toastTimer;
const note = (message) => {
  const status = $("note");
  status.textContent = message;
  status.classList.toggle("hint", message.startsWith("Select a layer or drag"));
  clearTimeout(toastTimer);
  status.classList.toggle(
    "toast",
    /Saved to projects|Saved locally|exported|already exists|failed|Rendering PNG|Encoding WebM|MP4|MOV/i.test(
      message,
    ),
  );
  toastTimer = setTimeout(() => status.classList.remove("toast"), 2600);
};
const symbol = (p) => scene.symbols[p.symbol];
const current = () => items[selected];
const snapshot = () => clone({ doc, selected, frame, path, contexts });
const historyPanel = $("historyPanel"),
  historySlider = $("historySlider");
let undoLimit = 100;
function updateHistory() {
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  const steps = $("historySteps");
  steps.replaceChildren();
  if (historyPanel.hidden) return;
  const total = past.length + future.length;
  $("historyCount").textContent = past.length + " / " + total;
  historySlider.max = total;
  historySlider.value = past.length;
  historySlider.disabled = $("historyClear").disabled = !total;
  $("historyConfirm").hidden = true;
  const entries = [
    { step: "First available state" },
    ...past,
    ...future.slice().reverse(),
  ];
  for (const [index, entry] of entries.entries()) {
    const row = button(steps, "", () => jumpHistory(index));
    const label = document.createElement("span");
    label.textContent = entry.step;
    row.append(String(index), label);
    row.title = entry.step;
    if (index === past.length) row.setAttribute("aria-current", "step");
  }
  historySlider.setAttribute("aria-valuetext", steps.children[past.length].title);
  centerHistory();
}
function centerHistory() {
  const steps = $("historySteps");
  const current = steps.children[past.length];
  if (!current) return;
  steps.scrollTop =
    current.offsetTop -
    steps.offsetTop -
    steps.clientHeight / 2 +
    current.offsetHeight / 2;
}
new ResizeObserver(centerHistory).observe($("historySteps"));
function showHistory(show) {
  historyPanel.hidden = !show;
  $("historyToggle").setAttribute("aria-expanded", show);
  updateHistory();
}
$("historyToggle").onclick = () => showHistory(historyPanel.hidden);
$("historyClose").onclick = () => showHistory(false);
$("historyClear").onclick = () => {
  $("historyConfirm").hidden = false;
};
$("historyCancel").onclick = () => {
  $("historyConfirm").hidden = true;
};
$("historyRemove").onclick = () => {
  past = [];
  future = [];
  updateHistory();
};
$("historyLimit").onchange = (e) => {
  const input = e.target;
  if (!input.value || !input.checkValidity()) {
    input.value = undoLimit;
    return;
  }
  undoLimit = input.valueAsNumber;
  past = past.slice(-undoLimit);
  future = future.slice(Math.max(0, future.length + past.length - undoLimit));
  updateHistory();
};
historySlider.oninput = () => jumpHistory(historySlider.valueAsNumber);
function jumpHistory(index) {
  const delta = index - past.length;
  if (!delta) return;
  if (delta < 0) history(past, future, -delta);
  else history(future, past, delta);
}
function recordStep(before, label) {
  before.step = label + " · Frame " + before.frame;
  past.push(before);
  past = past.slice(-undoLimit);
  future = [];
  updateHistory();
}
function checkpoint(label) {
  recordStep(snapshot(), label);
}
function restoreSnapshot(before) {
  ({ doc, selected, frame, path, contexts } = before);
  bind();
}
function bind() {
  setPlaybackRange(null);
  $("paint").value=doc.paintDefaults?.fill ?? "#60d8c9";
  scene = doc.scene;
  root = scene.symbols[path.at(-1)];
  root.labels ??= {};
  items = root.children ??= [];
  actions = path.length > 1 ? (root.actions ??= {}) : doc.actions;
}
function history(from, to, count = 1) {
  stop();
  if (pen) choose("select");
  // Each label describes a transition. Transfer it with the transition
  // when reversing direction. Only the live state needs a fresh copy.
  let state = snapshot();
  while (count--) {
    const next = from.pop();
    state.step = next.step;
    to.push(state);
    state = next;
  }
  ({ doc, selected, frame, path, contexts } = state);
  bind();
  refresh();
}
$("undo").onclick = () => history(past, future);
$("redo").onclick = () => history(future, past);
const toolPanels = { polystar: "PolyStar", pencil: "Pencil", brush: "Brush", eraser: "Eraser", inkBottle: "Ink Bottle", bucket: "Paint Bucket" };
function choose(t) {
  drawGradient = false;
  $("gradientTool").setAttribute("aria-pressed", "false");
  if (drag?.pull) drag = null;
  cancelBone();
  session.selectionGesture=null;
  selectionOverlay.firstElementChild.removeAttribute("d");
  $("brushGhost").setAttribute("hidden", "");
  const hadPanel = toolPanels[tool] || pen;
  if (t === "pen" && pen) t = "select";
  pen = t === "pen" ? { nodes: [], adding: true, closed: false } : null;
  tool = t;
  if (toolPanels[tool]) $("propertiesTab").click();
  if (hadPanel || toolPanels[tool]) showInspector();
  if (t !== "select" || hadPanel) {
    freeOwner = null;
    gradientOwner = undefined;
    widthOwner = undefined;
    editingStroke = null;
    $("pathHandles").replaceChildren();
  }
  $("joints").style.display =
    t === "bone" || (t === "select" && $("bones").checked) ? "block" : "none";
  document
    .querySelectorAll("[data-tool]")
    .forEach((el) => el.classList.toggle("active", el.dataset.tool === t));
  $("surface").style.cursor = t === "select" ? "default" : "crosshair";
  if (pen) drawPathHandles();
}
document
  .querySelectorAll("[data-tool]")
  .forEach((el) => (el.onclick = () => choose(el.dataset.tool)));
// Local links are names only. Never resolve a project-supplied path or URL.
// The working document keeps decoded frame data for playback and publishing.
function serializeProject(space) {
  return JSON.stringify(
    doc,
    function (key, value) {
      if (key === "video" && this.videoSource) return undefined;
      return value;
    },
    space,
  );
}
function missingVideo() {
  const absent = Object.values(scene.symbols).find(
    (d) => d.videoSource && !d.video.length,
  );
  if (!absent) return false;
  note(
    "Missing linked video " +
      absent.videoSource +
      ". Right-click it in the Library to relink.",
  );
  return true;
}
let images;
let archiveEntry = null, projectSession = 0;
async function openProject(data, entry = null) {
  const cache = new Map();
  const text = Object.values(data.scene.symbols).filter((d) => typefaces.has(d.font));
  if (text.length) await Promise.all(text.map(loadTypeface));
  for (const d of Object.values(data.scene.symbols))
    if (d.kind === "video") {
      if (d.videoSource) {
        d.video = [];
        continue;
      }
      if (
        !Array.isArray(d.video) ||
        d.video.length !== d.frames ||
        !d.video.every(Boolean)
      )
        throw Error("Missing video frames for " + d.title);
      for (const data of d.video)
        if (!cache.has(data)) cache.set(data, await decodeBitmap(data));
    } else if (d.bitmap) cache.set(d.bitmap, await decodeBitmap(d.bitmap));
  // A drag or playback timer belongs to the previous timeline. A pending
  // pointerup must never apply its coordinates to the new document.
  stop();
  drag = null;
  editMotion = allMotion = false;
  $("sketch").setAttribute("hidden", "");
  resetSound();

  replacementVideo = undefined;
  $("linkVideo").checked = $("videoTrace").checked = false;
  $("xflVideoSound").checked = false;
  $("videoPlace").checked = $("videoExtend").checked = true;
  $("videoResize").checked = $("videoAtFrame").checked = $("videoAudio").checked = false;
  $("videoPlacement").disabled = false;
  $("videoMode").value = "once";
  session.zoom = null;
  images = cache;
  $("onionSize").value = "2";
  $("onionLines").classList.remove("active");
  $("editRange").classList.remove("active");
  $("onion").classList.remove("active");
  $("anchorOnion").classList.remove("active");
  primitiveDefaults.clear();
  polyTool = {
    style: "polygon",
    sides: 5,
    pointSize: 0.5,
    outline: 0,
    lineColor: "#000000",
  };
  copiedPose = null;
  session.frameClipboard = null;
  session.layerClipboard = null;
  $("linkedKit").checked = false;
  $("search").value = "";
  projectSession++;
  archiveEntry = entry;
  doc = clone(data);
  path = [doc.scene.root];
  contexts = [];
  bind();
  // The stage inspector uses the first rectangle for size and background.
  if (!root.art?.length)
    root.art = [["rect", 0, 0, scene.width, scene.height, "#ffffff"]];
  selected = -1;
  frame = Number.isInteger(data.initialFrame) && data.initialFrame >= 1 && data.initialFrame <= root.frames ? data.initialFrame : 1;
  $("recoverAssets").hidden = !doc.legacy?.recovery;
  past = [];
  future = [];
  $("home").hidden = true;
  $("work").hidden = false;
  choose("select");
  refresh();
  if (doc.legacy?.warnings?.length) {
    const report = doc.legacy.importReport;
    const summary = report
      ? [scene.width + " × " + scene.height, report.frames + " frames",
          (report.stageLayers ?? report.layers) + ((report.stageLayers ?? report.layers) === 1 ? " layer" : " layers"),
          report.symbols + " symbols", report.bitmaps + " bitmaps",
          report.omitted === 0 ? "0 records omitted" : ""].filter(Boolean)
      : [];
    note([...summary, ...doc.legacy.warnings].join(" · "));
  }
  else if (doc.importNotes?.length) note(doc.importNotes.join(" · "));
  else if (!missingVideo())
    note(
      "Select a layer or drag on the stage to draw. Click a library item to place it.",
    );
}
$("collection").onchange = () => {
  const interactive = $("collection").value === "motion";
  for (const card of $("examplesPane").querySelectorAll("button"))
    card.hidden = card.hasAttribute("data-interactive") !== interactive;
};
for (const id of ["ink", "pip", "peek", "relay", "switchboard", "timing", "reach", "workshop", "posing", "airtime", "orbit", "pulse"])
  $(id).onclick = async () => openProject(await (await fetch("/" + id)).json());
$("station").onclick = () => openProject({ ...station, name: "Northbound" });
$("form").onclick = () => openProject(form);
$("blank").onclick = () => {
  $("newForm").reset();
  $("newDialog").showModal();
  $("projectTitle").select();
};
$("newForm").onsubmit = () => {
  const [width, height] = $("preset").value.split("x").map(Number);
  openProject({
    name: $("projectTitle").value.trim() || "Untitled",
    main: form.main,
    actions: {},
    scene: {
      version: 1,
      width,
      height,
      fps: 24,
      root: "scene",
      symbols: {
        scene: {
          frames: 48,
          children: [],
          scripts: {},
          labels: {},
          art: [["rect", 0, 0, width, height, "#ffffff"]],
        },
      },
    },
  });
};
import { nameImport, instanceName, stageClipLayers } from "./import-names.js";
async function saveLegacy(extension) {
  try {
    const { writeXfl } = await import("./xfl.js");
    download(
      bundle(
        writeXfl(
          doc,
          pose,
          placementMatrix,
          sceneList(doc.scene.symbols[doc.scene.root]),
        ),
      ),
      extension,
    );
    note(
      "Experimental XFL archive. Rectangles and transforms only. Keep your Studio project.",
    );
  } catch (error) {
    note(error.message);
  }
}
async function importMovie(file) {
  const { swfImages } = await import("./swf.js");
  const { fps, images, width, height } = await swfImages(file);
  const root = {
    frames: images.length,
    labels: {},
    scripts: {},
    children: [],
    art: [],
  };
  const scene = {
    version: 1,
    width,
    height,
    fps,
    root: "scene",
    symbols: { scene: root },
  };
  let area = 0;
  for (const [i, bitmap] of images.entries()) {
    const image = await decodeBitmap(bitmap);
    const { width: w, height: h } = image;
    image.close();
    area += w * h;
    if (area > 32000000 || Math.max(w, h) > 8192)
      throw Error("SWF images exceed the stage limit.");
    const symbol = "picture" + (i + 1);
    scene.symbols[symbol] = {
      frames: 1,
      kind: "bitmap",
      title: file.name.replace(/\.swf$/i, "") + " Frame " + (i + 1),
      bitmap,
      w,
      h,
    };
    root.children.push({
      name: instanceName(scene.symbols[symbol].title, root.children),
      symbol,
      show: [i + 1, i + 1],
    });
  }
  root.art.push(["rect", 0, 0, scene.width, scene.height, "#ffffff"]);
  await openProject({
    name: file.name.slice(0, -4),
    main: form.main,
    actions: {},
    scene,
  });
  note(
    "SWF images placed in definition order. Original scripts, vectors, audio and timing were not imported.",
  );
}
import {saveDraft,restoreDraft} from "./archive-store.js";
const showProjects = gallery(openProject);
showProjects();
const storage = "studio.v1";
$("restore").hidden = !localStorage.getItem(storage);
$("restore").onclick = () => restoreDraft(storage, (draft) =>
  draft.archiveEntry ? openProject(draft.project, draft.archiveEntry) : openProject(draft), note);
$("projects").onclick = () => {
  stop();
  stagePreview.dispose();
  past = [];
  future = [];
  showHistory(false);
  $("work").hidden = true;
  $("home").hidden = false;
  $("restore").hidden = false;
  showProjects();
};
$("folderOpen").onclick = () => $("folderInput").click();
$("folderInput").onchange = async (event) => {
  const files = Array.from(event.target.files);
  event.target.value = "";
  try {
    const { readFolder } = await import("./xfl.js");
    await openProject(nameImport(await readFolder(files, form.main, $("xflVideoSound").checked)));
  } catch (error) {
    alert(error.message);
  }
};
$("open").onclick = () => $("file").click();
$("pairFla").onclick = () => {
  $("pairForm").reset();
  $("pairDialog").showModal();
};
$("swapFla").onclick = () => {
  const first = $("mainFla").files;
  $("mainFla").files = $("otherFla").files;
  $("otherFla").files = first;
};
$("pairForm").onsubmit = async (event) => {
  event.preventDefault();
  const file = $("mainFla").files[0], companion = $("otherFla").files[0];
  $("pairDialog").close();
  $("pairForm").reset();
  $("file").disabled = true;
  try {
    const { readXfl } = await import("./xfl.js");
    await openProject(stageClipLayers(nameImport(await readXfl(file, form.main, companion))));
  } catch (error) {
    alert(error.message);
  } finally {
    $("file").disabled = false;
  }
};
$("file").onchange = async (e) => {
  e.target.disabled = true;
  try {
    const [file, companion, extra] = e.target.files;
    e.target.value = "";
    if (extra || (companion && ![file, companion].every((f) => /\.fla$/i.test(f.name))))
      throw Error("Open one project or select two binary FLAs.");
    if (companion) {
      for (const [id, item] of [["mainFla", file], ["otherFla", companion]]) {
        const transfer = new DataTransfer();
        transfer.items.add(item);
        $(id).files = transfer.files;
      }
      return $("pairDialog").showModal();
    }
    if (/\.swf$/i.test(file.name)) return await importMovie(file);
    if (/\.(xfl|fla)$/i.test(file.name)) {
      const { readXfl } = await import("./xfl.js");
      return await openProject(stageClipLayers(nameImport(await readXfl(file, form.main, undefined, $("xflVideoSound").checked))));
    }
    const data = JSON.parse(await file.text());
    const r = data.scene.symbols[data.scene.root];
    if (
      data.scene.version !== 1 ||
      !Array.isArray(r.children) ||
      !data.main ||
      !data.actions
    )
      throw Error("Incompatible project");
    await openProject(data);
  } catch (err) {
    alert(err.message);
  } finally {
    e.target.disabled = false;
  }
};
function canvasScene(exporting = false, preview = false) {
  // Imported vectors and embedded images can be tens of megabytes. During
  // playback share their immutable data, copying only mutable placements.
  const source = { ...scene, sounds: undefined };
  const copy = preview
    ? { ...source, symbols: Object.fromEntries(
        Object.entries(source.symbols).map(([id, d]) => [id, { ...d }]),
      ) }
    : clone(source);
  for (const data of Object.values(copy.symbols)) {
    delete data.scripts;
    if (exporting) data.labels = frameLabels(data);
    delete data.rulerGuides;
    if (exporting && data.cues) data.cues = publishedCues(data);
    if (data.videoSource && !data.video.length)
      data.art = [["rect", 0, 0, data.w, data.h, "#983f46"]];
    if (data.children)
      data.children = data.children.filter((c) =>
        exporting
          ? !c.guide && (!c.hidden || scene.includeHidden !== false)
          : !c.hidden,
      );
  }
  return copy;
}
$("exportMp4").onclick = quickMovie;
document.addEventListener("flashERAS-export", () => chooseMovie());
function quickMovie() {
  return exportMovie(1, scene.symbols[scene.root].frames, true, false);
}
function movieRange() {
  const first = $("movieFirst").valueAsNumber;
  if ($("movieRange").value === "end")
    return { first, count: scene.symbols[scene.root].frames - first + 1 };
  if ($("movieRange").value === "frames")
    return { first, count: $("movieCount").valueAsNumber };
  const ms = Math.round($("movieSeconds").valueAsNumber * 1000);
  let count = Math.ceil(ms * scene.fps / 1000 - 1e-9);
  // A one-centisecond GIF frame is commonly displayed as a tenth of a
  // second. Extend the previous frame instead of flashing a short tail.
  if ($("movieFormat").value === "gif" && count > 1 &&
      ms / 10 - Math.round((count - 1) * 100 / scene.fps) < 2) count--;
  return { first, count, ms };
}
function movieSummary() {
  const mode = $("movieRange").value;
  const seconds = $("movieSeconds");
  seconds.parentElement.hidden = seconds.disabled = mode !== "seconds";
  $("movieCount").parentElement.hidden = $("movieCount").disabled = mode !== "frames";
  const audio = $("movieFormat").value === "wav";
  const gif = $("movieFormat").value === "gif";
  seconds.min = gif ? 0.02 : 0.001;
  seconds.step = gif ? 0.01 : 0.001;
  const { count, ms } = movieRange();
  $("movieRange").setCustomValidity(count > 2000 ? "Use 2,000 frames or fewer." : "");
  $("gifOptions").hidden = !gif;
  $("chromeOption").hidden = audio;
  $("movieSound").parentElement.hidden = audio || gif;
  $("movieRender").textContent = audio ? "Export WAV" : gif ? "Export GIF" : "Export video";
  const format = audio
    ? "Stereo · 44.1 kHz · 16-bit PCM"
    : scene.width + " × " + scene.height;
  const duration = ms ? (ms / 1000).toFixed(3) : (count / scene.fps).toFixed(2);
  $("movieSummary").textContent = count > 0
    ? format + " · " + scene.fps + " fps · " + count + " frames · " + duration + " s"
    : "Choose a valid export range.";
}
function chooseMovie(format) {
  $("movieForm").reset();
  if (format === "wav") $("movieFormat").value = "wav";
  const length = scene.symbols[scene.root].frames;
  $("movieFirst").max = length;
  const [first, last] =
    path.length === 1 && playbackRange ? playbackRange : [1, length];
  $("movieFirst").value = first;
  $("movieCount").value = last - first + 1;
  $("movieSeconds").value = ((last - first + 1) / scene.fps).toFixed(3);
  movieSummary();
  $("movieOptions").showModal();
}
$("exportMp4").oncontextmenu = (e) => {
  e.preventDefault();
  chooseMovie();
};
$("movieFormat").onchange = movieSummary;
$("movieRange").onchange = movieSummary;
$("movieFirst").oninput = $("movieSeconds").oninput = $("movieCount").oninput = movieSummary;
$("movieForm").onsubmit = (event) => {
  event.preventDefault();
  $("movieOptions").close();
  const { first, count, ms } = movieRange();
  const format = $("movieFormat").value;
  if (format !== "wav" && $("chromeRender").checked) {
    if (missingVideo()) return;
    const name = doc.name;
    const project = JSON.parse(serializeProject());
    for (const [key,item] of Object.entries(project.scene.symbols)) {
      if (item.videoSource) {
        item.video = doc.scene.symbols[key].video;
        delete item.videoSource;
      }
    }
    const job = {project, first,count,format,ms,
      sound:$("movieSound").checked, alpha:$("gifAlpha").checked, loop:$("gifLoop").checked};
    note("Rendering in headless Chrome…");
    fetch("/chrome-render", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(job)})
      .then(async res => {
        if(!res.ok) throw Error(await res.text());
        download(await res.blob(),"."+format,name);
        note("Chrome render complete.");
      }).catch(error => note("Chrome export failed. " + error.message));
    return;
  }
  if (format === "gif")
    return exportMovie(first, count, false, $("gifAlpha").checked, { loop: $("gifLoop").checked }, ms);
  if (format === "wav") return exportWav(first, count, ms);
  if (format === "webm") return renderMovie(first, count, $("movieSound").checked, ms);
  exportMovie(first, count, $("movieSound").checked, format === "mov", null, ms);
};
let chromeJob = false;
export async function renderJob({project,first,count,format,ms,sound,alpha,loop}) {
  chromeJob = true;
  await openProject(project);
  if (missingVideo()) throw Error("Relink missing video before exporting.");
  if (format === "webm") return renderMovie(first,count,sound,ms);
  const gif = format === "gif";
  return exportMovie(first,count,!gif && sound,format === "mov" || (gif && alpha),gif ? {loop} : null,ms);
}
async function exportWav(first, count, ms) {
  const name = doc.name;
  try {
    note("Mixing WAV audio…");
    const audio = await timelineWav(scene, first, count, ms);
    download(audio, ".wav", name);
    note("WAV exported · " + count + " frames · stereo 44.1 kHz.");
  } catch (error) {
    note("WAV export failed. " + error.message);
  }
}
async function exportMovie(first, count, sound, alpha, gif, ms) {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const { width, height, fps } = copy;
  const main = copy.symbols[copy.root];
  const format = gif ? "GIF" : alpha ? "MOV" : "MP4";
  if (alpha && main.art?.[0]?.[0] === "rect") main.art.shift();
  const name = doc.name;
  const container = document.createElement("div");
  let player;
  try {
    if (
      Math.max(width, height) > 8192 ||
      width * height > 16777216 ||
      count > 2000 ||
      count * width * height > 2e9 ||
      (ms ? ms / 1000 : count / fps) > 600 ||
      fps > (gif ? 50 : 120)
    )
      throw Error(
        "Reduce the " + format + " length, dimensions or frame rate.",
      );
    const soundScene = { ...copy, sounds: scene.sounds };
    note("Preparing " + format + " audio…");
    player = await createPlayer({
      linearExport: true,
      container,
      images,
      project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
    });
    if (
      container.querySelector("input,textarea,output,button[data-as3-button]")
    )
      throw Error(
        format +
          " needs canvas layers. Use Publish for native text and buttons.",
      );
    const audio = sound
      ? await movieAudio(soundScene, first, count, 44100, ms)
      : new Uint8Array();
    for (let n = 1; n < first; n++) player.step();
    const header = new DataView(new ArrayBuffer(24));
    [width, height, count, audio.length].forEach((n, i) =>
      header.setUint32(i * 4, n),
    );
    header.setFloat64(16, fps);
    const parts = [header, audio];
    let size = 24 + audio.length;
    const tile = document.createElement("canvas");
    tile.width = width;
    tile.height = height;
    const ctx = tile.getContext("2d");
    for (let i = 0; i < count; i++) {
      if (i) player.step();
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(container.querySelector("canvas"), 0, 0, width, height);
      const png = await new Promise((resolve) => tile.toBlob(resolve));
      if (!png || (size += png.size) > 256 * 1024 * 1024)
        throw Error("Reduce the " + format + " render size or duration.");
      parts.push(png);
      note("Rendering " + format + " " + (i + 1) + " / " + count);
    }
    note("Encoding " + format + " with local FFmpeg…");
    const response = await fetch("/export-mp4", {
      method: "POST",
      headers: {
        "X-Video-Format": format,
        "X-GIF-Loop": String(!!gif?.loop),
        ...(ms && { "X-Movie-Milliseconds": String(ms) }),
      },
      body: new Blob(parts, { type: "application/octet-stream" }),
    });
    if (!response.ok) throw Error(await response.text());
    download(await response.blob(), "." + format.toLowerCase(), name);
    note(
      format +
        " exported · " +
        count +
        " frames" +
        (audio.length ? " with stereo sound." : " without sound."),
    );
  } catch (error) {
    if (chromeJob) throw error;
    note(format + " export failed. " + error.message);
  } finally {
    player?.destroy();
  }
}
async function renderMovie(first, count, sound, ms) {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const { width, height, fps } = copy;
  const name = doc.name;
  const soundScene = { ...copy, sounds: scene.sounds };
  const container = document.createElement("div");
  const player = await createPlayer({
    linearExport: true,
    container,
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  const frames = [];
  let encoder, problem;
  try {
    if (
      container.querySelector("input,textarea,output,button[data-as3-button]")
    )
      throw Error(
        "Use Publish for native text and buttons. WebM needs canvas layers.",
      );
    const { encodeOpus, webMovie } = await import("./webm.js");
    const audio = sound
      ? await encodeOpus(await movieAudio(soundScene, first, count, 48000, ms), ms ? ms / 1000 : count / fps)
      : null;
    for (let n = 1; n < first; n++) player.step();
    encoder = new VideoEncoder({
      error: (e) => (problem = e),
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        frames.push({
          timestamp: chunk.timestamp,
          key: chunk.type === "key",
          data,
        });
      },
    });
    encoder.configure({
      codec: "vp8",
      width,
      height,
      framerate: fps,
      bitrate: Math.min(
        45000000,
        Math.max(500000, Math.round(width * height * fps * 0.18)),
      ),
    });
    const tile = document.createElement("canvas");
    tile.width = width;
    tile.height = height;
    const context = tile.getContext("2d");
    for (let i = 0; i < count; i++) {
      if (i) player.step();
      context.clearRect(0, 0, width, height);
      context.drawImage(container.querySelector("canvas"), 0, 0, width, height);
      const frame = new VideoFrame(tile, {
        timestamp: Math.round((i * 1e6) / fps),
      });
      try {
        encoder.encode(frame, { keyFrame: Math.floor(i / fps) !== Math.floor((i - 1) / fps) });
      } finally {
        frame.close();
      }
      if (i % 8 === 7) await encoder.flush();
      note("Encoding WebM " + (i + 1) + " / " + count);
    }
    await encoder.flush();
    const file = webMovie(width, height, fps, frames, audio, ms);
    if (file.size > 250000000 || frames.length !== count)
      throw Error("Reduce the video length or dimensions.");
    download(file, ".webm", name);
    note(audio ? "WebM exported with stereo sound." : "WebM exported without sound.");
  } catch (e) {
    const failure = problem ?? e;
    if (chromeJob) throw failure;
    note("WebM export failed. " + failure.message);
  } finally {
    player.destroy();
    if (encoder && encoder.state !== "closed") encoder.close();
  }
}
$("atlasOptions").onsubmit = (event) => {
  event.preventDefault();
  $("atlasDialog").close();
  rasterize(false, {
    trim: $("atlasTrim").checked,
    stack: $("atlasStack").checked,
    border: Number($("atlasBorder").value),
    padding: Number($("atlasPadding").value),
    extrude: Number($("atlasExtrude").value),
    packing: $("atlasPacking").value,
  });
};
async function rasterize(swf = false, settings = null, createJS = false) {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const timelineActions = doc.actions;
  const { renderSprites } = await import("./sprite-export.js");
  return renderSprites({ copy, timelineActions, images, note, download, swf, settings, createJS });
}
async function exportSvg() {
  stop();
  if (missingVideo()) return;
  const at = frame, name = doc.name;
  try {
    const { svgFrame } = await import("./svg-export.js");
    const { source, warning } = await svgFrame(canvasScene(true), at, images);
    download(source, ".svg", name + "-frame-" + at);
    note("SVG exported · Frame " + at + ". " + warning);
  } catch (error) {
    note("SVG export failed. " + error.message);
  }
}
function download(content, extension, name = doc.name) {
  const link = document.createElement("a");
  const type = extension === ".html" ? "text/html;charset=utf-8"
    : extension === ".wav" ? "audio/wav"
    : extension === ".svg" ? "image/svg+xml;charset=utf-8" : "application/octet-stream";
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$("recoverAssets").onclick = async () => {
  const { recoveredFiles } = await import("./binary-fla.js");
  download(bundle(recoveredFiles(doc)), "-recovery.zip");
};
function autosave() {
  const data = serializeProject();
  saveDraft(storage, archiveEntry
    ? '{"archiveEntry":' + JSON.stringify(archiveEntry) + ',"project":' + data + '}'
    : data, note);
}
$("saveOptions").append(icon("chevron-down"));
$("saveMenu").addEventListener("beforetoggle", () => {
  const rect = $("save").getBoundingClientRect();
  $("saveMenu").style.left = rect.left + "px";
  $("saveMenu").style.top = rect.bottom + 6 + "px";
});

$("save").onclick = () => saveProject();
$("saveAs").onclick = () => {
  $("saveMenu").hidePopover();
  $("copyName").value = doc.name + " copy";
  $("copyDialog").showModal();
  $("copyName").select();
};
$("copyForm").onsubmit = (event) => {
  event.preventDefault();
  $("copyDialog").close();
  saveProject($("copyName").value.trim() || "Untitled");
};
async function saveProject(copyName) {
  if ($("save").disabled) return;
  stop();
  $("save").disabled = $("saveOptions").disabled = $("projects").disabled = true;
  const session = projectSession;
  const target = copyName ? null : archiveEntry;
  try {
    const project = JSON.parse(serializeProject());
    if (copyName) project.name = copyName;
    const at = path.length === 1 ? frame : contexts[1]?.frame ?? 1;
    let preview;
    if (path.length === 1) preview = thumbnail($("art").querySelector("canvas"));
    else {
      // A symbol editor can be isolated or dim its siblings. Capture the stage.
      const container = document.createElement("div");
      container.inert = true;
      container.style.cssText = "position:fixed;left:-20000px;top:0;width:" + scene.width + "px";
      document.body.append(container);
      let player;
      try {
        const copy = canvasScene();
        player = await createPlayer({
          container, images,
          project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
        });
        seekArtwork(player.root, at);
        player.resize();
        preview = thumbnail(container.querySelector("canvas"));
      } catch {
        preview = null;
      } finally {
        player?.destroy();
        container.remove();
      }
    }
    const entry = await requestArchive({
      action: "save", ...target, project, frame: at, preview,
    });
    if (session !== projectSession) return;
    archiveEntry = entry;
    if (copyName) $("name").value = doc.name = copyName;
    doc.initialFrame = at;
    autosave();
    note(preview ? "Saved to projects" : "Saved to projects without a preview");
  } catch (error) {
    note("Save failed. " + error.message);
  } finally {
    $("save").disabled = $("saveOptions").disabled = $("projects").disabled = false;
  }
}
$("downloadProject").onclick = () => {
  $("saveMenu").hidePopover();
  download(serializeProject(2), ".as3studio");
  note("Saved locally as .as3studio. Choose Publish for browser HTML.");
};
$("name").onchange = (e) => {
  checkpoint("Rename project");
  doc.name = e.target.value;
  refresh();
};

let bindingSkin,
  bindingIndex = 0;

// Store cubic control points in symbol coordinates. The ordinary vector
// artwork remains sufficient for playback and published movies.
let pen;

let editingStroke;
// Motion overlays use local timeline coordinates, never the movie's artwork.
let editMotion = false, allMotion = false;

let gradientOwner, drawGradient = false;

let widthOwner;

// This point belongs to the instance. Moving it does not move the
// registration origin or rewrite the coordinates of the symbol artwork.
let freeOwner;
const skewSlope = (angle) =>
  Math.tan((Math.max(-89, Math.min(89, angle)) * Math.PI) / 180);
const roundedTransform = (n) => +n.toFixed(5);
function transformPoint(p) {
  const d = symbol(p);
  return (
    p.transformPoint ?? [
      (d.left ?? 0) + (d.w ?? scene.width * 0.22) / 2,
      (d.top ?? 0) + (d.h ?? scene.height * 0.15) / 2,
    ]
  );
}
function anchoredTransform(p, v, patch) {
  const [x, y] = transformPoint(p);
  const fixed = placementMatrix(v, p).transformPoint({ x, y });
  const moved = placementMatrix({ ...v, ...patch }, p).transformPoint({ x, y });
  const target = p.keys ? (p.keys[frame] ??= clone(v)) : p;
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
let warpMode = "";

function bounds(p, v = resolvedPoses()[items.indexOf(p)]) {
  const d = symbol(p);
  const w = d.w ?? scene.width * 0.22,
    h = d.h ?? scene.height * 0.15;
  const matrix = placementMatrix(v, p);
  const delta = matrix.transformPoint({ x: d.left ?? 0, y: d.top ?? 0 });
  matrix.e = matrix.f = 0;
  return { ...v, w, h, matrix, x: delta.x, y: delta.y };
}
// Store the exact parent instance and playhead for each in-place edit.
function contextStack() {
  const levels = [];
  for (let i = path.length - 1; contexts[i]; i--) levels.unshift(contexts[i]);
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
    v = resolvedPoses()[selected];
  const m = new DOMMatrix()
    .translate(offset("width"), offset("height"))
    .multiply(placementMatrix(v, p));
  if (!Number.isFinite(m.inverse().a))
    return note("A flattened instance cannot be edited in place.");
  contexts[path.length] = {
    name: p.name,
    frame,
    selected,
    x: offset("width"),
    y: offset("height"),
    matrix: [m.a, m.b, m.c, m.d, m.e, m.f],
  };
  navigate([...path, p.symbol]);
}
function offset(axis) {
  return path.length === 1 || contexts[path.length - 1]
    ? 0
    : Math.round(scene[axis] / (root.autoBounds ? 2 : 4));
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
  if (!p?.scale9 || !b?.visible || p.locked || tool !== "select") return;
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
      left: (100 * (b.x + offset("width"))) / scene.width + "%",
      top: (100 * (b.y + offset("height"))) / scene.height + "%",
      width: (100 * b.w) / scene.width + "%",
      height: (100 * b.h) / scene.height + "%",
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
      const loopEdge = playbackRange?.includes(f);
      cell.classList.toggle("loopSpan", !!playbackRange && f >= playbackRange[0] && f <= playbackRange[1]);
      cell.classList.toggle("loopEdge", !!loopEdge);
      cell.onpointerdown = edge || loopEdge ? markerStart : scrubStart;
    }
  }
  stagePreview.draw({
    doc, path, frame, images, moving, enabled, first, last,
    settings: doc.onion ?? onionDefaults,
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
      (root.art[0][key === "width" ? 3 : 4] = obj[key] =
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
  scene.symbols[p.symbol] = d;
}
function mergePaint(p, d) {
  p.mergeDrawing = true;
  const joined = pieces(p, d),
    cutter = joined[0];
  for (let i = items.length - 1; i >= 0; i--) {
    const old = items[i],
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
      items.some((layer) => layer.mask === old.name)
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
    items.splice(i, 1);
  }
  if (joined.length > 1) paintShape(p, joined, d.fill);
}
// Keep primitive parameters editable while storing ordinary vector paths for
// masks, playback and conversion. Positive radii round out, negative ones cut in.
const primitiveDefaults = new Map();
// One set of vertices drives the draft polygon, final path and inspector.
let polyTool;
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
      const pos = pose(p, frame);
      const delta = placementMatrix(pos, p).transformPoint({
        x: rx * (after.left - before.left),
        y: ry * (after.top - before.top),
        w: 0,
      });
      move(p, pos.x + delta.x, pos.y + delta.y);
      d.w = rx * after.width;
      d.h = ry * after.height;
      Object.assign(polyTool, {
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
  const radius = Math.max(4, Math.hypot(x - drag.x, y - drag.y));
  const phase = (Math.atan2(y - drag.y, x - drag.x) * 180) / Math.PI;
  const { points, left, top, width, height } = polyGeometry(polyTool, phase);
  return {
    x: drag.x + left * radius,
    y: drag.y + top * radius,
    w: width * radius,
    h: height * radius,
    phase,
    preview: points
      .map(([u, v]) => [drag.x + u * radius, drag.y + v * radius])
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
    const v = pose(p, frame);
    if (v.channels) v.channels = [...new Set([...v.channels, "x", "y"])];
    p.keys[frame] = { ...v, x, y, visible: true };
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
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    const w = d.w ?? scene.width,
      h = d.h ?? scene.height;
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
            (p.drawings ??= {})[frame] = i;
          } else {
            delete p.videoHold;
            p.start = i;
          }
          refresh();
        },
        i === (keyed ? graphicFrame(p, frame, d.frames) : p.start ?? 1),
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
let property = "x";

function showInspector() {
  inspect();
  organizeInspector(
    toolPanels[tool] ?? current()?.name,
    path.length,
    current() && symbol(current()),
  );
}
function editInspector(change, value, label = "Edit motion curve") {
  if (toolPanels[tool]) {
    change(value);
    if (tool === "pencil" || tool === "brush" || tool === "eraser" || tool === "bucket" || tool === "inkBottle") autosave();
    showInspector();
    return;
  }
  checkpoint(label);
  change(value);
  refresh();
}

let libraryDrag;
$("surface").ondragover = (e) => e.preventDefault();
$("surface").ondrop = (e) => {
  e.preventDefault();
  if (!libraryDrag) return;
  const pos = point(e);
  place(libraryDrag, true, pos.x, pos.y);
  libraryDrag = null;
};
$("surface").ondblclick = () => {
  const p = current();
  if (p && !symbol(p).button && !symbol(p).field && !symbol(p).video)
    editInPlace();
  else if (!p && contexts[path.length - 1]) navigate(path.slice(0, -1));
};
function place(id, save = true, x = 32, y = 32, start = 1, guide = false) {
  if (save) checkpoint("Place library item");
  const name = instanceName(scene.symbols[id].title || "Artwork", items);
  items.push({ name, symbol: id, x, y, ...scene.symbols[id].registration,
    ...(guide ? { guide: true, locked: true } : {}),
    ...(start > 1 ? { show: [start, root.frames] } : {}),
  });
  selected = items.length - 1;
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

function navigate(next) {
  stop();
  $("anchorOnion").classList.remove("active");
  const parent = next.length < path.length && contexts[next.length];
  contexts = contexts.slice(0, next.length);
  path = next;
  selected = parent ? parent.selected : -1;
  frame = parent ? parent.frame : 1;
  bind();
  choose("select");
  refresh();
}
function recursive(id) {
  return (
    path.includes(id) ||
    (scene.symbols[id].children ?? []).some((child) => recursive(child.symbol))
  );
}
function duplicateDefinition(source) {
  const d = scene.symbols[source],
    id = "copy" + crypto.randomUUID().slice(0, 8);
  scene.symbols[id] = { ...clone(d), title: (d.title ?? source) + " copy" };
  delete scene.symbols[id].linkage;
  return id;
}
let librarySource;
$("libraryEdit").onclick = () => {
  $("libraryMenu").close();
  if (scene.symbols[librarySource].videoSource)
    return chooseVideo(librarySource);
  navigate([...path, librarySource]);
};
$("libraryVideoSound").onclick = () => {
  $("libraryMenu").close();
  chooseVideo(librarySource, true);
};
$("libraryDuplicate").onclick = () => {
  $("libraryMenu").close();
  checkpoint("Duplicate library item");
  duplicateDefinition(librarySource);
  refresh();
};
// Keep library paths separate from stable symbol IDs and AS3 instance names.
const assetList = $("assetList");
const assetScope = $("assetScope");
const assetFrame = $("assetFrame");
const assetLabel = (id) => scene.symbols[id].title ?? id;
const assetPath = (id) => scene.symbols[id].libraryPath ?? "";
const assetRefs = (id) => Object.values(scene.symbols).flatMap(
  (d) => (d.children ?? []).filter((p) => p.symbol === id),
);
// Author-time Library transfer (CS6 pp. 260–261). Capture just the reachable
// definitions. Each paste creates an independent graph with fresh IDs.
let libraryClipboard;
function remapAsset(d, symbol, sound) {
  for (const p of d.children ?? []) {
    p.symbol = symbol(p.symbol);
    const skin = p.ik?.skin;
    if (skin && skin.source !== "@solid") skin.source = symbol(skin.source);
  }
  if (d.bitmapFill) d.bitmapFill.source = symbol(d.bitmapFill.source);
  if (d.soundtrack) d.soundtrack = sound(d.soundtrack);
  for (const cue of Object.values(d.cues ?? {}).flat())
    if (cue.id) cue.id = sound(cue.id);
}
function copyAsset(id, status) {
  const symbols = new Map(), sounds = new Map(), cache = new Map();
  function capture(key) {
    if (symbols.has(key)) return key;
    const d = clone(scene.symbols[key]);
    if (d.videoSource || d.linkage || d.scripts || Object.keys(d.actions ?? {}).length)
      throw Error("Embed linked video and remove class links and frame scripts before copying.");
    symbols.set(key, d);
    if (d.bitmap) cache.set(d.bitmap, images.get(d.bitmap));
    for (const data of d.video ?? []) cache.set(data, images.get(data));
    remapAsset(d, capture, (name) => {
      const audio = scene.sounds?.[name];
      if (!audio?.bytes) throw Error("Restore the missing sound before copying.");
      sounds.set(name, clone(audio));
      return name;
    });
    return key;
  }
  try {
    capture(id);
    // Release the previous paste handler and its captured media.
    $("acceptTransfer").onclick = null;
    libraryClipboard = { id, symbols, sounds, cache };
    $("assetPaste").disabled = false;
    status("Copied " + assetLabel(id) + ". Paste in Organize in this or another open project.");
  } catch (error) {
    status(error.message);
  }
}
$("libraryCopy").onclick = () => {
  $("libraryMenu").close();
  copyAsset(librarySource, note);
};
$("assetCopy").onclick = () => copyAsset(assetList.value, (message) => {
  $("assetMessage").textContent = message;
});
function takenNames() {
  const names = new Set();
  for (const id of Object.keys(scene.symbols)) names.add(assetPath(id) + "/" + assetLabel(id));
  for (const asset of Object.values(scene.sounds ?? {})) names.add("/" + asset.name);
  return names;
}
$("assetPaste").onclick = () => {
  const { id, symbols, sounds, cache } = libraryClipboard;
  const proposed = takenNames(), rows = [], keys = new Map(), audioKeys = new Map();
  $("transferNames").replaceChildren();
  $("transferStatus").textContent = "";
  function row(source, folder, original, sound) {
    const key = crypto.randomUUID();
    (sound ? audioKeys : keys).set(source, key);
    const label = document.createElement("label"), input = document.createElement("input");
    const prefix = folder + "/";
    label.append((sound ? "Sound · " : "") + (folder && prefix) + original, input);
    input.maxLength = 120;
    const base = original.replaceAll("/", "∕").slice(0, 110);
    let title = base, n = 1;
    while (proposed.has(prefix + title)) title = base + " copy " + n++;
    input.value = title;
    proposed.add(prefix + title);
    $("transferNames").append(label);
    rows.push({ source, key, prefix, input, sound });
  }
  for (const [key, d] of symbols) row(key, d.libraryPath ?? "", d.title ?? key, false);
  for (const [key, asset] of sounds) row(key, "", asset.name, true);
  $("acceptTransfer").onclick = () => {
    const used = takenNames(), additions = {}, audio = {};
    for (const { source, key, prefix, input, sound } of rows) {
      const title = input.value.trim();
      if (!title || title.includes("/") || used.has(prefix + title)) {
        input.focus();
        $("transferStatus").textContent = "Choose a unique name without slashes in each folder.";
        return;
      }
      used.add(prefix + title);
      if (sound) {
        audio[key] = { ...clone(sounds.get(source)), name: title };
      } else {
        const d = additions[key] = { ...clone(symbols.get(source)), title };
        remapAsset(d, (k) => keys.get(k), (k) => audioKeys.get(k));
      }
    }
    if (new Blob([serializeProject(), JSON.stringify([additions, audio])]).size > 64 * 1024 * 1024) {
      $("transferStatus").textContent = "These assets exceed the 64 MiB project limit.";
      return;
    }
    checkpoint("Paste library symbol");
    for (const [data, image] of cache) images.set(data, image);
    Object.assign(scene.symbols, additions);
    if (sounds.size) Object.assign(scene.sounds ??= {}, audio);
    $("transferDialog").close();
    refresh();
    assetScope.selectedIndex = 0;
    organizeAssets(keys.get(id));
    $("assetMessage").textContent = "Pasted an independent copy with its dependencies.";
  };
  $("transferDialog").showModal();
};
function libraryAssets() {
  return Object.keys(scene.symbols).filter((id) =>
    !scene.symbols[id].inlineArt && !recursive(id));
}
function organizeAssets(selectedId) {
  const ids = libraryAssets();
  const paths = [...new Set(ids.map(assetPath).filter(Boolean))].sort();
  const previous = assetScope.value;
  assetScope.replaceChildren(new Option("All folders", ""), new Option("Top level", "/"));
  $("assetPaths").replaceChildren();
  for (const path of paths) {
    assetScope.add(new Option(path));
    $("assetPaths").append(new Option(path));
  }
  if (previous === "/" || paths.includes(previous)) assetScope.value = previous;
  const uses = new Map(ids.map((id) => [id, 0]));
  for (const d of Object.values(scene.symbols))
    for (const p of d.children ?? [])
      if (uses.has(p.symbol)) uses.set(p.symbol, uses.get(p.symbol) + 1);
  const byUses = $("assetSort").value === "Uses";
  ids.sort((a, b) => (byUses && uses.get(b) - uses.get(a)) ||
    assetLabel(a).localeCompare(assetLabel(b), undefined, {numeric: true}));
  assetList.replaceChildren();
  for (const id of ids) {
    const folder = assetPath(id);
    if (assetScope.value && assetScope.value !== (folder || "/")) continue;
    const name = (folder && folder + "/") + assetLabel(id);
    assetList.add(new Option(name + " · " + uses.get(id), id));
  }
  assetList.value = selectedId;
  if (assetList.selectedIndex < 0) assetList.selectedIndex = 0;
  selectAsset();
}
function sampleAsset() {
  const d = scene.symbols[assetList.value];
  $("assetSample").replaceChildren();
  if (d.button || (d.field && !d.canvasText)) {
    const caption = document.createElement("span");
    caption.textContent = d.button || d.text || "Input field";
    caption.title = caption.textContent;
    $("assetSample").append(caption);
    return;
  }
  previewCell($("assetSample"), canvasScene(false, true),
    { name: "sample", symbol: assetList.value }, Number(assetFrame.value), "symbol");
}
function selectAsset() {
  $("assetMessage").textContent = "";
  const id = assetList.value;
  $("assetCopy").disabled = !id;
  $("assetDetails").hidden = !id;
  if (!id) {
    $("assetMessage").textContent = "No symbols in this folder.";
    return;
  }
  const d = scene.symbols[id];
  $("assetName").value = assetLabel(id);
  $("assetFolder").value = assetPath(id);
  assetFrame.max = d.frames;
  assetFrame.value = 1;
  sampleAsset();
  $("assetImage").hidden = !d.bitmap;
  if (d.bitmap) {
    const image = images.get(d.bitmap);
    $("assetSmooth").checked = d.smoothing !== false;
    $("assetSize").textContent = image.width + " × " + image.height + " px";
  }
  const refs = assetRefs(id);
  const skin = Object.values(scene.symbols).some((s) =>
    s.children?.some((p) => p.ik?.skin?.source === id));
  const fill = Object.values(scene.symbols).some((s) => s.bitmapFill?.source === id);
  $("assetUses").textContent = refs.length + (refs.length === 1 ? " placement" : " placements") + (fill ? " · bitmap fill" : "") +
    (d.linkage ? " · " + d.linkage : "") + (skin ? " · armature texture" : "");
  $("assetRemove").disabled = !!(refs.length || fill || skin || d.linkage);
  const swap = $("assetSwap");
  swap.replaceChildren();
  // Replacing every occurrence with a definition containing the old one
  // would create a cycle, even if it is nested several levels deep.
  const contains = (key) => key === id ||
    scene.symbols[key].children?.some((p) => contains(p.symbol));
  for (const key of libraryAssets()) {
    const target = scene.symbols[key];
    if (contains(key) || target.kind !== d.kind || target.linkage !== d.linkage ||
        !!target.bitmap !== !!d.bitmap || !!target.video !== !!d.video ||
        !!target.field !== !!d.field || !!target.button !== !!d.button ||
        !!target.stateButton !== !!d.stateButton || target.frames !== d.frames) continue;
    swap.add(new Option([assetPath(key), assetLabel(key)].filter(Boolean).join("/"), key));
  }
  $("assetReplace").disabled = !refs.length || !swap.length;
}
$("manageAssets").onclick = () => {
  stop();
  assetScope.selectedIndex = 0;
  organizeAssets("");
  $("organizer").showModal();
};
assetScope.onchange = $("assetSort").onchange = () => organizeAssets(assetList.value);
assetList.onchange = selectAsset;
assetFrame.oninput = sampleAsset;
$("assetSave").onclick = () => {
  const id = assetList.value;
  const title = $("assetName").value.trim();
  const folder = $("assetFolder").value.split("/").map(s => s.trim()).filter(Boolean).join("/");
  if (!title || title.includes("/") || libraryAssets().some((key) =>
    key !== id && assetPath(key) === folder && assetLabel(key) === title)) {
    $("assetMessage").textContent = "Use a unique name without slashes in this folder.";
    return;
  }
  checkpoint("Edit asset name and folder");
  scene.symbols[id].title = title;
  scene.symbols[id].libraryPath = folder;
  refresh();
  assetScope.selectedIndex = 0;
  organizeAssets(id);
};
$("assetSmooth").onchange = () => {
  checkpoint("Toggle bitmap smoothing");
  scene.symbols[assetList.value].smoothing = $("assetSmooth").checked;
  refresh();
  sampleAsset();
};
$("assetUpdate").onclick = () => $("assetFile").click();
$("assetFile").onchange = async (event) => {
  const id = assetList.value;
  const target = scene.symbols[id];
  const file = event.target.files[0];
  event.target.value = "";
  try {
    if (file.size > 48 * 1024 * 1024) throw Error("Choose a file under 48 MiB.");
    const {bitmap, image} = await readImage(file);
    if (!$("organizer").open || scene.symbols[assetList.value] !== target) {
      image.close();
      return;
    }
    checkpoint("Replace image");
    images.set(bitmap, image);
    target.bitmap = bitmap;
    refresh();
    selectAsset();
  } catch (e) {
    $("assetMessage").textContent = "Image update failed. " + e.message;
  }
};
$("assetRemove").onclick = () => {
  checkpoint("Remove unused asset");
  delete scene.symbols[assetList.value];
  refresh();
  organizeAssets("");
};
$("assetReplace").onclick = () => {
  const id = assetList.value;
  checkpoint("Swap library asset");
  for (const p of assetRefs(id)) p.symbol = $("assetSwap").value;
  refresh();
  organizeAssets(id);
};
function filterLibrary() {
  const q = $("search").value.trim().toLowerCase();
  for (const item of $("library").children)
    item.hidden = !item.textContent.toLowerCase().includes(q);
  const count = $("library").querySelectorAll("button:not([hidden])").length;
  $("libraryCount").textContent =
    "Library　 /　 " + String(count).padStart(2, "0");
  $("emptyLibrary").hidden = !!count;
  $("emptyLibrary").textContent = q
    ? "No results. Try another name."
    : "Import an image or create your first symbol.";
}
$("search").oninput = filterLibrary;
// Search editable definitions once, even if several placements use the
// same symbol. Follow references by id rather than recursing into scripts,
// serialized media, import metadata or generated geometry.
function findSymbols() {
  const ids = new Set(
    $("findWhere").value === "tree"
      ? [path.at(-1)]
      : Object.keys(scene.symbols),
  );
  for (const id of ids)
    for (const child of scene.symbols[id].children ?? [])
      if (Object.hasOwn(scene.symbols, child.symbol)) ids.add(child.symbol);
  return ids;
}
function findFields() {
  const kind = $("findKind").value;
  const rows = [];
  let skipped = 0;
  function add(label, from, to, apply) {
    rows.push({
      title: owner + " · " + label + " · " + from + " → " + to,
      changed: from !== to,
      apply,
    });
  }
  const query = $("matchText").value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = "[\\p{L}\\p{M}\\p{N}_]";
  const pattern = new RegExp(
    $("findWord").checked
      ? "(?<!" + word + ")" + query + "(?!" + word + ")"
      : query,
    $("findCase").checked ? "gu" : "giu",
  );
  function textField(target, key, label) {
    const value = target[key];
    if (!query || typeof value !== "string") return;
    let match = false;
    const next = value.replace(pattern, () => {
      match = true;
      return $("newText").value;
    });
    if (!match) return;
    // An empty caption would change the type of the control.
    if (key === "button" && !next) {
      skipped++;
      return;
    }
    add(label, value, next, () => (target[key] = next));
  }
  const color = $("matchColor").value;
  const replacement = $("newColor").value;
  function rgb(value) {
    if (/^#[\da-f]{3,4}$/i.test(value))
      return value.replace(/[\da-f]/gi, (c) => c + c);
    return value;
  }
  function paint(target, key, label, mirrors = []) {
    const value = target[key];
    if (!value) return;
    if (!/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(rgb(value))) {
      skipped++;
      return;
    }
    if (rgb(value).slice(0, 7).toLowerCase() !== color) return;
    add(label, color, replacement, () => {
      for (const [obj, k] of [[target, key], ...mirrors]) {
        const current = rgb(obj[k]);
        if (current && current.slice(0, 7).toLowerCase() === color)
          obj[k] = replacement + current.slice(7);
      }
    });
  }
  function colors(d) {
    const art = d.art ?? [];
    const mirrors = [];
    if (
      art.some(
        ([type]) =>
          ![
            "stroke",
            "rect",
            "ellipse",
            "circle",
            "vector",
            "paint",
            "text",
          ].includes(type),
      )
    ) {
      skipped++;
      return;
    }
    for (const [index, op] of art.entries()) {
      const [type] = op;
      const name = "Art " + (index + 1);
      if (type === "vector" && op[7]) {
        for (const stop of op[7].stops) paint(stop, 1, name + " gradient");
        continue;
      }
      const slot = type === "circle" ? 4 : 5;
      if (d.combined) {
        const face = d.combined[index];
        const links = [[op, slot]];
        if (!index) links.push([d, "fill"]);
        paint(face, "fill", name + " fill", links);
        paint(face, "ink", name + " stroke", [[op, 7]]);
      } else {
        if (
          art.length === 1 &&
          d.fill &&
          rgb(op[slot])?.slice(0, 7).toLowerCase() ===
            rgb(d.fill).slice(0, 7).toLowerCase()
        )
          mirrors.push([op, slot]);
        else paint(op, slot, name);
        if (type === "paint") paint(op, 7, name + " stroke");
      }
    }
    if (d.gradientStops) {
      for (const [i, stop] of d.gradientStops.entries()) {
        const links = [];
        if (!i) links.push([d, "fill"], ...mirrors);
        if (i === d.gradientStops.length - 1) links.push([d, "endColor"]);
        paint(stop, "color", "Gradient stop " + (i + 1), links);
      }
    } else if (!d.combined) {
      paint(d, "fill", "Fill", mirrors);
      paint(d, "endColor", "End color");
    }
    for (const field of ["lineColor", "over", "down", "ink"])
      paint(d, field, field);
    for (const p of d.children ?? []) {
      for (const [at, key] of Object.entries(p.keys ?? {})) {
        if (!key.shape) continue;
        const name = p.name + " · Frame " + at;
        paint(key.shape, "fill", name + " fill");
        if (key.shape.style) {
          paint(key.shape.style, "endColor", name + " end color");
          paint(key.shape.style, "lineColor", name + " stroke");
        }
      }
    }
  }
  let owner;
  for (const id of findSymbols()) {
    const d = scene.symbols[id];
    owner = d.title ?? id;
    if (kind === "color") {
      colors(d);
      continue;
    }
    if (kind === "text") {
      if (d.field || d.canvasText) textField(d, "text", "Text");
      textField(d, "button", "Caption");
      for (const op of d.art ?? [])
        if (op[0] === "text") textField(op, 4, "Static text");
    } else if (d.field || d.canvasText || d.button) {
      const font = d.font ?? "system-ui",
        next = $("newFont").value;
      if (font === $("matchFont").value)
        add("Typeface", font, next, () => (d.font = next));
    }
  }
  return { rows, skipped };
}
function showMatches() {
  const { rows, skipped } = findFields();
  const list = $("findResults");
  list.replaceChildren();
  for (const row of rows) {
    const item = new Option(row.title);
    item.title = row.title;
    list.add(item);
  }
  list.selectedIndex = 0;
  $("findCount").textContent =
    rows.length +
    " matching fields · " +
    skipped +
    " unsupported values skipped";
  $("findNext").disabled = rows.length < 2;
  $("replaceOne").disabled = !rows[0]?.changed;
  $("replaceAll").disabled = !rows.some((row) => row.changed);
}
$("findForm").oninput = (e) => {
  if (e.target === $("findResults")) {
    $("replaceOne").disabled =
      !findFields().rows[e.target.selectedIndex].changed;
    return;
  }
  const kind = $("findKind").value;
  $("findText").hidden = kind !== "text";
  $("findFont").hidden = kind !== "font";
  $("findColor").hidden = kind !== "color";
  showMatches();
};
$("findNext").onclick = () => {
  const list = $("findResults");
  list.selectedIndex = (list.selectedIndex + 1) % list.length;
  list.dispatchEvent(new Event("input", { bubbles: true }));
};
function replaceMatches(all) {
  const index = $("findResults").selectedIndex;
  const selected = findFields().rows.filter(
    (row, i) => row.changed && (all || i === index),
  );
  checkpoint();
  for (const row of selected) row.apply();
  $("findDialog").close();
  refresh();
  note("Replaced " + selected.length + " fields.");
  if ($("findKind").value === "font" && typefaces.has($("newFont").value))
    Promise.allSettled(
      Object.values(scene.symbols)
        .filter((d) => d.font === $("newFont").value)
        .map(loadTypeface),
    ).then(refresh);
}
$("replaceOne").onclick = () => replaceMatches(false);
$("replaceAll").onclick = () => replaceMatches(true);
$("findReplace").onclick = () => {
  stop();
  const fonts = new Set([
    "system-ui",
    "serif",
    "sans-serif",
    "monospace",
    ...typefaces,
  ]);
  $("newFont").replaceChildren(
    ...Array.from(fonts, (font) => new Option(font)),
  );
  for (const d of Object.values(scene.symbols)) if (d.font) fonts.add(d.font);
  $("matchFont").replaceChildren(
    ...Array.from(fonts, (font) => new Option(font)),
  );
  $("findForm").reset();
  $("findKind").dispatchEvent(new Event("input", { bubbles: true }));
  $("findDialog").showModal();
};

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
  for (const p of items) {
    refreshRoving(p);
    delete p.guideWidths;
    delete p.guideColors;
    if (!p.motionGuide) continue;
    const source = items.find(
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
  if (drag?.pull) choose("select");
  cancelBone();
  if (
    pen?.owner &&
    (pen.owner !== current() || !symbol(pen.owner).anchors || pen.owner.hidden || pen.owner.locked)
  )
    choose("select");
  for (const d of Object.values(scene.symbols))
    if (d.extending) d.w = extendingWidth(d, d.text);
  updateGuides();
  if (root.autoBounds && items.length) {
    const { x, y, w, h } = layerBounds(items);
    Object.assign(root, { left: x, top: y, w, h });
  }
  const crumbs = $("crumbs");
  crumbs.replaceChildren();
  path.forEach((id, index) => {
    const el = button(
      crumbs,
      index === 0
        ? sceneList(scene.symbols[scene.root]).findLast(
            (s) => s.start <= (path.length === 1 ? frame : 1),
          ).name
        : "›  " + (scene.symbols[id].title ?? id),
      () => navigate(path.slice(0, index + 1)),
    );
    el.disabled = index === path.length - 1;
  });
  $("surface").classList.toggle(
    "isolated",
    path.length > 1 && !contexts[path.length - 1],
  );
  $("surface").classList.toggle("centerOrigin", !!root.autoBounds);
  $("name").value = doc.name;
  const soundCue = cueAt(frame, "");
  $("cue").value = soundCue?.id ? "custom" : (soundCue ?? 0);
  $("cue").disabled = !!root.stateButton && frame === 4;
  updateHistory();
  $("duration").textContent = "/ " + root.frames + "  ·  " + scene.fps + " fps";
  $("frame").max = root.frames;
  $("frame").value = frame;
  readMarker();
  if (mode === "playhead") {
    movePlayhead();
    $("rows").querySelector(".layerHead > button").textContent =
      sceneList(root).findLast(s => s.start <= frame).name;
    showInspector();
    paint(true);
    autosave();
    return;
  }
  $("library").replaceChildren();
  for (const id of Object.keys(scene.symbols))
    if (!scene.symbols[id].inlineArt && !recursive(id)) {
      const item = button($("library"), scene.symbols[id].title ?? id, () =>
        place(id),
      );
      const def = scene.symbols[id];
      item.dataset.kind = def.button
        ? "Button"
        : def.field
          ? "Input"
          : def.video
            ? def.videoSource
              ? def.video.length
                ? "Linked"
                : "Missing"
              : "Video"
            : def.bitmap
              ? "Image"
              : def.kind
                ? "Graphic"
                : "MovieClip";
      item.prepend(icon(def.button ? "rectangle-horizontal" : "box"));
      item.title = "Place a linked instance";
      if (def.libraryPath) item.prepend(String(def.libraryPath) + "/");
      item.oncontextmenu = (event) => {
        event.preventDefault();
        stop();
        librarySource = id;
        const d = scene.symbols[id];
        $("libraryEdit").textContent = d.videoSource ? "Relink video…" : "Edit";
        $("libraryEdit").disabled = !!(
          d.field ||
          d.button ||
          (d.video && !d.videoSource)
        );
        $("libraryVideoSound").hidden = !hasSoundtrack(d);
        if (hasSoundtrack(d)) $("libraryVideoSound").title = soundtrackHint(d);
        $("libraryTitle").textContent = item.textContent;
        showContext($("libraryMenu"), event);
      };
      item.draggable = true;
      item.ondragstart = (e) => {
        libraryDrag = id;
        e.dataTransfer.setData("text/plain", id);
        item.addEventListener("dragend", () => (libraryDrag = null), {
          once: true,
        });
      };
    }
  for (const [id, sound] of Object.entries(scene.sounds ?? {})) {
    const entry = button($("library"), sound.name, () => {
      $("audio").click();
      $("sounds").value = id;
      showAudio(id);
    });
    entry.dataset.kind = "Sound";
    entry.prepend(icon("volume-2"));
    entry.title = "Edit sound at current frame or drag to a frame";
    entry.draggable = true;
    entry.ondragstart = (e) => e.dataTransfer.setData(soundType, id);
  }
  $("figmaMode").hidden = !doc.kit?.length;
  for (const component of doc.kit ?? [])
    button($("library"), component.title, () =>
      placeComponent(component),
    ).dataset.kit = "true";
  filterLibrary();
  showInspector();
  timeline();
  paint();
  autosave();
}
$("frame").onchange = (e) => {
  frame = Math.max(1, Math.min(root.frames, Math.round(+e.target.value)));
  refreshPlayhead();
};
// Labels belong to the timeline. Comments and named anchors stay with their
// layer, even on a held frame with no transform key.
function readMarker(type) {
  const p = current(),
    mark = p?.frameMarkers?.[frame];
  const select = $("frameMark"),
    input = $("label");
  select.value = type ?? mark?.type ?? "label";
  for (const option of [...select.options].slice(1))
    option.disabled = !p || p.locked;
  input.disabled = select.value !== "label" && !!p.locked;
  input.setAttribute("aria-label", select.selectedOptions[0].text);
  input.value =
    select.value === "label"
      ? (Object.keys(root.labels).find((n) => root.labels[n] === frame) ?? "")
      : mark?.type === select.value
        ? mark.text
        : "";
}
$("frameMark").onchange = (e) => {
  readMarker(e.target.value);
  $("label").focus();
};
$("label").onchange = (e) => {
  const p = current(),
    type = $("frameMark").value,
    text = e.target.value.trim();
  if (
    type !== "comment" &&
    text &&
    ((type === "anchor" && Object.hasOwn(root.labels, text)) ||
      items.some((layer) =>
        Object.entries(layer.frameMarkers ?? {}).some(
          ([n, mark]) =>
            mark.type === "anchor" &&
            mark.text === text &&
            !(type === "anchor" && layer === p && +n === frame),
        ),
      ))
  ) {
    readMarker(type);
    return note("Choose a name not used by another label or anchor.");
  }
  checkpoint("Set frame " + type);
  if (type === "label") {
    for (const name in root.labels)
      if (root.labels[name] === frame) delete root.labels[name];
    if (text) root.labels = { ...root.labels, [text]: frame };
  } else writeMarkers(p, frame, frame, text ? [[0, { type, text }]] : []);
  refresh();
};
function markCell(cell, marker) {
  const badge = document.createElement("span");
  badge.className = "frameMark";
  badge.dataset.type = marker.type;
  badge.title = marker.text;
  cell.setAttribute(
    "aria-label",
    cell.title + " · " + marker.type + " · " + marker.text,
  );
  cell.append(badge);
}
function markerRange(layer, start, end) {
  return Object.entries(layer.frameMarkers ?? {})
    .filter(([n]) => n >= start && n <= end)
    .map(([n, m]) => [n - start, clone(m)]);
}
function writeMarkers(layer, start, end, marks = []) {
  if (!marks.length && !layer.frameMarkers) return;
  const table = (layer.frameMarkers ??= {});
  for (const n in table) if (n >= start && n <= end) delete table[n];
  const used = new Set(Object.keys(frameLabels(root)));
  for (const [offset, m] of marks) {
    if (m.type === "anchor") {
      const base = m.text;
      let version = 1;
      while (used.has(m.text)) m.text = base + "_copy" + version++;
      used.add(m.text);
    }
    table[start + offset] = m;
  }
  if (!Object.keys(table).length) delete layer.frameMarkers;
}
function retimeMarkers(layer, times, offset, copy) {
  const marks = times.flatMap((n) =>
    markerRange(layer, n, n).map(([, mark]) => [n, mark]),
  );
  if (!copy) for (const [n] of marks) writeMarkers(layer, n, n);
  for (const [n, mark] of marks)
    writeMarkers(layer, n + offset, n + offset, [[0, mark]]);
}
function duplicateMarkers(layer) {
  if (layer.frameMarkers)
    writeMarkers(layer, 1, Infinity, markerRange(layer, 1, Infinity));
}

function shiftAfter(data) {
  for (const f of Object.keys(data).reverse())
    if (+f > frame) {
      data[+f + 1] = data[f];
      delete data[f];
    }
}
function removeFrame() {
  if (root.stateButton) return;
  if (root.frames === 1) return;
  checkpoint("Remove frame");
  function remove(data) {
    delete data[frame];
    for (const n of Object.keys(data))
      if (+n > frame) {
        data[n - 1] = data[n];
        delete data[n];
      }
  }
  const before = (f) => (f > frame ? f - 1 : f);
  for (const p of items) {
    if (p.drawings) remove(p.drawings);
    if (p.syncOffsets) remove(p.syncOffsets);
    if (p.keys) remove(p.keys);
    if (p.frameMarkers) remove(p.frameMarkers);
    if (p.show) {
      const [a, b] = p.show;
      if (a === frame && b === frame) {
        delete p.show;
        p.keys = { 1: { visible: false } };
      } else p.show = [before(a), b === frame ? b - 1 : before(b)];
    }
    if (p.track) {
      const [key, a, b, from, to] = p.track;
      p.track[1] = before(a);
      p.track[2] = b === frame ? b - 1 : before(b);
      if (p.track[1] === p.track[2]) {
        p[key] = a === frame ? to : from;
        delete p.track;
      }
    }
  }
  if (root.sceneStarts) {
    const moves = {};
    for (const [f, name] of Object.entries(root.sceneStarts))
      moves[Math.min(root.frames - 1, before(+f))] = name;
    root.sceneStarts = moves;
  }
  remove(actions);
  if (root.cues) remove(root.cues);
  for (const name in root.labels) {
    if (root.labels[name] === frame) delete root.labels[name];
    else root.labels[name] = before(root.labels[name]);
  }
  root.frames--;
  for (const d of Object.values(scene.symbols))
    for (const p of d.children ?? []) {
      if (symbol(p) === root && p.start) p.start = before(p.start);
    }
  frame = Math.min(frame, root.frames);
  refresh();
}
$("cutFrame").onclick = removeFrame;
function clearKey() {
  const p = current();
  if (!p?.keys?.[frame] || p.locked) return;
  checkpoint("Clear keyframe");
  delete p.keys[frame];
  if (!Object.keys(p.keys).length) delete p.keys;
  refresh();
}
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
    scene.symbols[id] = {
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
    const b = bounds(layer, poses[items.indexOf(layer)]);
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
  scene.symbols[symbol] = {
    frames: root.frames,
    title: $("clipName").value,
    w,
    h,
    children,
    registration: origin,
  };
  const front = items.indexOf(layers.at(-1));
  selected = front - layers.length + 1;
  for (const layer of layers) items.splice(items.indexOf(layer), 1);
  items.splice(selected, 0, { name, symbol, x, y, ...origin });
  finishConversion();
}
function openSymbolDialog(empty) {
  $("symbolHeading").textContent = empty ? "New symbol" : "Convert to symbol";
  $("registrationLabel").hidden = $("registration").hidden = empty;
  $("clipType").value = "";
  $("groupBox").hidden = empty || items.length === 1;
  $("symbolDialog").showModal();
  $("clipName").select();
}
$("newSymbol").onclick = () => {
  stop();
  $("clipName").value = "Symbol " + Object.keys(scene.symbols).length;
  openSymbolDialog(true);
};
$("symbolForm").onsubmit = (event) => {
  event.preventDefault();
  if ($("registration").hidden) {
    $("symbolDialog").close();
    checkpoint("Create symbol");
    const id = "symbol" + crypto.randomUUID().slice(0, 8);
    const stateButton = $("clipType").value === "button";
    scene.symbols[id] = {
      title: $("clipName").value,
      autoBounds: true,
      frames: stateButton ? 4 : 1,
      stateButton,
      labels: stateButton ? { Up: 1, Over: 2, Down: 3, Hit: 4 } : {},
      registration: { sync: symbolMode() },
      children: [],
    };
    navigate([...path, id]);
    return;
  }
  const layers = items.filter(
    (item, i) => $("members").children[i].firstChild.checked,
  );
  if (layers.length > 1) {
    const names = new Set(layers.map((p) => p.name));
    for (const layer of items) {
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
  scene.symbols[id] = {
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
  if (root.stateButton && mode === "extend") return;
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
    for (const layer of items) {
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
    root.frames++;
    for (const p of items) {
      if (p.drawings) shiftAfter(p.drawings);
      if (p.syncOffsets) shiftAfter(p.syncOffsets);
      if (p.keys) shiftAfter(p.keys);
      if (p.frameMarkers) shiftAfter(p.frameMarkers);
      if (p.show) p.show = p.show.map((f) => (f > frame ? f + 1 : f));
      if (p.track) for (const i of [1, 2]) if (p.track[i] > frame) p.track[i]++;
    }
    if (root.sceneStarts) shiftAfter(root.sceneStarts);
    shiftAfter(actions);
    if (root.cues) shiftAfter(root.cues);
    for (const n in root.labels) if (root.labels[n] > frame) root.labels[n]++;
    frame++;
  } else if (current()) {
    const p = current(),
      v = pose(p, frame);
    if (!p.keys) {
      const [first, last] = p.show ?? [1, root.frames];
      const keys = { [first]: pose(p, first) };
      if (last < root.frames) keys[last + 1] = pose(p, last + 1);
      p.keys = keys;
    }
    delete p.track;
    delete v.channels;
    p.keys[frame] = {
      ...v,
      visible: mode !== "empty",
      tween: mode === "tween",
    };
  }
  refresh();
}
for (const id of ["extend", "key", "empty", "convert", "tween"])
  $(id).onclick = () => insert(id);
import { setupHelp } from "./help.js";
setupHelp(icon, stop);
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
  if (tool === "bone" && e.key === "Escape") return choose("select");
  if (drag?.pull && e.key === "Escape") return $("surface").onpointercancel();
  if (session.selectionGesture && e.key==="Escape") return choose("select");
  if (session.selectionGesture?.polygon && e.key==="Enter") {
    e.preventDefault();
    return finishSelection();
  }
  if (pen && ["Escape", "Enter"].includes(e.key)) {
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
let previewAudio, previewMuted = false, realTimePreview = false;
async function previewButtons() {
  stop();
  const copy = canvasScene(true);
  copy.sounds = scene.sounds;
  // A library button may not yet have a placement. Give it its own
  // temporary stage so its Hit frame and state transitions are active.
  if (root.stateButton) {
    copy.root = crypto.randomUUID();
    copy.symbols[copy.root] = {
      frames: 1,
      children: [{
        name: "sampleButton", symbol: path.at(-1),
        x: scene.width / 2, y: scene.height / 2,
      }],
    };
  }
  const dialog = $("buttonPreview");
  const closed = new Promise((resolve) => (dialog.onclose = resolve));
  dialog.showModal();
  try {
    const player = await createPlayer({
      container: $("buttonStage"),
      images,
      project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
    });
    player.setMuted(previewMuted);
    player.play();
    await closed;
    player.destroy();
  } catch (error) {
    dialog.close();
    note("Button preview failed. " + error.message);
  }
}
function controlPlayback(command) {
  if (command === "buttons") return previewButtons();
  if (command === "once") return playTimeline(true);
  if (command === "clock") {
    stop();
    realTimePreview = !realTimePreview;
    return;
  }
  if (command === "scrub") {
    session.scrubEnabled = !session.scrubEnabled;
    stopScrubbing();
    return;
  }
  if (command === "mute") {
    stopScrubbing();
    previewMuted = !previewMuted;
    if (previewMuted) {
      previewAudio?.context.close();
      previewAudio = null;
    } else if (timer) startPreviewAudio();
    return;
  }
  stop();
  frame = Math.max(1, Math.min(root.frames, {
    rewind: 1, last: root.frames, back: frame - 1, forward: frame + 1,
  }[command]));
  refreshPlayhead();
}
const transportMenu = document.createElement("dialog");
transportMenu.setAttribute("aria-label", "Playback controls");
document.body.append(transportMenu);
for (const item of document.querySelectorAll("[data-playback]"))
  item.onclick = () => controlPlayback(item.dataset.playback);
$("play").oncontextmenu = $("playbackOptions").onclick = (event) => {
  transportMenu.replaceChildren();
  for (const [id, label] of Object.entries({
    once: timer ? "Pause" : "Play once · Enter",
    buttons: "Preview buttons…",
    rewind: "Rewind · Home",
    back: "Step backward · ,",
    forward: "Step forward · .",
    last: "Go to end · End",
    clock: realTimePreview ? "Show every frame" : "Keep real time",
    scrub: session.scrubEnabled ? "Disable sound scrubbing" : "Enable sound scrubbing",
    mute: previewMuted ? "Unmute preview" : "Mute preview",
  })) button(transportMenu, label, () => {
    transportMenu.close();
    controlPlayback(id);
  });
  showContext(transportMenu, event);
};
function syncPreviewAudio() {
  if (!previewAudio?.mix) return;
  const { context, mix, voice, epoch } = previewAudio;
  const position = (frame - 1) / scene.fps;
  const previous = previewAudio.position;
  previewAudio.position = position;
  if (
    voice &&
    position > previous &&
    Math.abs(context.currentTime - epoch - position) < 0.08
  )
    return;
  voice?.stop();
  const source = context.createBufferSource();
  source.buffer = mix;
  source.connect(context.destination);
  source.start(0, position);
  previewAudio.voice = source;
  previewAudio.epoch = context.currentTime - position;
}
async function startPreviewAudio() {
  if (previewMuted || !Object.values(scene.symbols).some((def) => Object.keys(def.cues ?? {}).length)) return;
  const current = (previewAudio = { context: new AudioContext() });
  try {
    await current.context.resume();
    current.mix = await mixTimeline({ ...scene, root: path.at(-1) });
    if (previewAudio === current) syncPreviewAudio();
  } catch (error) {
    if (previewAudio === current)
      note("Audio preview failed. " + error.message);
  }
}

// Loop marks are authoring state only. They never change published timing.
let playbackRange;
function setPlaybackRange(range) {
  playbackRange = range;
  $("loopFrames").setAttribute("aria-pressed", String(!!range));
  $("loopFrames").title = range
    ? "Loop " + range.join("–") + " · Drag the end markers to adjust"
    : "Loop selected frames or the entire timeline";
}
$("loopFrames").onclick = () => {
  stop();
  const limits = session.keySelection.length > 1
    ? [Math.min(...session.keySelection), Math.max(...session.keySelection)]
    : [1, root.frames];
  setPlaybackRange(playbackRange ? null : limits);
  paint();
};
function nextPlaybackFrame(steps) {
  const [a, b] = playbackRange ?? [1, root.frames];
  const offset = frame < a || frame > b ? -1 : frame - a;
  return a + (offset + steps) % (b - a + 1);
}
function stop() {
  stopScrubbing();
  previewAudio?.context.close();
  previewAudio=null;
  clearInterval(timer);
  timer = null;
  $("play").title = "Play continuously · Enter plays once";
  $("play").textContent = "▶ Play";
}
$("play").onclick = () => playTimeline(false);
function playTimeline(once) {
  if (timer) {
    stop();
    refresh();
    return;
  }
  const [first, last] = playbackRange ?? [1, root.frames];
  if (once && (frame >= last || frame < first)) {
    frame = first;
    refreshPlayhead();
  }
  $("play").title = "Pause playback";
  $("play").textContent = "Ⅱ Pause";
  startPreviewAudio();
  const origin = performance.now();
  let elapsed = 0;
  timer = setInterval(() => {
    // Preserve the fractional part of the frame period. A blocked main
    // thread can skip paints without pushing later sound cues off time.
    const tick = realTimePreview
      ? Math.floor((performance.now() - origin) * scene.fps / 1000)
      : elapsed + 1;
    if (tick <= elapsed) return;
    const steps = tick - elapsed;
    elapsed = tick;
    if (once && frame + steps > last) {
      frame = last;
      stop();
      refreshPlayhead();
      return;
    }
    frame = nextPlaybackFrame(steps);
    syncPreviewAudio();
    $("frame").value = frame;
    paint(true);
    movePlayhead();
  }, realTimePreview ? 500 / scene.fps : 1000 / scene.fps);
}
function point(e, snap = true) {
  const rect = $("surface").getBoundingClientRect(),
    m = contextMatrix();
  const local = m
    .inverse()
    .transformPoint({
      x: ((e.clientX - rect.left) * scene.width) / rect.width,
      y: ((e.clientY - rect.top) * scene.height) / rect.height,
    });
  if (!snap) return {
    x: Math.round(local.x) - offset("width"),
    y: Math.round(local.y) - offset("height"),
  };
  const scale = rect.width / scene.width;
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
  selected = $("surface").contains(e.target) ? stageIndex(x, y) : -1;
  const p = current();
  const chosen = session.selectedRows.includes(selected) ? new Set(session.selectedRows.map(i => items[i])) : session.selectedLayers;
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
    command("Undo", () => $("undo").click(), !past.length);
    command("Redo", () => $("redo").click(), !future.length);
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
  const palette = clone(doc.swatches ?? []);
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
    const style = selected.checked ? d : doc.paintDefaults;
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
    doc.swatches=palette;
    doc.paintDefaults={
      fill:fill.color, fillOpacity:fill.opacity, lineColor:line.color,
      lineOpacity:line.opacity, outline:$("swatchWidth").valueAsNumber,
    };
    $("paint").value=fill.color;
    if (selected.checked) {
      Object.assign(d,doc.paintDefaults);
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

function stageIndex(x,y, at = frame) {
    const poses = resolvedPoses(at);
    return items.findLastIndex((p, i) => {
      if (p.locked || p.hidden || symbol(p).boneControl) return false;
      const b = bounds(p, poses[i]),
        local = b.matrix.inverse().transformPoint({ x: x - b.x, y: y - b.y });
      const d = symbol(p);
      const accuracy = doc.pencil?.accuracy ?? "default";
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
  selectionOverlay.setAttribute("viewBox",[-offset("width"),-offset("height"),scene.width,scene.height].join(" "));
  selectionOverlay.firstElementChild.setAttribute("d",pts);
}

// Imports and script dialogs can outlive the selection or document they opened on.
// Read the current session at event time, including after asynchronous decoding.
const session = {
  boneDrag: undefined,
  zoom: undefined,
  guideDrag: undefined,
  displayedFrame: undefined,
  scrubEnabled: false,
  guideSource: undefined,
  keySelection: [],
  selectedRows: [],
  frameClipboard: undefined,
  folderSelection: undefined,
  layerClipboard: undefined,
  selectedLayers: undefined,
  selectionGesture: undefined,
  stagePicked: undefined,
  get playbackRange() { return playbackRange; },
  get previewMuted() { return previewMuted; },
  get contexts() { return contexts; },
  get doc() { return doc; },
  get scene() { return scene; },
  get root() { return root; },
  get frame() { return frame; },
  get items() { return items; },
  get images() { return images; },
  get actions() { return actions; },
  set actions(value) { actions = value; },
  get path() { return path; },
  set selected(index) { selected = index; },
  get selected() { return selected; },
  get tool() { return tool; },
  get copiedPose() { return copiedPose; },
  get bindingSkin() { return bindingSkin; },
  get bindingIndex() { return bindingIndex; },
  get editingStroke() { return editingStroke; },
  get freeOwner() { return freeOwner; },
  get polyTool() { return polyTool; },
  set frame(value) { frame = value; },
  set copiedPose(value) { copiedPose = value; },
  set bindingSkin(value) { bindingSkin = value; },
  set bindingIndex(value) { bindingIndex = value; },
  set editingStroke(value) { editingStroke = value; },
  set widthOwner(value) { widthOwner = value; },


  set pen(value) { pen = value; },
  set freeOwner(value) { freeOwner = value; },
  get editMotion() { return editMotion; },
  set editMotion(value) { editMotion = value; },
  get allMotion() { return allMotion; },
  set allMotion(value) { allMotion = value; },
  get gradientOwner() { return gradientOwner; },
  set gradientOwner(value) { gradientOwner = value; },
  get drawGradient() { return drawGradient; },
  set drawGradient(value) { drawGradient = value; },
  get warpMode() { return warpMode; },
  set warpMode(value) { warpMode = value; },
  get widthOwner() { return widthOwner; },
  get pen() { return pen; },
  get drag() { return drag; },
  set drag(value) { drag = value; },
  get property() { return property; },
  set property(value) { property = value; },
};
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
const { reverseEase, reverseFrames, captureFrames, replaceFrames, frameSounds, captureTrack, clearSounds, placeSounds, blockedSounds, soundConflict, pasteLayer, drawingRange } = createFrameRanges(session, {
  clone, symbol, interval, markerRange, writeMarkers, cueAt, writeCue,
});
const { keySilhouette, shapeControls, shapeHintControls, drawHints } = createShapeHints(session, {
  $, note, symbol, current, checkpoint, button, field, options, refresh, stop, point,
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
const { fitVideo, trimVideo, videoMarkers } = createVideoEditor(session, {
  $, checkpoint, download, button, field, refresh,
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
  undoDraft: () => history(past, future),
  keepNote: () => clearTimeout(toastTimer),
});

$("videoPlace").onchange = () => {
  $("videoPlacement").disabled = !$("videoPlace").checked;
};
function hasSoundtrack(d) {
  return d.video && d.soundtrack && Object.hasOwn(scene.sounds ?? {}, d.soundtrack);
}
function soundtrackHint(d) {
  return "Update " + scene.sounds[d.soundtrack].name + " in all " +
    soundUses(d.soundtrack).length + " cues. Keep timing, trims and envelope edits.";
}
let replacementVideo;
function chooseVideo(id, updateSound = false) {
  replacementVideo = { id, updateSound };
  $("videoFile").click();
}
$("importVideo").onclick = () => chooseVideo();
$("videoFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  const url = URL.createObjectURL(file);
  const media = document.createElement("video");
  const wait = (event) =>
    new Promise((resolve, reject) => {
      media[event] = resolve;
      media.onerror = () => reject(Error("Unreadable or unsupported video."));
    });
  const before = JSON.stringify(doc),
    target = root,
    fps = scene.fps;
  const id = replacementVideo?.id ?? "video" + crypto.randomUUID().slice(0, 8);
  const updateSound = replacementVideo?.updateSound;
  replacementVideo = undefined;
  const previous = scene.symbols[id];
  const linked = previous ? !!previous.videoSource : $("linkVideo").checked;
  try {
    const libraryOnly = !previous && !$("videoPlace").checked;
    const guide = !libraryOnly && $("videoTrace").checked;
    const mode = $("videoMode").value;
    const start = $("videoAtFrame").checked ? frame : 1;
    const extend = $("videoExtend").checked;
    const resize = $("videoResize").checked;
    const audio = previous ? updateSound : $("videoAudio").checked;
    if (audio && !previous && !libraryOnly && cueAt(start, ""))
      throw Error(
        "A sound already starts on frame " +
          start +
          ". Import into the Library or choose another frame.",
      );
    let w, h, sound, embeddedCues;
    const video = [];
    let size =
      before.length - JSON.stringify(previous?.video ?? []).length + 512;
    if (updateSound) size -= scene.sounds[previous.soundtrack].bytes.length;
    const appendFrame = async (data) => {
      size += data.length + 3;
      if (size > 64 * 1024 * 1024 || data.length % 4 !== 0)
        throw Error(
          "Video exceeds local project size limit or contains incomplete PNG data.",
        );
      video.push(data);
      if (!cache.has(data)) cache.set(data, await decodeBitmap(data));
    };
    const cache = new Map();
    let local = audio || /\.(flv|f4v)$/i.test(file.name);
    if (!local) {
      media.muted = true;
      const ready = wait("onloadeddata");
      media.src = url;
      await ready;
      // WebM from a streaming encoder can have no duration metadata.
      // Decode its bounded local bytes instead of seeking an infinite range.
      local = !Number.isFinite(media.duration);
    }
    if (local) {
      note("Decoding video locally…");
      const response = await fetch("/import-video", {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Frame-Rate": String(fps),
          "X-Soundtrack": String(audio),
        },
        body: file,
      });
      if (!response.ok) throw Error(await response.text());
      const decoded = await response.json();
      ({ w, h, sound, embeddedCues } = decoded);
      size += sound?.bytes.length ?? 0;
      for (const data of decoded.video) await appendFrame(data);
    } else {
      const count = Math.ceil(media.duration * fps);
      w = media.videoWidth;
      h = media.videoHeight;
      if (!(
        count >= 1 &&
        count <= 1200 &&
        w * h > 0 &&
        Math.max(w, h) <= 8192 &&
        count * w * h <= 128000000
      ))
        throw Error(
          "Use a shorter clip (1,200 frames and 128 megapixels total).",
        );
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      for (let i = 0; i < count; i++) {
        const sought = wait("onseeked");
        media.currentTime = Math.min(
          (i + 0.1) / fps,
          (i / fps + media.duration) / 2,
        );
        await sought;
        // Chromium can signal seeked before the decoded surface is drawable.
        await new Promise(requestAnimationFrame);
        ctx.drawImage(media, 0, 0);
        await appendFrame(canvas.toDataURL().split(",")[1]);
        note("Sampling video " + (i + 1) + " / " + count);
      }
    }
    const frames = video.length;
    if (target !== root || before !== JSON.stringify(doc))
      throw Error("The timeline changed during import. Try again.");
    // Changing both sources is a single undoable edit. A shorter replacement
    // must not silently truncate another instance's trimmed or split cue.
    if (updateSound && (!sound || soundUses(previous.soundtrack).some(
      (cue) => cue.mode !== "stop" && cue.end > sound.duration,
    ))) throw Error("Soundtrack is too short for an existing cue. Use picture-only replacement to keep the current audio.");
    checkpoint(updateSound ? "Update video and soundtrack" : "Import video");
    for (const [key, image] of cache) images.set(key, image);
    let soundtrack;
    if (sound) {
      soundtrack = previous?.soundtrack ?? crypto.randomUUID();
      (scene.sounds ??= {})[soundtrack] = { ...sound, name: file.name + ".wav" };
      if (!previous && !libraryOnly)
        writeCue(start, "", {
          id: soundtrack,
          ...(guide ? { guide: true } : {}),
          mode: "stream",
          start: 0,
          end: sound.duration,
          volume: 1,
          plays: 1,
        });
    }
    if (previous) {
      Object.assign(previous, { video, frames, embeddedCues, title: file.name, w, h });
      if (linked) previous.videoSource = file.name;
      for (const def of Object.values(scene.symbols))
        for (const p of def.children ?? [])
          if (p.symbol === id) fitVideo(p, previous, true);
      refresh();
    } else {
      scene.symbols[id] = {
        kind: "video",
        title: file.name,
        soundtrack,
        ...(linked ? { videoSource: file.name } : {}),
        frames,
        video,
        embeddedCues,
        w,
        h,
        registration: mode === "movie" ? {} : { sync: mode },
      };
      if (libraryOnly) refresh();
      else {
        if (resize && root === scene.symbols[scene.root]) {
          scene.width = w;
          scene.height = h;
          if (root.art?.[0]?.[0] === "rect") {
            root.art[0][3] = w;
            root.art[0][4] = h;
          }
          session.zoom = null;
        }
        if (extend) root.frames = Math.max(root.frames, start + frames - 1);
        place(id, false, 0, 0, start, guide);
      }
    }
    const message = linked
      ? "Linked " + file.name + ". Relink after reopening."
      : "Embedded " +
        frames +
        (sound
          ? " video frames with stereo sound."
          : " silent video frames at " + fps + " fps.");
    note(message + (libraryOnly ? " Added to Library only." : "") +
      (updateSound ? " Updated soundtrack. Existing cues kept." : ""));
  } catch (error) {
    note("Video import failed. " + error.message);
  } finally {
    URL.revokeObjectURL(url);
  }
};
setupMediaImports(session, { $, note, checkpoint, place, refresh });
function placeComponent(component) {
  const linked = $("linkedKit").checked;
  const inset =
    component.width === scene.width && component.height === scene.height
      ? 0
      : 32;
  if (linked && component.link) {
    if (recursive(component.link))
      return note("A symbol cannot contain itself.");
    return place(component.link, true, inset, inset);
  }
  checkpoint("Place component");
  const children = [];
  const target = linked ? {} : root;
  target.frontFirst = true;
  const folders = new Map();
  for (const layer of component.layers) {
    let folder;
    for (const group of layer.groups ?? []) {
      if (!folders.has(group.key)) {
        const header = {
          id: crypto.randomUUID(),
          name: group.name,
          folder,
          at: linked ? children.length : items.length,
        };
        (target.layerFolders ??= []).push(header);
        folders.set(group.key, header.id);
      }
      folder = folders.get(group.key);
    }
    const id = "ui" + crypto.randomUUID().slice(0, 8);
    scene.symbols[id] = clone(layer.definition);
    scene.symbols[id].title ||= layer.layerName || component.title;
    const entry = {
      name: instanceName(layer.layerName || scene.symbols[id].title, linked ? children : items),
      symbol: id,
      folder,
      layerName: layer.layerName ?? component.title,
    };
    if (linked) children.push({ ...entry, x: layer.x, y: layer.y });
    else items.push({ ...entry, x: inset + layer.x, y: inset + layer.y });
  }
  if (linked) {
    const id = "kit" + crypto.randomUUID().slice(0, 8);
    component.link = id;
    const left = Math.min(...children.map((c) => c.x)),
      top = Math.min(...children.map((c) => c.y));
    const w = Math.max(...children.map((c) => c.x + symbol(c).w)) - left;
    const h = Math.max(...children.map((c) => c.y + symbol(c).h)) - top;
    scene.symbols[id] = {
      ...target,
      title: component.title + " · clip",
      frames: 1,
      w,
      h,
      left,
      top,
      children,
    };
    return place(id, false, inset, inset);
  }
  selected = items.length - 1;
  refresh();
}
