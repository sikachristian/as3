import { primitivePath } from "./primitives.js";
import { newFilter, reliefTypes } from "./effects.js";
import { gallery, requestArchive, thumbnail } from "./gallery.js";
import { svgFrame } from "./svg-export.js";
import { movieAudio, timelineWav, mixTimeline, streamVoices, decodeCue, playCue } from "./movie-audio.js";
import { organizeInspector, addMessage, icon } from "./workspace.js";
import {
  paintPath,
  shapePolygons,
  brushBoundary,
  probeArtwork,
  gradientAxis,
  easeAt,
  graphicFrame,
  graphicElapsed,
  extendingWidth,
  solveBones,
  limitSlide,
  contour,
  connectCue,
  cueTracks,
  publishedCues,
  sceneList,
  frameLabels,
  createPlayer,
  pose,
  rotationDistance,
  bitmapSize,
  decodeBitmap,
  placementMatrix,
  sliceRegions,
} from "./player.js";
const $ = (id) => document.getElementById(id);
const [station, form, ink] = await (await fetch("/examples")).json();
const typefaces = new Set(await (await fetch("/fonts.json")).json());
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
  players = [],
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
  selectionGesture=null;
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
function imageBudget(
  bitmaps,
  {
    maxAssets = 1200,
    maxEncoded = 64 * 1024 * 1024,
    maxPixels = 128000000,
    message =
      "Project images exceed 1,200 assets, 64 MiB, or 128 megapixels.",
  } = {},
) {
  const dimensions = new Map();
  let encoded = 0,
    pixels = 0;
  for (const bitmap of bitmaps) {
    if (typeof bitmap !== "string" || !bitmap) throw Error(message);
    if (dimensions.has(bitmap)) continue;
    encoded += bitmap.length;
    if (dimensions.size >= maxAssets || encoded > maxEncoded)
      throw Error(message);
    let size;
    try {
      size = bitmapSize(bitmap);
    } catch {
      throw Error(message);
    }
    pixels += size[0] * size[1];
    if (pixels > maxPixels) throw Error(message);
    dimensions.set(bitmap, size);
  }
  return dimensions;
}
async function openProject(data, entry = null) {
  const cache = new Map();
  const bitmaps = [];
  for (const d of Object.values(data.scene.symbols))
    if (d.kind === "video") {
      if (d.videoSource) {
        d.video = [];
        continue;
      }
      if (!Array.isArray(d.video))
        throw Error("Missing video frames for " + d.title);
      if (d.video.length > 1200)
        throw Error(
          "Project images exceed 1,200 assets, 64 MiB, or 128 megapixels.",
        );
      if (d.video.length !== d.frames || !d.video.every(Boolean))
        throw Error("Missing video frames for " + d.title);
      for (const bitmap of d.video) bitmaps.push(bitmap);
    } else if (d.bitmap) bitmaps.push(d.bitmap);
  const dimensions = imageBudget(bitmaps);
  const text = Object.values(data.scene.symbols).filter((d) => typefaces.has(d.font));
  if (text.length) await Promise.all(text.map(loadTypeface));
  try {
    for (const bitmap of dimensions.keys())
      cache.set(bitmap, await decodeBitmap(bitmap));
  } catch (error) {
    for (const image of cache.values()) image.close();
    throw error;
  }
  // A drag or playback timer belongs to the previous timeline. A pending
  // pointerup must never apply its coordinates to the new document.
  stop();
  drag = null;
  editMotion = allMotion = false;
  $("sketch").setAttribute("hidden", "");
  audioRequest = null;
  rememberedSync = "event";
  replacementVideo = undefined;
  $("linkVideo").checked = $("videoTrace").checked = false;
  $("xflVideoSound").checked = false;
  $("videoPlace").checked = $("videoExtend").checked = true;
  $("videoResize").checked = $("videoAtFrame").checked = $("videoAudio").checked = false;
  $("videoPlacement").disabled = false;
  $("videoMode").value = "once";
  zoom = null;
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
  frameClipboard = null;
  layerClipboard = null;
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
for (const id of ["pip", "peek", "relay", "switchboard", "timing", "reach", "workshop", "posing", "airtime", "orbit", "pulse"])
  $(id).onclick = async () => openProject(await (await fetch("/" + id)).json());
$("ink").onclick = () => openProject(ink);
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
import { readXfl, writeXfl, readFolder, checksum } from "./xfl.js";
function saveLegacy(extension) {
  try {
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
import { bitmapMovie, swfImages } from "./swf.js";
async function importMovie(file) {
  const { fps, images, width, height } = await swfImages(file);
  imageBudget(images, {
    maxAssets: 96,
    maxEncoded: 3200000,
    maxPixels: 32000000,
    message: "SWF images exceed the stage limit.",
  });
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
    if (/\.(xfl|fla)$/i.test(file.name))
      return await openProject(stageClipLayers(nameImport(await readXfl(file, form.main, undefined, $("xflVideoSound").checked))));
    if (file.size > 64 * 1024 * 1024)
      throw Error("Choose a Studio project under 64 MiB.");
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
// PNGs are already compressed. Store each payload once in a ZIP32 archive.
function bundle(files) {
  const parts = [],
    directory = [];
  let offset = 0,
    size = 0;
  const word = (...nums) => Uint8Array.from(nums.flatMap((n) => [n, n >>> 8]));
  const long = (...nums) => word(...nums.flatMap((n) => [n, n >>> 16]));
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path);
    const fields = [
      word(20, 0, 0, 0, 33),
      long(checksum(bytes), bytes.length, bytes.length),
      word(name.length, 0),
    ];
    parts.push(long(0x04034b50), ...fields, name, bytes);
    directory.push(
      long(0x02014b50),
      word(20),
      ...fields,
      word(0, 0, 0),
      long(0, offset),
      name,
    );
    offset += 30 + name.length + bytes.length;
    size += 46 + name.length;
  }
  return new Blob([
    ...parts,
    ...directory,
    long(0x06054b50),
    word(0, 0, files.length, files.length),
    long(size, offset),
    word(0),
  ]);
}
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
async function encodeOpus(pcm, duration) {
  if (!pcm.length) return null;
  const config = {
    codec: "opus",
    sampleRate: 48000,
    numberOfChannels: 2,
    bitrate: 128000,
    opus: { frameDuration: 20000 },
  };
  if (
    !window.AudioEncoder ||
    !(await AudioEncoder.isConfigSupported(config)).supported
  )
    throw Error(
      "Opus encoding is unavailable. Turn off timeline sound or use MP4.",
    );
  const packets = [];
  let header, problem;
  const encoder = new AudioEncoder({
    error: (e) => (problem = e),
    output: (chunk, metadata) => {
      header ??= metadata.decoderConfig.description;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({
        timestamp: chunk.timestamp,
        key: true,
        data,
        audio: true,
      });
    },
  });
  try {
    encoder.configure(config);
    const rate = config.sampleRate;
    // Submit whole seconds without flushing between them. A flush inserts
    // silence to complete an Opus packet and must only happen at the end.
    // Pad the codec lookahead. Some browsers otherwise
    // drop the tail when a cut ends between 20 ms packet boundaries.
    const length = pcm.length + 4 * rate * 0.04;
    for (let i = 0; i < length; i += 4 * rate) {
      const data = new Uint8Array(Math.min(4 * rate, length - i));
      data.set(pcm.subarray(i, i + data.length));
      const input = new AudioData({
        format: "s16",
        sampleRate: rate,
        numberOfChannels: 2,
        numberOfFrames: data.length / 4,
        timestamp: (i * 250000) / rate,
        data,
      });
      try {
        encoder.encode(input);
      } finally {
        input.close();
      }
    }
    await encoder.flush();
  } catch (e) {
    throw problem ?? e;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  // OpusHead stores pre-skip in 48 kHz samples even for a 44.1 kHz input.
  // The last block also needs its trailing encoder padding removed.
  const delay = Math.round(
    (new DataView(header).getUint16(10, true) * 1e9) / 48000,
  );
  const end = Math.round(duration * 1e9) + delay;
  const needed = Math.ceil(end / 20000000);
  if (packets.length < needed)
    throw Error("Opus audio ended before the final frame.");
  packets.length = needed;
  packets.at(-1).padding = needed * 20000000 - end;
  return { header, delay, packets };
}
// EBML element IDs follow the Matroska/WebM registry. Four-byte size
// fields and a fixed time base keep this writer limited to small movies.
function webMovie(width, height, fps, frames, audio, milliseconds) {
  const bytes = (...args) => Uint8Array.from(args);
  const uint = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  const text = (s) => new TextEncoder().encode(s);
  function element(id, ...items) {
    const data = new Blob(items);
    return new Blob([bytes(...id), uint(0x10000000 + data.size), data]);
  }
  const header = element(
    [0x1a, 0x45, 0xdf, 0xa3],
    element([0x42, 0x86], bytes(1)),
    element([0x42, 0xf7], bytes(1)),
    element([0x42, 0xf2], bytes(4)),
    element([0x42, 0xf3], bytes(8)),
    element([0x42, 0x82], text("webm")),
    element([0x42, 0x87], bytes(audio ? 4 : 2)),
    element([0x42, 0x85], bytes(2)),
  );
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0, milliseconds ?? (1000 * frames.length) / fps);
  const info = element(
    [0x15, 0x49, 0xa9, 0x66],
    element([0x2a, 0xd7, 0xb1], uint(1000000)),
    element([0x44, 0x89], duration),
    element([0x4d, 0x80], text("AS3 Studio 1.0 RC")),
    element([0x57, 0x41], text("AS3 Studio 1.0 RC")),
  );
  const rate = new DataView(new ArrayBuffer(8));
  rate.setFloat64(0, 48000);
  const tracks = element(
    [0x16, 0x54, 0xae, 0x6b],
    element(
      [0xae],
      element([0xd7], bytes(1)),
      element([0x73, 0xc5], bytes(1)),
      element([0x83], bytes(1)),
      element([0x86], text("V_VP8")),
      element([0x23, 0xe3, 0x83], uint(Math.round(1e9 / fps))),
      element(
        [0xe0],
        element([0xb0], uint(width)),
        element([0xba], uint(height)),
      ),
    ),
    ...(audio
      ? [
          element(
            [0xae],
            element([0xd7], bytes(2)),
            element([0x73, 0xc5], bytes(2)),
            element([0x83], bytes(2)),
            element([0x86], text("A_OPUS")),
            element([0x63, 0xa2], audio.header),
            element([0x56, 0xaa], uint(audio.delay)),
            element([0x56, 0xbb], uint(80000000)),
            element([0xe1], element([0xb5], rate), element([0x9f], bytes(2))),
          ),
        ]
      : []),
  );
  const packets = frames
    .concat(audio?.packets ?? [])
    .sort((a, b) => a.timestamp - b.timestamp);
  const clusters = [];
  let base, blocks;
  for (const packet of packets) {
    const ms = Math.round(packet.timestamp / 1000);
    if (!blocks || ms - base >= 1000 || (!packet.audio && packet.key)) {
      base = ms;
      blocks = [element([0xe7], uint(base))];
      clusters.push(blocks);
    }
    const time = ms - base;
    const block = bytes(
      packet.audio ? 0x82 : 0x81,
      time >> 8,
      time,
      packet.key && !packet.padding ? 128 : 0,
    );
    // A partial final frame must override the track's default duration.
    if (milliseconds && packet === frames.at(-1)) {
      blocks.push(element(
        [0xa0],
        element([0xa1], block, packet.data),
        element([0x9b], uint(Math.max(1, milliseconds - ms))),
      ));
      continue;
    }
    blocks.push(
      packet.padding
        ? element(
            [0xa0],
            element([0xa1], block, packet.data),
            element([0x75, 0xa2], uint(packet.padding)),
          )
        : element([0xa3], block, packet.data),
    );
  }
  const body = element(
    [0x18, 0x53, 0x80, 0x67],
    info,
    tracks,
    ...clusters.map((blocks) => element([0x1f, 0x43, 0xb6, 0x75], ...blocks)),
  );
  return new Blob([header, body], { type: "video/webm" });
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
function spritePixels(ctx, w, h, trim) {
  let left = 0,
    top = 0,
    right = w,
    bottom = h;
  if (trim) {
    left = w;
    top = h;
    right = bottom = 0;
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (data[4 * (y * w + x) + 3]) {
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x + 1);
          bottom = Math.max(bottom, y + 1);
        }
    // Empty frames retain a transparent pixel and their timing.
    if (!right) {
      left = top = 0;
      right = bottom = 1;
    }
  }
  const pixels = ctx.getImageData(left, top, right - left, bottom - top);
  return {
    offsetX: left,
    offsetY: top,
    w: pixels.width,
    h: pixels.height,
    pixels,
  };
}
// Split every intersecting free rectangle at the four edges of a placed
// sprite and remove contained regions. Rotation is deliberately disabled.
function maxRects(parts, width) {
  let free = [{ x: 0, y: 0, right: width, bottom: Infinity }];
  const contains = (a, b) =>
    a.x <= b.x && a.y <= b.y && a.right >= b.right && a.bottom >= b.bottom;
  for (const part of parts
    .slice()
    .sort((a, b) => b.height - a.height || b.width - a.width)) {
    const { width: w, height: h } = part;
    const available = free.filter(
      (r) => r.right - r.x >= w && r.bottom - r.y >= h,
    );
    const { x, y } = available.sort((a, b) => a.y - b.y || a.x - b.x)[0];
    part.x = x;
    part.y = y;
    const next = [];
    for (const r of free) {
      if (x >= r.right || x + w <= r.x || y >= r.bottom || y + h <= r.y)
        next.push(r);
      else {
        if (x > r.x) next.push({ ...r, right: x });
        if (y > r.y) next.push({ ...r, bottom: y });
        if (x + w < r.right) next.push({ ...r, x: x + w });
        if (y + h < r.bottom) next.push({ ...r, y: y + h });
      }
    }
    free = next.filter(
      (r, i) =>
        !next.some(
          (other, j) =>
            i !== j && contains(other, r) && (j < i || !contains(r, other)),
        ),
    );
  }
}
function packAtlas(sheet, frames, parts, indices, settings) {
  const { extrude, border, padding, packing } = settings;
  const gap = extrude * 2 + padding;
  for (const p of parts) {
    p.width = p.w + gap;
    p.height = p.h + gap;
  }
  const maxW = Math.max(...parts.map((p) => p.width)),
    maxH = Math.max(...parts.map((p) => p.height));
  if (packing === "maxrects") {
    const area = parts.reduce((n, p) => n + p.width * p.height, 0);
    maxRects(parts, Math.max(maxW, Math.ceil(Math.sqrt(area))));
  } else {
    const cols = Math.ceil(Math.sqrt((parts.length * maxH) / maxW));
    for (const [i, p] of parts.entries()) {
      p.x = (i % cols) * maxW;
      p.y = Math.floor(i / cols) * maxH;
    }
  }
  const width =
    2 * border - padding + Math.max(...parts.map((p) => p.x + p.width));
  const height =
    2 * border - padding + Math.max(...parts.map((p) => p.y + p.height));
  if (width * height > 32000000 || Math.max(width, height) > 16384)
    return false;
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext("2d");
  for (const p of parts) {
    p.x += border + extrude;
    p.y += border + extrude;
    const { w, h, x, y, pixels } = p;
    ctx.putImageData(pixels, x, y);
    // Extend edge pixels into the gutter without scaling the sprite.
    if (extrude) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, x, y, 1, h, x - extrude, y, extrude, h);
      ctx.drawImage(sheet, x + w - 1, y, 1, h, x + w, y, extrude, h);
      const left = x - extrude,
        span = w + 2 * extrude;
      ctx.drawImage(sheet, left, y, span, 1, left, y - extrude, span, extrude);
      ctx.drawImage(
        sheet,
        left,
        y + h - 1,
        span,
        1,
        left,
        y + h,
        span,
        extrude,
      );
    }
  }
  frames.forEach((frame, i) => {
    const { x, y, w, h, offsetX, offsetY } = parts[indices[i]];
    Object.assign(frame, {
      sourceW: frame.w,
      sourceH: frame.h,
      x,
      y,
      w,
      h,
      offsetX,
      offsetY,
    });
  });
  return true;
}
// Export an editable EaselJS player plus a reusable, transparent stage
// sprite. Never interpolate user-authored script text into JavaScript.
async function exportCreateJS(sheet, frames, main, fps, actions, background) {
  const binary = async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw Error("Missing EaselJS resources");
    return new Uint8Array(await response.arrayBuffer());
  };
  const runtime = await binary("/easeljs.min.js");
  const license = await binary("/easeljs-license.txt");
  const text = (value) => new TextEncoder().encode(value);
  const translated = {},
    manual = [];
  for (const [key, body] of Object.entries(actions)) {
    const command = /^\s*(stop|play)\s*\(\s*\)\s*;?\s*$/.exec(body);
    if (command) translated[key] = command[1];
    else if (body.trim()) manual.push(Number(key));
  }
  const { w, h } = frames[0];
  const metadata = {
    width: w,
    height: h,
    fps,
    background,
    labels: main.labels,
    frames: frames.map(({ x, y, w, h }) => [x, y, w, h]),
    actions: translated,
  };
  const imageURL = sheet.toDataURL();
  const report = {
    version: "EaselJS 1.0.2",
    translatedRootActions: translated,
    translateRootFrames: manual,
    notes: [
      "Only standalone root stop() and play() actions are translated for the preview. Frame numbers are one-based.",
      "Rewrite all other frame actions, document classes and symbol scripts in JavaScript. No AS3 source is included.",
      "The transparent PNG contains flattened stage poses. Symbol instances, vector editing, button interaction, sound and independent child playback are omitted.",
      "Load easeljs.min.js and library.js, await AS3Library.ready and add AS3Library.createSprite() to your own Stage. Sprite frames start at zero. Keep sheet.png beside the HTML and retain the EaselJS license.",
    ],
  };
  const library = `// Reusable EaselJS sprite. Frame rectangles are in sheet pixels.
window.AS3Library = (() => {
  const data = ${JSON.stringify(metadata)};
  const image = new Image();
  image.src = location.protocol === "file:" ? "${imageURL}" : "sheet.png";
  const ready = image.decode();
  function createSprite() {
    const sheet = new createjs.SpriteSheet({
      images: [image],
      frames: data.frames,
      framerate: data.fps
    });
    return new createjs.Sprite(sheet);
  }
  return { data, ready, createSprite };
})();
`;
  const preview = `// Edit the one-based frame actions here.
AS3Library.ready.then(() => {
  const { data, createSprite } = AS3Library;
  const canvas = document.getElementById("stage");
  canvas.width = data.width;
  canvas.height = data.height;
  canvas.style.backgroundColor = data.background;
  const stage = new createjs.Stage(canvas);
  stage.tickOnUpdate = false;
  const sprite = stage.addChild(createSprite());
  let playing = true;
  function seek(frame) {
    sprite.gotoAndStop(frame - 1);
    const command = data.actions[frame];
    if (command === "stop") playing = false;
    if (command === "play") playing = true;
    stage.update();
  }
  function step() {
    seek(1 + ((sprite.currentFrame + 1) % data.frames.length));
  }
  seek(1);
  createjs.Ticker.framerate = data.fps;
  const tick = createjs.Ticker.on("tick", () => { if (playing) step(); });
  window.preview = {
    stage, sprite, seek, step,
    play() { playing = true; },
    pause() { playing = false; },
    dispose() { createjs.Ticker.off("tick", tick); stage.enableDOMEvents(false); }
  };
});
`;
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AS3 Studio 1.0 RC · CreateJS preview</title>
<style>body{margin:0;display:grid;min-height:100vh;place-items:center;background:#15181c}canvas{max-width:100%;max-height:100vh}</style>
<canvas id="stage"></canvas>
<script src="easeljs.min.js"></script>
<script src="library.js"></script>
<script src="preview.js"></script></html>`;
  download(
    bundle([
      ["index.html", text(html)],
      ["library.js", text(library)],
      ["preview.js", text(preview)],
      ["translation.json", text(JSON.stringify(report, null, 2))],
      [
        "sheet.png",
        Uint8Array.from(atob(imageURL.split(",")[1]), (c) => c.charCodeAt(0)),
      ],
      ["easeljs.min.js", runtime],
      ["EaselJS-LICENSE.txt", license],
    ]),
    "-createjs.zip",
  );
  note(
    "CreateJS stage sprite exported without sound. Only standalone root stop() and play() are translated. Review translation.json.",
  );
}
async function rasterize(swf = false, settings = null, createJS = false) {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const { width: w, height: h, fps, symbols } = copy;
  const main = symbols[copy.root],
    count = main.frames;
  const cols = Math.min(count, Math.ceil(Math.sqrt((count * h) / w))),
    rows = Math.ceil(count / cols);
  const width = w * cols,
    height = h * rows;
  if (
    width * height > 32000000 ||
    Math.max(width, height) > 16384 ||
    (Math.max(w, h) > 6553 && swf)
  )
    return note(
      "Sprite sheet too large. Reduce the frame count or stage size.",
    );
  const timelineActions = doc.actions;
  const background = createJS && main.art[0][5];
  if (!swf) main.art.shift();
  const container = document.createElement("div");
  const player = await createPlayer({
    linearExport: true,
    container,
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    if (
      container.querySelector("input,textarea,output,button[data-as3-button]")
    )
      return note(
        "Use Publish for text fields and buttons. PNG export requires canvas layers. SWF also uses canvas layers.",
      );
    const sheet = document.createElement("canvas");
    sheet.width = width;
    sheet.height = height;
    const tile = document.createElement("canvas");
    tile.width = w;
    tile.height = h;
    const png = async (canvas) =>
      new Uint8Array(
        await (
          await new Promise((resolve) => canvas.toBlob(resolve))
        ).arrayBuffer(),
      );
    const frames = [],
      files = [];
    const ctx = tile.getContext("2d");
    const parts = [],
      indices = [],
      seen = new Map();
    for (let i = 0; i < count; i++) {
      if (i) player.step();
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(container.querySelector("canvas"), 0, 0, w, h);
      const x = (i % cols) * w,
        y = Math.floor(i / cols) * h;
      const encoded = tile.toDataURL().split(",")[1];
      if (settings) {
        if (settings.stack && seen.has(encoded))
          indices.push(seen.get(encoded));
        else {
          seen.set(encoded, parts.length);
          indices.push(parts.length);
          parts.push(spritePixels(ctx, w, h, settings.trim));
        }
      } else sheet.getContext("2d").drawImage(tile, x, y);
      const file = "frames/" + String(i + 1).padStart(4, "0") + ".png";
      frames.push({ file, x, y, w, h, time: i / fps });
      // Avoid waiting for a separate browser idle period for each frame.
      files.push([
        file,
        Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0)),
      ]);
      note("Rendering PNG " + (i + 1) + " / " + count);
      if (i % 8 === 0) await new Promise(requestAnimationFrame);
    }
    if (swf) {
      download(bitmapMovie(w, h, fps, files), ".swf");
      return note("SWF 8 exported as bitmap frames without scripts or sound.");
    }
    if (createJS) {
      try {
        await exportCreateJS(
          sheet,
          frames,
          main,
          fps,
          timelineActions,
          background,
        );
      } catch {
        note(
          "CreateJS export failed. Check the local EaselJS installation and retry.",
        );
      }
      return;
    }
    if (settings && !packAtlas(sheet, frames, parts, indices, settings))
      return note("Sprite sheet too large. Reduce padding or stage size.");
    files.push(
      ["sheet.png", await png(sheet)],
      [
        "sheet.json",
        new TextEncoder().encode(
          JSON.stringify(
            {
              width: sheet.width,
              height: sheet.height,
              fps,
              frames,
              labels: main.labels,
              ...(settings && { settings }),
            },
            null,
            2,
          ),
        ),
      ],
    );
    download(bundle(files), "-sprites.zip");
    note(
      "Exported transparent frames, sprite sheet and timing data without scripts or audio.",
    );
  } finally {
    player.destroy();
  }
}
async function exportSvg() {
  stop();
  if (missingVideo()) return;
  const at = frame, name = doc.name;
  try {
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
function resolvedPoses(at = frame) {
  const poses = items.map((layer) => ({
    ...pose(layer, at),
    placement: layer,
    name: layer.name,
  }));
  solveBones(poses, at, scene.fps);
  return poses;
}
$("bones").onchange = () => choose(tool);
let bindingSkin,
  bindingIndex = 0;
const boneReferences = ["lower", "hand", "target"];
const armatureReferences = [...boneReferences, "parent"];
function releaseBranches(name) {
  for (const layer of items) {
    if (layer.ik?.parent !== name) continue;
    delete layer.ik.parent;
    delete layer.ik.joint;
  }
}
function armatureFolder(p, family) {
  const names = new Set();
  for (const layer of family) {
    names.add(layer.name);
    for (const key of boneReferences) if (layer.ik[key]) names.add(layer.ik[key]);
  }
  const tree = folderTree();
  function group(parent) {
    const children = parent.children.filter(n => !n.children && names.has(n.value.name));
    if (!children.length) return parent.children.some(n => n.children && group(n));
    if (children.length !== names.size) return false;
    checkpoint("Create armature folder");
    parent.children.splice(parent.children.indexOf(children[0]), 0, {
      value: { name: "Armature · " + p.name, id: crypto.randomUUID() },
      children,
    });
    parent.children = parent.children.filter(n => !children.includes(n));
    saveTree(tree);
    return true;
  }
  if (!group(tree)) note("Move all armature layers into the same folder first.");
}
function branchControls(box, p, poses) {
  const rig = p.ik;
  const roots = poses.filter(u => u._chain).map(u => u.placement);
  const descendants = new Set([p.name]);
  for (const name of descendants)
    for (const layer of roots)
      if (layer.ik.parent === name) descendants.add(layer.name);
  const parents = roots.filter(layer => !descendants.has(layer.name));
  const parent = parents.find(layer => layer.name === rig.parent);
  if (parents.length || rig.parent)
    options("Branch parent", rig.parent ?? "", {
      "": "Independent armature",
      ...Object.fromEntries(parents.map(layer => [layer.name, layer.name])),
    }, value => {
      if (value) {
        rig.parent = value;
        rig.joint = "elbow";
      } else {
        delete rig.parent;
        delete rig.joint;
      }
    });
  function link(label, layer) {
    button(box, label + layer.name, () => {
      selected = items.indexOf(layer);
      refresh();
    }).className = "wide";
  }
  if (parent) {
    options("Branch joint", rig.joint, {
      shoulder: "Shoulder",
      elbow: "Elbow",
      ...(parent.ik.hand ? { wrist: "Wrist" } : {}),
      tip: "Tip",
    }, value => rig.joint = value);
    link("Select parent · ", parent);
    for (const sibling of roots)
      if (sibling !== p && sibling.ik.parent === parent.name)
        link("Select sibling · ", sibling);
  }
  for (const layer of roots)
    if (layer.ik.parent === p.name) link("Select branch · ", layer);
  if (!rig.parent)
    button(box, "Create armature folder", () =>
      armatureFolder(p, roots.filter(layer => descendants.has(layer.name))),
    ).className = "wide";
}
function usesBone(owner, name) {
  return boneReferences.some((key) => owner.ik?.[key] === name);
}
// Armature pose markers live on both the root and the reach target.
// Preserve the other channels in each key and move both or neither.
function shiftArmaturePose(p, from, to, copy) {
  const target = items.find((layer) => layer.name === p.ik.target);
  if (!target?.keys?.[from] || !p.keys?.[from])
    return note("Insert a pose on the root and IK target first.");
  if (p.locked || target.locked)
    return note("Unlock the root and IK target first.");
  if (!copy && from === 1)
    return note("Keep the first pose at frame 1 or copy it.");
  if (!Number.isInteger(to) || to < 1 || to > root.frames)
    return note("Choose an existing timeline frame.");
  if (p.keys[to] || target.keys[to])
    return note("Choose a frame with no root or IK target key.");
  checkpoint("Retime pose");
  for (const layer of [p, target]) {
    retimeMarkers(layer, [from], to - from, copy);
    layer.keys[to] = clone(layer.keys[from]);
    if (!copy) delete layer.keys[from];
  }
  frame = to;
  selected = items.indexOf(p);
  refresh();
}
function boneTiming(box, p, target) {
  const rig = p.ik;
  const group = document.createElement("div");
  group.className = "wide";
  group.setAttribute("aria-label", "Bone timing");
  box.append(group);
  const insert = button(group, "Insert pose", () => {
    checkpoint("Insert pose");
    for (const layer of [p, target]) {
      layer.keys ??= { 1: pose(layer, 1) };
      const key = pose(layer, frame);
      layer.keys[frame] = { ...key, tween: true };
      const previous = Object.keys(layer.keys)
        .map(Number)
        .findLast((n) => n < frame);
      if (previous) layer.keys[previous].tween = true;
    }
    refresh();
  });
  insert.disabled = !!(p.locked || target.locked);
  if (p.keys?.[frame] && target.keys?.[frame]) {
    const label = document.createElement("label");
    label.textContent = "Pose frame";
    const input = document.createElement("input");
    Object.assign(input, {
      type: "number",
      min: 1,
      max: root.frames,
      value: frame,
    });
    label.append(input);
    group.append(label);
    for (const copy of [false, true]) {
      button(group, copy ? "Copy pose here" : "Move pose here", () =>
        shiftArmaturePose(p, frame, input.valueAsNumber, copy),
      );
    }
    group.title =
      "Ctrl or Command-drag a root key to move the pose. Hold Alt or Option to copy.";
  }
  const spring = rig.spring;
  const toggle = button(
    group,
    "Bone spring",
    () => {
      checkpoint("Toggle bone spring");
      rig.spring ??= { enabled: false, strength: 45, damping: 35 };
      rig.spring.enabled = !rig.spring.enabled;
      refresh();
    },
    spring?.enabled,
  );
  toggle.setAttribute("aria-pressed", String(!!spring?.enabled));
  if (spring) {
    for (const [name, prop] of [
      ["Bone strength", "strength"],
      ["Bone damping", "damping"],
    ]) {
      const input = field(
        name,
        spring[prop],
        (value) => (spring[prop] = Math.max(0, Math.min(100, value))),
        "number",
      );
      input.min = 0;
      input.max = 100;
      input.disabled = !spring.enabled;
    }
  }
}
function keyJoint(layer, patch) {
  if (frame > 1 || layer.keys) {
    layer.keys ??= { 1: pose(layer, 1) };
    layer.keys[frame] = { ...(layer.keys[frame] ?? pose(layer, frame)), ...patch };
  } else Object.assign(layer, patch);
}
const degrees = (a) => (a * 180) / Math.PI;
let showHints = true;
function shapeSegments(p) {
  const times = Object.keys(p.keys).map(Number);
  const i = times.indexOf(frame);
  const previous = p.keys[times[i - 1]],
    here = p.keys[frame],
    next = p.keys[times[i + 1]];
  return {
    outgoing: here.tween && next?.shape,
    incoming:
      previous?.tween && previous.shape && previous.hints?.length
        ? previous
        : null,
  };
}
// Sample a single closed vector in its own local coordinates. Reject
// groups and compound paths rather than drawing across disconnected fills.
function keySilhouette(d) {
  if (["rect", "ellipse", "circle"].includes(d.kind)) {
    const kind = d.kind === "circle" ? "ellipse" : d.kind;
    return { kind, points: contour(kind), hole: (d.oval?.inner ?? 0) / 100 };
  }
  if (!["polystar", "path"].includes(d.kind) || d.openPath) return;
  const source = d.art[0][6];
  if (!/z\s*$/i.test(source) || /[mM]/.test(source.slice(1))) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("d", source);
  const length = svg.getTotalLength();
  const points = Array.from({ length: 96 }, (_, i) => {
    const { x, y } = svg.getPointAtLength((length * i) / 96);
    return [x / d.w, y / d.h];
  });
  return { kind: "custom", points, hole: 0 };
}
function keyPaint(d) {
  return {
    gradient: d.gradient ?? "",
    angle: d.angle ?? 0,
    endColor: d.endColor ?? "#ffffff",
    outline: d.outline ?? 0,
    lineColor: d.lineColor ?? "#000000",
  };
}
function shapeControls(box, p, d, shape) {
  const { incoming, outgoing } = shapeSegments(p);
  const key = p.keys[frame];
  if (outgoing)
    options(
      "Contour blend",
      key.shapeBlend ?? "distributive",
      {
        distributive: "Distributive",
        angular: "Angular",
      },
      (mode) => (key.shapeBlend = mode),
    );
  options(
    "Contour source",
    "",
    {
      "": "Choose artwork",
      ...Object.fromEntries(items.map((item, i) => [i, item.name])),
    },
    (id) => {
      const source = id && keySilhouette(symbol(items[id]));
      if (!source)
        return note("Break apart groups and choose one closed vector shape.");
      Object.assign(shape, source);
    },
  );
  button(box, "Reverse contour winding", () => {
    checkpoint("Reverse contour winding");
    shape.points = [shape.points[0], ...shape.points.slice(1).reverse()];
    for (const [owner, side] of [
      [incoming, 1],
      [key, 0],
    ]) {
      for (const pair of owner?.hints ?? []) {
        if (pair[side] !== null)
          pair[side] = (shape.points.length - pair[side]) % shape.points.length;
      }
    }
    refresh();
  }).className = "wide";
  field(
    "Contour hole %",
    (shape.hole ?? 0) * 100,
    (v) => (shape.hole = Math.max(0, Math.min(0.99, v / 100))),
    "number",
  );
  if (!shape.style) {
    button(box, "Key fill and stroke", () => {
      checkpoint("Key fill and stroke");
      for (const k of Object.values(p.keys))
        if (k.shape) k.shape.style ??= keyPaint(d);
      refresh();
    }).className = "wide";
    return;
  }
  const style = shape.style;
  options(
    "Key fill type",
    style.gradient,
    { "": "Solid", linear: "Linear gradient", radial: "Radial gradient" },
    (v) => (style.gradient = v),
  );
  if (style.gradient) {
    field("Key fill end", style.endColor, (c) => (style.endColor = c), "color");
    if (style.gradient === "linear")
      field("Key fill angle", style.angle, (n) => (style.angle = n), "number");
  }
  field(
    "Contour stroke",
    style.outline,
    (n) => (style.outline = Math.max(0, n)),
    "number",
  );
  field(
    "Contour stroke color",
    style.lineColor,
    (c) => (style.lineColor = c),
    "color",
  );
}
function shapeHintControls(box, p) {
  const { incoming, outgoing } = shapeSegments(p);
  const key = p.keys[frame];
  if (outgoing) {
    const add = button(box, "Add shape hint", () => {
      checkpoint("Add shape hint");
      key.hints ??= [];
      key.hints.push([null, null]);
      showHints = true;
      refresh();
    });
    add.disabled = key.hints?.length >= 26;
  }
  if (incoming || key.hints?.length) {
    button(
      box,
      "Show shape hints",
      () => {
        showHints = !showHints;
        refresh();
      },
      showHints,
    );
    button(box, "Remove all shape hints", () => {
      checkpoint("Clear shape hints");
      if (incoming) delete incoming.hints;
      delete key.hints;
      refresh();
    });
  }
}
function drawHints() {
  const svg = $("hints"),
    p = current();
  svg.replaceChildren();
  if (!showHints || !p?.keys?.[frame]?.shape || p.locked || p.hidden) return;
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const { incoming, outgoing } = shapeSegments(p);
  const d = symbol(p),
    key = p.keys[frame],
    matrix = placementMatrix(pose(p, frame), p);
  const coords = key.shape.points.map(([x, y]) =>
    matrix.transformPoint({ x: x * d.w, y: y * d.h }),
  );
  const center = matrix.transformPoint({ x: d.w / 2, y: d.h / 2 });
  for (const [side, owner] of [
    [0, outgoing && key],
    [1, incoming],
  ]) {
    if (!owner?.hints) continue;
    owner.hints.forEach((pair, i) => {
      const index = pair[side];
      const at = coords[index] ?? center;
      const group = document.createElementNS(svg.namespaceURI, "g");
      const letter = String.fromCharCode(97 + i);
      group.setAttribute(
        "aria-label",
        "Shape hint " + letter + (side ? " end" : " start"),
      );
      group.innerHTML =
        '<circle r="10"/><text y="4" text-anchor="middle">' +
        letter +
        "</text>";
      const move = ({ x, y }) =>
        group.setAttribute("transform", "translate(" + x + " " + y + ")");
      move(at);
      group.setAttribute(
        "fill",
        index === null ? "#ff6464" : side ? "#65e897" : "#ffdc54",
      );
      svg.append(group);
      group.onpointerdown = (e) => {
        e.stopPropagation();
        stop();
        group.setPointerCapture(e.pointerId);
        group.onpointermove = (ev) => move(point(ev, false));
        group.onpointerup = group.onpointercancel = (ev) => {
          group.onpointermove =
            group.onpointerup =
            group.onpointercancel =
              null;
          if (ev.type === "pointercancel") return drawHints();
          const rect = $("surface").getBoundingClientRect();
          checkpoint("Edit shape hint");
          if (
            ev.clientX < rect.left ||
            ev.clientX > rect.right ||
            ev.clientY < rect.top ||
            ev.clientY > rect.bottom
          )
            owner.hints.splice(i, 1);
          else {
            const q = point(ev, false);
            const distances = coords.map((v) =>
              Math.hypot(q.x - v.x, q.y - v.y),
            );
            const nearest = Math.min(...distances);
            pair[side] = nearest <= 16 ? distances.indexOf(nearest) : null;
          }
          refresh();
        };
      };
    });
  }
}
// Store cubic control points in symbol coordinates. The ordinary vector
// artwork remains sufficient for playback and published movies.
let pen;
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
  const p = pen.owner ?? {};
  return placementMatrix(pose(p, frame), p);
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
    items.some((q) => q.mask === p.name || usesBone(q, p.name))
  )
    return;
  const v = pose(p, frame);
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
  selected = items.indexOf(p);
  const nodes = clone(symbol(p).anchors);
  pen = {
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
  const path = mappedNodes(other, penMatrix().inverse().multiply(matrix));
  for (const [i, node] of path.entries()) node.smooth = other[i].smooth;
  // Reverse the second contour when both selected ends have the same
  // orientation. Incoming and outgoing controls swap roles in that case.
  if (fromStart === !!pen.fromStart) {
    path.reverse();
    for (const n of path) [n.left, n.right] = [n.right, n.left];
  }
  const [before, after] = pen.fromStart ? [path, pen.nodes] : [pen.nodes, path];
  const tip = before.at(-1),
    next = after[0];
  if (Math.hypot(tip.at[0] - next.at[0], tip.at[1] - next.at[1]) < 1e-6) {
    return before.slice(0, -1).concat(
      { ...tip, right: next.right, smooth: false },
      after.slice(1),
    );
  }
  return before.concat(after);
}
function joinPen(p, fromStart, matrix) {
  pen.nodes = joiningNodes(p, fromStart, matrix);
  pen.index = pen.fromStart ? 0 : pen.nodes.length - 1;
  commitPen(p);
}
// Keep anchor and tangent hit targets circular in screen space. The
// circle center follows the path, but its radius ignores its transform.
function penDotMatrix(svg) {
  const inverse = svg.getScreenCTM().inverse();
  inverse.e = inverse.f = 0;
  return (x, y) => new DOMMatrix().translate(x, y).multiply(inverse).toString();
}
function penContacts(svg, position = penDotMatrix(svg)) {
  const owner = pen.owner;
  if (!pen.adding || (owner && !penCandidate(owner))) return;
  for (const p of items) {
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
          svg.querySelector("path").setAttribute("d", penPath(preview, false));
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
  const { nodes, index, closed } = pen;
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
  if (!pen.adding) {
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
    const el = node("circle", {
      transform: position(pt.x, pt.y),
      r: 5,
      fill,
      "aria-label": label + " " + (i + 1),
    }, svg);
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
  if (pen.owner) penContacts(svg, position);
}
function penLocal(e, snap = true) {
  const { x, y } = penMatrix().inverse().transformPoint(point(e, snap));
  return [x, y];
}
function penDown(e, i, part) {
  if (i === undefined && !pen.adding) return choose("select");
  if (pen.adding && pen.owner && part === "anchor") {
    if (i === (pen.fromStart ? pen.nodes.length - 1 : 0)) return closePen();
    if (i === (pen.fromStart ? 0 : pen.nodes.length - 1))
      return choose("select");
  }
  const start = penLocal(e);
  if (!Number.isFinite(start[0]))
    return note("Restore the instance scale to edit anchors.");
  $("surface").setPointerCapture(e.pointerId);
  pen.drag = { before: clone(pen.nodes), index: pen.index, start, part };
  if (i === undefined) {
    const prev = pen.nodes.at(pen.fromStart ? 0 : -1);
    if (prev && e.shiftKey) constrainPen(start, prev.at);
    if (pen.fromStart) {
      pen.nodes.unshift(penNode(start));
      i = 0;
    } else i = pen.nodes.push(penNode(start)) - 1;
  }
  pen.index = i;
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
  const { nodes, index, drag } = pen;
  if (!drag) {
    if (pen.adding && nodes.length) {
      const at = penLocal(e);
      if (!Number.isFinite(at[0])) return;
      if (e.shiftKey) constrainPen(at, nodes.at(pen.fromStart ? 0 : -1).at);
      const preview = pen.fromStart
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
    const key = part ?? (pen.fromStart ? "left" : "right");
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
  const gesture = pen.drag;
  if (!gesture) return;
  delete pen.drag;
  if (gesture.part && !gesture.moved) return showInspector();
  if (pen.nodes.length > 1) commitPen();
}
function commitPen(join, deleted) {
  checkpoint(join ? "Join Pen paths" : "Edit pen path");
  if (join) {
    detachSoundLayer(join);
    const index = items.indexOf(join);
    items.splice(index, 1);
    for (const folder of root.layerFolders ?? [])
      if (folder.at > index) folder.at--;
    selected = items.indexOf(pen.owner);
  }
  const { nodes, closed } = pen;
  if (!pen.owner) {
    const id = "pen" + crypto.randomUUID().slice(0, 6);
    const [x, y] = nodes[0].at;
    for (const n of nodes)
      for (const key of ["at", "left", "right"])
        n[key] = [n[key][0] - x, n[key][1] - y];
    pen.owner = { name: id, symbol: id, x, y };
    if (frame > 1) pen.owner.show = [frame, root.frames];
    items.push(pen.owner);
    selected = items.length - 1;
    scene.symbols[id] = {
      kind: "path",
      frames: 1,
      outline: 2,
      lineColor: $("paint").value,
      fill: $("paint").value,
      openPath: true,
    };
  }
  if (pen.adding && assetRefs(pen.owner.symbol).length > 1)
    pen.owner.symbol = duplicateDefinition(pen.owner.symbol);
  if (pen.owner.mergeDrawing && closed && symbol(pen.owner).penClosed) {
    mirrorMergeEdit(deleted);
    storePull(pen.owner, nodes);
  } else storePen(symbol(pen.owner), nodes, closed);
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
  pen.closed = true;
  pen.adding = false;
  commitPen();
}
function insertPenAnchor(i, target) {
  // De Casteljau subdivision preserves the entire curve, even for a click
  // away from the midpoint. Refine the nearest sampled parameter locally.
  const nodes = pen.nodes,
    a = nodes[i],
    b = nodes[(i + 1) % nodes.length];
  function split(t) {
    const mix = (u, v) => u.map((x, j) => x + (v[j] - x) * t);
    const p = mix(a.at, a.right),
      q = mix(a.right, b.left),
      r = mix(b.left, b.at);
    const left = mix(p, q),
      right = mix(q, r);
    return { p, r, node: { at: mix(left, right), left, right, smooth: true } };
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
  pen.index = i + 1;
  commitPen();
}
function penControls(box, p, d) {
  if (pen?.owner !== p) {
    button(box, "Edit anchors", () => {
      choose("select");
      choose("pen");
      pen = {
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
  if (pen.closed) {
    button(box, "Reopen path", () => {
      pen.closed = false;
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
        pen.adding && !!pen.fromStart === fromStart,
      ).title = fromStart
        ? "Extend the first anchor"
        : "Extend the last anchor";
    button(box, "Close Pen path", closePen);
  }
  button(box, "Add anchor", () =>
    insertPenAnchor(
      pen.closed ? pen.index : Math.min(pen.index, pen.nodes.length - 2),
    ),
  );
  button(box, "Delete anchor", () => {
    const deleted = pen.index;
    pen.nodes.splice(pen.index, 1);
    pen.index = Math.min(pen.index, pen.nodes.length - 1);
    commitPen(undefined, deleted);
  }).disabled = pen.nodes.length <= 2;
  const n = pen.nodes[pen.index];
  if (n.smooth) {
    button(box, "Split handles", () => {
      n.smooth = false;
      commitPen();
    });
  } else {
    button(box, "Convert to smooth", () => {
      const a =
        pen.nodes[(pen.index + pen.nodes.length - 1) % pen.nodes.length];
      const b = pen.nodes[(pen.index + 1) % pen.nodes.length];
      const angle = Math.atan2(b.at[1] - a.at[1], b.at[0] - a.at[0]);
      const v = [24 * Math.cos(angle), 24 * Math.sin(angle)];
      n.left = n.at.map((x, i) => x - v[i]);
      n.right = n.at.map((x, i) => x + v[i]);
      n.smooth = true;
      commitPen();
    });
  }
  button(box, "Convert to corner", () => {
    pen.nodes[pen.index] = penNode(n.at);
    commitPen();
  });
}
let editingStroke;
// Motion overlays use local timeline coordinates, never the movie's artwork.
let editMotion = false,
  allMotion = false,
  motionClipboard;
function motionTimes(p) {
  const keys = p.keys;
  if (!keys) return [];
  const times = Object.keys(keys).map(Number);
  return times.length > 1 && (p.motionPath || times.some((n) => keys[n].tween))
    ? times
    : [];
}
// Sample subframes too, so short curved tweens retain their shape when
// converted to an independent path. Reuse the guide's arc-length convention.
function motionTable(p, times) {
  const points = [];
  for (let i = 1; i < times.length; i++) {
    const a = times[i - 1],
      b = times[i],
      count = Math.max(16, b - a);
    for (let j = 0; j <= count; j++)
      points.push(pose(p, a + ((b - a) * j) / count));
  }
  return pathDistances(points);
}
function motionControls(box, p, d) {
  const times = motionTimes(p);
  const copy = (table) => {
    const [x, y] = table[0],
      [a, b] = table.at(-1);
    if (a === x && b === y)
      return note("Choose an open stroke with distinct endpoints.");
    motionClipboard = table;
    note("Motion path copied.");
    showInspector();
  };
  if (d.points)
    button(box, "Copy stroke as motion path", () =>
      copy(guideTable(p, d, frame)),
    ).className = "wide";
  if (!times.length || p.motionGuide || p.guide) return;
  button(
    box,
    "Edit motion path",
    () => {
      choose("select");
      editingStroke = null;
      editMotion = !editMotion;
      refresh();
    },
    editMotion,
  );
  button(
    box,
    "Always show motion paths",
    () => {
      allMotion = !allMotion;
      refresh();
    },
    allMotion,
  );
  button(box, "Copy motion path", () => copy(motionTable(p, times)));
  if (p.locked || p.hidden) return;
  function command(name, apply, active) {
    return button(
      box,
      name,
      () => {
        checkpoint(name);
        apply();
        refresh();
      },
      active,
    );
  }
  const index = times.indexOf(frame);
  if (!p.motionPath && index > 0 && index < times.length - 1 &&
      p.keys[times[index - 1]].tween && p.keys[frame].tween) {
    const key = p.keys[frame];
    command("Rove position key", () => (key.rove = !key.rove), key.rove);
  }
  command("Paste motion path", () => {
    p.motionPath = clone(motionClipboard);
    p.rovingPath = true;
    p.reversePath = false;
  }).disabled = !motionClipboard;
  command(
    "Orient to motion path",
    () => (p.orientPath = !p.orientPath),
    p.orientPath,
  );
  if (p.motionPath) {
    command(
      "Reverse motion path",
      () => (p.reversePath = !p.reversePath),
      p.reversePath,
    );
    command("Restore keyed motion", () => {
      delete p.motionPath;
      delete p.rovingPath;
      delete p.reversePath;
    });
  } else {
    command("Straighten motion path", () => {
      for (const key of Object.values(p.keys)) {
        delete key.bendX;
        delete key.bendY;
      }
    });
    button(box, "Rove motion keys", () => {
      const table = motionTable(p, times);
      if (table.length < 2)
        return note("Move the object between keys before roving.");
      checkpoint("Rove motion path");
      p.motionPath = table;
      p.rovingPath = true;
      p.reversePath = false;
      refresh();
    });
  }
}
function drawMotion(svg) {
  if (tool !== "select" || (!editMotion && !allMotion)) return;
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  function node(type, attrs) {
    const el = document.createElementNS(svg.namespaceURI, type);
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, value);
    svg.append(el);
    return el;
  }
  for (const p of items) {
    if (p.hidden || (!allMotion && p !== current())) continue;
    const times = motionTimes(p);
    if (!times.length) continue;
    const points = p.motionPath || motionTable(p, times);
    node("polyline", {
      points: points.map(([x, y]) => x + "," + y).join(" "),
      opacity: p === current() ? 1 : 0.45,
      "aria-label": "Motion path for " + p.name,
    });
    for (let f = times[0]; f <= times.at(-1); f++) {
      const { x, y } = pose(p, f);
      node("rect", {
        x: x - 1.5,
        y: y - 1.5,
        width: 3,
        height: 3,
        fill: "#15cde4",
      });
    }
    if (!editMotion || p !== current() || p.locked || p.motionGuide) continue;
    function handle(name, x, y, adjust, bend = false) {
      const el = node("circle", {
        cx: x,
        cy: y,
        r: bend ? 6 : 5,
        fill: bend ? "#ffb65f" : "#65e897",
        "aria-label": name,
      });
      el.setAttribute("aria-description", "Shift-drag to move the entire path");
      el.onpointerdown = (start) => {
        start.preventDefault();
        start.stopPropagation();
        stop();
        const origin = point(start),
          initial = clone(p);
        svg.setPointerCapture(start.pointerId);
        const update = (move) => {
          const at = point(move);
          const dx = at.x - origin.x, dy = at.y - origin.y;
          if (start.shiftKey) {
            if (initial.motionPath) {
              p.motionPath = initial.motionPath.map(([x,y,d]) => [x+dx,y+dy,d]);
            } else {
              for (const t of times) {
                const v = pose(initial, t);
                p.keys[t].x = v.x + dx;
                p.keys[t].y = v.y + dy;
              }
            }
          } else adjust(dx,dy);
        };
        svg.onpointermove = (move) => {
          update(move);
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          Object.assign(p, clone(initial));
          const at = point(end);
          if (end.type === "pointerup" && (at.x !== origin.x || at.y !== origin.y)) {
            update(end);
            const result = clone(p);
            Object.assign(p, initial);
            if (JSON.stringify(result) !== JSON.stringify(initial)) {
              checkpoint("Edit motion path");
              Object.assign(p,result);
            }
          }
          refresh();
        };
      };
    }
    if (p.motionPath) {
      // Pull copied endpoints or bend the whole stroke without losing corners.
      const length = points.at(-1)[2];
      const sample = { ...p, reversePath: false, keys: { 1: {}, 33: {} } };
      const center = pose(sample, 17);
      const dense = points.map(([x, y, d]) => [x, y, d]);
      for (let i = 1; i < 32; i++) {
        const { x, y } = pose(sample, i + 1);
        dense.push([x, y, (i * length) / 32]);
      }
      dense.sort((a, b) => a[2] - b[2]);
      for (const [name, x, y, weight] of [
        ["start", points[0][0], points[0][1], (u) => 1 - u],
        ["end", points.at(-1)[0], points.at(-1)[1], (u) => u],
        ["bend", center.x, center.y, (u) => 4 * u * (1 - u)],
      ]) {
        handle(
          "Motion path " + name,
          x,
          y,
          (dx, dy) => {
            const table = pathDistances(
              dense.map(([a, b, d]) => ({
                x: a + dx * weight(d / length),
                y: b + dy * weight(d / length),
              })),
            );
            if (table.length > 1) p.motionPath = table;
          },
          name === "bend",
        );
      }
      continue;
    }
    for (const [i, t] of times.entries()) {
      const { x, y } = pose(p, t),
        key = p.keys[t],
        next = times[i + 1];
      if (key.channels) continue;
      if (key.tween && next) {
        const v = pose(p, next);
        const a = key.bendX ?? 0,
          b = key.bendY ?? 0;
        handle(
          "Motion bend " + t,
          (x + v.x) / 2 + a,
          (y + v.y) / 2 + b,
          (dx, dy) => {
            p.keys[t].bendX = a + dx;
            p.keys[t].bendY = b + dy;
          },
          true,
        );
      }
      handle("Motion key " + t, x, y, (dx, dy) => {
        p.keys[t].x = x + dx;
        p.keys[t].y = y + dy;
      });
    }
  }
}
let gradientOwner, drawGradient = false;
const gradientShapes = ["rect", "ellipse", "circle", "path", "polystar"];
function applyLinearGradient(d) {
  delete d.bitmapFill;
  d.gradient = "linear";
  d.endColor = d.fill === "#ffffff" ? "#172630" : "#ffffff";
}
function startGradient(p) {
  choose("select");
  editingStroke = null;
  widthOwner = undefined;
  gradientOwner = p;
  $("propertiesTab").click();
  refresh();
  const group = $("properties").querySelector('[aria-label="Paint style"]').closest("details");
  if (!group.open) group.querySelector("summary").click();
  group.scrollIntoView({ block: "nearest" });
}
$("gradientTool").onclick = () => {
  stop();
  const p = current(), d = p && symbol(p);
  if (!p || gradientShapes.includes(tool)) {
    const next = !drawGradient;
    choose(next ? (gradientShapes.includes(tool) ? tool : "rect") : "select");
    drawGradient = next;
    $("gradientTool").setAttribute("aria-pressed", String(next));
    note(next ? "Drag to draw a gradient shape. Adjust its colors and angle in Gradient." : "Select a shape.");
    return;
  }
  if (p.locked || p.hidden || !(d.points || gradientShapes.includes(d.kind)))
    return note("Select an unlocked shape or stroke to edit its gradient.");
  if (!d.gradient) {
    checkpoint("Apply gradient");
    applyLinearGradient(d);
  }
  startGradient(p);
};
const activeStops = new WeakMap();
function gradientControls(box, p, d) {
  const prefix = p ? "" : "Effect ";
  const stops = d.gradientStops ?? [
    { offset: 0, color: d.fill, alpha: 1 },
    { offset: 1, color: d.endColor ?? "#ffffff", alpha: 1 },
  ];
  const index = Math.min(activeStops.get(d) ?? 0, stops.length - 1);
  const target = stops[index];
  function storeStop(stop) {
    d.gradientStops = stops.sort((a, b) => a.offset - b.offset);
    activeStops.set(d, Math.max(0, stops.indexOf(stop)));
    d.fill = stops[0].color;
    d.endColor = stops.at(-1).color;
    if (p) updateArt(d);
  }
  function add(offset) {
    if (stops.length >= 15) return;
    checkpoint("Add gradient stop");
    const value = { offset, color: $("paint").value, alpha: 1 };
    stops.push(value);
    storeStop(value);
    refresh();
  }
  function remove(stop) {
    stops.splice(stops.indexOf(stop), 1);
    storeStop(stops[0]);
  }
  const ramp = document.createElement("div");
  ramp.className = "wide gradientRamp";
  ramp.setAttribute("aria-label", prefix + "Gradient stops");
  box.append(ramp);
  const preview = () =>
    (ramp.style.backgroundImage =
      "linear-gradient(to right," +
      stops
        .map(
          (s) =>
            s.color +
            Math.round(s.alpha * 255)
              .toString(16)
              .padStart(2, "0") +
            " " +
            100 * s.offset +
            "%",
        )
        .join(",") +
      "),repeating-conic-gradient(#333 0 25%, #eee 0 50%)");
  preview();
  const position = (e) => {
    const rect = ramp.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };
  ramp.onclick = (e) => {
    if (e.target === ramp) add(position(e));
  };
  for (const [i, stop] of stops.entries()) {
    const pin = button(
      ramp,
      "",
      () => {
        activeStops.set(d, stops.indexOf(stop));
        showInspector();
      },
      i === index,
    );
    pin.setAttribute("aria-label", prefix + "Gradient stop " + (i + 1));
    pin.style.left = stop.offset * 100 + "%";
    pin.style.backgroundColor = stop.color;
    pin.onpointerdown = (e) => {
      pin.setPointerCapture(e.pointerId);
      const start = stop.offset;
      pin.onpointermove = (event) => {
        stop.offset = position(event);
        pin.style.left = stop.offset * 100 + "%";
        preview();
      };
      pin.onpointerup = pin.onpointercancel = (event) => {
        pin.onpointermove = pin.onpointerup = pin.onpointercancel = null;
        const next = stop.offset;
        stop.offset = start;
        const deleting =
          event.clientY > ramp.getBoundingClientRect().bottom + 22 &&
          stops.length > 2;
        if (event.type === "pointercancel") return showInspector();
        if (!deleting && next === start) return;
        checkpoint("Move gradient stop");
        if (deleting) remove(stop);
        else {
          stop.offset = next;
          storeStop(stop);
        }
        refresh();
      };
    };
  }
  field(
    prefix + "Stop color",
    target.color,
    (v) => {
      target.color = v;
      storeStop(target);
    },
    "color",
  );
  field(
    prefix + "Stop alpha %",
    target.alpha * 100,
    (v) => {
      target.alpha = curveLimit(v / 100);
      storeStop(target);
    },
    "number",
  );
  field(
    prefix + "Stop position %",
    Number((target.offset * 100).toFixed(3)),
    (v) => {
      target.offset = curveLimit(v / 100);
      storeStop(target);
    },
    "number",
  );
  button(box, prefix + "Add stop", () => {
    let left = 0,
      right = 0;
    for (let i = 1; i < stops.length; i++)
      if (stops[i].offset - stops[i - 1].offset > right - left) {
        left = stops[i - 1].offset;
        right = stops[i].offset;
      }
    add((left + right) / 2);
  }).disabled = stops.length >= 15;
  button(box, prefix + "Remove stop", () => {
    checkpoint("Remove gradient stop");
    remove(target);
    refresh();
  }).disabled = stops.length <= 2;
  if (!p) return;
  const info = gradientGeometry(d);
  const metric = (key, title) =>
    field(
      title,
      Number(info[key].toFixed(3)),
      (v) => {
        if (key === "rotation" && !info.radial && !d.gradientAxis) d.angle = v;
        else setGradientAxis(d, { ...info, [key]: v });
      },
      "number",
    );
  metric("x", "Gradient X");
  metric("y", "Gradient Y");
  metric("size", "Gradient size");
  metric("rotation", "Angle");
  if (info.radial)
    field(
      "Focal point %",
      (d.gradientFocal ?? 0) * 100,
      (v) => (d.gradientFocal = limitFocus(v / 100)),
      "number",
    );
  button(
    box,
    gradientOwner === p ? "Finish gradient" : "Transform gradient",
    () => {
      choose("select");
      editingStroke = null;
      widthOwner = undefined;
      gradientOwner = gradientOwner === p ? undefined : p;
      refresh();
    },
  ).className = "wide";
  button(box, "Reset gradient transform", () => {
    checkpoint("Reset gradient");
    delete d.gradientAxis;
    delete d.gradientFocal;
    delete d.angle;
    refresh();
  }).className = "wide";
}
const limitFocus = (n) => Math.max(-0.99, Math.min(0.99, n));
function gradientGeometry(d) {
  const [[x, y], [u, v]] = gradientAxis(d);
  const radial = d.gradient === "radial";
  return {
    radial,
    x: radial ? x : (x + u) / 2,
    y: radial ? y : (y + v) / 2,
    size: Math.hypot(u - x, v - y),
    rotation: (Math.atan2(v - y, u - x) * 180) / Math.PI,
  };
}
function setGradientAxis(d, { radial, x, y, size, rotation }) {
  const radius = Math.max(1, size) / (radial ? 1 : 2);
  const angle = (rotation * Math.PI) / 180,
    dx = radius * Math.cos(angle),
    dy = radius * Math.sin(angle);
  d.angle = rotation;
  d.gradientAxis = [radial ? [x, y] : [x - dx, y - dy], [x + dx, y + dy]];
}
function drawGradientHandles(svg, p, d) {
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const m = placementMatrix(resolvedPoses()[selected], p),
    inverse = m.inverse();
  if (!Number.isFinite(inverse.a)) return;
  const g = gradientGeometry(d),
    { x, y, radial } = g;
  const angle = (g.rotation * Math.PI) / 180,
    dx = Math.cos(angle),
    dy = Math.sin(angle),
    r = g.size / (radial ? 1 : 2);
  const pointAt = (along, normal) =>
    m.transformPoint({
      x: x + dx * along - dy * normal,
      y: y + dy * along + dx * normal,
    });
  function node(tag, attrs) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  }
  if (radial) {
    node("ellipse", {
      cx: x, cy: y, rx: r, ry: r,
      transform: m.toString(), class: "gradientBoundary",
    });
  }
  const line = [pointAt(-r, 0), pointAt(r, 0), pointAt(r, 20)];
  node("polyline", { points: line.map((pt) => pt.x + "," + pt.y).join(" ") });
  function handle(label, along, normal, apply) {
    const center = pointAt(along, normal);
    const el = node("circle", {
      cx: center.x,
      cy: center.y,
      r: 6,
      fill: label === "center" ? "#63efda" : "#fbf3d2",
      "aria-label": "Gradient " + label,
    });
    const title = document.createElementNS(svg.namespaceURI, "title");
    title.textContent = "Drag gradient " + label;
    el.append(title);
    el.onpointerdown = (start) => {
      start.stopPropagation();
      stop();
      svg.setPointerCapture(start.pointerId);
      const before = snapshot();
      svg.onpointermove = (move) => {
        const pos = inverse.transformPoint(point(move, false));
        apply(pos, move);
        paint();
      };
      svg.onpointerup = svg.onpointercancel = (end) => {
        svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
        if (end.type === "pointercancel") {
          ({ doc, selected, frame, path, contexts } = before);
          bind();
          gradientOwner = current();
        } else {
          recordStep(before, "Transform gradient");
        }
        refresh();
      };
    };
  }
  handle("center", 0, 0, (pt) =>
    setGradientAxis(d, { ...g, x: pt.x, y: pt.y }),
  );
  handle("size handle", r, 0, (pt) =>
    setGradientAxis(d, {
      ...g,
      size: Math.hypot(pt.x - x, pt.y - y) * (radial ? 1 : 2),
    }),
  );
  handle("rotate handle", r, 20, (pt, move) => {
    let rotation =
      ((Math.atan2(pt.y - y, pt.x - x) - Math.atan2(20, r)) * 180) / Math.PI;
    if (move.shiftKey) rotation = Math.round(rotation / 45) * 45;
    setGradientAxis(d, { ...g, rotation });
  });
  if (radial)
    handle("focus", (d.gradientFocal ?? 0) * r, -16, (pt) => {
      d.gradientFocal = limitFocus(((pt.x - x) * dx + (pt.y - y) * dy) / r);
    });
}
// Keep the editable centerline. Width positions are fractions of arc length,
// and widths are multiples of the inspector's Stroke width.
let widthOwner,
  widthIndex = 1;
function widthTable(d) {
  const table = guideTable({}, d);
  if (table.length === 1) table.push([table[0][0] + 0.001, table[0][1], 0.001]);
  const length = table.at(-1)[2];
  for (const p of table) p[2] /= length;
  return table;
}
function widthAt(path, t) {
  let i = 1;
  while (path[i][2] < t) i++;
  const [x, y, a] = path[i - 1],
    [u, v, b] = path[i],
    f = (t - a) / (b - a);
  return [x + (u - x) * f, y + (v - y) * f, t];
}
function widthStations(d) {
  const table = widthTable(d);
  const stations = table.slice();
  for (const [t] of d.widthPoints)
    if (!table.some((p) => p[2] === t)) stations.push(widthAt(table, t));
  stations.sort((a, b) => a[2] - b[2]);
  let segment = 1;
  return stations.map(([x, y, t], i) => {
    while (d.widthPoints[segment][0] < t) segment++;
    const [a, from] = d.widthPoints[segment - 1],
      [b, to] = d.widthPoints[segment];
    const r = (d.stroke * (from + ((to - from) * (t - a)) / (b - a))) / 2;
    const [ax, ay] = stations[Math.max(0, i - 1)],
      [bx, by] = stations[Math.min(stations.length - 1, i + 1)];
    const angle = Math.atan2(by - ay, bx - ax);
    return { x, y, t, r, dx: Math.cos(angle), dy: Math.sin(angle) };
  });
}
function widthOutline(d) {
  const left = [],
    right = [];
  const stations = widthStations(d);
  function cap(end, sign, kind) {
    const { x, y, r, dx, dy } = end;
    if (kind === "butt") return [];
    if (kind === "square")
      return [sign, -sign].map((side) => [
        x + r * (dx * sign - dy * side),
        y + r * (dy * sign + dx * side),
      ]);
    return Array.from({ length: 15 }, (_, i) => {
      const theta = (Math.PI * (i + 1)) / 16,
        n = sign * r * Math.cos(theta),
        u = sign * r * Math.sin(theta);
      return [x + dx * u - dy * n, y + dy * u + dx * n];
    });
  }
  for (const { x, y, r, dx, dy } of stations) {
    left.push([x - dy * r, y + dx * r]);
    right.push([x + dy * r, y - dx * r]);
  }
  return [
    ...left,
    ...cap(stations.at(-1), 1, d.endCap),
    ...right.reverse(),
    ...cap(stations[0], -1, d.startCap),
  ];
}
function enableWidths(d) {
  d.profile = "custom";
  d.widthPoints ??= [
    [0, 1],
    [0.5, 1],
    [1, 1],
  ];
  d.startCap ??= d.lineCap ?? "round";
  d.endCap ??= d.lineCap ?? "round";
  delete d.pattern;
  updateArt(d);
}
function positionWidth(d, index, t) {
  const points = d.widthPoints;
  points[index][0] = Math.min(
    points[index + 1][0] - 0.001,
    Math.max(points[index - 1][0] + 0.001, t),
  );
}
function sizeWidth(d, index, width) {
  d.widthPoints[index][1] = Math.max(0, Math.min(1000, width)) / d.stroke;
}
function widthInspector(box, p, d) {
  button(box, widthOwner === p ? "Finish widths" : "Width tool", () => {
    const active = widthOwner === p;
    choose("select");
    editingStroke = null;
    gradientOwner = undefined;
    if (d.profile !== "custom") {
      checkpoint("Enable variable width");
      enableWidths(d);
    }
    freeOwner = null;
    widthOwner = active ? undefined : p;
    widthIndex = 1;
    refresh();
  }).className = "wide";
  if (d.profile !== "custom") return;
  const caps = { round: "Round", butt: "None", square: "Square" };
  for (const [key, label] of [
    ["startCap", "Start cap"],
    ["endCap", "End cap"],
  ])
    options(label, d[key], caps, (v) => {
      d[key] = v;
      updateArt(d);
    });
  const points = d.widthPoints;
  widthIndex = Math.min(widthIndex, points.length - 1);
  const index = widthIndex,
    [t, factor] = points[index],
    interior = index > 0 && index < points.length - 1;
  options(
    "Width point",
    String(index),
    Object.fromEntries(
      points.map(([at], i) => [
        i,
        "Point " + (i + 1) + " · " + Number((at * 100).toFixed(2)) + "%",
      ]),
    ),
    (v) => (widthIndex = Number(v)),
  );
  field(
    "Point width",
    Number((factor * d.stroke).toFixed(3)),
    (v) => {
      sizeWidth(d, index, v);
      updateArt(d);
    },
    "number",
  );
  field(
    "Width position %",
    Number((100 * t).toFixed(3)),
    (v) => {
      positionWidth(d, index, v / 100);
      updateArt(d);
    },
    "number",
  ).disabled = !interior;
  function insert(i, value) {
    checkpoint("Insert width point");
    const a = points[i - 1],
      b = points[i];
    points.splice(i, 0, [(a[0] + b[0]) / 2, value]);
    widthIndex = i;
    updateArt(d);
    refresh();
  }
  button(box, "Add width point", () => {
    let i = 1;
    for (let j = 2; j < points.length; j++)
      if (points[j][0] - points[j - 1][0] > points[i][0] - points[i - 1][0])
        i = j;
    insert(i, (points[i - 1][1] + points[i][1]) / 2);
  }).disabled = points.length >= 64;
  const adjacent = Math.min(index + 1, points.length - 1);
  button(box, "Duplicate width point", () =>
    insert(adjacent, factor),
  ).disabled =
    points.length >= 64 ||
    points[adjacent][0] - points[adjacent - 1][0] < 0.002;
  button(box, "Delete width point", () => {
    checkpoint("Delete width point");
    points.splice(index, 1);
    widthIndex--;
    updateArt(d);
    refresh();
  }).disabled = !interior;
  button(box, "Reverse stroke", () => {
    checkpoint("Reverse stroke");
    d.points.reverse();
    d.samples?.reverse();
    d.widthPoints = points.reverse().map(([t, w]) => [1 - t, w]);
    widthIndex = points.length - index - 1;
    [d.startCap, d.endCap] = [d.endCap, d.startCap];
    updateArt(d);
    refresh();
  });
}
function drawWidthHandles(svg, p, d) {
  const matrix = placementMatrix(resolvedPoses()[selected], p),
    inverse = matrix.inverse();
  if (!Number.isFinite(inverse.a)) return;
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const stations = widthStations(d);
  const guide = widthTable(d);
  function node(tag, attrs) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, value);
    svg.append(el);
    return el;
  }
  function line(points) {
    node("polyline", {
      points: points
        .map((pt) => {
          const q = matrix.transformPoint(pt);
          return q.x + "," + q.y;
        })
        .join(" "),
    });
  }
  line(stations);
  for (const [i, [t]] of d.widthPoints.entries()) {
    const center = stations.find((pt) => pt.t === t),
      { x, y, dx, dy, r } = center;
    const distance = Math.max(r, 12);
    const edges = [-distance, distance].map((n) => ({
      x: x - dy * n,
      y: y + dx * n,
    }));
    line(edges);
    function handle(pt, label, width) {
      const pos = matrix.transformPoint(pt);
      const el = node("circle", {
        cx: pos.x,
        cy: pos.y,
        r: 5,
        fill: i === widthIndex ? "#ffb65f" : "#65e897",
        "aria-label": label + " " + (i + 1),
      });
      el.onpointerdown = (start) => {
        start.stopPropagation();
        stop();
        svg.setPointerCapture(start.pointerId);
        const before = snapshot();
        widthIndex = i;
        let moved = false;
        svg.onpointermove = (move) => {
          const local = inverse.transformPoint(point(move, false));
          if (width) {
            const delta =
              Math.abs((local.y - y) * dx - (local.x - x) * dy) - distance;
            sizeWidth(d, i, 2 * (r + delta));
          } else if (i > 0 && i < d.widthPoints.length - 1) {
            let best = Infinity,
              next = t;
            for (let j = 1; j < guide.length; j++) {
              const [a, b, u] = guide[j - 1],
                [c, e, v] = guide[j],
                vx = c - a,
                vy = e - b;
              const f = curveLimit(
                ((local.x - a) * vx + (local.y - b) * vy) / (vx * vx + vy * vy),
              );
              const dist = Math.hypot(
                local.x - a - f * vx,
                local.y - b - f * vy,
              );
              if (dist < best) {
                best = dist;
                next = u + (v - u) * f;
              }
            }
            positionWidth(d, i, next);
          } else return;
          moved = true;
          updateArt(d);
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          if (end.type === "pointercancel") {
            ({ doc, selected, frame, path, contexts } = before);
            bind();
            widthOwner = current();
          } else if (moved) {
            recordStep(before, "Edit stroke width");
          }
          refresh();
        };
      };
    }
    handle(center, "Width center", false);
    handle(edges[0], "Width edge A", true);
    handle(edges[1], "Width edge B", true);
  }
}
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
function warpAllowed(p, d) {
  return (
    ["rect", "ellipse", "circle", "path", "polystar", "paint"].includes(
      d.kind,
    ) &&
    d.w > 0 &&
    d.h > 0 &&
    d.fill &&
    !d.openPath &&
    (d.kind !== "path" ||
      d.art[0][6].split(/(?=M)/).every((path) => /z\s*$/i.test(path))) &&
    !d.gradient &&
    !d.bitmapFill &&
    !d.brushClip &&
    !d.combined &&
    !d.traced &&
    !p.erasures &&
    !p.keys
  );
}
function warpDefinition(d) {
  if (d.warp) return d.warp;
  const x = d.left ?? 0,
    y = d.top ?? 0;
  const corners = [
    [x, y],
    [x + d.w, y],
    [x + d.w, y + d.h],
    [x, y + d.h],
  ];
  const controls = corners.flatMap((a, i) =>
    [0, 1, 2].map((j) =>
      a.map((v, k) => v + ((corners[(i + 1) % 4][k] - v) * j) / 3),
    ),
  );
  return { original: d, controls };
}
function warpOutline(source, controls) {
  const loops =
    source.kind === "paint" ? source.art[0][3] : drawingContours(source);
  const x = source.left ?? 0,
    y = source.top ?? 0;
  function cubic(i, t, k) {
    const a = 1 - t;
    return (
      a * a * a * controls[i][k] +
      3 * t * a * a * controls[i + 1][k] +
      3 * t * t * a * controls[i + 2][k] +
      t * t * t * controls[(i + 3) % 12][k]
    );
  }
  function map(u, v, k) {
    const top = cubic(0, u, k),
      right = cubic(3, v, k),
      bottom = cubic(6, 1 - u, k),
      left = cubic(9, 1 - v, k);
    const upper = (1 - u) * controls[0][k] + u * controls[3][k],
      lower = (1 - u) * controls[9][k] + u * controls[6][k];
    return roundedTransform(
      (1 - v) * (top - upper) +
        v * (bottom - lower) +
        (1 - u) * left +
        u * right,
    );
  }
  const points = loops.map((loop) =>
    loop.flatMap(([a, b], i) => {
      const [c, d] = loop[(i + 1) % loop.length];
      const count = Math.min(
        128,
        Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 3)),
      );
      return Array.from({ length: count }, (_, j) => {
        const u = (a + ((c - a) * j) / count - x) / source.w;
        const v = (b + ((d - b) * j) / count - y) / source.h;
        return [map(u, v, 0), map(u, v, 1)];
      });
    }),
  );
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const loop of points)
    for (const [a, b] of loop) {
      left = Math.min(left, a);
      top = Math.min(top, b);
      right = Math.max(right, a);
      bottom = Math.max(bottom, b);
    }
  const path = points.map((loop) => "M" + loop.join("L") + "Z").join("");
  return {
    path,
    left,
    top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  };
}
function warpReplace(p, d) {
  if (assetRefs(p.symbol).length > 1)
    p.symbol = "warp" + crypto.randomUUID().slice(0, 8);
  scene.symbols[p.symbol] = d;
}
function warpSettings(box, p, d) {
  if (!warpAllowed(p, d)) return;
  for (const name of ["Distort", "Envelope"])
    button(
      box,
      name,
      () => {
        warpMode = warpMode === name ? "" : name;
        refresh();
      },
      warpMode === name,
    );
  if (d.warp)
    button(box, "Reset envelope", () => {
      checkpoint("Reset envelope");
      const source = clone(d.warp.original);
      for (const k of [
        "fill",
        "outline",
        "lineColor",
        "lineCap",
        "lineJoin",
        "lineScaleMode",
        "miterLimit",
        "pattern",
        "fillOpacity",
        "lineOpacity",
      ])
        source[k] = d[k];
      updateArt(source);
      warpReplace(p, source);
      refresh();
    });
}
function warpHandles(svg, p, d, m, inverse, grip) {
  const { original, controls } = warpDefinition(d);
  const at = controls.map(([x, y]) => m.transformPoint({ x, y }));
  const line = document.createElementNS(svg.namespaceURI, "polyline");
  line.setAttribute(
    "points",
    [...at, at[0]].map(({ x, y }) => x + "," + y).join(" "),
  );
  svg.append(line);
  const edge = document.createElementNS(svg.namespaceURI, "path");
  edge.setAttribute("fill", "none");
  edge.setAttribute("stroke", "#ffbe51");
  edge.setAttribute(
    "d",
    "M" +
      [...at, at[0]]
        .map(({ x, y }, i) => (i === 1 ? "C" : " ") + x + "," + y)
        .join(""),
  );
  svg.append(edge);
  for (let i = 0; i < 12; i++) {
    const corner = i % 3 === 0;
    if (!corner && warpMode === "Distort") continue;
    const label = corner
      ? "Distort " + ["NW", "NE", "SE", "SW"][i / 3]
      : "Envelope handle " + i;
    grip(label, at[i], corner ? "#fff" : "#ffbe51", (pt) => {
      const target = inverse.transformPoint(pt);
      const next = clone(controls);
      next[i] = [target.x, target.y].map(roundedTransform);
      // Move neighboring tangents by the corner's linear contribution.
      // This keeps a straight edge straight, even across multiple drags.
      if (corner)
        for (const j of [-2, -1, 1, 2]) {
          const index = (i + j + 12) % 12;
          next[index] = controls[index].map(
            (value, k) =>
              value + (next[i][k] - controls[i][k]) * (1 - Math.abs(j) / 3),
          );
        }
      const { path, ...bounds } = warpOutline(original, next);
      const warped = {
        ...d,
        ...bounds,
        kind: "path",
        warp: { original, controls: next },
      };
      for (const k of [
        "anchors",
        "penClosed",
        "corners",
        "oval",
        "polygons",
        "radius",
        "primitiveSize",
      ])
        delete warped[k];
      warped.art = [["vector", 0, 0, warped.w, warped.h, d.fill, path]];
      warpReplace(p, warped);
    });
  }
}
function freeSettings(box, p, v) {
  // Guided motion and IK own their own position channels.
  if (p.track || p.motionPath || p.ik || p.orientPath) return;
  const toggle = button(
    box,
    freeOwner === p ? "Finish transform" : "Free transform",
    () => {
      stop();
      choose("select");
      editingStroke = null;
      gradientOwner = undefined;
      widthOwner = undefined;
      warpMode = "";
      freeOwner = freeOwner === p ? null : p;
      refresh();
    },
    freeOwner === p,
  );
  toggle.id = "freeTransform";
  toggle.classList.add("wide");
  toggle.title = "Free transform · Q";
  for (const axis of ["X", "Y"]) {
    const shear = "shear" + axis;
    field(
      "Skew " + axis + " °",
      roundedTransform(degrees(Math.atan(v[shear] ?? 0))),
      (n) => {
        anchoredTransform(p, v, { [shear]: skewSlope(n) });
      },
      "number",
    );
  }
  const d = symbol(p);
  if (!d.field && !d.button && !d.stateButton) {
    button(box, "3D rotation", () => {
      checkpoint();
      if (p.perspective) delete p.perspective;
      else {
        const [x, y] = transformPoint(p);
        p.perspective = { x, y, distance: Math.max(100, scene.width), global: false };
      }
      refresh();
    }, !!p.perspective);
    if (p.perspective) {
      for (const [key, label] of [["tiltX", "Rotate X °"], ["tiltY", "Rotate Y °"], ["depth", "Translate Z"]])
        field(label, v[key] ?? 0, n => anchoredTransform(p, v, { [key]: n }), "number");
      const camera = p.perspective;
      options("3D axes", camera.global ? "global" : "local",
        { local: "Local", global: "Global" }, mode => (camera.global = mode === "global"));
      field("Focal length", camera.distance, n => (camera.distance = Math.max(1, n)), "number");
      field("3D pivot X", camera.x, n => (camera.x = n), "number");
      field("3D pivot Y", camera.y, n => (camera.y = n), "number");
    }
  }
  if (freeOwner === p) {
    warpSettings(box, p, symbol(p));
    ["X", "Y"].forEach((axis, i) => {
      field(
        "Transform point " + axis,
        transformPoint(p)[i],
        (n) => {
          p.transformPoint = transformPoint(p);
          p.transformPoint[i] = n;
        },
        "number",
      );
    });
  }
  for (const [label, changes] of [
    ["Flip horizontal", { scaleX: -v.scaleX }],
    ["Flip vertical", { scaleY: -v.scaleY }],
    [
      "Reset transform",
      { scaleX: 1, scaleY: 1, rotation: 0, shearX: 0, shearY: 0 },
    ],
  ])
    button(box, label, () => {
      checkpoint(label);
      anchoredTransform(p, v, changes);
      refresh();
    });
}
function freeHandles(svg, p) {
  const v = { shearX: 0, shearY: 0, ...pose(p, frame) };
  const m = placementMatrix(v, p),
    inverse = m.inverse();
  if (!v.visible || !Number.isFinite(inverse.a)) return;
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const def = symbol(p),
    b = bounds(p, v);
  const [px, py] = transformPoint(p);
  const anchor = m.transformPoint({ x: px, y: py });
  const corner = (u, w) =>
    m.transformPoint({
      x: (def.left ?? 0) + u * b.w,
      y: (def.top ?? 0) + w * b.h,
    });
  const axes = new DOMMatrix().rotate(-v.rotation);
  const relative = (pt) =>
    axes.transformPoint({ x: pt.x - anchor.x, y: pt.y - anchor.y });
  const line = document.createElementNS(svg.namespaceURI, "polyline");
  const corners = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
  line.setAttribute(
    "points",
    [...corners, corners[0]].map((pt) => pt.x + "," + pt.y).join(" "),
  );
  svg.append(line);
  function grip(name, at, color, apply) {
    const el = document.createElementNS(svg.namespaceURI, "circle");
    for (const [key, value] of Object.entries({
      cx: at.x,
      cy: at.y,
      r: 5,
      fill: color,
      "aria-label": name,
    }))
      el.setAttribute(key, value);
    svg.append(el);
    el.onpointerdown = (start) => {
      start.stopPropagation();
      stop();
      svg.setPointerCapture(start.pointerId);
      const original = clone(p),
        before = snapshot();
      svg.onpointermove = (e) => {
        const pt = point(e, false);
        apply(pt, e);
        paint();
      };
      svg.onpointerup = svg.onpointercancel = (end) => {
        svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
        if (end.type === "pointercancel") {
          if (p.symbol !== original.symbol) delete scene.symbols[p.symbol];
          scene.symbols[original.symbol] = def;
          items[selected] = original;
          freeOwner = original;
        } else {
          recordStep(before, "Free transform");
        }
        refresh();
      };
    };
  }
  if (warpMode && warpAllowed(p, def)) {
    line.remove();
    return warpHandles(svg, p, def, m, inverse, grip);
  }
  for (const [name, u, w] of [
    ["NW", 0, 0],
    ["N", 0.5, 0],
    ["NE", 1, 0],
    ["E", 1, 0.5],
    ["SE", 1, 1],
    ["S", 0.5, 1],
    ["SW", 0, 1],
    ["W", 0, 0.5],
  ]) {
    const at = corner(u, w),
      base = relative(at);
    grip("Scale " + name, at, "#ffffff", (pt, e) => {
      const delta = relative(pt);
      const sx = u !== 0.5 && Math.abs(base.x) > 1e-6;
      const sy = w !== 0.5 && Math.abs(base.y) > 1e-6;
      const rx = sx ? delta.x / base.x : 1,
        ry = sy ? delta.y / base.y : 1;
      const ratio = Math.abs(rx - 1) > Math.abs(ry - 1) ? rx : ry;
      anchoredTransform(p, v, {
        scaleX: roundedTransform(v.scaleX * (e.shiftKey ? ratio : rx)),
        scaleY: roundedTransform(v.scaleY * (e.shiftKey ? ratio : ry)),
      });
    });
  }
  const top = corner(0.5, 0);
  const normal = axes.inverse().transformPoint({ x: 0, y: -24 });
  const knob = { x: top.x + normal.x, y: top.y + normal.y };
  const angle = (pt) => Math.atan2(pt.y - anchor.y, pt.x - anchor.x);
  grip("Rotate selection", knob, "#7ff2b5", (pt, e) => {
    const delta = degrees(angle(pt) - angle(knob));
    const value = v.rotation + (((delta + 540) % 360) - 180);
    anchoredTransform(p, v, {
      rotation: e.shiftKey
        ? Math.round(value / 15) * 15
        : roundedTransform(value),
    });
  });
  const shearX = corner(0.75, 0),
    shearY = corner(1, 0.75);
  function skew(axis, span, delta) {
    if (Math.abs(span) < 1e-6) return;
    const slope = v[axis] + delta / span;
    const limit = skewSlope(89);
    anchoredTransform(p, v, {
      [axis]: Math.max(-limit, Math.min(limit, slope)),
    });
  }
  grip("Skew horizontally", shearX, "#ffc25a", (pt) => {
    const base = relative(shearX);
    skew("shearX", (base.y * v.scaleX) / v.scaleY, relative(pt).x - base.x);
  });
  grip("Skew vertically", shearY, "#ffc25a", (pt) => {
    const local = inverse.transformPoint(shearY);
    skew(
      "shearY",
      (local.x - px) * v.scaleY,
      relative(pt).y - relative(shearY).y,
    );
  });
  grip("Transform point", anchor, "#56e4ff", (pt) => {
    const local = inverse.transformPoint(pt);
    p.transformPoint = [roundedTransform(local.x), roundedTransform(local.y)];
  });
}
function drawPathHandles() {
  const svg = $("pathHandles"),
    p = current(),
    shape = p?.keys?.[frame]?.shape;
  svg.replaceChildren();
  if (widthOwner && widthOwner === p && symbol(p).profile === "custom")
    return drawWidthHandles(svg, p, symbol(p));
  widthOwner = undefined;
  if (freeOwner && p === freeOwner && !p.hidden && !p.locked &&
    tool === "select" && !editingStroke && !gradientOwner)
    return freeHandles(svg, p);
  freeOwner = null;
  const transforming = gradientOwner && gradientOwner === p && symbol(p).gradient && !p.locked && !p.hidden;
  $("gradientTool").setAttribute("aria-pressed", String(Boolean(transforming || drawGradient)));
  if (transforming) return drawGradientHandles(svg, p, symbol(p));
  gradientOwner = undefined;
  if (pen) return penOverlay(svg);
  if (
    !editingStroke ||
    editingStroke !== p ||
    (!shape && !symbol(p).points && !symbol(p).traced) ||
    tool !== "select" ||
    p.hidden ||
    p.locked
  ) {
    editingStroke = null;
    return drawMotion(svg);
  }
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const d = symbol(p),
    m = placementMatrix(pose(p, frame), p),
    inverse = m.inverse();
  const vertices = d.traced ? d.polygons[traceLoop] : (shape ?? d).points;
  const coords = vertices.map(([x, y]) =>
    m.transformPoint({ x: x * d.w, y: y * d.h }),
  );
  const at = ({ x, y }) => x + "," + y;
  const node = (name, attrs) => {
    const el = document.createElementNS(svg.namespaceURI, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  };
  const outline = coords.map(at);
  if (shape || d.traced) outline.push(outline[0]);
  node("polyline", { points: outline.join(" ") });
  function handle(index, { x, y }) {
    const bend = index < 0;
    const el = node("circle", {
      cx: x,
      cy: y,
      r: bend ? 7 : 5,
      fill: bend ? "#ffb65f" : "#65e897",
      "aria-label": bend
        ? "Bend segment"
        : (shape ? "Contour point " : "Path point ") + (index + 1),
    });
    el.onpointerdown = (start) => {
      start.stopPropagation();
      stop();
      svg.setPointerCapture(start.pointerId);
      const before = snapshot(),
        original = shape?.points;
      let moved = false;
      svg.onpointermove = (move) => {
        const local = inverse.transformPoint(point(move));
        if (!Number.isFinite(local.x)) return;
        const next = [local.x / d.w, local.y / d.h];
        if (shape) {
          // Edit the key's contour, not the shared definition. Keep the
          // existing sample order so both endpoints retain their hint indices.
          const [x, y] = original[index];
          shape.kind = "custom";
          shape.points = original.map(([a, b], i) => {
            const distance = Math.abs(i - index);
            const weight = Math.max(
              0,
              1 - Math.min(distance, original.length - distance) / 6,
            );
            return [a + (next[0] - x) * weight, b + (next[1] - y) * weight];
          });
        } else if (bend) {
          // Solve B(.5) = (start + 2*control + end)/4 for the control.
          const a = d.points[0],
            b = d.points.at(-1);
          d.points = [a, next.map((v, i) => 2 * v - (a[i] + b[i]) / 2), b];
          d.quadratic = true;
        } else if (d.combined) {
          // A color boundary belongs to two faces. Move its shared vertex once.
          const [x, y] = vertices[index];
          for (const loop of d.polygons)
            for (const [i, [a, b]] of loop.entries())
              if (a === x && b === y) loop[i] = next;
        } else vertices[index] = next;
        moved = true;
        if (!shape) {
          updateArt(d);
          updateGuides();
        }
        paint();
      };
      svg.onpointerup = svg.onpointercancel = (end) => {
        svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
        if (!moved) return;
        if (end.type === "pointercancel") {
          ({ doc, selected, frame, path, contexts } = before);
          bind();
          editingStroke = current();
        } else {
          recordStep(before, "Edit path");
        }
        refresh();
      };
    };
  }
  coords.forEach((pt, i) => {
    if (!shape || i % 6 === 0) handle(i, pt);
  });
  if ((coords.length === 2 || d.quadratic) && !d.profile) {
    const a = coords[0],
      b = coords.at(-1),
      center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (d.quadratic) {
      center.x = (center.x + coords[1].x) / 2;
      center.y = (center.y + coords[1].y) / 2;
    }
    handle(-1, center);
  }
}
// The root uses Stage coordinates. Distal offsets are relative to the end
// of the parent bone, with X across its axis and Y along its length.
function configureSlide(rig, key, value, mode) {
  rig.translation ??= {};
  rig.translation[key] =
    mode === "free"
      ? []
      : mode === "fixed"
        ? [value, value]
        : [value - 24, value + 24];
}
function jointMenu(e, u, part) {
  e.stopPropagation();
  stop();
  const p = u.placement,
    rig = p.ik;
  const { angle, elbow, wrist } = u._chain;
  const [joint, radians] = {
    root: ["shoulder", angle - u._chain.base],
    bend: ["elbow", elbow],
    wrist: ["wrist", wrist],
  }[part];
  stageMenu.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = p.name + " · " + joint;
  stageMenu.append(title);
  for (const [label, mode] of [
    ["Lock", "fixed"],
    ["Release", "free"],
    ["Constrain", "range"],
  ]) {
    for (const axis of ["rotation", "X", "Y"]) {
      button(stageMenu, label + " " + axis, () => {
        stageMenu.close();
        checkpoint(label + " " + axis);
        selected = items.indexOf(p);
        if (axis === "rotation") {
          const prop = joint + "Limits";
          const n = degrees(Math.atan2(Math.sin(radians), Math.cos(radians)));
          if (mode === "free") delete rig[prop];
          else rig[prop] = mode === "fixed" ? [n, n] : [-180, 180];
        } else {
          const key = part === "root" ? axis.toLowerCase() : joint + axis;
          configureSlide(rig, key, u[key] ?? 0, mode);
        }
        refresh();
      });
    }
  }
  showContext(stageMenu, e);
}
function slideFields(box, p, v, name, angle) {
  const rig = p.ik,
    root = name === "Shoulder";
  const value = document.createElement("output");
  value.className = "wide";
  value.setAttribute("aria-label", "Solved " + name + " angle");
  value.textContent = name + " · " + Number(degrees(angle).toFixed(3)) + "°";
  box.append(value);
  if (root && rig.parent) return;
  for (const axis of ["X", "Y"]) {
    const key = root ? axis.toLowerCase() : name.toLowerCase() + axis;
    const title = name + " " + axis;
    const n = v[key] ?? 0;
    const limits = rig.translation?.[key] ?? (root ? [] : [0, 0]);
    const mode = !limits.length
      ? "free"
      : limits[0] === limits[1]
        ? "fixed"
        : "range";
    options(
      title + " translation",
      mode,
      { fixed: "Lock", free: "Free", range: "Constrain" },
      (choice) => configureSlide(rig, key, n, choice),
    );
    if (mode === "range") {
      field(
        title + " minimum",
        limits[0],
        (x) => (limits[0] = Math.min(limits[1], x)),
        "number",
      );
      field(
        title + " maximum",
        limits[1],
        (x) => (limits[1] = Math.max(limits[0], x)),
        "number",
      );
    }
    const input = field(
      title + " position",
      Number(n.toFixed(3)),
      (x) => keyJoint(p, { [key]: limitSlide(limits, x) }),
      "number",
    );
    input.disabled = mode === "fixed";
  }
}
function moveRoot(u, target, dx, dy) {
  const p = u.placement,
    bounds = p.ik.translation;
  const x = limitSlide(bounds?.x, u.x + dx),
    y = limitSlide(bounds?.y, u.y + dy);
  keyJoint(p, { x, y });
  keyJoint(target.placement, { x: target.x + x - u.x, y: target.y + y - u.y });
}
function jointControls(svg, element, u) {
  const p = u.placement;
  if (current() !== p) return;
  const rig = p.ik;
  const { x, y, jx, jy, wx, wy, angle, elbow, hand, target } = u._chain;
  function knob(name, cx, cy, fill, update) {
    const handle = element("circle", {
      cx,
      cy,
      r: 5,
      fill,
      "aria-label": u.name + " " + name,
    });
    handle.onpointerdown = (event) => {
      event.stopPropagation();
      stop();
      const before = snapshot(),
        start = point(event, false);
      svg.setPointerCapture(event.pointerId);
      let moved = false;
      svg.onpointermove = (move) => {
        const end = point(move, false);
        update(end, end.x - start.x, end.y - start.y);
        moved = true;
        paint();
      };
      svg.onpointerup = svg.onpointercancel = (end) => {
        svg.onpointerup = svg.onpointercancel = svg.onpointermove = null;
        if (!moved) return;
        if (end.type === "pointercancel") {
          ({ doc, selected, frame, path, contexts } = before);
          bind();
        } else {
          recordStep(before, "Edit joint limits");
        }
        refresh();
      };
    };
  }
  for (const [joint, cx, cy, parent] of [
    ["shoulder", x, y, u._chain.base],
    ["elbow", jx, jy, angle],
    ...(hand ? [["wrist", wx, wy, angle + elbow]] : []),
  ]) {
    const limits = rig[joint + "Limits"];
    if (limits) {
      const fixed = limits[0] === limits[1];
      for (const side of fixed ? [0] : [0, 1]) {
        const r = side ? 35 : 23;
        const a = parent + (limits[side] * Math.PI) / 180;
        const name = fixed ? "locked" : side ? "maximum" : "minimum";
        knob(
          joint + " " + name + " angle",
          cx + r * Math.cos(a),
          cy + r * Math.sin(a),
          "#ffb65f",
          (end) => {
            const raw = Math.atan2(end.y - cy, end.x - cx) - parent;
            const n = Math.round(
              degrees(Math.atan2(Math.sin(raw), Math.cos(raw))),
            );
            if (fixed) limits[0] = limits[1] = n;
            else if (side) limits[1] = Math.max(n, limits[0]);
            else limits[0] = Math.min(n, limits[1]);
          },
        );
      }
    }
    const root = joint === "shoulder";
    if (root && rig.parent) continue;
    for (const axis of ["X", "Y"]) {
      const key = root ? axis.toLowerCase() : joint + axis;
      const range = rig.translation?.[key];
      if (!range || (range[0] !== undefined && range[0] === range[1])) continue;
      const a = parent + ((axis === "Y") === root ? Math.PI / 2 : 0);
      const ux = Math.cos(a),
        uy = Math.sin(a);
      const along = (len) => [cx + len * ux, cy + len * uy];
      const [hx, hy] = along(-44);
      const path = element("path", {
        class: "jointSlide",
        d: "M" + along(-44) + "L" + along(18),
      });
      // Tick marks show the remaining travel from the current pose.
      if (range.length) {
        const marks = range.map(limit => {
          const [px, py] = along(limit - u[key]);
          return "M" + [px - 4 * uy, py + 4 * ux] + "L" + [px + 4 * uy, py - 4 * ux];
        });
        path.setAttribute("d", path.getAttribute("d") + marks.join(""));
      }
      knob(
        joint + " " + axis + " translation",
        hx,
        hy,
        "#aeec7c",
        (_, dx, dy) => {
          const delta = dx * ux + dy * uy;
          if (root) moveRoot(u, target, delta * ux, delta * uy);
          else keyJoint(p, { [key]: limitSlide(range, u[key] + delta) });
        },
      );
    }
  }
}
// Keep construction out of the document until the drop is valid. Capture on
// the surface even when the gesture starts on a joint in the overlay.
let boneDrag;
$("surface").addEventListener("lostpointercapture", cancelBone);
function cancelBone() {
  boneDrag?.line.remove();
  boneDrag = null;
}
function freeBoneArt(at) {
  const p = items[stageIndex(at.x, at.y)];
  if (
    !p ||
    p.keys ||
    p.track ||
    p.ik ||
    p.guide ||
    p.mask ||
    p.motionGuide ||
    symbol(p).field ||
    items.some((layer) => usesBone(layer, p.name) || layer.mask === p.name)
  )
    return;
  const v = pose(p, 1);
  // stageIndex already checked the inverse transform against the art.
  const local = placementMatrix(v, p).inverse().transformPoint(at);
  return {
    p,
    v,
    registration: {
      pivotX: local.x,
      pivotY: local.y,
      x: at.x - local.x,
      y: at.y - local.y,
    },
  };
}
const boneTargets = [];
function beginBone(e) {
  // Keep the browser from starting a native selection drag on SVG artwork.
  e.preventDefault();
  if (frame !== 1) return note("Draw bones on frame 1.");
  const at = point(e, false);
  // Some browsers deliver the next press to the surface after capture
  // is canceled. Use the same visible handle radius in stage coordinates.
  const joint = boneTargets.findLast(({ cx, cy }) => Math.hypot(at.x-cx, at.y-cy) <= 8);
  const start = joint ?? at;
  const source = joint ? null : freeBoneArt(start);
  if (!joint && !source)
    return note("Start on unlocked, unanimated artwork or an existing joint.");
  cancelBone();
  const svg = $("joints");
  const line = document.createElementNS(svg.namespaceURI, "line");
  line.setAttribute("stroke", "#008dc4");
  line.setAttribute("stroke-width", 3);
  line.setAttribute("stroke-dasharray", "6 3");
  for (const key of ["x", "y"]) {
    line.setAttribute(key + "1", start[key]);
    line.setAttribute(key + "2", start[key]);
  }
  svg.append(line);
  boneDrag = { start, source, joint, line, branch: e.shiftKey };
  $("surface").setPointerCapture(e.pointerId);
}
function finishBone(e) {
  const { start, source, joint, branch } = boneDrag;
  cancelBone();
  const end = point(e, false);
  const dest = freeBoneArt(end);
  const dx = end.x - start.x,
    dy = end.y - start.y,
    length = Math.hypot(dx, dy);
  if (!dest || source?.p === dest.p || length < 2)
    return note("Drop on a different unlocked, unanimated object.");
  const angle = degrees(Math.atan2(dy, dx));
  const { p: child, v } = dest;
  const tail = Math.max(8, Math.abs((symbol(child).w ?? 40) * v.scaleX) / 2);
  const extend = joint?.part === "bend" && !branch && !joint.c.hand;
  if (extend) {
    const { u, c } = joint;
    const rig = u.placement.ik;
    if (
      rig.skin ||
      rig.translation ||
      rig.elbowLimits ||
      u.placement.keys ||
      c.target.placement.keys ||
      c.target.placement.track
    )
      return note(
        "Shift-drag to branch instead of extending a posed or constrained chain.",
      );
  }
  checkpoint("Draw bone");
  Object.assign(child, dest.registration);
  let owner;
  if (extend) {
    const { u, c } = joint;
    owner = u.placement;
    Object.assign(owner.ik, {
      hand: child.name,
      b: length,
      c: tail,
      lowerOffset: c.lower.rotation - angle,
      handOffset: v.rotation - angle,
    });
    Object.assign(owner, {
      fk: true,
      shoulder: degrees(c.angle - c.base),
      flex: angle - degrees(c.angle),
      wrist: 0,
    });
  } else {
    const id = "joint" + crypto.randomUUID().slice(0, 8);
    scene.symbols[id] = {
      frames: 1,
      w: 1,
      h: 1,
      art: [],
      boneControl: true,
      title: "Bone control",
    };
    function control(name, x, y) {
      const p = {
        name: instanceName(name, items),
        symbol: id,
        folder: child.folder,
        x,
        y,
      };
      items.push(p);
      return p;
    }
    const goal = control(
      "Bone target",
      end.x + (tail * dx) / length,
      end.y + (tail * dy) / length,
    );
    owner = source ? source.p : control("Bone branch", start.x, start.y);
    let base = 0;
    const rig = {
      lower: child.name,
      target: goal.name,
      a: length,
      b: tail,
      lowerOffset: v.rotation - angle,
    };
    if (source) {
      Object.assign(owner, source.registration);
      rig.upperOffset = source.v.rotation - angle;
    } else {
      const { part, c, u } = joint;
      rig.parent = u.name;
      rig.joint = {
        root: "shoulder",
        bend: "elbow",
        wrist: "wrist",
        tip: "tip",
      }[part];
      base = degrees(
        {
          root: c.base,
          bend: c.angle,
          wrist: c.angle + c.elbow,
          tip: c.angle + c.elbow + c.wrist,
        }[part],
      );
    }
    Object.assign(owner, {
      ik: rig,
      fk: true,
      shoulder: angle - base,
      flex: 0,
    });
  }
  selected = items.indexOf(owner);
  refresh();
  note("Drag from the elbow to extend. Shift-drag to branch. Press V to pose.");
}
function jointOverlay() {
  boneTargets.length = 0;
  const svg = $("joints");
  svg.replaceChildren();
  svg.setAttribute(
    "viewBox",
    [-offset("width"), -offset("height"), scene.width, scene.height].join(" "),
  );
  function element(tag, attrs) {
    const el = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
    return el;
  }
  for (const u of resolvedPoses()) {
    const c = u._chain;
    if (
      !c ||
      [u, c.lower, c.hand, c.target]
        .filter(Boolean)
        .some((v) => v.placement.locked || v.placement.hidden || !v.visible)
    )
      continue;
    const { x, y, jx, jy, wx, wy, tx, ty, angle, elbow, wrist, target } = c;
    const goalX = target.x + (target.placement.pivotX ?? 0),
      goalY = target.y + (target.placement.pivotY ?? 0);
    element("path", {
      d: `M${x} ${y} L${jx} ${jy} L${wx} ${wy} L${tx} ${ty} L${goalX} ${goalY}`,
    });
    for (const [cx, cy, parent, limits] of [
      [x, y, c.base, u.placement.ik.shoulderLimits],
      [jx, jy, angle, u.placement.ik.elbowLimits],
      [wx, wy, angle + elbow, u.placement.ik.wristLimits],
    ]) {
      if (!limits) continue;
      const [min, max] = limits;
      const count = Math.min(60, Math.max(1, Math.ceil((max - min) / 6)));
      const points = Array.from({ length: count + 1 }, (_, i) => {
        const v = parent + ((min + ((max - min) * i) / count) * Math.PI) / 180;
        return [cx + 23 * Math.cos(v), cy + 23 * Math.sin(v)].join(" ");
      });
      element("path", {
        class: "rotationLimit",
        d: "M" + cx + " " + cy + " L" + points.join(" L") + " Z",
      });
    }
    if (
      u._mesh &&
      u.placement.ik.skin === bindingSkin &&
      current() === u.placement
    ) {
      const links = bindingSkin.bindings?.[bindingIndex];
      const points = u._mesh.flat();
      const [x0, y0] = points[bindingIndex];
      if (links)
        for (const index of links) {
          const [x1, y1, x2, y2] = [
            [x, y, jx, jy],
            [jx, jy, wx, wy],
            [wx, wy, tx, ty],
          ][index];
          element("path", {
            d: `M${x0} ${y0} L${(x1 + x2) / 2} ${(y1 + y2) / 2}`,
            class: "binding",
          });
        }
      points.forEach(([cx, cy], i) => {
        const dot = element("circle", {
          cx,
          cy,
          r: i === bindingIndex ? 5 : 2.5,
          fill: i === bindingIndex ? "#ffca52" : "#76e2fd",
          "aria-label": "Mesh point " + (i + 1),
        });
        dot.onclick = () => {
          bindingIndex = i;
          refresh();
        };
      });
      continue;
    }
    jointControls(svg, element, u);
    for (const [part, cx, cy] of [
      ...(u.placement.ik.parent ? [] : [["root", x, y]]),
      ["bend", jx, jy],
      ...(c.hand ? [["wrist", wx, wy]] : []),
      ["tip", u.placement.ik.spring?.enabled ? tx : goalX, u.placement.ik.spring?.enabled ? ty : goalY],
    ]) {
      const p = u.placement;
      const handle = element("circle", {
        cx,
        cy,
        r: 7,
        fill: u.fk ? "#ffb65f" : "#36d9e6",
        "aria-label": u.name + " " + part,
      });
      const joint = {
        cx, cy, x: part === "tip" ? tx : cx, y: part === "tip" ? ty : cy,
        part, u, c,
      };
      boneTargets.push(joint);
      if (part !== "tip") handle.oncontextmenu = (e) => jointMenu(e, u, part);
      handle.onpointerdown = (event) => {
        // Let the stage own the whole construction gesture, including presses
        // on an SVG handle. The selection tool still edits the actual joint.
        if (tool === "bone") return;
        event.stopPropagation();
        stop();
        svg.setPointerCapture(event.pointerId);
        const start = point(event),
          before = snapshot();
        selected = items.indexOf(p);
        svg.onpointermove = (move) => {
          const end = point(move),
            dx = end.x - start.x,
            dy = end.y - start.y;
          if (part === "root") moveRoot(u, target, dx, dy);
          else if (part === "tip" && !u.fk) {
            keyJoint(target.placement, { x: target.x + dx, y: target.y + dy });
          } else {
            const bend = part === "bend",
              distal = c.hand && part === "tip";
            const direction = Math.atan2(
              cy + dy - (bend ? y : distal ? wy : jy),
              cx + dx - (bend ? x : distal ? wx : jx),
            );
            const delta =
              direction - angle - (bend ? 0 : elbow) - (distal ? wrist : 0);
            const turn = degrees(Math.atan2(Math.sin(delta), Math.cos(delta)));
            keyJoint(p, {
              fk: true,
              shoulder: degrees(angle - c.base) + (bend ? turn : 0),
              flex: degrees(elbow) + (bend || distal ? 0 : turn),
              wrist: degrees(wrist) + (distal ? turn : 0),
            });
          }
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          end.stopPropagation();
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          if (end.type === "pointercancel") {
            ({ doc, selected, frame, path, contexts } = before);
            bind();
          } else {
            recordStep(before, "Pose armature");
          }
          refresh();
        };
      };
    }
  }
}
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
let zoom = null;
function adjustZoom(ratio) {
  zoom = Math.min(
    4,
    Math.max(
      0.1,
      ($("surface").getBoundingClientRect().width / scene.width) * ratio,
    ),
  );
  layout();
}
$("zoomIn").onclick = () => adjustZoom(1.25);
$("zoomOut").onclick = () => adjustZoom(0.8);
$("zoomFit").onclick = () => {
  zoom = null;
  layout();
};
function layout() {
  const scale =
    zoom ??
    Math.min(
      $("work").classList.contains("rail") ||
        $("work").classList.contains("compactTime")
        ? 1.25
        : 1,
      ($("mat").clientWidth - 54) / scene.width,
      ($("mat").clientHeight - 54) / scene.height,
    );
  Object.assign($("surface").style, {
    width: scene.width * scale + "px",
    height: scene.height * scale + "px",
  });
  const m = contextMatrix();
  m.e *= scale;
  m.f *= scale;
  $("overlays").style.transform = m.toString();
  $("overlays").classList.toggle("inPlace", !!contexts[path.length - 1]);
  $("stageSize").textContent = scene.width + " × " + scene.height;
  $("zoomFit").textContent = Math.round(scale * 100) + "%";
  gridSettings(scale);
}
new ResizeObserver(() => {
  if (!$("work").hidden) layout();
}).observe($("mat"));
const guideDefaults = {
  rulers: false,
  units: "px",
  snap: true,
  grid: false,
  gridX: 8,
  gridY: 8,
  visible: true,
  lock: false,
  magnet: true,
  accuracy: "5",
  color: "#16b981",
};
const rulerForm = $("rulerForm"),
  plane = $("rulerOverlay"),
  lines = $("rulerLines");
const preferences = () => doc.rulers ?? guideDefaults;
function setPreferences(patch) {
  checkpoint("Change grid and ruler settings");
  doc.rulers = { ...preferences(), ...patch };
  refresh();
}
for (const id of ["grid", "snap"])
  $(id).onchange = () => setPreferences({ [id]: $(id).checked });
$("rulerOptions").onclick = () => {
  for (const key in guideDefaults) {
    const el = rulerForm.elements[key];
    if (el.type === "checkbox") el.checked = preferences()[key];
    else el.value = preferences()[key];
  }
  $("rulerDialog").showModal();
};
rulerForm.onsubmit = (e) => {
  e.preventDefault();
  const settings = {};
  for (const key in guideDefaults) {
    const el = rulerForm.elements[key];
    settings[key] =
      el.type === "checkbox"
        ? el.checked
        : el.type === "number"
          ? el.valueAsNumber
          : el.value;
  }
  $("rulerDialog").close();
  setPreferences(settings);
};
$("clearRulers").onclick = () => {
  $("rulerDialog").close();
  checkpoint("Clear guides");
  for (const data of path.length === 1 ? Object.values(scene.symbols) : [root])
    delete data.rulerGuides;
  refresh();
};
function gridSettings(scale) {
  const p = preferences();
  $("grid").checked = p.grid;
  $("snap").checked = p.snap;
  $("snapSize").textContent =
    p.gridX === p.gridY ? p.gridX : p.gridX + "×" + p.gridY;
  $("guide").hidden = !p.grid;
  $("guide").style.backgroundSize =
    scale * p.gridX + "px " + scale * p.gridY + "px";
  $("rulerOptions").classList.toggle("active", p.rulers);
  for (const id of ["rulerUnit", "topRuler", "leftRuler"])
    $(id).hidden = !p.rulers;
  $("rulerUnit").textContent = p.units;
  lines.classList.toggle("locked", p.lock);
  lines.style.setProperty("--guide-color", p.color);
  renderGuides();
}
// Display physical units using the authoring convention of 72 pixels per inch.
function paintRulers() {
  const p = preferences();
  if (!p.rulers) return;
  const stage = $("surface").getBoundingClientRect();
  const bounds = plane.getBoundingClientRect();
  const selection = $("selection").getBoundingClientRect();
  const origin = contextMatrix().transformPoint({
    x: offset("width"),
    y: offset("height"),
  });
  const zoom = stage.width / scene.width;
  const unit = { px: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1, pc: 12 }[
    p.units
  ];
  // Decimal divisions keep tick marks at useful fractions of each unit.
  const nominal = 48 / (unit * zoom);
  const decade = 10 ** Math.floor(Math.log10(nominal));
  const step = decade * [1, 2, 5, 10].find((n) => n * decade >= nominal);
  const spacing = step * unit * zoom;
  for (const vertical of [false, true]) {
    const axis = vertical ? "y" : "x",
      size = vertical ? "height" : "width";
    const canvas = $(vertical ? "leftRuler" : "topRuler");
    const start = stage[axis] - bounds[axis] + origin[axis] * zoom - 20;
    const length = Math.max(1, Math.floor(bounds[size] - 20));
    canvas.width = vertical ? 20 : length;
    canvas.height = vertical ? length : 20;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = getComputedStyle($("rulerUnit")).color;
    if (vertical) {
      ctx.translate(20, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.font = "10px system-ui";
    const first = Math.floor(-start / spacing);
    for (let n = 0; n < length / spacing + 2; n++) {
      const x = Math.round(start + (first + n) * spacing);
      ctx.fillText(String(+((first + n) * step).toFixed(3)), x + 3, 11);
      for (let m = 0; m < 10; m++) {
        const h = m === 0 ? 11 : m === 5 ? 7 : 4;
        ctx.fillRect(Math.round(x + (m * spacing) / 10), 20 - h, 1, h);
      }
    }
    ctx.fillStyle = "#0baee0";
    ctx.fillRect(selection[axis] - bounds[axis] - 20, 17, selection[size], 3);
  }
}
function projectGuide(el, axis, value) {
  const m = contextMatrix();
  const stage = $("surface").getBoundingClientRect(),
    box = plane.getBoundingClientRect();
  const scale = stage.width / scene.width,
    vertical = axis === "x";
  const { x, y } = m.transformPoint({
    x: offset("width") + (vertical ? value : 0),
    y: offset("height") + (vertical ? 0 : value),
  });
  const angle = vertical ? Math.atan2(m.d, m.c) : Math.atan2(m.b, m.a);
  const cx = stage.x - box.x + x * scale,
    cy = stage.y - box.y + y * scale;
  const r = Math.hypot(box.width, box.height) + Math.hypot(cx, cy);
  el.style.width = r * 2 + "px";
  el.style.transform =
    "translate(" + (cx - r) + "px," + cy + "px) rotate(" + angle + "rad)";
  el.setAttribute(
    "aria-label",
    (vertical ? "Vertical" : "Horizontal") + " guide at " + value + " px",
  );
}
let guideDrag;
function renderGuides() {
  paintRulers();
  guideDrag = null;
  plane.classList.remove("dragging");
  lines.replaceChildren();
  if (preferences().visible)
    for (const g of root.rulerGuides ?? []) {
      const el = document.createElement("div");
      el.dataset.axis = g.axis;
      lines.append(el);
      projectGuide(el, g.axis, g.value);
      el.onpointerdown = (e) => startGuide(e, g.axis, g);
    }
}
$("mat").addEventListener("scroll", renderGuides);
$("topRuler").onpointerdown = (e) => startGuide(e, "y");
$("leftRuler").onpointerdown = (e) => startGuide(e, "x");
function startGuide(e, axis, original) {
  const p = preferences();
  if (p.lock || !p.visible || e.button !== 0) return;
  stop();
  const el = document.createElement("div");
  lines.append(el);
  plane.classList.add("dragging");
  plane.setPointerCapture(e.pointerId);
  guideDrag = { axis, original, el };
  previewGuide(e);
}
function previewGuide(e) {
  const { axis, el } = guideDrag;
  const p = preferences();
  const value = point(e, false)[axis];
  const step = axis === "x" ? p.gridX : p.gridY;
  guideDrag.value = p.grid && p.snap ? Math.round(value / step) * step : value;
  projectGuide(el, axis, guideDrag.value);
}
plane.onpointermove = (e) => {
  if (guideDrag) previewGuide(e);
};
plane.onpointercancel = renderGuides;
plane.onpointerup = (e) => {
  if (!guideDrag) return;
  previewGuide(e);
  const { axis, original, value } = guideDrag;
  const box = plane.getBoundingClientRect();
  if (
    e.clientX < box.left ||
    e.clientY < box.top ||
    e.clientX >= box.right ||
    e.clientY >= box.bottom
  )
    return renderGuides();
  const remove =
    preferences().rulers &&
    (e.clientX < box.left + 20 || e.clientY < box.top + 20);
  renderGuides();
  if ((remove && !original) || (!remove && value === original?.value)) return;
  checkpoint("Edit ruler guide");
  root.rulerGuides ??= [];
  if (remove) root.rulerGuides.splice(root.rulerGuides.indexOf(original), 1);
  else if (original) original.value = value;
  else root.rulerGuides.push({ axis, value });
  refresh();
};
// Compare perpendicular distance in screen pixels, including in-place symbol
// scale and skew. A nearby guide wins even when the grid is also enabled.
function snappedCoordinate(axis, raw, origin, scale, m) {
  const p = preferences();
  if (p.magnet && root.rulerGuides) {
    const tangent = axis === "x" ? Math.hypot(m.c, m.d) : Math.hypot(m.a, m.b);
    const normal = (scale * Math.abs(m.a * m.d - m.b * m.c)) / tangent;
    let best = Number(p.accuracy),
      result;
    for (const g of root.rulerGuides) {
      const distance = Math.abs(raw - origin - g.value) * normal;
      if (g.axis === axis && distance <= best) {
        best = distance;
        result = g.value;
      }
    }
    if (result !== undefined) return result;
  }
  const step = p.snap ? (axis === "x" ? p.gridX : p.gridY) : 1;
  return Math.round(raw / step) * step - origin;
}

let onionAnchor = 1,
  customRange;
let scrubEnabled = false;
let scrubAudio;

function stopScrubbing() {
  scrubAudio?.context?.close();
  scrubAudio = null;
}
async function auditionFrame() {
  if (!scrubEnabled || previewMuted) return;
  const session = (scrubAudio ??= {
    buffers: new Map(),
    playing: [],
  });
  const position = (frame - 1) / scene.fps;
  // Ignore stale completions even if the pointer returns to the same frame.
  const request = (session.request = {});
  for (const source of session.playing) source.stop();
  session.playing.length = 0;
  try {
    session.voices ??= streamVoices({ ...scene, root: path.at(-1) });
    const active = session.voices.filter(
      ({ start, until }) => start <= position && position < until,
    );
    if (!active.length) return;
    const context = (session.context ??= new AudioContext());
    const buffers = active.map(({ cue }) => {
      if (!session.buffers.has(cue.id))
        session.buffers.set(cue.id, decodeCue(context, scene.sounds[cue.id]));
      return session.buffers.get(cue.id);
    });
    const decoded = await Promise.all([...buffers, context.resume()]);
    if (scrubAudio !== session || session.request !== request) return;
    const now = context.currentTime;
    for (const [i, { cue, start, until }] of active.entries()) {
      const source = playCue(context, decoded[i], cue, now, position - start);
      session.playing.push(source);
      source.stop(now + Math.min(0.08, 1 / scene.fps, until - position));
    }
  } catch (error) {
    if (scrubAudio === session) {
      stopScrubbing();
      note("Sound scrubbing failed. " + error.message);
    }
  }
}
function scrubStart(event) {
  stop();
  const cell = event.currentTarget,
    header = cell.parentNode,
    start = frame;
  const initial = Array.from(header.children).indexOf(cell);
  const width = framePitch(cell);
  cell.setPointerCapture(event.pointerId);
  cell.onpointermove = (move) => {
    const next = Math.max(
      1,
      Math.min(
        root.frames,
        initial + Math.round((move.clientX - event.clientX) / width),
      ),
    );
    if (next === frame) return;
    for (const row of timelineTracks()) {
      row.children[frame]?.classList.remove("active");
      row.children[next]?.classList.add("active");
    }
    frame = next;
    $("frame").value = next;
    auditionFrame();
    paint();
  };
  cell.onpointerup = cell.onpointercancel = cell.onlostpointercapture = (end) => {
    cell.onpointerup = cell.onpointercancel = cell.onpointermove =
      cell.onlostpointercapture = null;
    stopScrubbing();
    if (end.type === "pointercancel") frame = start;
    else if (start === frame) return;
    refreshPlayhead();
  };
}
// Scrubbing rebuilds the timeline, but it does not edit its cells.
function refreshPlayhead() {
  const numbers = keySelection,
    indices = selectedRows;
  refresh();
  if (numbers.length) selectFrames(numbers, indices);
}
$("centerFrame").onclick = () => {
  const rows = $("rows"),
    head = rows.firstElementChild,
    cell = head.children[frame];
  const width = head.firstElementChild.offsetWidth;
  rows.scrollLeft =
    cell.offsetLeft -
    width +
    (cell.offsetWidth - (rows.clientWidth - width)) / 2;
};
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
function markerStart(event) {
  stop();
  const cell = event.currentTarget,
    header = cell.parentNode;
  const loop = cell.classList.contains("loopEdge") && !cell.classList.contains("ghostEdge");
  const [a, b] = loop ? playbackRange : onionRange(),
    f = Array.from(header.children).indexOf(cell);
  const width = framePitch(cell);
  cell.setPointerCapture(event.pointerId);
  cell.onpointerup = (end) => {
    cell.onpointerup = null;
    const delta = Math.round((end.clientX - event.clientX) / width);
    if (!delta) return;
    const center = $("anchorOnion").classList.contains("active")
      ? onionAnchor
      : frame;
    const left = f === a ? Math.max(1, Math.min(a + delta, b)) : a;
    const right = f === b ? Math.min(root.frames, Math.max(b + delta, a)) : b;
    if (loop) {
      setPlaybackRange([left, right]);
      return paint();
    }
    customRange = [left - center, right - center];
    $("onionSize").value = "custom";
    refresh();
  };
}
function onionRange() {
  const center = $("anchorOnion").classList.contains("active")
    ? onionAnchor
    : frame;
  const size = $("onionSize").value;
  if (size === "custom")
    return customRange.map((offset) =>
      Math.min(root.frames, Math.max(1, center + offset)),
    );
  const width = size === "all" ? root.frames : +size;
  return [
    Math.max(1, Math.min(root.frames, center) - width),
    Math.min(root.frames, center + width),
  ];
}
$("onionLines").onclick = () => {
  $("onion").classList.add("active");
  $("onionLines").classList.toggle("active");
  paint();
};
$("onion").onclick = () => {
  $("onionLines").classList.remove("active");
  $("editRange").classList.remove("active");
  $("onion").classList.toggle("active");
  paint();
};
$("editRange").onclick = () => {
  $("onion").classList.add("active");
  $("editRange").classList.toggle("active");
  paint();
};
$("anchorOnion").onclick = () => {
  onionAnchor = frame;
  $("anchorOnion").classList.toggle("active");
  $("onion").classList.add("active");
  paint();
};
$("onionSize").onchange = () => {
  $("onion").classList.add("active");
  paint();
};
const onionDefaults = {
  tint:false, before:"#007cff", after:"#ff375f", alpha:30, drop:0, step:1, keys:false,
};
function onionFields(settings) {
  for (const key of Object.keys(onionDefaults)) {
    const input = $("onion" + key[0].toUpperCase() + key.slice(1));
    if (input.type === "checkbox") input.checked = settings[key];
    else input.value = settings[key];
  }
}
$("onion").oncontextmenu = e => {
  e.preventDefault();
  onionFields(doc.onion ?? onionDefaults);
  $("onionDialog").showModal();
};
$("onionReset").onclick = () => onionFields(onionDefaults);
$("onionForm").onsubmit = () => {
  checkpoint("Set onion skin display");
  doc.onion = {
    tint: $("onionTint").checked, before: $("onionBefore").value,
    after: $("onionAfter").value, alpha: $("onionAlpha").valueAsNumber,
    drop: $("onionDrop").valueAsNumber, step: $("onionStep").valueAsNumber,
    keys: $("onionKeys").checked,
  };
  $("onion").classList.add("active");
  refresh();
};
// Each independent MovieClip keeps the active timeline's elapsed ticks,
// even under a held Graphic or a parent that has already wrapped. enter()
// seeks synchronized children automatically using their parent's frame.
function independentFrame(p, def, at) {
  const start = p.start ?? 1;
  return def.stateButton ? start : ((start + at - 2) % def.frames) + 1;
}
function seekArtwork(active, at) {
  active.enter(at);
  function visit(clip) {
    for (const child of clip.children) {
      const p = child.placement;
      if (!p.sync && child.def.frames > 1)
        child.enter(independentFrame(p, child.def, at));
      visit(child);
    }
  }
  visit(active);
}
function drawOnions(player, active, source, first, last) {
  const output = $("ghosts");
  output.width = source.width;
  output.height = source.height;
  const g = output.getContext("2d");
  const settings = doc.onion ?? onionDefaults;
  const tint = settings.tint && new OffscreenCanvas(source.width,source.height).getContext("2d");
  for (const child of active.children) child.visible = !child.placement.locked;
  for (let n = first; n <= last; n++) {
    const distance = Math.abs(n - frame);
    if (!distance || distance % settings.step) continue;
    if (settings.keys && !active.children.some(({placement:p}) =>
      !p.locked && (p.keys?.[n] || p.drawings?.[n] || n === (p.show?.[0] ?? 1)))) continue;
    const opacity = settings.alpha - (distance - 1) * settings.drop;
    if (opacity <= 0) continue;
    g.globalAlpha = opacity / 100;
    seekArtwork(active, n);
    player.redraw();
    if (tint) {
      tint.globalCompositeOperation = "copy";
      tint.drawImage(source, 0, 0);
      tint.globalCompositeOperation = "source-in";
      tint.fillStyle = n < frame ? settings.before : settings.after;
      tint.fillRect(0, 0, source.width, source.height);
      g.drawImage(tint.canvas, 0, 0);
    } else g.drawImage(source, 0, 0);
  }
  player.destroy();
}
function outlineLayer(clip, inherited) {
  const p = clip.placement;
  const color = inherited || (p.wire && (p.wireColor ?? "#65baff"));
  clip._wire = color;
  for (const child of clip.children) outlineLayer(child, color);
}
// A long exposure sheet can reuse a large subtree hundreds of times.
// Restrict only the transient stage preview to the current exposures.
// Keep every placement in the editable document, onion skins and export.
function previewExposures(copy, frame) {
  const active = new Map();
  const exposed = (p, at) =>
    !p.show || (at >= p.show[0] && at <= p.show[1]) ||
    (p.keys && pose(p, at).visible);
  function visit(id, at) {
    if (!active.has(id)) active.set(id, new Set());
    const frames = active.get(id);
    if (frames.has(at)) return;
    frames.add(at);
    for (const p of copy.symbols[id].children ?? []) {
      if (!exposed(p, at)) continue;
      const child = copy.symbols[p.symbol];
      visit(p.symbol, p.sync ? graphicFrame(p, at, child.frames) : independentFrame(p, child, frame));
    }
  }
  visit(copy.root, frame);
  for (const [id, frames] of active) {
    const d = copy.symbols[id];
    if (!d.children) continue;
    const times = [...frames];
    d.children = d.children.filter(
      (p) => times.some((at) => exposed(p, at)),
    );
  }
}
function paint() {
  layout();
  for (const p of players) p.destroy();
  players = [];
  const enabled = $("onion").classList.contains("active");
  $("ghosts").hidden = !enabled;
  const [first, last] = onionRange();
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
  for (const ghost of enabled ? [false, true] : [false]) {
    const levels = contextStack();
    const preview = !ghost && !levels.length && !!(doc.legacy?.importReport || doc.legacy?.media);
    const copy = canvasScene(false, preview);
    copy.root = path.at(-1 - levels.length);
    const container = ghost ? document.createElement("div") : $("art");
    if (ghost) delete copy.symbols[copy.root].art;
    if (preview) previewExposures(copy, frame);
    createPlayer({
      container,
      images,
      project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
    }).then((player) => {
      let active = player.root;
      active.x = levels[0]?.x ?? offset("width");
      active.y = levels[0]?.y ?? offset("height");
      active.stop();
      for (const level of levels) {
        active.enter(level.frame);
        for (const sibling of active.children)
          if (sibling.name !== level.name) sibling.alpha *= ghost ? 0 : 0.28;
        active = active.getChildByName(level.name);
      }
      const lines = ghost && $("onionLines").classList.contains("active");
      for (const child of active.children)
        outlineLayer(child, lines && "#98b5e8");
      if (ghost)
        return drawOnions(
          player,
          active,
          container.querySelector("canvas"),
          first,
          last,
        );
      seekArtwork(active, frame);
      player.resize();
      players.push(player);
    });
  }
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
      if (!next) throw Error("These edges are too close to combine reliably.");
      // Follow the leftmost edge to separate rings that touch at a vertex.
      if (next.length > 1 && loop.length) {
        const [x, y] = next[0][0];
        const dx = x - loop.at(-1)[0], dy = y - loop.at(-1)[1];
        const turn = ([, [u, v]]) =>
          Math.atan2(dx * (v - y) - dy * (u - x), dx * (u - x) + dy * (v - y));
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
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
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
    items.some((q) => q.mask === p.name || usesBone(q, p.name))
  )
    throw Error(
      "Select unlocked static drawing objects with closed solid fills.",
    );
  const m = placementMatrix(pose(p, frame), p);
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
  const layers = items.filter((p) => selection.has(p));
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
    node.children = node.children.filter((child) => !removed.has(child.value));
    for (const child of node.children) if (child.children) prune(child);
  }
  prune(tree);
  selected = items.indexOf([...results.keys()].at(-1));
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
      n = 4 * Math.min(128, Math.ceil(Math.PI / (4 * Math.acos(1 - 0.1 / r))));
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
let property = "x", copiedCurve;
const customEase = () => [0.25, 0.1, 0.25, 1];
const curveLimit = (n) => Math.min(1, Math.max(0, n));
// Normalized cubic control pairs, followed by an interior knot and two
// more controls for each extra segment. Endpoints (0,0),(1,1) stay implicit.
function splitEase(mode, start) {
  const all=[0,0,...mode,1,1];
  const pts=Array.from({length:4},(_,i)=>all.slice(start+2*i,start+2*i+2));
  const mid=(a,b)=>a.map((v,i)=>(v+b[i])/2);
  const [a,b,c,d]=pts;
  const ab=mid(a,b), bc=mid(b,c), cd=mid(c,d);
  const left=mid(ab,bc), right=mid(bc,cd);
  const result=mode.slice();
  result.splice(start,4,...ab,...left,...mid(left,right),...right,...cd);
  return result;
}
function adjustEase(mode, i, value) {
  const next=mode.slice();
  const at=i-i%6;
  if (i%6===4) {
    const start=at ? mode[at-2] : 0;
    const end=mode[at+6+4] ?? 1;
    const span=end-start;
    const time=Math.min(end-span*0.001,Math.max(start+span*0.001,value));
    // Rescale adjacent handles so dragging a knot cannot invert time.
    for (const j of [at,at+2]) next[j]=start+(mode[j]-start)*(time-start)/(mode[i]-start);
    for (const j of [at+6,at+8]) next[j]=end+(mode[j]-end)*(end-time)/(end-mode[i]);
    next[i]=time;
  } else if (i%2) next[i]=curveLimit(value);
  else next[i]=Math.max(mode[at-2] ?? 0,Math.min(mode[at+4] ?? 1,value));
  return next;
}
function drawCurve(graph, mode) {
  const ctx = graph.getContext("2d");
  ctx.clearRect(0, 0, graph.width, graph.height);
  ctx.strokeStyle = "#414956";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(10 + i * 85, 10);
    ctx.lineTo(10 + i * 85, 170);
    ctx.moveTo(10, 10 + i * 40);
    ctx.lineTo(350, 10 + i * 40);
    ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i <= 170; i++)
    ctx.lineTo(10 + 2 * i, 170 - 160 * easeAt(mode, i / 170));
  ctx.strokeStyle = "#81e3ce";
  ctx.lineWidth = 3;
  ctx.stroke();
  if (!Array.isArray(mode)) return;
  ctx.lineWidth = 2;
  ctx.fillStyle = ctx.strokeStyle = "#ffc567";
  for (let i=0;i<mode.length;i+=2) {
    const x = 10 + 340 * mode[i], y = 170 - 160 * mode[i + 1];
    ctx.beginPath();
    if (i%6===4) {
      ctx.fillRect(x-6,y-6,12,12);
      continue;
    }
    const j=i%6===0 ? i-2 : i+2;
    ctx.moveTo(10+340*(mode[j] ?? +(j>0)),170-160*(mode[j+1] ?? +(j>0)));
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 2 * Math.PI);
    ctx.fill();
  }
}
// A drag previews a single outgoing Bézier. Commit exactly once on release,
// leaving its endpoints and the duration of the tween unchanged.
function curveHandles(graph, mode, write) {
  graph.style.touchAction = "none";
  graph.style.cursor = "crosshair";
  graph.title = "Drag a gold handle to adjust timing, or enter values below.";
  graph.onpointerdown = (event) => {
    const rect = graph.getBoundingClientRect();
    const x = (e) => (e.clientX - rect.left) * graph.width / rect.width;
    const y = (e) => (e.clientY - rect.top) * graph.height / rect.height;
    const distance = (i) => Math.hypot(
      x(event) - 10 - 340 * mode[i], y(event) - 170 + 160 * mode[i + 1],
    );
    let i=0;
    for(let j=2;j<mode.length;j+=2)
      if(distance(j)<distance(i)) i=j;
    if (distance(i) > 18) return;
    graph.setPointerCapture(event.pointerId);
    let next = mode;
    graph.onpointermove = (e) => {
      next = adjustEase(mode,i,mode[i] + (x(e) - x(event)) / 340);
      next = adjustEase(next,i+1,mode[i+1] - (y(e) - y(event)) / 160);
      drawCurve(graph, next);
    };
    graph.onpointercancel = graph.onpointerup = (e) => {
      graph.onpointermove = graph.onpointercancel = graph.onpointerup = null;
      if (e.type === "pointercancel") return drawCurve(graph, mode);
      if (next[i] !== mode[i] || next[i + 1] !== mode[i + 1])
        editInspector(write, next);
    };
  };
}
// Isolate the continuous visible tween containing the playhead. A blank or
// held frame separates neighboring motions, even on the same layer.
let copiedProperty;
function graphSpan(p) {
  if (p.locked || p.hidden || !p.keys) return;
  const times = Object.keys(p.keys).map(Number);
  const connects = (i) => {
    const a = p.keys[times[i]],
      b = p.keys[times[i + 1]];
    return a?.visible && a.tween && b?.visible && !a.shape && !b.shape;
  };
  let start = times.findLastIndex((n) => n <= frame),
    end = start;
  if (times[start] !== frame && !connects(start)) return;
  while (connects(start - 1)) start--;
  while (connects(end)) end++;
  if (start < end) return times.slice(start, end + 1);
}
function propertyGraph(box, p, times) {
  const channel = property,
    first = times[0],
    last = times.at(-1);
  if (
    channel === "all" ||
    (p.motionPath && ["x", "y"].includes(channel)) ||
    (p.orientPath && channel === "rotation")
  )
    return;
  const relevant = (t) =>
    !p.keys[t].channels || p.keys[t].channels.includes(channel);
  const marks = times.filter(relevant);
  if (marks[0] !== first || marks.at(-1) !== last) return;
  const factor = ["scaleX", "scaleY", "alpha"].includes(channel) ? 100 : 1;
  // Display a continuous angle through full revolutions. Edits still
  // write the authored angle, so reapplying a turn never doubles it.
  const raw = (t) => pose(p, t)[channel] * factor;
  const offsets = new Map([[first, 0]]);
  if (channel === "rotation") {
    let offset = 0;
    for (let i = 1; i < marks.length; i++) {
      const from = marks[i - 1], to = marks[i], spin = p.keys[from].spin;
      if (spin && spin.direction !== "none") {
        const delta = raw(to) - raw(from);
        offset += rotationDistance(delta, spin) - delta;
      }
      offsets.set(to, offset);
    }
  }
  const read = (t) =>
    raw(t) + (offsets.size === 1 ? 0 : offsets.get(marks.findLast((n) => n <= t)));
  const limit = (value) =>
    channel === "alpha" ? Math.max(0, Math.min(100, value)) : value;
  const bend = { x: "bendX", y: "bendY" }[channel];
  const record = (t) => {
    const key = p.keys[t];
    return {
      at: t,
      value: raw(t),
      spin: channel === "rotation" ? key.spin : undefined,
      curve: key.curves?.[channel] || key.ease || "linear",
      bend: key[bend] ?? 0,
    };
  };
  const entries = marks.map(record);
  const low = Math.min(...entries.map((k) => k.value)),
    high = Math.max(...entries.map((k) => k.value));
  const values = interval(first, last).map(read);
  const min = Math.min(...values),
    max = Math.max(...values);
  const span = Math.max(max - min, 1);
  const x = (t) => 18 + (324 * (t - first)) / (last - first);
  const y = (v) => 92 - (66 * (2 * v - min - max)) / span;
  const graph = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  graph.className.baseVal = "wide curve";
  graph.setAttribute("viewBox", "0 0 360 186");
  graph.setAttribute("aria-label", "Motion property graph");
  graph.style.touchAction = "none";
  graph.style.cursor = "crosshair";
  const status = document.createElement("small");
  status.className = "wide";
  status.setAttribute("aria-label", "Motion graph value");
  box.append(graph, status);
  function draw(at, keys) {
    graph.replaceChildren();
    const node = (tag, attrs) => {
      const el = document.createElementNS(graph.namespaceURI, tag);
      for (const [name, v] of Object.entries(attrs)) el.setAttribute(name, v);
      graph.append(el);
      return el;
    };
    for (let i = 0; i <= 4; i++) {
      node("line", {
        x1: 18,
        x2: 342,
        y1: 26 + i * 33,
        y2: 26 + i * 33,
        stroke: "#414956",
      });
      node("line", {
        x1: 18 + i * 81,
        x2: 18 + i * 81,
        y1: 26,
        y2: 158,
        stroke: "#414956",
      });
    }
    const samples = Math.max(100, last - first);
    const points = Array.from({ length: samples + 1 }, (_, i) => {
      const t = first + ((last - first) * i) / samples;
      return x(t) + "," + y(read(t));
    });
    node("polyline", {
      points: points.join(" "),
      stroke: "#81e3ce",
      fill: "none",
      "stroke-width": 3,
    });
    node("line", {
      x1: x(at),
      x2: x(at),
      y1: 15,
      y2: 165,
      stroke: "#ffc567",
      "stroke-width": 2,
    });
    for (const t of keys) {
      const handle = node("circle", {
        cx: x(t),
        cy: y(read(t)),
        r: 8,
        fill: t === at ? "#ffc567" : "#81e3ce",
        stroke: "#191d25",
        "aria-label": "Motion graph key " + t,
      });
      handle.style.cursor = "grab";
      handle.dataset.frame = t;
    }
    const label = (x, y, text) =>
      (node("text", { x, y, fill: "#dce4ef", "font-size": 14 }).textContent =
        text);
    label(12, 14, +max.toFixed(2));
    label(12, 182, +min.toFixed(2));
    label(130, 182, "Frames " + first + "–" + last);
    status.textContent =
      "Frame " +
      at +
      " · " +
      channel +
      " = " +
      Number(read(at).toFixed(3)) +
      (factor === 100 ? "%" : "");
  }
  draw(frame, marks);
  // A full transform key can lose a single channel without disturbing
  // independent keys, timing, shape, or visibility on the same frame.
  function remove(t) {
    const key = p.keys[t];
    key.channels = (key.channels ?? channels).filter((k) => k !== channel);
    if (!key.channels.length) delete p.keys[t];
  }
  function put(t, value) {
    const key = (p.keys[t] ??= { ...pose(p, t), channels: [], tween: true });
    if (key.channels && !key.channels.includes(channel))
      key.channels.push(channel);
    key[channel] = limit(value) / factor;
    return key;
  }
  function write(t, source, ratio) {
    const key = put(t, source.value);
    if (t === last) return;
    if (channel === "rotation") key.spin = source.spin;
    key.curves = { ...key.curves, [channel]: clone(source.curve) };
    if (bend) key[bend] = source.bend * ratio;
  }
  graph.onpointerdown = (start) => {
    stop();
    const rect = graph.getBoundingClientRect();
    const from = Number(start.target.dataset.frame);
    if (!from) {
      frame = Math.max(
        first,
        Math.min(
          last,
          Math.round(
            first +
              ((((start.clientX - rect.left) * 360) / rect.width - 18) *
                (last - first)) /
                324,
          ),
        ),
      );
      return refreshPlayhead();
    }
    const i = marks.indexOf(from),
      source = entries[i],
      before = p.keys;
    const left = i ? marks[i - 1] + 1 : first,
      right = marks[i + 1] ? marks[i + 1] - 1 : last;
    let to = from;
    graph.setPointerCapture(start.pointerId);
    graph.onpointermove = (e) => {
      const dx = ((e.clientX - start.clientX) * 360) / rect.width;
      const dy = ((e.clientY - start.clientY) * 186) / rect.height;
      const next = from + Math.round((dx * (last - first)) / 324);
      if (from !== first && from !== last)
        to = Math.max(left, Math.min(right, next));
      p.keys = clone(before);
      if (from !== to) remove(from);
      write(to, { ...source, value: source.value - (dy * span) / 132 }, 1);
      draw(
        to,
        marks.map((n) => (n === from ? to : n)),
      );
      paint();
    };
    graph.onpointerup = graph.onpointercancel = (e) => {
      graph.onpointermove = graph.onpointercancel = graph.onpointerup = null;
      const result = p.keys;
      p.keys = before;
      if (e.type === "pointerup") {
        if (result !== before) {
          checkpoint("Move motion key");
          p.keys = result;
        }
        frame = to;
      }
      refresh();
    };
  };
  const exists = marks.includes(frame);
  button(box, "Add motion key", () =>
    editInspector(() => {
      const key = put(frame, raw(frame));
      if (channel === "rotation") splitSpin(p, key);
    }),
  ).disabled = exists;
  button(box, "Delete motion key", () =>
    editInspector(() => remove(frame)),
  ).disabled = !exists || frame === first || frame === last;
  button(box, "Copy property curve", () => {
    copiedProperty = clone({ entries, low, high });
    showInspector();
    note("Copied the property curve.");
  });
  function paste(fit) {
    const { entries, low: a, high: b } = copiedProperty;
    const begin = entries[0].at,
      duration = entries.at(-1).at - begin;
    const target = entries.map(
      (k) => first + Math.round(((last - first) * (k.at - begin)) / duration),
    );
    if (new Set(target).size !== entries.length)
      return note("Choose a longer tween so the pasted keys stay distinct.");
    const ratio = fit ? (high - low) / (b - a) : 1;
    checkpoint("Paste property curve");
    for (const t of marks.slice(1, -1)) remove(t);
    for (const [i, k] of entries.entries()) {
      write(
        target[i],
        { ...k, value: fit ? low + (k.value - a) * ratio : k.value },
        ratio,
      );
    }
    refresh();
  }
  button(box, "Paste property curve", () => paste(false)).disabled =
    !copiedProperty;
  button(box, "Paste curve to fit range", () => paste(true)).disabled =
    !copiedProperty || copiedProperty.high === copiedProperty.low;
}
// A newly keyed angle lies partway through the original unwrapped arc.
// Distribute its turns instead of replaying them at the new boundary.
function splitSpin(p, key) {
  const times = Object.keys(p.keys).map(Number).filter((t) =>
    !p.keys[t].channels || p.keys[t].channels.includes("rotation"));
  const left = times.findLast((t) => t < frame);
  const right = times.find((t) => t > frame);
  const start = p.keys[left];
  if (!start?.spin || !right || key.spin) return;
  const spin = start.spin;
  if (spin.direction === "none" || spin.direction === "nearest") {
    key.spin = { ...spin };
    return;
  }
  const origin = pose(p, left).rotation;
  const delta = rotationDistance(pose(p, right).rotation - origin, spin);
  const travel = key.rotation - origin;
  const part = (degrees) => ({
    direction: degrees < 0 ? "ccw" : "cw",
    turns: Math.floor(Math.abs(degrees) / 360),
  });
  start.spin = part(travel);
  key.spin = part(delta - travel);
}
function spinControls(box, p, key, span) {
  if (key.shape || p.orientPath || p.locked || p.hidden) return;
  if (key.channels && !key.channels.includes("rotation")) return;
  if (!span || span.at(-1) === frame) {
    const message = document.createElement("small");
    message.className = "wide";
    message.textContent = "Tween rotation needs a visible end key.";
    box.append(message);
    return;
  }
  options(
    "Tween rotation",
    key.spin?.direction ?? "auto",
    {
      auto: "Auto · authored angles",
      nearest: "Nearest",
      cw: "Clockwise",
      ccw: "Counterclockwise",
      none: "None",
    },
    (direction) => {
      if (direction === "auto") delete key.spin;
      else key.spin = { direction, turns: key.spin?.turns ?? 0 };
    },
  );
  if (["cw", "ccw"].includes(key.spin?.direction)) {
    const count = field("Extra turns", key.spin.turns, (n) => {
      const turns = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(n)));
      key.spin = { ...key.spin, turns };
    }, "number");
    count.min = 0;
    count.step = 1;
  }
}
function motionChannel() {
  options(
    "Motion channel",
    property,
    {
      all: "Tween default",
      x: "X",
      y: "Y",
      rotation: "Rotation",
      alpha: "Opacity",
      scaleX: "Scale X",
      scaleY: "Scale Y",
    },
    (v) => (property = v),
  );
}
function curveEditor(box, key) {
  const all = property === "all";
  const override = all ? "" : key.curves?.[property] ?? "";
  const mode = override || key.ease || "linear";
  const write = (value) => {
    if (all) key.ease = value;
    else key.curves = { ...key.curves, [property]: value };
  };
  if (!all)
    options(
      "Channel curve",
      Array.isArray(override) ? "custom" : override,
      {
        "": "Use tween easing",
        linear: "Linear",
        in: "Ease in",
        out: "Ease out",
        smooth: "Ease in and out",
        custom: "Custom Bézier",
      },
      (v) => write(v === "custom" ? customEase() : v),
    );
  const graph = document.createElement("canvas");
  graph.className = "wide curve";
  graph.width = 360;
  graph.height = 180;
  graph.setAttribute("aria-label", property + " curve over time");
  drawCurve(graph, mode);
  box.append(graph);
  button(box, "Copy curve", () => {
    copiedCurve = clone(mode);
    paste.disabled = false;
    note("Copied the easing curve.");
  });
  const paste = button(box, "Paste curve", () =>
    editInspector(write, clone(copiedCurve)),
  );
  paste.disabled = !copiedCurve;
  button(box, "Reverse curve", () => editInspector(write, reverseEase(mode)));
  const apply = button(box, "Apply curve to all", () => {
    checkpoint("Apply curve to all");
    key.ease = clone(mode);
    delete key.curves;
    property = "all";
    refresh();
  });
  apply.title = "Replace all channel overrides with this easing curve";
  if (Array.isArray(mode)) {
    curveHandles(graph, mode, write);
    for (let i=0;i<mode.length;i++) {
      const segment=Math.floor(i/6)+1;
      if(i%6===0) {
        const split=button(box,"Split curve "+segment,()=>editInspector(write,splitEase(mode,i)));
        split.disabled=mode.length>=94;
      }
      if(i%6===4) button(box,"Remove curve point "+segment,()=>{
        const joined=mode.slice();
        joined.splice(i-2,6);
        editInspector(write,joined);
      });
      const label=i%6>=4 ? "Curve point "+segment+(i%2 ? " value" : " time")
        : (i%2 ? "Value " : "Time ")+(2*(segment-1)+1+Math.floor(i%6/2));
      const input=field(label,mode[i],n=>write(adjustEase(mode,i,n)),"number");
      input.min=0;
      input.max=1;
      input.step="any";
    }
  }
}
// Presets live in the browser profile. Only applying one changes document history.
function presetLibrary(box, kind, source, validate, apply) {
  const key = "studio.presets." + kind;
  const library = new Map(JSON.parse(localStorage.getItem(key) ?? "[]"));
  const panel = document.createElement("details");
  panel.className = "wide presets";
  panel.setAttribute("aria-label", kind + " presets");
  const title = document.createElement("summary");
  title.textContent = kind + " presets";
  const select = document.createElement("select"),
    name = document.createElement("input"),
    file = document.createElement("input");
  select.setAttribute("aria-label", kind + " preset");
  name.setAttribute("aria-label", kind + " preset name");
  name.placeholder = "Preset name";
  file.type = "file";
  file.accept = ".xml";
  file.hidden = true;
  panel.append(title, select, name, file);
  box.append(panel);
  function storePreset(label, value, old) {
    const cleaned = label.trim();
    if (!cleaned || library.has(cleaned))
      return note("Choose a unique preset name.");
    library.delete(old);
    library.set(cleaned, clone(value));
    sync(cleaned);
  }
  function sync(selected) {
    select.replaceChildren();
    for (const label of library.keys()) select.add(new Option(label, label));
    if (selected) select.value = selected;
    name.value = select.value;
    for (const control of actions) control.disabled = !library.size;
    localStorage.setItem(key, JSON.stringify([...library]));
  }
  select.onchange = () => (name.value = select.value);
  button(panel, "Save preset", () => storePreset(name.value, source)).disabled =
    !source;
  button(panel, "Import XML", () => file.click());
  file.onchange = async () => {
    const input = file.files[0];
    file.value = "";
    try {
      if (input.size > 262144) throw Error();
      const xml = new DOMParser().parseFromString(
        await input.text(),
        "application/xml",
      ).documentElement;
      if (xml.localName !== "StudioPreset" || xml.getAttribute("type") !== kind)
        throw Error();
      const value = JSON.parse(xml.textContent);
      if (!validate(value)) throw Error();
      storePreset(xml.getAttribute("name"), value);
    } catch {
      note("Invalid " + kind + " preset XML.");
    }
  };
  const actions = [
    button(panel, "Apply preset", (event) => {
      if (kind !== "Motion") checkpoint("Apply preset");
      apply(clone(library.get(select.value)), event);
      refresh();
    }),
    button(panel, "Rename preset", () =>
      storePreset(name.value, library.get(select.value), select.value),
    ),
    button(panel, "Delete preset", () => {
      library.delete(select.value);
      sync();
    }),
    button(panel, "Export XML", () => {
      const root = document.implementation.createDocument(
        null,
        "StudioPreset",
      ).documentElement;
      root.setAttribute("type", kind);
      root.setAttribute("name", select.value);
      root.textContent = JSON.stringify(library.get(select.value));
      download(
        new XMLSerializer().serializeToString(root),
        "-" + kind + ".xml",
      );
    }),
  ];
  sync();
}
// Keep the six positional values in their original order for existing XML
// and browser presets. Optional fields carry the newer animation channels.
const channels = ["x", "y", "rotation", "scaleX", "scaleY", "alpha"];
const planeChannels = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
const motionChannels = [...channels, ...planeChannels];
let copiedMotion;
function motionSource(p) {
  const times = Object.keys(p.keys ?? {}).map(Number);
  if (times.length < 2 || !times.some((n) => p.keys[n].tween)) return null;
  // Arc-length timing is regenerated from authored positions at the
  // destination. Copying the evaluated waypoint would rove it twice.
  const source = { ...p, rovingSpans: undefined };
  const colored = p.colorEffect || times.some((n) => p.keys[n].colorEffect);
  return times.map((n, i) => {
    const v = pose(source, n);
    const key = {
      at: n - times[0],
      values: channels.map((k) => v[k]),
      tween: !!v.tween,
      ease: v.ease ?? "linear",
      bendX: v.bendX ?? 0,
      bendY: v.bendY ?? 0,
      curves: Object.fromEntries(
        Object.entries(v.curves ?? {}).filter(([k]) =>
          motionChannels.includes(k),
        ),
      ),
      channels: v.channels?.filter((key) => motionChannels.includes(key)),
      split: v.split,
      rove: v.rove,
      spin: v.spin,
    };
    for (const k of planeChannels) if (k in v) key[k] = v[k];
    if (colored)
      key.colorEffect = v.colorEffect ?? {
        mode: "none",
        values: [100, 100, 100, 100, 0, 0, 0, 0],
      };
    if (!i && p.perspective) {
      const [x, y] = transformPoint(p);
      key.perspective = {
        ...p.perspective,
        x: p.perspective.x - x,
        y: p.perspective.y - y,
      };
    }
    return key;
  });
}
function motionTransfer(box, p) {
  const source = motionSource(p);
  const copy = button(box, "Copy motion", () => {
    copiedMotion = clone(source);
    paste.disabled = false;
    note("Motion copied. Select a destination layer and frame.");
  });
  copy.disabled = !source;
  const paste = button(box, "Paste motion", (event) => {
    applyMotion(p, copiedMotion, event);
    refresh();
  });
  paste.disabled = !copiedMotion;
  paste.title = "Shift-click to end at the current position";
  presetLibrary(box, "Motion", source, validMotion, (data, event) =>
    applyMotion(p, data, event),
  );
}
// Built-in examples use the same editable motion keys as custom presets.
// The miniature is independent of playback, history and the document canvas.
const motionTemplates = {
  "Slide right": {
    1: { visible: true, tween: true, ease: "smooth" },
    24: { visible: true, x: 120 },
  },
  "Arc jump": {
    1: { visible: true, tween: true, bendY: -48 },
    18: { visible: true, x: 96 },
  },
  "Full turn": {
    1: { visible: true, tween: true, ease: "smooth" },
    24: { visible: true, rotation: 360 },
  },
  Pulse: {
    1: { visible: true, tween: true, ease: "out" },
    9: { visible: true, tween: true, scaleX: 1.5, scaleY: 1.5, ease: "in" },
    17: { visible: true },
  },
  "Drop and settle": {
    1: { visible: true, tween: true, ease: "in" },
    12: { visible: true, y: 56, tween: true, ease: "out" },
    17: { visible: true, y: 40, tween: true, ease: "in" },
    22: { visible: true, y: 56 },
  },
};
function builtInMotion(box, p) {
  const panel = document.createElement("details");
  panel.className = "wide presets";
  panel.setAttribute("aria-label", "Built-in motion");
  const summary = document.createElement("summary");
  summary.textContent = "Built-in motion";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Built-in preset");
  for (const name of Object.keys(motionTemplates))
    select.add(new Option(name, name));
  const preview = document.createElement("div");
  preview.style.cssText =
    "display:grid;place-items:center;height:112px;overflow:hidden;background:#191d25;border-radius:8px";
  const marker = document.createElement("span");
  marker.style.cssText =
    "width:24px;height:24px;border-radius:4px 12px 12px 4px;background:#81e3ce;border-left:6px solid #ffc567";
  const description = document.createElement("small");
  preview.append(marker);
  panel.append(summary, select, preview, description);
  box.append(panel);
  let animation;
  const source = () => ({ keys: motionTemplates[select.value] });
  function play() {
    animation?.cancel();
    const clip = source();
    const length = Number(Object.keys(clip.keys).at(-1));
    const samples = Array.from({ length }, (_, i) => pose(clip, i + 1));
    const center = (axis) => {
      const values = samples.map((v) => v[axis]);
      return (Math.max(...values) + Math.min(...values)) / 2;
    };
    const x = center("x"),
      y = center("y");
    description.textContent =
      length + " frames · Shift-click Apply to end at the current position.";
    const frames = samples.map((v) => ({
      transform:
        "translate(" +
        (v.x - x) +
        "px," +
        (v.y - y) +
        "px) rotate(" +
        v.rotation +
        "deg) scale(" +
        v.scaleX +
        "," +
        v.scaleY +
        ")",
    }));
    animation = marker.animate(frames, {
      duration: (1000 * length) / scene.fps,
      iterations: Infinity,
    });
  }
  function autoPlay() {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
    else {
      animation?.cancel();
      description.textContent = Object.keys(source().keys).at(-1) + " frames";
    }
  }
  select.onchange = autoPlay;
  panel.ontoggle = () => {
    if (panel.open) autoPlay();
    else animation?.cancel();
  };
  panel.addEventListener("focusout", (event) => {
    if (!panel.contains(event.relatedTarget)) animation?.pause();
  });
  button(panel, "Preview motion", play);
  button(panel, "Apply motion", (event) => {
    applyMotion(p, motionSource(source()), event);
    refresh();
  });
}
function validEase(value) {
  return (
    ["linear", "smooth", "in", "out"].includes(value) ||
    (Array.isArray(value) &&
      value.length%6===4 && value.length<=94 &&
      value.every(Number.isFinite) &&
      value.every((v,i)=>{
        if(i%2) return true;
        const at=i-i%6, start=value[at-2] ?? 0;
        if (i%6===4) return v>start && v<1;
        return v>=start && v<=(value[at+4] ?? 1);
      }))
  );
}
function validMotionColor(style) {
  return (
    ["none", "tint", "alpha", "brightness", "advanced"].includes(style?.mode) &&
    Array.isArray(style.values) &&
    style.values.length === 8 &&
    style.values.every(Number.isFinite) &&
    (style.mode === "none" ||
      style.mode === "advanced" ||
      Number.isFinite(style.amount)) &&
    (style.mode !== "tint" || /^#[a-f0-9]{6}$/i.test(style.color))
  );
}
function validMotionCamera(camera) {
  return (
    [camera?.x, camera?.y, camera?.distance].every(Number.isFinite) &&
    camera.distance >= 1 &&
    typeof camera.global === "boolean"
  );
}
function validMotion(data) {
  return (
    Array.isArray(data) &&
    data.length >= 2 &&
    data[0]?.at === 0 &&
    data.some((key, i) => i < data.length - 1 && key?.tween) &&
    data.every(
      (key, i) =>
        Number.isInteger(key?.at) &&
        key.at < 2000 &&
        (!i || key.at > data[i - 1].at) &&
        typeof key.tween === "boolean" &&
        (key.split === undefined || typeof key.split === "boolean") &&
        (key.rove === undefined || typeof key.rove === "boolean") &&
        (key.spin === undefined ||
          (["cw", "ccw", "nearest", "none"].includes(key.spin?.direction) &&
            Number.isSafeInteger(key.spin.turns) && key.spin.turns >= 0)) &&
        planeChannels.every(
          (k) => key[k] === undefined || Number.isFinite(key[k]),
        ) &&
        (key.colorEffect === undefined || validMotionColor(key.colorEffect)) &&
        (key.perspective === undefined ||
          (!i && validMotionCamera(key.perspective))) &&
        Array.isArray(key.values) &&
        key.values.length === channels.length &&
        key.values.every(Number.isFinite) &&
        Number.isFinite(key.bendX) &&
        Number.isFinite(key.bendY) &&
        (key.channels === undefined ||
          (Array.isArray(key.channels) &&
            key.channels.every((k) => motionChannels.includes(k)))) &&
        validEase(key.ease) &&
        key.curves &&
        typeof key.curves === "object" &&
        !Array.isArray(key.curves) &&
        Object.entries(key.curves).every(
          ([k, v]) => motionChannels.includes(k) && (v === "" || validEase(v)),
        ),
    )
  );
}
function applyMotion(p, data, event) {
  if (!validMotion(data)) return note("Invalid Motion preset.");
  const last = frame + data.at(-1).at;
  if (root.stateButton) return note("Button timelines have four states.");
  if (last > 2000) return note("Motion exceeds the 2,000 frame limit.");
  const selected = selectedRows.length
    ? selectedRows.map((i) => items[i])
    : Array.from(selectedLayers);
  const targets = (selected.includes(p) ? selected : [p]).filter(
    (layer) => !layer.locked && !layer.hidden,
  );
  if (!targets.length) return note("Select a visible, unlocked layer.");
  if (
    (data[0].perspective || data.some((key) => key.colorEffect)) &&
    targets.some((layer) => {
      const d = symbol(layer);
      return d.field || d.button || d.stateButton;
    })
  )
    return note("Choose artwork or a MovieClip for color or 3D motion.");
  checkpoint("Apply motion");
  for (const target of targets) placeMotion(target, clone(data), event, last);
}
function placeMotion(p, data, event, last) {
  const origin = pose(p, frame),
    reference = event.shiftKey ? data.at(-1) : data[0];
  if (data[0].perspective && !p.perspective) {
    const [x, y] = transformPoint(p);
    const camera = data[0].perspective;
    p.perspective = {
      x: x + camera.x,
      y: y + camera.y,
      distance: camera.distance,
      global: camera.global,
    };
  }
  const extras = planeChannels.filter((k) => data.some((key) => k in key));
  const keys = {};
  for (const [index, key] of data.entries()) {
    const target = {
      ...origin,
      tween: index < data.length - 1 && key.tween,
      ease: key.ease,
      bendX: key.bendX,
      bendY: key.bendY,
      curves: key.curves,
      channels: key.channels,
      split: key.split,
      rove: key.rove,
      spin: key.spin,
      visible: true,
    };
    for (const [i, channel] of channels.entries()) {
      target[channel] = origin[channel] + (key.values[i] - reference.values[i]);
    }
    for (const k of extras)
      target[k] = (origin[k] ?? 0) + ((key[k] ?? 0) - (reference[k] ?? 0));
    if (key.colorEffect) target.colorEffect = key.colorEffect;
    target.alpha = Math.min(1, Math.max(0, target.alpha));
    keys[key.at] = target;
  }
  const next = Object.keys(p.keys ?? {})
    .map(Number)
    .find((n) => n > last);
  root.frames = Math.max(root.frames, last);
  replaceFrames(p, frame, next ? next - 1 : root.frames, keys);
}
function validRelief(fx) {
  const stops = fx.gradientStops;
  return (
    ["inner", "outer", "full"].includes(fx.region) &&
    ["1", "2", "3"].includes(fx.quality) &&
    [fx.angle, fx.distance, fx.strength].every(Number.isFinite) &&
    Array.isArray(stops) &&
    stops.length >= 2 &&
    stops.length <= 15 &&
    stops.every(
      (s) =>
        /^#[0-9a-f]{6}$/i.test(s.color) &&
        [s.alpha, s.offset].every(
          (v) => Number.isFinite(v) && v >= 0 && v <= 1,
        ),
    )
  );
}
function validFilters(items) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      (item) =>
        Object.hasOwn(filterNames, item.type) &&
        (!reliefTypes.has(item.type) || validRelief(item)) &&
        (item.radiusY === undefined || (Number.isFinite(item.radiusY) && item.radiusY >= 0 && item.radiusY <= 100)) &&
        /^#[0-9a-f]{6}$/i.test(item.color) &&
        [
          "x",
          "y",
          "radius",
          "brightness",
          "contrast",
          "saturation",
          "hue",
        ].every((k) => Number.isFinite(item[k])),
    )
  );
}
const filterIndex = new WeakMap();
let filterClipboard = [];
const filterNames = {
  shadow: "Drop shadow",
  glow: "Glow",
  bevel: "Bevel",
  gradientGlow: "Gradient glow",
  gradientBevel: "Gradient bevel",
  blur: "Blur",
  color: "Adjust color",
};
// A color effect is an instance transform, independent of the symbol's paint.
// Keep the eight coefficients with the key so intermediate poses can be baked.
function colorEffectControls(p) {
  const key=p.keys?.[frame] ?? p;
  const style=key.colorEffect ?? p.colorEffect;
  const identity=[100,100,100,100,0,0,0,0];
  const write=(mode, amount, color)=>{
    const v=identity.slice();
    if (mode==="alpha") v[3]=amount;
    if (mode==="brightness" || mode==="tint") {
      for (let i=0;i<3;i++) {
        v[i]=100-Math.abs(amount);
        const target=mode==="tint"?parseInt(color.slice(i*2+1,i*2+3),16):255;
        v[i+4]=target*Math.max(0,amount)/100;
      }
    }
    key.colorEffect={mode,amount,color,values:v};
  };
  options("Instance color",style?.mode ?? "none",{
    none:"None",brightness:"Brightness",tint:"Tint",alpha:"Alpha",advanced:"Advanced",
  },mode=>{
    if(mode==="none" && key===p) delete p.colorEffect;
    else if(mode==="advanced" && style)
      key.colorEffect={mode,values:style.values.slice()};
    else write(mode,mode==="alpha"?100:mode==="tint"?50:0,"#ff0000");
  });
  if (!style || style.mode==="none") return;
  if (style.mode==="advanced") {
    for (let i=0;i<8;i++) {
      const title=["Red","Green","Blue","Alpha"][i%4]+(i<4?" multiplier %":" offset");
      const limit=i<4?100:255;
      field(title,style.values[i],value=>{
        key.colorEffect=clone(style);
        key.colorEffect.values[i]=Math.min(limit,Math.max(-limit,value));
      },"number");
    }
    return;
  }
  if (style.mode==="tint")
    field("Tint color",style.color,c=>write("tint",style.amount,c),"color");
  field("Color amount %",style.amount,amount=>{
    write(style.mode,Math.min(100,Math.max(style.mode==="brightness"?-100:0,amount)),style.color);
  },"number");
}
function filters(box, p) {
  const list = p.effect ? [p.effect].flat() : [];
  const index = Math.min(filterIndex.get(p) ?? 0, list.length - 1);
  const fx = list[index];
  function commit(stack, focus) {
    if (stack.length) p.effect = stack;
    else delete p.effect;
    filterIndex.set(p, Math.max(0, focus));
  }
  function command(label, fn) {
    return button(box, label, (event) => {
      checkpoint(label);
      fn(event);
      refresh();
    });
  }
  for (const [i, item] of list.entries()) {
    button(
      box,
      i + 1 + " · " + filterNames[item.type],
      () => {
        filterIndex.set(p, i);
        inspect();
      },
      i === index,
    );
    const toggle = command(
      item.disabled ? "Enable effect " + (i + 1) : "Disable effect " + (i + 1),
      (event) => {
        if (event.ctrlKey) {
          const disabled = !item.disabled;
          for (const entry of list) entry.disabled = disabled;
        } else if (event.altKey) {
          const enable = !!item.disabled;
          for (const entry of list)
            entry.disabled = entry === item ? !enable : enable;
        } else item.disabled = !item.disabled;
      },
    );
    // macOS routes Control-click to contextmenu.
    toggle.oncontextmenu = (event) => {
      if (event.ctrlKey) {
        event.preventDefault();
        toggle.onclick(event);
      }
    };
  }
  options("Effect", fx?.type ?? "", { "": "None", ...filterNames }, (type) => {
    const at = Math.max(0, index);
    if (!type) list.splice(at, 1);
    else list[at] = newFilter(type);
    commit(list, at);
  });
  if (fx) {
    options(
      "Add effect",
      "",
      { "": "Choose filter…", ...filterNames },
      (type) => commit([...list, newFilter(type)], list.length),
    );
    for (const [title, step] of [
      ["Effect earlier", -1],
      ["Effect later", 1],
    ]) {
      const dest = index + step;
      command(title, () => {
        list.splice(index, 1);
        list.splice(dest, 0, fx);
        commit(list, dest);
      }).disabled = !list[dest];
    }
    for (const [label, disabled] of [
      ["Enable all effects", false],
      ["Disable all effects", true],
    ])
      command(label, () => {
        for (const item of list) item.disabled = disabled;
      });
    for (const [title, source] of [
      ["Copy effect", [fx]],
      ["Copy all effects", list],
    ]) {
      button(box, title, () => {
        filterClipboard = clone(source);
        inspect();
      });
    }
  }
  command("Paste effects", () =>
    commit([...list, ...clone(filterClipboard)], list.length),
  ).disabled = !filterClipboard.length;
  presetLibrary(
    box,
    "Filter",
    list.length ? list : null,
    validFilters,
    (stack) => commit(stack, 0),
  );
  if (fx) {
    const param = (k, label, min, max, initial) =>
      field(
        label,
        fx[k] ?? initial,
        (value) => (fx[k] = Math.max(min, Math.min(max, value))),
        "number",
      );
    if (fx.type === "color") {
      param("brightness", "Brightness %", 0, 400);
      param("contrast", "Contrast %", 0, 400);
      param("saturation", "Saturation %", 0, 400);
      param("hue", "Hue", -360, 360);
    } else {
      const linked = fx.radiusY === undefined;
      param("radius", linked ? "Softness" : "Softness X", 0, 100);
      if (!linked) param("radiusY", "Softness Y", 0, 100);
      command(linked ? "Separate blur axes" : "Link blur axes", () => {
        if (linked) fx.radiusY = fx.radius;
        else delete fx.radiusY;
      });
      if (reliefTypes.has(fx.type)) {
        options(
          "Effect region",
          fx.region,
          { inner: "Inner", outer: "Outer", full: "Full" },
          (value) => (fx.region = value),
        );
        options(
          "Effect quality",
          fx.quality,
          { 1: "Low", 2: "Medium", 3: "High" },
          (value) => (fx.quality = value),
        );
        param("angle", "Effect angle °", -360, 360);
        param("distance", "Effect distance", -255, 255);
        param("strength", "Effect strength %", 0, 1000);
        command(
          fx.knockout ? "Restore effect source" : "Knockout effect",
          () => {
            fx.knockout = !fx.knockout;
          },
        );
        if (fx.type === "bevel") {
          for (const [i, title] of ["shadow", "highlight"].entries()) {
            const stop = fx.gradientStops[i];
            field(
              "Effect " + title,
              stop.color,
              (v) => (stop.color = v),
              "color",
            );
            field(
              "Effect " + title + " %",
              stop.alpha * 100,
              (v) => (stop.alpha = curveLimit(v / 100)),
              "number",
            );
          }
        } else gradientControls(box, null, fx);
      } else if (fx.type !== "blur") {
        field("Effect color", fx.color, (c) => (fx.color = c), "color");
        param("opacity", "Effect opacity %", 0, 100, 100);
        param("strength", "Effect strength %", 0, 1000, 100);
        options("Effect region", fx.region ?? "outer", {outer:"Outer", inner:"Inner"}, value => fx.region = value);
        command(fx.knockout ? "Restore effect source" : "Knockout effect", () => fx.knockout = !fx.knockout);
        if (fx.type === "shadow")
          command(fx.hideObject ? "Show shadow source" : "Hide shadow source", () => fx.hideObject = !fx.hideObject);
      }
      if (fx.type === "shadow") {
        param("x", "Offset X", -1000, 1000);
        param("y", "Offset Y", -1000, 1000);
      }
    }
  }
}
function initialBitmapFill(source) {
  const { w, h } = scene.symbols[source];
  return { source, w, h, x: 0, y: 0, rotation: 0, skew: 0, locked: false };
}
// Store clockwise pixel boundaries. The shared edges of adjacent pixels
// disappear, and the remaining inner loops wind opposite to the outer loop.
function traceContours(edges, w, h, fit, corners) {
  const result = [],
    stride = w + 1,
    steps = [1, stride, -1, -stride];
  while (edges.size) {
    const first = edges.values().next().value;
    let vertex = Math.floor(first / 4),
      dir = first % 4;
    const ring = [];
    do {
      edges.delete(4 * vertex + dir);
      vertex += steps[dir];
      const next = [(dir + 1) % 4, dir, (dir + 3) % 4].find((i) =>
        edges.has(4 * vertex + i),
      );
      if (next !== dir)
        ring.push([vertex % stride, Math.floor(vertex / stride)]);
      dir = next;
    } while (dir !== undefined);
    // The start edge may have fallen in the middle of a straight run.
    const [a, b] = ring.at(-1),
      [c, d] = ring[0],
      [e, f] = ring.at(-2);
    if ((a - e) * (d - b) === (b - f) * (c - a)) ring.pop();
    const poly = [];
    for (const [i, pt] of ring.entries()) {
      const prev = ring.at(i - 1),
        next = ring[(i + 1) % ring.length];
      const len = Math.min(
        Math.hypot(prev[0] - pt[0], prev[1] - pt[1]),
        Math.hypot(next[0] - pt[0], next[1] - pt[1]),
      );
      if (!fit || len > corners) poly.push(pt);
      else
        for (const neighbor of [prev, next]) {
          const distance = Math.hypot(neighbor[0] - pt[0], neighbor[1] - pt[1]);
          const t = Math.min(0.4, fit / distance);
          poly.push(pt.map((v, j) => v + t * (neighbor[j] - v)));
        }
    }
    result.push(poly.map(([x, y]) => [x / w, y / h]));
  }
  return result;
}
function traceRegions(
  { width: w, height: h, data },
  seeds,
  threshold,
  minimum,
  fit,
  corners,
) {
  const n = w * h,
    queue = new Uint32Array(n),
    labels = new Int32Array(n),
    regions = [];
  const complex =
    "Too many contours. Increase Color Threshold or Minimum Area.";
  function flood(seed) {
    if (labels[seed] || !data[4 * seed + 3]) return;
    let tail = 1,
      adjacent = -1;
    queue[0] = seed;
    const id = regions.length + 1,
      color = [0, 0, 0, 0];
    labels[seed] = id;
    function visit(j) {
      if (labels[j]) {
        if (labels[j] !== id && labels[j] > 0) adjacent = labels[j];
        return;
      }
      if (!data[4 * j + 3]) return;
      for (let k = 0; k < 4; k++)
        if (Math.abs(data[4 * j + k] - data[4 * seed + k]) > threshold) return;
      labels[j] = id;
      queue[tail++] = j;
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      for (let k = 0; k < 4; k++) color[k] += data[4 * i + k];
      if (i % w > 0) visit(i - 1);
      if (i % w < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < n) visit(i + w);
    }
    if (tail < minimum) {
      for (let j = 0; j < tail; j++) labels[queue[j]] = adjacent;
      return;
    }
    if (regions.length >= 256) throw new Error(complex);
    const hex = color.map((v) =>
      Math.round(v / tail)
        .toString(16)
        .padStart(2, "0"),
    );
    regions.push({
      fill: "#" + hex.slice(0, 3).join(""),
      alpha: hex[3],
      edges: new Set(),
    });
  }
  if (seeds) seeds.forEach(flood);
  else for (let i = 0; i < n; i++) flood(i);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const id = labels[i];
    if (id <= 0) continue;
    const { edges } = regions[id - 1],
      x = i % w,
      v = i + Math.floor(i / w);
    if (labels[i - w] !== id) edges.add(4 * v);
    if (x === w - 1 || labels[i + 1] !== id) edges.add(4 * (v + 1) + 1);
    if (labels[i + w] !== id) edges.add(4 * (v + w + 2) + 2);
    if (x === 0 || labels[i - 1] !== id) edges.add(4 * (v + w + 1) + 3);
    if (edges.size > 65536) throw new Error(complex);
  }
  return regions.map(({ edges, fill, alpha }) => {
    const polygons = traceContours(edges, w, h, fit, corners);
    for (const poly of polygons) total += poly.length;
    if (total > 32768) throw new Error(complex);
    return { fill, traceAlpha: alpha, polygons };
  });
}
function traceBitmap(p, d, wand) {
  const dialog = $("traceOptions"),
    canvas = $("traceImage"),
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  const image = images.get(
    wand ? scene.symbols[d.bitmapFill.source].bitmap : d.bitmap,
  );
  const w = wand ? Math.ceil(d.w) : image.width,
    h = wand ? Math.ceil(d.h) : image.height;
  if (w * h > 4194304)
    return note(
      "Trace images up to 4 megapixels. Resize the source bitmap first.",
    );
  canvas.width = w;
  canvas.height = h;
  if (wand) {
    const f = d.bitmapFill,
      pattern = ctx.createPattern(image, "repeat");
    const m = f.locked
      ? placementMatrix(pose(p, frame), p).inverse()
      : new DOMMatrix();
    pattern.setTransform(
      m
        .translateSelf(f.x, f.y)
        .rotateSelf(f.rotation)
        .skewXSelf(f.skew)
        .scaleSelf(f.w / image.width, f.h / image.height),
    );
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
  } else ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h),
    seeds = wand ? [] : null;
  $("traceTitle").textContent = wand ? "Magic Wand" : "Trace Bitmap";
  $("traceSubmit").textContent = wand ? "Select colors" : "Trace";
  $("traceThreshold").max = wand ? 200 : 500;
  $("traceThreshold").value = Math.min(Number($("traceThreshold").max), Number($("traceThreshold").value));
  $("traceHelp").textContent = wand
    ? "Click colors to add adjacent pixels to the selection."
    : "Each connected color becomes an editable vector shape.";
  $("traceMinimum").parentElement.hidden = wand;
  $("traceReset").hidden = !wand;
  canvas.classList.toggle("picking", wand);
  function reset() {
    seeds.length = 0;
    ctx.putImageData(pixels, 0, 0);
  }
  $("traceReset").onclick = reset;
  canvas.onclick = wand
    ? (e) => {
        const r = canvas.getBoundingClientRect(),
          x = Math.floor(((e.clientX - r.left) * w) / r.width),
          y = Math.floor(((e.clientY - r.top) * h) / r.height);
        seeds.push(x + y * w);
        ctx.fillStyle = "white";
        ctx.fillRect(x - 2, y - 2, 5, 5);
        ctx.fillStyle = "black";
        ctx.fillRect(x - 1, y - 1, 3, 3);
      }
    : null;
  $("traceForm").onreset = () => dialog.close();
  $("traceForm").onsubmit = (e) => {
    e.preventDefault();
    let regions;
    try {
      regions = traceRegions(
        pixels,
        seeds,
        Number($("traceThreshold").value),
        wand ? 1 : Number($("traceMinimum").value),
        Number($("traceFit").value),
        Number($("traceCorners").value),
      );
    } catch (error) {
      $("traceHelp").textContent = error.message;
      return;
    }
    if (!regions.length) {
      $("traceHelp").textContent =
        "No visible regions. Select a color or adjust the settings.";
      return;
    }
    checkpoint("Trace bitmap");
    const parts = [];
    function piece(fields) {
      const id = "trace" + crypto.randomUUID().slice(0, 8);
      const def = (scene.symbols[id] = {
        kind: "paint",
        frames: 1,
        w: d.w,
        h: d.h,
        traced: true,
        ...fields,
      });
      updateArt(def);
      parts.push({ ...clone(p), symbol: id, name: parts.length ? id : p.name });
    }
    if (wand) {
      const polygons = regions.flatMap((r) => r.polygons);
      const remaining = [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        ...polygons.map((poly) => poly.slice().reverse()),
      ];
      for (const loops of [remaining, polygons])
        piece({
          polygons: loops,
          fill: d.fill,
          bitmapFill: clone(d.bitmapFill),
        });
    } else regions.forEach(piece);
    items.splice(selected, 1, ...parts);
    if (wand) selected++;
    dialog.close();
    refresh();
  };
  dialog.onclose = () => {
    canvas.onclick = $("traceReset").onclick = null;
    $("traceForm").onsubmit = $("traceForm").onreset = null;
    dialog.onclose = null;
    canvas.width = canvas.height = 1;
  };
  dialog.showModal();
}
let traceLoop = 0;
function traceControls(box, p, d) {
  if (editingStroke === p) {
    traceLoop = Math.min(traceLoop, d.polygons.length - 1);
    options(
      "Trace contour",
      String(traceLoop),
      Object.fromEntries(d.polygons.map((_, i) => [i, "Contour " + (i + 1)])),
      (i) => (traceLoop = Number(i)),
    );
    if (d.combined) {
      let end = 0;
      const face = d.combined.find(f => (end += f.count) > traceLoop);
      field("Contour fill", face.fill.slice(0, 7), color => {
        face.fill = color + face.fill.slice(7);
        updateArt(d);
      }, "color");
    }
  }
  button(box, editingStroke === p ? "Finish outline" : "Edit outline", () => {
    choose("select");
    traceLoop = 0;
    editingStroke = editingStroke === p ? null : p;
    refresh();
  }).className = "wide";
}
// Measure complete graphemes so combining marks stay with their letters.
const characterSegments = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});
function characterFont(d) {
  return (
    (d.weight ?? "600") + " " + (d.size ?? 18) + "px " + (d.font ?? "system-ui")
  );
}
function characterContext(d, canvas) {
  const ctx = canvas.getContext("2d");
  ctx.font = characterFont(d);
  ctx.fontKerning = d.kerning === false ? "none" : "auto";
  ctx.letterSpacing = (d.spacing ?? 0) + "px";
  return ctx;
}
function characterBoxes(d) {
  const boxes = [];
  if (d.canvasText) {
    const ctx = characterContext(d, new OffscreenCanvas(1, 1));
    const lines = d.text.split("\n");
    for (const [row, line] of lines.entries()) {
      const width = ctx.measureText(line).width;
      const scale = Math.min(1, d.w / width);
      const extra = d.w - width * scale;
      const left =
        d.align === "center" ? extra / 2 : d.align === "right" ? extra : 0;
      for (const { segment, index } of characterSegments.segment(line)) {
        if (!segment.trim()) continue;
        const w = ctx.measureText(segment).width;
        // Measuring the prefix through this glyph includes the preceding kerning pair.
        const end = ctx.measureText(
          line.slice(0, index + segment.length),
        ).width;
        boxes.push({
          text: segment,
          x: left + (end - w) * scale,
          y: (row * d.h) / lines.length,
          w: w * scale,
          h: d.h / lines.length,
        });
      }
    }
    return boxes;
  }
  // Match the player's output field, including wrapping and bidi ordering,
  // in unzoomed stage coordinates. One range per grapheme preserves advances.
  const el = document.createElement("output");
  Object.assign(el.style, {
    position: "fixed",
    visibility: "hidden",
    display: "flex",
    alignItems: "center",
    margin: "0",
    padding: "0",
    border: "0",
    width: d.w + "px",
    height: d.h + "px",
    font: characterFont(d),
    letterSpacing: (d.spacing ?? 0) + "px",
    fontKerning: d.kerning === false ? "none" : "auto",
    whiteSpace: d.extending || d.mode === "nowrap" ? "pre" : "pre-wrap",
    overflowWrap: "anywhere",
    justifyContent: d.align ?? "start",
    textAlign: d.align ?? "start",
  });
  el.dir = d.direction ?? "auto";
  el.value = d.text;
  document.body.append(el);
  const base = el.getBoundingClientRect(),
    r = document.createRange();
  for (const { segment, index } of characterSegments.segment(d.text)) {
    if (!segment.trim()) continue;
    r.setStart(el.firstChild, index);
    r.setEnd(el.firstChild, index + segment.length);
    const b = r.getBoundingClientRect();
    boxes.push({
      text: segment,
      x: b.left - base.left,
      y: b.top - base.top,
      w: b.width,
      h: b.height,
    });
  }
  el.remove();
  return boxes;
}
function offsetCharacter(p, x, y) {
  // Moving registration opposite the local offset preserves the transform
  // around the old pivot, including animated scale and rotation.
  const layer = clone(p);
  layer.pivotX = (p.pivotX ?? 0) - x;
  layer.pivotY = (p.pivotY ?? 0) - y;
  const delta = { x, y };
  for (const k of ["x", "y"]) {
    layer[k] = (p[k] ?? 0) + delta[k];
    for (const key of Object.values(layer.keys ?? {}))
      if (key[k] != null) key[k] += delta[k];
    if (layer.track?.[0] === k) {
      layer.track[3] += delta[k];
      layer.track[4] += delta[k];
    }
  }
  return layer;
}
// Remove the pixel stair steps from the supersampled contours while keeping
// each counter as a separate loop with the winding returned by Trace Bitmap.
function simplifyGlyph(poly, width, height) {
  const points = poly.map(([x, y]) => [x * width, y * height]);
  const keep = new Set([0]);
  const ranges = [[0, points.length]];
  while (ranges.length) {
    const [a, b] = ranges.pop();
    const [x, y] = points[a],
      [u, v] = points[b % points.length];
    const dx = u - x,
      dy = v - y;
    // Keep three noncollinear points even on a subpixel dot.
    let error = keep.size < 3 ? 0 : 1,
      split = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const t = Math.max(
        0,
        Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)),
      );
      const distance = (px - x - dx * t) ** 2 + (py - y - dy * t) ** 2;
      if (distance > error) {
        error = distance;
        split = i;
      }
    }
    if (split < 0) continue;
    keep.add(split);
    ranges.push([a, split], [split, b]);
  }
  return poly.filter((_, i) => keep.has(i));
}
function characterOutline(d) {
  const scale = Math.min(6, 1024 / Math.max(d.w, d.h));
  const w = Math.max(1, Math.ceil(d.w * scale)),
    h = Math.max(1, Math.ceil(d.h * scale));
  const ctx = characterContext(d, new OffscreenCanvas(w, h));
  ctx.scale(w / d.w, h / d.h);
  ctx.textBaseline = "middle";
  ctx.textAlign = d.align ?? "start";
  const x =
    ctx.textAlign === "center"
      ? d.w / 2
      : ["right", "end"].includes(ctx.textAlign)
        ? d.w
        : 0;
  ctx.fillText(d.text, x, d.h / 2, d.w);
  const pixels = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < pixels.data.length; i += 4)
    pixels.data[i] = pixels.data[i] >= 128 ? 255 : 0;
  const polygons = traceRegions(pixels, null, 0, 1, 0, 1).flatMap((region) =>
    region.polygons.map((poly) => simplifyGlyph(poly, w, h)),
  );
  if (!polygons.length) throw new Error("No visible glyph to outline.");
  const result = {
    kind: "paint",
    frames: 1,
    w: d.w,
    h: d.h,
    traced: true,
    polygons,
    fill: d.ink ?? "#ffffff",
  };
  updateArt(result);
  return result;
}
function breakText(p, d, group) {
  const boxes = characterBoxes(d);
  if (!boxes.length) return note("Choose text containing a visible character.");
  if (boxes.length > 256)
    return note("Break apart up to 256 characters at a time.");
  if (boxes.length === 1 || group) {
    const layers = group ? items.filter((q) => q.textRun === p.textRun) : [p];
    let shapes;
    try {
      shapes = layers.map((q) => characterOutline(symbol(q)));
    } catch (error) {
      return note(error.message);
    }
    checkpoint("Convert text to shapes");
    layers.forEach((q, i) => {
      q.symbol = "glyph" + crypto.randomUUID().slice(0, 8);
      scene.symbols[q.symbol] = shapes[i];
      delete q.textRun;
    });
  } else {
    checkpoint("Split text into characters");
    const run = crypto.randomUUID();
    const letters = boxes.map(({ text, x, y, w, h }, i) => {
      const id = "letter" + crypto.randomUUID().slice(0, 8);
      const def = {
        ...clone(d),
        text,
        w,
        h,
        align: "start",
        extending: false,
        mode: "nowrap",
      };
      delete def.fill;
      scene.symbols[id] = def;
      return {
        ...offsetCharacter(p, x, y),
        name: i ? id : p.name,
        symbol: id,
        textRun: run,
      };
    });
    items.splice(selected, 1, ...letters);
  }
  refresh();
}
function textBreakControls(box, p, d) {
  if (d.field !== "output" || d.bitmapText) return;
  button(box, "Break apart", () => breakText(p, d, false)).className = "wide";
  if (p.textRun)
    button(box, "Outline remaining characters", () =>
      breakText(p, d, true),
    ).className = "wide";
}
function bitmapTools(box, p, d) {
  if (d.traced) traceControls(box, p, d);
  if (d.bitmap) button(box, "Trace Bitmap", () => traceBitmap(p, d, false)).className = "wide";
  if (d.bitmapFill && d.kind === "rect")
    button(box, "Magic Wand", () => traceBitmap(p, d, true)).className = "wide";

  if (d.bitmap) {
    button(box, "Break apart", () => {
      checkpoint("Break apart bitmap");
      // Keep the library bitmap and its other placements intact.
      const id = "shape" + crypto.randomUUID().slice(0, 8);
      const shape = {
        kind: "rect",
        w: d.w,
        h: d.h,
        fill: "#ffffff",
        frames: 1,
        bitmapFill: initialBitmapFill(p.symbol),
      };
      updateArt(shape);
      scene.symbols[id] = shape;
      p.symbol = id;
      refresh();
    }).className = "wide";
    return;
  }
  if (d.linkage || !["rect", "ellipse", "circle", "paint"].includes(d.kind)) return;
  const choices = { "": "None" };
  for (const [id, source] of Object.entries(scene.symbols))
    if (source.bitmap) choices[id] = source.title ?? id;
  if (Object.keys(choices).length === 1) return;
  const fill = d.bitmapFill;
  options("Bitmap fill", fill?.source ?? "", choices, (id) => {
    if (id) {
      d.bitmapFill = initialBitmapFill(id);
      delete d.gradientStops;
      delete d.gradientFocal;
      delete d.gradient;
    } else delete d.bitmapFill;
  });
  if (!fill) return;
  for (const [key, label, min, max] of [
    ["x", "Tile X", -1e6, 1e6],
    ["y", "Tile Y", -1e6, 1e6],
    ["w", "Tile width", 0.01, 1e6],
    ["h", "Tile height", 0.01, 1e6],
    ["rotation", "Tile rotation", -360, 360],
    ["skew", "Tile skew", -89, 89],
  ])
    field(
      label,
      fill[key],
      (v) => (fill[key] = Math.max(min, Math.min(max, v))),
      "number",
    );
  button(
    box,
    fill.locked ? "Unlock fill" : "Lock fill",
    () => {
      checkpoint("Toggle bitmap fill lock");
      fill.locked = !fill.locked;
      refresh();
    },
    fill.locked,
  );
  button(box, "Reset bitmap fill", () => {
    checkpoint("Reset bitmap fill");
    d.bitmapFill = initialBitmapFill(fill.source);
    refresh();
  });
}
// Scenes occupy consecutive spans of the document timeline. Symbols are
// shared Library definitions. Move their exposures, never the definitions.
function sceneOrderControls(box, list, current) {
  const i = list.indexOf(current);
  for (const [name, step, disabled] of [
    ["Duplicate scene", 0, false],
    ["Move scene earlier", -1, i === 0],
    ["Move scene later", 1, i === list.length - 1],
  ]) {
    const action = button(box, name, () => orderScenes(list, i, step, name));
    action.disabled = disabled;
    action.className = "wide";
  }
}
function orderScenes(list, index, step, command) {
  const active = list[index];
  const order = [...list];
  if (step) {
    order.splice(index, 1);
    order.splice(index + step, 0, active);
  } else {
    if (root.frames + active.numFrames > 2000)
      return note("Duplicating this scene would exceed 2,000 frames.");
    const base = active.name + " copy";
    let name = base,
      n = 2;
    while (list.some((s) => s.name === name)) name = base + " " + n++;
    order.splice(index + 1, 0, { ...active, name, duplicate: true });
  }
  const names = new Set(Object.keys(root.labels));
  for (const p of items)
    for (const marker of Object.values(p.frameMarkers ?? {}))
      if (marker.type === "anchor") names.add(marker.text);
  function copyName(name) {
    let id = 1;
    while (names.has(name + "_copy" + id)) id++;
    const copy = name + "_copy" + id;
    names.add(copy);
    return copy;
  }
  const starts = {},
    originals = [],
    copies = [];
  let length = 0;
  const parts = order.map((s) => {
    const first = length + 1;
    starts[first] = s.name;
    for (let n = 0; n < s.numFrames; n++)
      (s.duplicate ? copies : originals)[s.start + n] = ++length;
    return { ...s, first };
  });
  function events(source, markers = false) {
    const result = {};
    for (const at of Object.keys(originals)) {
      if (!Object.hasOwn(source, at)) continue;
      const value = source[at];
      result[originals[at]] = value;
      if (copies[at]) {
        const copy = clone(value);
        if (markers && copy.type === "anchor") copy.text = copyName(copy.text);
        result[copies[at]] = copy;
      }
    }
    return result;
  }
  const labels = [];
  for (const [name, at] of Object.entries(root.labels)) {
    labels.push([name, originals[at]]);
    if (copies[at]) labels.push([copyName(name), copies[at]]);
  }
  // Keep complete tweens editable. Spans cut by a scene boundary use the
  // same sampling as the frame clipboard. Guide and sparse channels can
  // depend on keys outside the selected scene, so sample those in full.
  function exposures(p) {
    const keys = {};
    const sample =
      p.motionPath ||
      p.orientPath ||
      p.rovingSpans ||
      Object.values(p.keys ?? {}).some((key) => key.channels);
    for (const { start, first, numFrames } of parts) {
      if (sample) {
        for (let n = 0; n < numFrames; n++) {
          const key = clone(pose(p, start + n));
          delete key.channels;
          delete key.rove;
          delete key.split;
          key.tween = false;
          keys[first + n] = key;
        }
      } else {
        const span = captureFrames(p, start, start + numFrames - 1);
        for (const [i, value] of Object.entries(span))
          keys[first + Number(i)] = value;
      }
    }
    p.keys = keys;
    for (const key of [
      "track",
      "show",
      "motionGuide",
      "motionPath",
      "rovingSpans",
      "orientPath",
      "reversePath",
      "rovingPath",
    ])
      delete p[key];
  }
  stop();
  checkpoint(command);
  for (const p of items) {
    if (p.drawings) {
      const drawings = events(p.drawings);
      for (const { start, first } of parts)
        drawings[first] = graphicFrame({ ...p, sync: "single" }, start, symbol(p).frames);
      p.drawings = drawings;
    }
    if (p.frameMarkers) p.frameMarkers = events(p.frameMarkers, true);
    if (p.sync && p.sync !== "single") {
      const offsets = events(p.syncOffsets ?? {});
      for (const { start, first } of parts)
        offsets[first] = graphicElapsed(p, start);
      p.syncOffsets = offsets;
    }
    if (p.keys || p.track || p.show) exposures(p);
  }
  actions = doc.actions = events(actions);
  if (root.scripts) root.scripts = events(root.scripts);
  if (root.cues) root.cues = events(root.cues);
  root.labels = Object.fromEntries(labels);
  root.sceneStarts = starts;
  root.frames = length;
  frame = copies[frame] ?? originals[frame];
  setPlaybackRange(null);
  refresh();
  $("centerFrame").click();
  note(
    command +
      " · " +
      parts.findLast((s) => s.first <= frame).name +
      ". Script text is unchanged.",
  );
}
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
// Store trims on the placement, never on shared image data or audio.
// Keep the first-frame offset if it is still inside the new source range.
function fitVideo(p, def, replacing = false) {
  // Keep the authored range while a shorter source is in use. A manual
  // timing edit supersedes it, even if the next source is long enough.
  if (replacing && p.videoHold) {
    p.start = p.videoHold.start;
    p.videoTrim = p.videoHold.trim;
  }
  delete p.videoHold;
  if (replacing && (p.start > def.frames || p.videoTrim?.[1] > def.frames))
    p.videoHold = { start: p.start, trim: p.videoTrim };
  if (!def.video) delete p.videoTrim;
  if (p.videoTrim) {
    p.videoTrim = p.videoTrim.map((n) => Math.min(n, def.frames));
  }
  const [begin, end] = (p.sync && p.videoTrim) || [1, def.frames];
  p.start = Math.min(end, Math.max(begin, p.start ?? 1));
}
function trimVideo(box, p, def) {
  const [begin, end] = p.videoTrim ?? [1, def.frames];
  function point(title, value, min, max, change) {
    const input = field(title, value, (n) => {
      change(Math.min(max, Math.max(min, Math.round(n))));
      fitVideo(p, def);
    }, "number");
    input.min = min;
    input.max = max;
  }
  point("Video in", begin, 1, end, (n) => {
    if (p.start === begin) p.start = n;
    p.videoTrim = [n, end];
  });
  point("Video out", end, begin, def.frames, (n) => {
    p.videoTrim = [begin, n];
  });
  const hint = document.createElement("small");
  hint.className = "wide";
  hint.textContent = "Source range " + begin + "–" + end + " of " +
    def.frames + " frames · Separate audio stays on its timeline.";
  if (p.videoHold)
    hint.textContent += " A longer replacement restores the original range unless you edit it.";
  box.append(hint);
  button(box, "Reset video trim", () => {
    checkpoint("Reset video trim");
    delete p.videoHold;
    delete p.videoTrim;
    p.start = 1;
    refresh();
  }).className = "wide";
}
// Cue times use source frames, independent of where this instance is placed.
function videoMarkers(p, def) {
  const dialog = $("videoMarkers");
  const list = $("markerRows");
  const status = $("markerStatus");
  const duration = def.frames;
  const embedded = $("embeddedMarkers");
  embedded.replaceChildren();
  for (const cue of def.embeddedCues ?? []) {
    const entry = document.createElement("li");
    entry.textContent = cue.frame + " · " + cue.name + " · " + cue.type + " · " + JSON.stringify(cue.parameters);
    embedded.append(entry);
  }
  embedded.hidden = !embedded.childElementCount;
  const add = (point, existing = false) => {
    const row = document.createElement("div");
    const input = (title, value, type = "text") => {
      const field = document.createElement("input");
      field.type = type;
      field.setAttribute("aria-label", title);
      field.value = value;
      row.append(field);
      return field;
    };
    const at = input("Source frame", point.frame, "number");
    at.min = 1;
    at.max = duration;
    // A shorter relink can leave a marker beyond the available footage.
    // Preserve its original source time without allowing new invalid times.
    if (existing && point.frame > duration) {
      at.title = "Outside the current source. Edit the frame or relink longer footage.";
      at.oninput = () => {
        at.max = at.valueAsNumber === point.frame ? point.frame : duration;
      };
      at.oninput();
    }
    input("Marker name", point.name);
    input("Parameters", JSON.stringify(point.parameters));
    button(row, "Remove", () => row.remove());
    list.append(row);
  };
  function collect() {
    const points = Array.from(list.children, (row) => {
      const [at, label, data] = row.children;
      const frame = at.valueAsNumber;
      const name = label.value.trim();
      const parameters = JSON.parse(data.value);
      if (!name || !at.value || !at.checkValidity() ||
          !parameters || typeof parameters !== "object" || Array.isArray(parameters))
        throw Error();
      return { frame, name, parameters };
    });
    return points.sort((a, b) => a.frame - b.frame);
  }
  const run = (action) => {
    try {
      action(collect());
    } catch {
      status.textContent = "Check each source frame, name and JSON object.";
    }
  };
  list.replaceChildren();
  for (const point of p.videoCues ?? []) add(point, true);
  status.textContent = duration + " source frames at " + scene.fps + " fps";
  if (p.sync && p.videoTrim)
    status.textContent += " · Playing frames " + p.videoTrim.join("–");
  if (p.videoCues?.some((point) => point.frame > duration))
    status.textContent += " · Markers past the source end are inactive.";
  $("addMarker").onclick = () => {
    add({
      frame: graphicFrame(p, frame, duration),
      name: "Cue " + (list.childElementCount + 1),
      parameters: {},
    });
    list.lastChild.children[1].select();
  };
  $("saveMarkers").onclick = () => run((points) => {
    checkpoint("Edit video markers");
    p.videoCues = points;
    dialog.close();
    refresh();
  });
  $("exportMarkers").onclick = () => run((points) => {
    const xml = document.implementation.createDocument(null, "VideoCues");
    for (const { frame, name, parameters } of points) {
      const el = xml.createElement("CuePoint");
      el.setAttribute("frame", frame);
      el.setAttribute("name", name);
      el.textContent = JSON.stringify(parameters);
      xml.documentElement.append(el);
    }
    download(new XMLSerializer().serializeToString(xml), "-cues.xml");
  });
  $("loadMarkers").onchange = async (event) => {
    const input = event.target;
    const xml = new DOMParser().parseFromString(await input.files[0].text(), "application/xml");
    input.value = "";
    const old = [...list.children];
    try {
      if (xml.documentElement.tagName !== "VideoCues") throw Error();
      list.replaceChildren();
      for (const el of xml.documentElement.children) {
        add({
          frame: el.getAttribute("frame"),
          name: el.getAttribute("name"),
          parameters: JSON.parse(el.textContent),
        });
      }
      status.textContent = "Loaded " + collect().length + " cue points.";
    } catch {
      list.replaceChildren(...old);
      status.textContent = "Invalid Studio cue point XML.";
    }
  };
  dialog.showModal();
}

function strokeOptions(box, p, d) {
  if (!d.profile) {
    options(
      "Stroke cap",
      d.lineCap ?? "round",
      { round: "Round", butt: "None", square: "Square" },
      (v) => (d.lineCap = v),
    );
    options(
      "Stroke join",
      d.lineJoin ?? "round",
      { round: "Round", bevel: "Bevel", miter: "Miter" },
      (v) => (d.lineJoin = v),
    );
    if (d.lineJoin === "miter")
      field(
        "Miter limit",
        d.miterLimit ?? 3,
        (v) => (d.miterLimit = Math.max(1, Math.min(255, v))),
        "number",
      );
    options(
      "Stroke scaling",
      d.lineScaleMode ?? "normal",
      {
        normal: "Normal",
        none: "None",
        horizontal: "Horizontal",
        vertical: "Vertical",
      },
      (v) => (d.lineScaleMode = v),
    );
  }
  button(box, "Convert stroke to fill", () => convertStroke(p, d)).className =
    "wide";
}
// Probe just the stroke, preserving its caps, joins, dashes and erased areas.
// Trace at up to six samples per stage unit, then trim to the painted bounds.
function strokeFill(p, d) {
  const v = pose(p, frame),
    sx = Math.abs(v.scaleX),
    sy = Math.abs(v.scaleY);
  if (!sx || !sy)
    throw Error("Restore both scale axes before converting a stroke.");
  const factor =
    d.lineScaleMode === "horizontal"
      ? sx
      : d.lineScaleMode === "vertical"
        ? sy
        : 1;
  const fixed = d.lineScaleMode && d.lineScaleMode !== "normal";
  const width = d.points ? d.stroke : d.outline;
  const join = d.lineJoin === "miter" ? (d.miterLimit ?? 3) : 2;
  const pad = 2 + width * join * (fixed ? factor / Math.min(sx, sy) : 1);
  const left = (d.left ?? 0) - pad,
    top = (d.top ?? 0) - pad;
  const rate = Math.min(6, 2048 / (Math.max(d.w, d.h) + pad * 2));
  const w = Math.ceil((d.w + pad * 2) * rate),
    h = Math.ceil((d.h + pad * 2) * rate);
  const ctx = new OffscreenCanvas(w, h).getContext("2d");
  ctx.scale(rate, rate);
  ctx.translate(-left, -top);
  probeArtwork(
    ctx,
    { ...d, gradient: "", fillOpacity: 1, lineOpacity: 1 },
    { ...p, ...v },
    "lines",
  );
  const pixels = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0;
    pixels.data[i + 3] = pixels.data[i + 3] >= 128 ? 255 : 0;
  }
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  const loops = traceRegions(pixels, null, 0, 1, 0, 1).flatMap((region) =>
    region.polygons.map((poly) =>
      simplifyGlyph(poly, w, h).map(([a, b]) => {
        const u = left + (a * w) / rate,
          v = top + (b * h) / rate;
        x = Math.min(x, u);
        y = Math.min(y, v);
        right = Math.max(right, u);
        bottom = Math.max(bottom, v);
        return [u, v];
      }),
    ),
  );
  if (!loops.length) throw Error("No visible stroke to convert.");
  const def = {
    kind: "paint",
    traced: true,
    frames: 1,
    w: right - x,
    h: bottom - y,
    fill: d.points ? d.fill : (d.lineColor ?? "#000000"),
    fillOpacity: d.points ? d.fillOpacity : d.lineOpacity,
  };
  def.polygons = loops.map((poly) =>
    poly.map(([u, v]) => [(u - x) / def.w, (v - y) / def.h]),
  );
  if (d.points && d.gradient) {
    def.gradient = d.gradient;
    def.gradientStops = clone(d.gradientStops);
    def.gradientFocal = d.gradientFocal;
    def.endColor = d.endColor;
    def.gradientAxis = gradientAxis(d).map(([a, b]) => [a - x, b - y]);
  }
  updateArt(def);
  return { def, x, y };
}
function convertStroke(p, d) {
  let result;
  try {
    result = strokeFill(p, d);
  } catch (error) {
    return note(error.message);
  }
  checkpoint("Convert stroke to fill");
  const { def, x, y } = result;
  const stroke = offsetCharacter(p, x, y);
  delete stroke.erasures;
  stroke.symbol = "outline" + crypto.randomUUID().slice(0, 8);
  scene.symbols[stroke.symbol] = def;
  if (d.points || d.openPath) items[selected] = stroke;
  else {
    // Keep the original interior independently editable and avoid mutating
    // the shared Library definition used by other instances.
    const fill = clone(d);
    delete fill.outline;
    p.symbol = "interior" + crypto.randomUUID().slice(0, 8);
    scene.symbols[p.symbol] = fill;
    stroke.name = stroke.symbol;
    items.splice(++selected, 0, stroke);
  }
  refresh();
}
function inspect() {
  const box = $("properties");
  box.replaceChildren();
  if (tool === "inkBottle" || tool === "bucket") return paintControls();
  if (tool === "eraser") return eraserControls();
  if (tool === "brush") return brushControls(box);
  if (tool === "pencil") {
    const settings = pencilSettings();
    const set = (key, value) => {
      settings[key] = value;
      doc.pencil = settings;
    };
    options(
      "Pencil mode",
      settings.mode,
      { ink: "Ink", smooth: "Smooth", straighten: "Straighten" },
      (mode) => set("mode", mode),
    );
    drawingSettings(settings, set);
    if (settings.mode !== "ink") {
      const strength = field(
        settings.mode === "smooth" ? "Smoothing" : "Straightening",
        settings.strength,
        (v) => set("strength", Math.max(0, Math.min(100, v))),
        "number",
      );
      Object.assign(strength, { min: 0, max: 100 });
    }
    field("Stroke color", $("paint").value, (v) => ($("paint").value = v), "color");
    field(
      "Stroke width",
      settings.width,
      (n) => set("width", Math.max(0.1, Math.min(200, n))),
      "number",
    );
    return;
  }
  if (tool === "polystar") {
    polyControls(polyTool);
    field("Fill", $("paint").value, (v) => ($("paint").value = v), "color");
    field(
      "Outline",
      polyTool.outline,
      (n) => (polyTool.outline = Math.max(0, n)),
      "number",
    );
    field(
      "Outline color",
      polyTool.lineColor,
      (c) => (polyTool.lineColor = c),
      "color",
    );
    return;
  }
  const p = current();
  $("convert").disabled = !p || !!p.locked;
  if (!p) {
    if (path.length === 1) {
      const list = sceneList(root);
      const currentScene = list.findLast((s) => s.start <= frame);
      options(
        "Go to scene",
        String(currentScene.start),
        Object.fromEntries(list.map((s) => [s.start, s.name])),
        (start) => (frame = Number(start)),
      );
      field(
        "Scene start",
        list.find((s) => s.start === frame)?.name ?? "",
        (value) => {
          const name = value.trim();
          if (name && list.some((s) => s.name === name && s.start !== frame))
            return note("Choose a unique scene name.");
          root.sceneStarts ??= {};
          if (name) root.sceneStarts[frame] = name;
          else delete root.sceneStarts[frame];
        },
      );
      sceneOrderControls(box, list, currentScene);
      numeric(scene, "width", "Width");
      numeric(scene, "height", "Height");
      button(box, "SVG · Current frame", exportSvg).id = "svgExport";
      button(box, "PNG sequence + sheet", () => rasterize()).id = "sheet";
      button(box, "Sprite sheet options", () =>
        $("atlasDialog").showModal(),
      ).id = "atlas";
      button(box, "CreateJS stage sprite", () =>
        rasterize(false, null, true),
      ).id = "createjsExport";
      button(box, "SWF bitmap frames", () => rasterize(true)).id = "swfExport";
      button(box, "XFL beta", () => saveLegacy(".xfl")).id = "xflExport";
      button(box, "FLA beta", () => saveLegacy(".fla")).id = "flaExport";
      button(box, "Export MP4", quickMovie).id = "mp4Export";
      button(box, "Video export options…", chooseMovie).id = "movieSettings";
      button(box, "Export WAV…", () => chooseMovie("wav")).id = "wavExport";
      button(box, "Export WebM", () =>
        renderMovie(1, scene.symbols[scene.root].frames, true),
      ).id = "videoExport";
      options(
        "Publish hidden layers",
        scene.includeHidden === false ? "exclude" : "include",
        { include: "Include", exclude: "Exclude" },
        (v) => (scene.includeHidden = v === "include"),
      );
      field(
        "FPS",
        scene.fps,
        (v) => (scene.fps = Math.min(120, Math.max(1, Math.round(v * 1000) / 1000))),
        "number",
      ).step = 0.001;
    } else
      field(
        "Symbol name",
        root.title ?? path.at(-1),
        (title) => (root.title = title),
      );
    if (!root.stateButton)
      field(
        "Frames",
        root.frames,
        (v) => {
          root.frames = Math.max(frame, Math.min(2000, Math.round(v)));
          for (const p of items) writeMarkers(p, root.frames + 1, Infinity);
          for (const start in root.sceneStarts)
            if (+start > root.frames) delete root.sceneStarts[start];
        },
        "number",
      );
    if (path.length === 1)
      field(
        "Background",
        root.art[0][5],
        (v) => {
          root.art[0] = ["rect", 0, 0, scene.width, scene.height, v];
        },
        "color",
      );
    return;
  }
  for (const [key, on, off] of [
    ["locked", "Unlock layer", "Lock layer"],
    ["hidden", "Show layer", "Hide layer"],
    ["guide", "Remove guide", "Make guide"],
  ]) {
    button(
      box,
      p[key] ? on : off,
      () => {
        checkpoint("Change layer visibility or lock");
        p[key] = !p[key];
        refresh();
      },
      p[key],
    );
  }
  options(
    "Layer height",
    String(p.rowHeight ?? 1),
    { 1: "Normal", 2: "Double", 3: "Triple" },
    (value) => (p.rowHeight = Number(value)),
  );
  if (p.locked) return;
  if (p.wire)
    field(
      "Layer outline color",
      p.wireColor ?? "#65baff",
      (c) => (p.wireColor = c),
      "color",
    );
  for (const [name, step] of [
    ["Lower layer", -1],
    ["Raise layer", 1],
  ]) {
    const index = selected + step;
    button(box, name, () => {
      checkpoint(name);
      items.splice(selected, 1);
      items.splice(index, 0, p);
      selected = index;
      refresh();
    }).disabled = !items[index];
  }
  const d = symbol(p),
    v = pose(p, frame);
  field(
    "Library name",
    d.title ?? p.symbol,
    (n) => (d.title = n.trim() || p.symbol),
  );
  bitmapTools(box, p, d);
  sliceSettings(box, p, d);
  if (p.erasures)
    button(box, "Restore erased areas", () => {
      checkpoint("Restore erased areas");
      delete p.erasures;
      refresh();
    });
  if (d.video) {
    if (d.frames > 1) {
      options("Video controls", p.player?.skin ?? "", {
        "": "Standard timeline",
        dark: "Player · dark",
        light: "Player · light",
        hidden: "Player · no controls",
      }, (skin) => {
        if (!skin) delete p.player;
        else {
          delete p.sync;
          p.player = { start: "once", ...p.player, skin };
        }
      });
      if (p.player) {
        options("Video start", p.player.start, {
          once: "Autoplay once", paused: "Wait for Play", loop: "Autoplay and loop",
        }, (value) => p.player.start = value);
        const hint = document.createElement("small");
        hint.className = "wide";
        hint.textContent = "Controls appear in Test Movie and published HTML. Separate timeline sound stays on its timeline.";
        box.append(hint);
      }
    }
    button(box, "Video cue points…", () => videoMarkers(p, d)).className = "wide";
    button(box, d.videoSource ? "Relink video…" : "Replace video…", () =>
      chooseVideo(p.symbol),
    ).className = "wide";
    if (scene.sounds) {
      options("Source soundtrack", d.soundtrack ?? "", {
        "": "None",
        ...Object.fromEntries(Object.entries(scene.sounds).map(([key, asset]) => [key, asset.name])),
      }, (key) => {
        if (key) d.soundtrack = key;
        else delete d.soundtrack;
      });
    }
    if (hasSoundtrack(d)) {
      const replace = button(box,
        d.videoSource ? "Relink video + soundtrack…" : "Replace video + soundtrack…",
        () => chooseVideo(p.symbol, true),
      );
      replace.className = "wide";
      replace.title = soundtrackHint(d);
    }
    if (d.videoSource && d.video.length)
      button(box, "Embed video", () => {
        checkpoint("Embed video");
        delete d.videoSource;
        refresh();
      }).className = "wide";
  }
  if (!d.button && !d.field && !d.bitmap && !d.bitmapFill && !d.video)
    field("AS3 class", d.linkage ?? "", (value) => {
      const name = value.trim();
      if (!name) {
        delete d.linkage;
        return;
      }
      if (
        !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
        Object.hasOwn(doc.sources ?? {}, name) ||
        Object.values(scene.symbols).some(
          (def) => def !== d && def.linkage === name,
        )
      )
        return note(
          "Choose a unique AS3 class starting with a capital letter.",
        );
      d.linkage = name;
    });
  const choices = {};
  for (const [id, def] of Object.entries(scene.symbols)) {
    if (!recursive(id) && def.field === d.field && !!def.button === !!d.button)
      choices[id] = def.title ?? id;
  }
  options("Swap symbol", p.symbol, choices, (id) => {
    editingStroke = null;
    p.symbol = id;
    fitVideo(p, symbol(p));
    if (p.scale9 && !canSlice(symbol(p))) delete p.scale9;
  });
  if (!d.field && !d.button) {
    colorEffectControls(p);
    options(
      "Blend mode",
      p.blendMode ?? "normal",
      {
        normal: "Normal",
        layer: "Layer",
        multiply: "Multiply",
        screen: "Screen",
        lighten: "Lighten",
        darken: "Darken",
        difference: "Difference",
        add: "Add",
        overlay: "Overlay",
        hardlight: "Hardlight",
      },
      (value) => (p.blendMode = value),
    );
    const masks = { "": "No mask" };
    for (const layer of items)
      if (
        layer !== p &&
        (["ellipse", "circle", "rect"].includes(symbol(layer).kind) || symbol(layer).children?.length || symbol(layer).inlineArt)
      )
        masks[layer.name] = layer.name;
    const available = items.filter(
      (other) =>
        other !== p &&
        !other.ik &&
        !items.some((owner) => owner !== p && usesBone(owner, other.name)),
    );
    if (!items.some((owner) => usesBone(owner, p.name))) {
      const choices = (...exclude) =>
        Object.fromEntries(
          available
            .filter((o) => !exclude.includes(o.name))
            .map((o) => [o.name, o.name]),
        );
      options(
        "Lower bone",
        p.ik?.lower ?? "",
        { "": "No rig", ...choices("") },
        (lower) => {
          releaseBranches(p.name);
          if (!lower) {
            delete p.ik;
            return;
          }
          p.ik = { lower, target: "", a: 80, b: 80, reverse: false };
        },
      );
      if (p.ik) {
        const rig = p.ik;
        options(
          "Third bone",
          rig.hand ?? "",
          { "": "Two bones", ...choices(rig.lower, rig.target) },
          (hand) => {
            if (hand) {
              rig.hand = hand;
              rig.c ??= 40;
            } else {
              for (const branch of items)
                if (branch.ik?.parent === p.name && branch.ik.joint === "wrist")
                  branch.ik.joint = "tip";
              delete rig.hand;
              delete rig.handOffset;
              delete rig.c;
              delete rig.wristLimits;
              if (rig.skin?.bindings)
                for (const [key, links] of Object.entries(rig.skin.bindings)) {
                  const remaining = links.filter((id) => id !== 2);
                  if (remaining.length) rig.skin.bindings[key] = remaining;
                  else delete rig.skin.bindings[key];
                }
            }
          },
        );
        if (rig.hand)
          field(
            "Third length",
            rig.c,
            (n) => (rig.c = Math.max(1, n)),
            "number",
          );
        const poses = resolvedPoses();
        const c = poses[selected]._chain;
        if (rig.target) branchControls(box, p, poses);
        if (c) {
          boneTiming(box, p, c.target.placement);
          for (const [name, prop, angle] of [
            ["Shoulder", "shoulderLimits", c.angle - c.base],
            ["Elbow", "elbowLimits", c.elbow],
            ...(c.hand ? [["Wrist", "wristLimits", c.wrist]] : []),
          ]) {
            slideFields(box, p, v, name, angle);
            const limits = rig[prop];
            options(
              name + " rotation",
              !limits ? "free" : limits[0] === limits[1] ? "fixed" : "range",
              { free: "Free", range: "Constrain", fixed: "Lock angle" },
              (mode) => {
                if (mode === "free") delete rig[prop];
                else if (mode === "range") rig[prop] = [-180, 180];
                else {
                  const v = degrees(
                    Math.atan2(Math.sin(angle), Math.cos(angle)),
                  );
                  rig[prop] = [v, v];
                }
              },
            );
            if (limits) {
              if (limits[0] === limits[1])
                field(
                  name + " fixed angle",
                  limits[0],
                  (n) => {
                    limits[0] = limits[1] = Math.max(-180, Math.min(180, n));
                  },
                  "number",
                );
              else {
                field(
                  name + " minimum",
                  limits[0],
                  (n) => (limits[0] = Math.max(-180, Math.min(limits[1], n))),
                  "number",
                );
                field(
                  name + " maximum",
                  limits[1],
                  (n) => (limits[1] = Math.min(180, Math.max(limits[0], n))),
                  "number",
                );
              }
            }
          }
          const skin = rig.skin;
          const sources = { "": "Rigid pieces", "@solid": "Smooth fill" };
          for (const [id, def] of Object.entries(scene.symbols)) {
            if ((def.art || def.bitmap) && def.w && def.h)
              sources[id] = def.title ?? id;
          }
          options("Deformation", skin?.source ?? "", sources, (source) => {
            if (!source) delete rig.skin;
            else
              rig.skin = {
                width: 24,
                tip: 16,
                softness: 20,
                color: "#39adc4",
                ...skin,
                source,
              };
          });
          if (skin) {
            const bind = document.createElement("button");
            bind.textContent =
              bindingSkin === skin ? "Finish binding" : "Bind points";
            bind.onclick = () => {
              bindingSkin = bindingSkin === skin ? undefined : skin;
              bindingIndex = 0;
              refresh();
            };
            $("properties").append(bind);
            if (bindingSkin === skin) {
              const point = document.createElement("select");
              point.setAttribute("aria-label", "Selected mesh point");
              for (let i = 0; i < 98; i++)
                point.add(new Option("Point " + (i + 1), i));
              point.selectedIndex = bindingIndex;
              point.onchange = () => {
                bindingIndex = point.selectedIndex;
                refresh();
              };
              $("properties").append(point);
              options(
                "Bound bones",
                skin.bindings?.[bindingIndex]?.join(",") ?? "",
                {
                  "": "Automatic",
                  0: "Upper",
                  1: "Lower",
                  "0,1": "Upper + lower",
                  ...(rig.hand
                    ? {
                        2: "Third",
                        "0,2": "Upper + third",
                        "1,2": "Lower + third",
                        "0,1,2": "All three",
                      }
                    : {}),
                },
                (value) => {
                  skin.bindings ??= {};
                  if (value)
                    skin.bindings[bindingIndex] = value.split(",").map(Number);
                  else delete skin.bindings[bindingIndex];
                },
              );
            }
            for (const [key, title] of [
              ["width", "Root width"],
              ["tip", "Tip width"],
              ["softness", "Bend radius"],
            ])
              field(
                title,
                skin[key],
                (n) => (skin[key] = Math.max(1, n)),
                "number",
              );
            if (skin.source === "@solid")
              field(
                "Skin color",
                skin.color,
                (value) => (skin.color = value),
                "color",
              );
          }
          options(
            "Kinematics",
            v.fk ? "fk" : "ik",
            { ik: "IK · reach", fk: "FK · rotate" },
            (mode) => {
              if (mode === "fk")
                keyJoint(p, {
                  fk: true,
                  shoulder: degrees(c.angle - c.base),
                  flex: degrees(c.elbow),
                  wrist: degrees(c.wrist),
                });
              else {
                keyJoint(p, { fk: false });
                rig.reverse = Math.sin(c.elbow) < 0;
                keyJoint(c.target.placement, { x: c.target.x, y: c.target.y });
              }
            },
          );
          if (v.fk) {
            field(
              "Upper angle",
              v.shoulder,
              (n) => keyJoint(p, { shoulder: n }),
              "number",
            );
            if (c.hand)
              field(
                "Wrist angle",
                v.wrist,
                (n) => keyJoint(p, { wrist: n }),
                "number",
              );
            field(
              "Bend angle",
              v.flex,
              (n) => keyJoint(p, { flex: n }),
              "number",
            );
          }
        }
        options(
          "IK target",
          rig.target,
          { "": "Choose target", ...choices(rig.lower, rig.hand) },
          (s) => {
            if (!s) releaseBranches(p.name);
            rig.target = s;
          },
        );
        options(
          "Elbow",
          rig.reverse ? "reverse" : "normal",
          { normal: "Normal", reverse: "Reverse" },
          (s) => (rig.reverse = s === "reverse"),
        );
        field("Upper length", rig.a, (n) => (rig.a = Math.max(1, n)), "number");
        field("Lower length", rig.b, (n) => (rig.b = Math.max(1, n)), "number");
      }
    }
    options("Mask layer", p.mask ?? "", masks, (name) => (p.mask = name));
  }
  motionControls(box, p, d);
  if (!p.guide) {
    const guides = items.filter((g) => g.guide && symbol(g).points);
    if (guides.length) {
      options(
        "Motion guide",
        p.motionGuide ?? "",
        {
          "": "No path",
          ...Object.fromEntries(guides.map((g) => [g.name, g.name])),
        },
        (name) => {
          delete p.motionPath;
          delete p.rovingPath;
          p.motionGuide = name;
        },
      );
      if (p.motionGuide) {
        for (const [key, label] of [
          ["orientPath", "Orient to path"],
          ["reversePath", "Reverse path"],
          ["followWidth", "Follow guide width"],
          ["followColor", "Follow guide color"],
        ])
          button(
            box,
            label,
            () => {
              checkpoint(label);
              p[key] = !p[key];
              refresh();
            },
            p[key],
          );
      }
    }
  }
  filters(box, p);
  options(
    "Screen reader",
    p.decorative ? "hide" : p.hideChildren ? "self" : "all",
    {
      all: "Object and children",
      self: "Object only",
      hide: "Decorative",
    },
    (value) => {
      p.decorative = value === "hide";
      p.hideChildren = value === "self";
    },
  );
  if (!p.decorative) {
    field(
      "Accessible name",
      p.accessibleName ?? "",
      (name) => (p.accessibleName = name.trim()),
    );
    field(
      "Description",
      p.description ?? "",
      (value) => (p.description = value.trim()),
    );
    options(
      "Keyboard focus",
      p.tabEnabled === false ? "skip" : "auto",
      { auto: "Automatic", skip: "Skip in tab order" },
      (value) => (p.tabEnabled = value === "auto"),
    );
    if (d.children)
      options(
        "Tab children",
        p.tabChildren === false ? "skip" : "include",
        { include: "Include children", skip: "Skip children" },
        (value) => (p.tabChildren = value === "include"),
      );
    field(
      "Tab index",
      p.tabIndex ?? 0,
      (value) => (p.tabIndex = Math.min(65535, Math.max(0, Math.round(value)))),
      "number",
    );
  }
  field("Instance", p.name, (n) => {
    if (!/^[A-Za-z_]\w*$/.test(n) || items.some((i) => i.name === n))
      return note("Use a unique AS3 identifier.");
    for (const layer of items) {
      if (layer.mask === p.name) layer.mask = n;
      if (layer.motionGuide === p.name) layer.motionGuide = n;
      for (const key of armatureReferences)
        if (layer.ik?.[key] === p.name) layer.ik[key] = n;
    }
    for (const cue of Object.values(root.cues ?? {}).flat())
      if (cue.layer === p.name) cue.layer = n;
    delete p.layerName;
    p.name = n;
  });
  field("X", Number(v.x.toFixed(3)), (x) => move(p, x, v.y), "number");
  field("Y", Number(v.y.toFixed(3)), (y) => move(p, v.x, y), "number");
  for (const [k, label] of Object.entries({
    scaleX: "Scale X %",
    scaleY: "Scale Y %",
    rotation: "Rotation",
    alpha: "Opacity %",
  })) {
    const factor = k === "rotation" ? 1 : 100;
    field(
      label,
      Number((v[k] * factor).toFixed(3)),
      (n) => {
        const value = n / factor;
        if (freeOwner === p && k !== "alpha")
          return anchoredTransform(p, v, { [k]: value });
        if (p.track?.[0] === k) delete p.track;
        const target = p.keys ? (p.keys[frame] = { ...v }) : p;
        if (target.channels && !target.channels.includes(k))
          target.channels.push(k);
        target[k] = k === "alpha" ? Math.max(0, Math.min(1, value)) : value;
      },
      "number",
    );
  }
  freeSettings(box, p, v);
  field("Pivot X", p.pivotX ?? 0, (n) => (p.pivotX = n), "number");
  field("Pivot Y", p.pivotY ?? 0, (n) => (p.pivotY = n), "number");
  button(box, "Center pivot", () => {
    checkpoint("Center pivot");
    const b = bounds(p);
    p.pivotX = (d.left ?? 0) + b.w / 2;
    p.pivotY = (d.top ?? 0) + b.h / 2;
    refresh();
  });
  button(box, "Reset pivot", () => {
    checkpoint("Reset pivot");
    delete p.pivotX;
    delete p.pivotY;
    refresh();
  });
  builtInMotion(box, p);
  motionTransfer(box, p);
  button(box, "Copy pose", () => {
    copiedPose = clone(v);
    refresh();
  });
  button(box, "Paste pose", () => {
    checkpoint("Paste pose");
    p.keys ??= { 1: pose(p, 1) };
    delete p.track;
    p.keys[frame] = clone(copiedPose);
    refresh();
  }).disabled = !copiedPose;
  if (p.keys?.[frame])
    button(box, "Clear key · ⇧F6", clearKey).className = "wide";
  const span = graphSpan(p);
  if (span || p.keys?.[frame]?.tween) motionChannel();
  if (span) propertyGraph(box, p, span);
  if (p.keys?.[frame]?.tween) {
    const key = p.keys[frame];
    spinControls(box, p, key, span);
    options(
      "Easing",
      Array.isArray(key.ease) ? "custom" : key.ease ?? "linear",
      {
        linear: "Linear",
        in: "Ease in",
        out: "Ease out",
        smooth: "Ease in and out",
        custom: "Custom Bézier",
      },
      (mode) => {
        if (mode === "custom") property = "all";
        key.ease = mode === "custom" ? customEase() : mode;
      },
    );
    curveEditor(box, key);
    field("Bend X", key.bendX ?? 0, (n) => (key.bendX = n), "number");
    field("Bend Y", key.bendY ?? 0, (n) => (key.bendY = n), "number");
  }
  if (d.anchors) penControls(box, p, d);
  if (d.w && !d.children && d.kind !== "path") {
    const rememberSize = () => {
      if (["rect", "ellipse", "circle"].includes(d.kind))
        d.primitiveSize ??= [d.w, d.h];
    };
    field(
      "Width",
      d.w,
      (w) => {
        rememberSize();
        d.w = Math.max(1, w);
        if (d.field) d.extending = false;
        if (d.kind === "circle") d.h = d.w;
        updateArt(d);
      },
      "number",
    );
    if (d.kind !== "circle")
      field(
        "Height",
        d.h,
        (h) => {
          rememberSize();
          d.h = Math.max(1, h);
          updateArt(d);
        },
        "number",
      );
  }
  if (d.points) {
    button(box, editingStroke === p ? "Finish path" : "Edit path", () => {
      choose("select");
      widthOwner = undefined;
      editingStroke = editingStroke === p ? null : p;
      refresh();
    }).className = "wide";
    if (editingStroke === p && d.kind === "pencil" && !d.quadratic)
      pathCommands(box, d);
    widthInspector(box, p, d);
    const choices = { "": "Uniform", custom: "Custom" };
    if (!d.quadratic) Object.assign(choices, { taper: "Taper", brush: "Thin ends" });
    if (d.samples)
      Object.assign(choices, {
        pressure: "Pen pressure",
        tilt: "Pressure and tilt",
      });
    options("Width profile", d.profile ?? "", choices, (v) => {
      if (v === "custom") return enableWidths(d);
      d.profile = v;
      delete d.pattern;
      updateArt(d);
    });
  }
  if (d.points)
    field(
      "Stroke width",
      d.stroke,
      (n) => {
        d.stroke = Math.max(0.1, n);
        updateArt(d);
      },
      "number",
    );
  if (d.field) {
    textBreakControls(box, p, d);
    field("Text", d.text, (t) => (d.text = t));
    options(
      "Field sizing",
      d.extending ? "extend" : "fixed",
      { fixed: "Fixed width", extend: "Extending" },
      (value) => (d.extending = value === "extend"),
    );
    if (d.field === "output")
      options(
        "Text selection",
        d.selectable === false ? "off" : "on",
        { on: "Selectable", off: "Disabled" },
        (value) => (d.selectable = value === "on"),
      );
    options(
      "Alignment",
      d.align ?? "start",
      { start: "Start", center: "Center", end: "End" },
      (v) => (d.align = v),
    );
    options(
      "Direction",
      d.direction ?? "auto",
      { auto: "Automatic", ltr: "Left to right", rtl: "Right to left" },
      (v) => (d.direction = v),
    );
    field("Tracking", d.spacing ?? 0, (v) => (d.spacing = v), "number");
    if (d.field === "input") {
      options(
        "Entry mode",
        d.mode ?? "single",
        {
          single: "Single line",
          multiline: "Multiline",
          nowrap: "Multiline · no wrap",
          password: "Password",
        },
        (v) => (d.mode = v),
      );
      field(
        "Max characters",
        d.maxChars ?? 0,
        (v) => (d.maxChars = Math.max(0, Math.floor(v))),
        "number",
      );
    }
  }
  if (d.button) {
    field("Caption", d.button, (t) => (d.button = t || "Button"));
    field("Over", d.over ?? "#ffcc77", (c) => (d.over = c), "color");
    field("Down", d.down ?? "#d68d22", (c) => (d.down = c), "color");
    field("Hit padding", d.hit ?? 0, (n) => (d.hit = Math.max(0, n)), "number");
  }
  if (d.field || d.button) {
    const typography = (key) => (value) => {
      d[key] = value;
      if (typefaces.has(d.font))
        loadTypeface(d).then(() => {
          if (current() && symbol(current()) === d) paint();
        });
    };
    options(
      "Typeface",
      d.font ?? "system-ui",
      {
        "system-ui": "System",
        serif: "Serif",
        "sans-serif": "Sans serif",
        monospace: "Monospace",
      },
      typography("font"),
    );
    options(
      "Weight",
      d.weight ?? "600",
      { 400: "Regular", 600: "Semibold", 700: "Bold" },
      typography("weight"),
    );
    field("Type size", d.size ?? 18, (t) => (d.size = t), "number");
    field("Text color", d.ink ?? "#122633", (c) => (d.ink = c), "color");
  }
  if (["rect", "ellipse", "circle", "path", "polystar"].includes(d.kind)) {
    button(box, "Shape key", () => {
      const silhouette = keySilhouette(d);
      if (!silhouette) return note("Choose one closed vector shape.");
      checkpoint("Key shape");
      p.keys ??= { 1: pose(p, 1) };
      p.keys[frame] = {
        ...v,
        visible: true,
        shape: v.shape ?? { ...silhouette, fill: d.fill },
      };
      refresh();
    }).className = "wide";
    const shape = p.keys?.[frame]?.shape;
    if (shape) {
      const choices = {
        rect: "Rectangle",
        ellipse: "Ellipse",
        diamond: "Diamond",
      };
      button(
        box,
        editingStroke === p ? "Finish contour" : "Edit contour",
        () => {
          choose("select");
          editingStroke = editingStroke === p ? null : p;
          refresh();
        },
      ).className = "wide";
      if (shape.kind === "custom") choices.custom = "Custom";
      options("Key shape", shape.kind, choices, (kind) => {
        shape.kind = kind;
        shape.points = contour(kind);
      });
      shapeControls(box, p, d, shape);
      shapeHintControls(box, p);
      field("Key fill", shape.fill, (c) => (shape.fill = c), "color");
    }
  }
  if (d.points || gradientShapes.includes(d.kind)) {
    options(
      "Paint style",
      d.bitmapFill ? "bitmap" : (d.gradient ?? ""),
      {
        "": "Solid",
        linear: "Linear gradient",
        radial: "Radial gradient",
        ...(d.bitmapFill ? { bitmap: "Bitmap" } : {}),
      },
      (kind) => {
        const previous = d.gradient && gradientGeometry(d);
        delete d.bitmapFill;
        delete d.gradientAxis;
        if (previous && kind) {
          // A linear span covers the full diameter. A radial span is one radius.
          setGradientAxis(d, { ...previous, radial: kind === "radial",
            size: previous.size * (previous.radial ? 2 : 0.5) });
        }
        if (!kind) {
          delete d.gradientStops;
          delete d.gradientFocal;
        }
        d.gradient = kind;
      },
    );
    if (d.gradient) {
      gradientControls(box, p, d);
      field(
        "End color",
        d.endColor ?? "#ffffff",
        (c) => {
          d.endColor = c;
          if (d.gradientStops) d.gradientStops.at(-1).color = c;
        },
        "color",
      );
    }
    if (!d.points) {
      field(
        "Outline",
        d.outline ?? 0,
        (n) => (d.outline = Math.max(0, n)),
        "number",
      );
      if (d.outline)
        field(
          "Outline color",
          d.lineColor ?? "#000000",
          (c) => (d.lineColor = c),
          "color",
        );
    }
    if (d.points || d.outline) strokeOptions(box, p, d);
    if ((d.points && !d.profile) || d.outline)
      options(
        "Line style",
        d.pattern ?? "",
        { "": "Solid", dash: "Dashed", dot: "Dotted" },
        (v) => (d.pattern = v),
      );
    if (d.kind === "polystar") polyControls(d, p);
    else if (!d.points && d.kind !== "path") primitiveControls(box, d);
  }
  if (d.fill && !d.bitmapFill)
    field(
      "Fill",
      d.fill,
      (c) => {
        d.fill = c;
        if (d.gradientStops) d.gradientStops[0].color = c;
        if (d.combined) for (const face of d.combined) face.fill = c + face.fill.slice(7);
        updateArt(d);
      },
      "color",
    );
  if (!d.field && !d.button && !d.stateButton) {
    options(
      "Playback",
      p.sync ?? "",
      {
        "": "MovieClip · independent",
        loop: "Graphic · loop",
        once: "Graphic · play once",
        single: "Graphic · single frame",
      },
      (mode) => {
        if (mode) {
          p.sync = mode;
          delete p.player;
          if (p.videoTrim) fitVideo(p, d);
        }
        else delete p.sync;
      },
    );
    if (d.video && p.sync) trimVideo(box, p, d);
    if (d.frames > 1) {
      const grid = document.createElement("div");
      grid.className = "wide poses";
      button(box, "Pick frame", () =>
        framePicker(grid, p, 1 + 9 * Math.floor(((p.start ?? 1) - 1) / 9)),
      ).className = "wide";
      if (!d.video && !p.locked) {
        button(box, "Key drawing", () => {
          const current = graphicFrame(p, frame, d.frames);
          framePicker(grid, p, 1 + 9 * Math.floor((current - 1) / 9), true);
        }).title = "Select a drawing to hold from this frame. Switches to single-frame Graphic playback.";
        if (p.drawings?.[frame])
          button(box, "Remove drawing key", () => {
            checkpoint("Remove drawing key");
            delete p.drawings[frame];
            if (!Object.keys(p.drawings).length) delete p.drawings;
            refresh();
          });
      }
      box.append(grid);
    }
    field(
      "First frame",
      p.start ?? 1,
      (n) => {
        p.start = Math.round(n);
        fitVideo(p, d);
      },
      "number",
    );
  }
  if (!d.field && !d.button && !d.video)
    button(box, "Edit symbol", () => navigate([...path, p.symbol])).className =
      "wide";
  if (!d.field && !d.button && !d.video && !p.hidden && v.visible)
    button(box, "Edit in place", editInPlace).className = "wide";
  button(box, "Make unique", () => {
    checkpoint("Make unique");
    p.symbol = duplicateDefinition(p.symbol);
    refresh();
  }).className = "wide";
  if (
    d.frames === 1 &&
    d.children?.length &&
    !d.art &&
    !d.bitmap &&
    !Object.keys(d.actions ?? {}).length &&
    !p.keys &&
    !p.show &&
    !p.track &&
    !p.mask &&
    !p.pivotX &&
    !p.pivotY &&
    !p.rotation &&
    !p.blendMode &&
    p.alpha === undefined &&
    p.scaleX === undefined &&
    p.scaleY === undefined &&
    d.children.every((c) => !c.keys && !c.track && !c.mask)
  ) {
    button(box, "Break apart", () => {
      checkpoint("Break apart symbol");
      const parts = clone(d.children);
      for (const part of parts) {
        const pos = pose(part, 1);
        part.x = pos.x + v.x;
        part.y = pos.y + v.y;
        if (items.some((i) => i.name === part.name))
          part.name = "item" + crypto.randomUUID().slice(0, 8);
      }
      items.splice(selected, 1, ...parts);
      refresh();
    }).className = "wide";
  }
  button(box, "Duplicate", () => {
    checkpoint("Duplicate instance");
    const copy = clone(p);
    duplicateMarkers(copy);
    delete copy.ik;
    copy.name = "item" + crypto.randomUUID().slice(0, 6);
    items.splice(++selected, 0, copy);
    refresh();
  });
  button(box, "Delete", () => {
    checkpoint("Delete instance");
    for (const layer of items) {
      if (layer.mask === p.name) delete layer.mask;
      if (usesBone(layer, p.name)) {
        releaseBranches(layer.name);
        delete layer.ik;
      }
    }
    releaseBranches(p.name);
    detachSoundLayer(p);
    items.splice(selected, 1);
    selected = -1;
    refresh();
  });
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
// Flash CS6, Frames and keyframes. Keep source keys intact until drop.
let keySelection = [],
  selectedRows = [],
  frameClipboard;
const interval = (a, b) =>
  Array.from({ length: Math.abs(b - a) + 1 }, (_, j) => Math.min(a, b) + j);
function selectFrames(numbers, indices = [selected]) {
  keySelection = numbers;
  selectedRows = indices.filter((i) => !items[i].locked);
  const match = new Set(numbers);
  $("rows")
    .querySelectorAll(".keySelected")
    .forEach((cell) => cell.classList.remove("keySelected"));
  for (const i of selectedRows) {
    const row = timelineTracks()[i + 1];
    for (const [n, cell] of Array.from(row.children).entries())
      cell.classList.toggle("keySelected", match.has(n));
  }
}
function selectSpan() {
  const keys = [
    1,
    ...Object.keys(current().keys ?? {})
      .filter((n) => !current().keys[n].channels)
      .map(Number),
    root.frames + 1,
  ];
  selectFrames(
    interval(
      keys.findLast((n) => n <= frame),
      keys.find((n) => n > frame) - 1,
    ),
  );
}
// Keep complete tween intervals editable. Sample split intervals at each
// authoring frame so an edit cannot distort the unselected half.
function reverseEase(ease) {
  if (Array.isArray(ease)) {
    const reversed=[];
    for(let i=ease.length-2;i>=0;i-=2) reversed.push(1-ease[i],1-ease[i+1]);
    return reversed;
  }
  if (ease === "in") return "out";
  if (ease === "out") return "in";
  return ease;
}
// Ease belongs to the outgoing segment. Its mirror starts at the former end.
function reverseFrames(p, start, end) {
  const times = Object.keys(p.keys)
    .map(Number)
    .filter((f) => f >= start && f <= end);
  if (
    p.motionPath ||
    p.track ||
    p.show ||
    times[0] !== start ||
    times.some(
      (f, i) => !p.keys[f].visible || p.keys[f].spin?.direction === "none" ||
        (i > 0 && !p.keys[times[i - 1]].tween),
    )
  )
    return captureFrames(p, start, end, true);
  const result = {};
  let rotationStart;
  times.forEach((f, i) => {
    const key = pose(p, f);
    for (const name of ["ease", "curves", "bendX", "bendY", "spin"]) delete key[name];
    delete key.hints;
    delete key.shapeBlend;
    key.tween = i > 0;
    if (i) {
      const from = p.keys[times[i - 1]];
      if (from.shapeBlend) key.shapeBlend = from.shapeBlend;
      if (from.hints) key.hints = from.hints.map(([a, b]) => [b, a]);
      key.ease = reverseEase(from.ease);
      key.bendX = from.bendX;
      key.bendY = from.bendY;
      if (from.curves)
        key.curves = Object.fromEntries(
          Object.entries(from.curves).map(([name, ease]) => [
            name,
            reverseEase(ease),
          ]),
        );
    }
    // Position-only keys don't interrupt the rotation interval.
    if (!key.channels || key.channels.includes("rotation")) {
      if (rotationStart?.spin) {
        const { direction, turns } = rotationStart.spin;
        key.spin = {
          direction: { cw: "ccw", ccw: "cw" }[direction] ?? direction,
          turns,
        };
        if (rotationStart !== p.keys[times[i - 1]]) {
          const curve = rotationStart.curves?.rotation || rotationStart.ease || "linear";
          (key.curves ??= {}).rotation = reverseEase(curve);
        }
      }
      rotationStart = p.keys[f];
    }
    result[end - f] = key;
  });
  return result;
}
function captureFrames(p, start, end, reverse = false) {
  const keys = {};
  const times = Object.keys(p.keys ?? {}).map(Number);
  let previous;
  for (let n = start; n <= end; n++) {
    const v = pose(p, n);
    const next = times.find((k) => k > n);
    const complete =
      !reverse && !p.track && v.tween && p.keys[n] && next <= end;
    const at = reverse ? end - n : n - start;
    if (!complete) v.tween = false;
    const signature = JSON.stringify(v);
    if (reverse || signature !== previous || p.keys?.[n]) keys[at] = clone(v);
    previous = signature;
    if (complete) n = next - 1;
  }
  return keys;
}
function replaceFrames(p, start, end, keys) {
  const before = captureFrames(p, 1, start - 1),
    after = captureFrames(p, end + 1, root.frames);
  const result = {};
  function add(base, values) {
    for (const [index, value] of Object.entries(values))
      result[base + Number(index)] = value;
  }
  add(1, before);
  add(start, keys);
  add(end + 1, after);
  delete p.track;
  delete p.show;
  p.keys = result;
}
// Cues are stored on the timeline, not in the placement. Snapshot them
// before clearing overlapping rectangles, preserving each stream segment.
function frameSounds(p, frames) {
  if (!root.cues) return [];
  const result = [];
  for (const n of frames) {
    const cue = cueAt(n, p.name);
    if (cue) result.push([n, clone(cue)]);
  }
  return result;
}
function captureTrack(layer, a, b) {
  return { layer: clone(layer), keys: captureFrames(layer, a, b),
    sounds: frameSounds(layer, interval(a, b)) };
}
function clearSounds(sounds) {
  for (const [n, cue] of sounds) writeCue(n, cue.layer);
}
function placeSounds(sounds, layer, offset) {
  for (const [n, cue] of sounds)
    writeCue(n + offset, layer.name, { ...clone(cue), layer: layer.name });
}
function blockedSounds(sounds, offset) {
  return sounds.some(([n, cue]) =>
    !scene.sounds?.[cue.id] ||
    (root.stateButton && (cue.mode === "stream" || n + offset === 4)));
}
const soundConflict = "Choose an empty sound frame. Buttons cannot play streams or use the Hit frame.";
function pasteLayer(p, {layer, keys, sounds}, end, start) {
  const marks = markerRange(layer, start, start + end - frame);
  if (p) {
    writeMarkers(p, frame, end);
    clearSounds(frameSounds(p, interval(frame, end)));
  }
  if (p && p.symbol === layer.symbol) replaceFrames(p, frame, end, clone(keys));
  else {
    if (p) replaceFrames(p, frame, end, { 0: { visible: false } });
    const copy = clone(layer);
    delete copy.mask;
    delete copy.ik;
    delete copy.show;
    delete copy.track;
    copy.name = "item" + crypto.randomUUID().slice(0, 8);
    delete copy.frameMarkers;
    delete copy.drawings;
    copy.keys = { 1: { visible: false } };
    replaceFrames(copy, frame, end, clone(keys));
    items.splice(++selected, 0, copy);
    p = copy;
  }
  if (layer.drawings && layer.sync === "single") {
    p.sync = "single";
    drawingRange(p, frame, end, n => graphicFrame(layer, start + n, symbol(layer).frames));
  }
  writeMarkers(p, frame, end, marks);
  placeSounds(sounds, p, frame - start);
}
function drawingRange(p, a, b, source) {
  const defs = symbol(p), table = { ...p.drawings };
  if (b < root.frames) table[b+1] = graphicFrame(p, b+1, defs.frames);
  let previous;
  for (let n = a; n <= b; n++) {
    const value = source(n - a);
    if (value !== previous) table[n] = value;
    else delete table[n];
    previous = value;
  }
  p.drawings = table;
}
function transformFrames() {
  const layers = selectedRows.length
    ? selectedRows.map((i) => items[i])
    : Array.from(selectedLayers);
  const targets = layers.filter((p) => !p.locked && !p.hidden);
  if (!targets.length) return note("Select a visible, unlocked layer.");
  const [first, last] = keySelection.length > 1
    ? [Math.min(...keySelection), Math.max(...keySelection)]
    : onionRange();
  const form = $("rangeTransform");
  form.reset();
  $("rangeDescription").textContent =
    "Frames " + first + "–" + last + " · " + targets.map((p) => p.name).join(", ");
  form.onsubmit = (event) => {
    event.preventDefault();
    const read = (key) => form.elements.namedItem(key).valueAsNumber;
    const dx = read("dx"), dy = read("dy"), angle = read("angle");
    const sx = read("sx") / 100, sy = read("sy") / 100;
    const opacity = read("opacity") / 100;
    checkpoint("Transform frames");
    for (const p of targets) {
      const keys = captureFrames(p, first, last);
      for (const v of Object.values(keys)) {
        if (!v.visible) continue;
        v.x += dx;
        v.y += dy;
        v.rotation += angle;
        v.scaleX *= sx;
        v.scaleY *= sy;
        v.alpha = Math.min(1, v.alpha * opacity);
      }
      replaceFrames(p, first, last, keys);
    }
    $("rangeDialog").close();
    refreshPlayhead();
  };
  $("rangeDialog").showModal();
}
$("editRange").oncontextmenu = (event) => {
  event.preventDefault();
  stop();
  transformFrames();
};
function frameOperation(op) {
  stop();
  if (op === "transform") return transformFrames();
  const p = current();
  if (op === "paste") {
    if (!frameClipboard) return note("Copy frames first.");
    const { tracks, length } = frameClipboard;
    if (tracks.some(({ layer }) => !symbol(layer) || recursive(layer.symbol)))
      return note("Cannot paste a missing or recursive symbol.");
    const end = frame + length - 1;
    if (p?.locked || end > (root.stateButton ? 4 : 2000))
      return note("Choose an unlocked destination with enough frames.");
    if (tracks.some((track) => blockedSounds(track.sounds, frame - frameClipboard.start)))
      return note(soundConflict);
    checkpoint("Paste frames");
    root.frames = Math.max(root.frames, end);
    for (const track of tracks)
      pasteLayer(tracks.length === 1 ? p : null, track, end, frameClipboard.start);
    return refresh();
  }
  if (op === "timeline")
    return selectFrames(
      interval(1, root.frames),
      items.map((_, i) => i),
    );
  const layers = selectedRows.length ? selectedRows.map((i) => items[i]) : [p];
  if (!layers[0] || layers[0].locked) return note("Select an unlocked layer.");
  if (op === "span" || op === "all") {
    if (!p || p.locked) return note("Choose an unlocked layer first.");
    if (op === "span") return selectSpan();
    return selectFrames(interval(1, root.frames));
  }
  const range = keySelection.length ? keySelection : [frame];
  const a = Math.min(...range),
    b = Math.max(...range);
  if (range.length !== b - a + 1)
    return note("Choose a contiguous range with Shift-click.");
  if (op === "reverse") {
    if (layers.some((p) => !(a === 1 || p.keys?.[a]) || !p.keys?.[b]))
      return note("Reverse requires keys at both ends.");
    // A guide spans the first through last key, including any interior
    // property keys. A held tail must not become an extra guide endpoint.
    if (
      layers.some((layer) => {
        if (!layer.motionPath) return false;
        const times = Object.keys(layer.keys).map(Number);
        return a !== times[0] || b !== times.at(-1) || a === b;
      })
    )
      return note("Select the full keyed span of each motion guide.");
    // Reverse the cue starts, leaving the underlying audio samples intact.
    const cues = layers.map((layer) => frameSounds(layer, range));
    const reversed = cues.map((sounds) =>
      sounds.map(([n, cue]) => [a + b - n, cue]));
    if (reversed.some((sounds) => blockedSounds(sounds, 0)))
      return note(soundConflict);
    checkpoint("Reverse frames");
    for (const [index, layer] of layers.entries()) {
      clearSounds(cues[index]);
      placeSounds(reversed[index], layer, 0);
      if (layer.drawings && layer.sync === "single")
        drawingRange(layer, a, b, n => graphicFrame(layer, b - n, symbol(layer).frames));
      writeMarkers(layer, a, b, markerRange(layer, a, b).map(([n,m]) => [b-a-n,m]));
      if (layer.motionPath) {
        // The first key controls guide timing across the entire span.
        // Sample independent segment curves before mirroring that timing.
        const source = { ...layer, motionPath: null };
        const keys =
          Object.keys(layer.keys).length === 2
            ? reverseFrames(source, a, b)
            : captureFrames(source, a, b, true);
        delete layer.track;
        delete layer.show;
        keys[0].ease = reverseEase(layer.keys[a].ease);
        layer.keys = Object.fromEntries(
          Object.entries(keys).map(([offset, key]) => [
            a + Number(offset),
            key,
          ]),
        );
        layer.reversePath = !layer.reversePath;
      } else replaceFrames(layer, a, b, reverseFrames(layer, a, b));
    }
  } else {
    frameClipboard = {
      start: a,
      tracks: layers.map((layer) => captureTrack(layer, a, b)),
      length: b - a + 1,
    };
    note("Copied " + (b - a + 1) + " frames.");
    if (op === "copy") return;
    checkpoint("Cut frames");
    for (const track of frameClipboard.tracks) clearSounds(track.sounds);
    for (const layer of layers) {
      writeMarkers(layer, a, b);
      replaceFrames(layer, a, b, { 0: { visible: false } });
    }
  }
  refresh();
}
$("frameOps").onchange = (e) => {
  const op = e.target.value;
  e.target.value = "";
  frameOperation(op);
};
const spanPreference = "as3.timeline.span";
$("spanSelection").checked = localStorage.getItem(spanPreference) === "true";
$("spanSelection").onchange = () =>
  localStorage.setItem(spanPreference, $("spanSelection").checked);
function motionCommand(command) {
  const p = current();
  if (command === "join") {
    const boundaries = keySelection.filter((n) => p.keys?.[n]?.split);
    if (!boundaries.length) return note("Select a motion boundary to join.");
    checkpoint("Join motion");
    for (const n of boundaries) {
      delete p.keys[n].split;
      p.keys[n].channels = channels.slice();
    }
    return refresh();
  }
  if (keySelection.length !== 1 || selectedRows.length !== 1)
    return note("Select a single frame.");
  const times = Object.keys(p.keys ?? {}).map(Number);
  const left = times.findLast((n) => n < frame),
    right = times.find((n) => n > frame);
  if (
    !p.keys?.[left]?.tween ||
    !p.keys[right]?.visible ||
    p.keys[left].shape ||
    p.keys[right].shape ||
    !pose(p, frame).visible
  )
    return note("Choose a frame inside a visible motion tween.");
  if (command === "property") {
    $("keyChannel").value = property === "all" ? "x" : property;
    return $("propertyDialog").showModal();
  }
  checkpoint("Split motion");
  const key = pose(p, frame);
  delete key.channels;
  p.keys[frame] = { ...key, tween: true, split: true };
  splitSpin(p, p.keys[frame]);
  refresh();
}
$("addPropertyKey").onclick = () => {
  const p = current();
  property = $("keyChannel").value;
  $("propertyDialog").close();
  checkpoint("Insert property key");
  const key = (p.keys[frame] ??= {
    ...pose(p, frame),
    channels: [],
    tween: true,
  });
  if (key.channels && !key.channels.includes(property))
    key.channels.push(property);
  if (property === "rotation") splitSpin(p, key);
  refresh();
};
function frameMenu(event, p, i, f) {
  event.preventDefault();
  stop();
  const inside = selectedRows.includes(i) && keySelection.includes(f);
  const range = inside ? keySelection : [f],
    indices = inside ? selectedRows : [i];
  selected = i;
  frame = f;
  refresh();
  selectFrames(range, indices);
  $("frameLocation").textContent = p.name + " · " + f;
  const commands = $("frameCommands");
  commands.replaceChildren();
  for (const [label, action] of [
    ["Insert frame", $("extend").onclick],
    ["Remove frame", removeFrame],
    ["Insert keyframe", $("key").onclick],
    ["Insert blank keyframe", $("empty").onclick],
    ["Clear keyframe", clearKey],
    ["Create tween", $("tween").onclick],
    ["Insert property key", () => motionCommand("property")],
    ["Split motion", () => motionCommand("split")],
    ["Join motions", () => motionCommand("join")],
    ...Array.from($("frameOps").options)
      .slice(1)
      .map((option) => [
        option.textContent,
        () => frameOperation(option.value),
      ]),
  ])
    button(commands, label, () => {
      $("frameMenu").close();
      action();
    });
  showContext($("frameMenu"), event);
}
function keyControls(row, p, i) {
  const cells = [...row.children];

  for (let f = 1; f < cells.length; f++) {
    const cell = cells[f];

    cell.oncontextmenu = (event) => frameMenu(event, p, i, f);
    const click = cell.onclick;
    let dragged = false;
    cell.onclick = (event) => {
      if (dragged && event.detail) return;
      const group = selected === i && keySelection.length;
      if (selected >= 0 && keySelection.length && event.shiftKey) {
        const anchor = keySelection[0];
        selectFrames(interval(anchor, f), interval(selected, i));
      } else if (group && (event.ctrlKey || event.metaKey)) {
        keySelection = keySelection.includes(f)
          ? keySelection.filter((n) => n !== f)
          : [...keySelection, f];
        selectFrames(keySelection);
      } else {
        click();
        if (event.detail === 2 || $("spanSelection").checked) selectSpan();
        else selectFrames([f]);
      }
    };
    const markOnly = !p.keys?.[f] && (f !== 1 || p.keys);
    const drawing = p.sync === "single" && p.drawings?.[f];
    const held = markOnly && !drawing && !p.frameMarkers?.[f] && !cell.classList.contains("audioKey");
    if (!held) cell.classList.add("keyHandle");
    cell.onpointerdown = (event) => {
      const picked = selectedRows.includes(i) && keySelection.includes(f);
      if (held && !picked) return;
      stop();
      dragged = false;
      cell.setPointerCapture(event.pointerId);
      const chosen =
        selected === i && keySelection.includes(f)
          ? keySelection.filter((n) => p.keys?.[n] || n === f)
          : [f];
      const span = picked ? keySelection : [f];
      const sources = picked ? selectedRows : [i];
      const marked = span.filter((n) => p.frameMarkers?.[n]);
      const drawings = p.sync === "single" ? span.filter((n) => p.drawings?.[n]) : [];
      const sounds = frameSounds(p, span);
      const rectangle = held || sources.length > 1 || (markOnly && span.length > 1);
      let dest = f,
        target = i;
      const clear = () =>
        $("rows")
          .querySelectorAll(".keyDrop")
          .forEach((c) => c.classList.remove("keyDrop"));
      cell.onpointermove = (move) => {
        clear();
        const hit = document
          .elementFromPoint(move.clientX, move.clientY)
          ?.closest(".track");
        target = timelineTracks().indexOf(hit) - 1;
        if (target < 0) target = i;
        const moving =
          target === i && !rectangle
            ? [...chosen, ...marked, ...drawings, ...sounds.map(([n]) => n)] : span;
        const width = framePitch(cell);
        const delta = Math.round((move.clientX - event.clientX) / width);
        dest =
          f +
          Math.min(
            root.frames - Math.max(...moving),
            Math.max(1 - Math.min(...moving), delta),
          );
        for (const index of sources) {
          const row = timelineTracks()[index + target - i + 1];
          if (row && index + target >= i)
            Array.from(row.children).forEach((c, n) =>
              c.classList.toggle("keyDrop", moving.includes(n - dest + f)),
            );
        }
      };
      cell.onpointerup = cell.onpointercancel = (up) => {
        cell.onpointerup = cell.onpointercancel = cell.onpointermove = null;
        clear();
        if (up.type === "pointercancel" || (dest === f && target === i)) return;
        // Pointer capture synthesizes a click on the source even after a rejected drop.
        dragged = true;
        const copy = up.altKey || event.altKey;
        const offset = dest - f;
        if (!rectangle && (target === i || markOnly)) {
          if (blockedSounds(sounds, offset) || sounds.some(([n]) =>
            cueAt(n + offset, items[target].name) &&
              (copy || target !== i || !span.includes(n + offset))))
            return note(soundConflict);
        }
        if (!rectangle && markOnly && drawing) {
          if (target !== i || p.drawings[dest])
            return note("Choose a frame without a drawing key on this layer.");
          if (marked.length && p.frameMarkers[dest])
            return note("Choose an unmarked destination.");
          checkpoint("Retime drawing");
          retimeMarkers(p, marked, offset, copy);
          if (!copy) clearSounds(sounds);
          placeSounds(sounds, p, offset);
          if (!copy) delete p.drawings[f];
          p.drawings[dest] = drawing;
          selected = i;
          frame = dest;
          return refresh();
        }
        if (!rectangle && markOnly) {
          const layer = items[target];
          if (layer.locked || layer.frameMarkers?.[dest])
            return note("Choose an unmarked frame on an unlocked layer.");
          checkpoint(sounds.length ? "Move sound cue" : "Move frame annotation");
          if (!copy) clearSounds(sounds);
          placeSounds(sounds, layer, offset);
          const mark = markerRange(p, f, f);
          if (!copy) writeMarkers(p, f, f);
          writeMarkers(layer, dest, dest, mark);
          selected = target;
          frame = dest;
          return refresh();
        }
        if (p.ik && target === i && (event.metaKey || event.ctrlKey))
          return shiftArmaturePose(p, f, dest, copy);
        if (target !== i || rectangle) {
          const a = Math.min(...span),
            b = Math.max(...span);
          const destinations = sources.map(
            (index) => items[index + target - i],
          );
          if (
            sources.length > 1 &&
            destinations.some((layer) => !layer || layer.locked)
          )
            return note("Choose enough unlocked rows to move multiple layers.");
          if (destinations[0].locked || b - a + 1 !== span.length)
            return note("Choose a continuous range and an unlocked layer.");
          // Snapshot all rows before clearing any overlapping source cells.
          const data = sources.map((index) => captureTrack(items[index], a, b));
          if (data.some((track) => blockedSounds(track.sounds, offset)))
            return note(soundConflict);
          checkpoint("Transfer frames");
          if (!copy)
            for (const [j, index] of sources.entries()) {
              clearSounds(data[j].sounds);
              writeMarkers(items[index], a, b);
              replaceFrames(items[index], a, b, { 0: { visible: false } });
            }
          frame = a + offset;
          // Start at the bottom so extra symbol layers preserve stacking order.
          for (let j = data.length - 1; j >= 0; j--) {
            selected = items.indexOf(destinations[j]);
            pasteLayer(destinations[j], data[j], b + offset, a);
          }
          return refresh();
        }
        const source = p.keys ?? { 1: pose(p, 1) };
        const next = { ...source };
        if (!copy) for (const n of chosen) delete next[n];
        if (chosen.some((n) => next[n + offset])) {
          note(
            "A key already exists at the destination. Choose an empty frame.",
          );
          return;
        }
        if (
          marked.some(
            (n) => p.frameMarkers[n + offset] && (copy || !marked.includes(n + offset)),
          )
        ) return note("Choose an unmarked destination.");
        if (
          drawings.some(
            (n) => p.drawings[n + offset] && (copy || !drawings.includes(n + offset)),
          )
        ) return note("Choose a frame without a drawing key on this layer.");
        checkpoint("Retime keyframes");
        // Snapshot before deleting any keys so overlapping moves preserve each drawing.
        const values = drawings.map((n) => p.drawings[n]);
        if (!copy) for (const n of drawings) delete p.drawings[n];
        for (const [j, n] of drawings.entries()) p.drawings[n + offset] = values[j];
        if (!copy) clearSounds(sounds);
        placeSounds(sounds, p, offset);
        retimeMarkers(p, marked, offset, copy);
        for (const n of chosen) next[n + offset] = clone(source[n]);
        if (!next[1]) next[1] = { visible: false };
        p.keys = next;
        frame = dest;
        selected = i;
        refresh();
      };
    };
  }
}
// Flash CS6 pp. 92–94. The header toggles a column. Option-click
// isolates one layer, and a drag applies the first cell's value to a range.
let guideSource;
$("guideCommand").onclick = () => {
  $("layerMenu").close();
  checkpoint("Toggle guide layer");
  guideSource.guide = !guideSource.guide;
  refresh();
};
function layerSwitches(head, layers, name, all = false) {
  for (const [property, label] of [
    ["hidden", "Visibility"],
    ["locked", "Lock"],
    ["wire", "Outline"],
  ]) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "switch " + property;
    if (property === "wire")
      input.style.color = layers[0]?.wireColor ?? "#65baff";
    input.checked = layers.length > 0 && layers.every((p) => p[property]);
    input.indeterminate = !input.checked && layers.some((p) => p[property]);
    input.disabled = !layers.length;
    input.title = label + " · " + name;
    input.setAttribute("aria-label", input.title);
    input.onclick = (event) => {
      stop();
      checkpoint(label);
      if (!all && event.altKey) {
        const inside = new Set(layers);
        const reset = items.every((p) => !!p[property] === !inside.has(p));
        for (const p of items) p[property] = !reset && !inside.has(p);
      } else for (const p of layers) p[property] = input.checked;
      refresh();
    };
    if (!all)
      input.onpointerdown = (start) => {
        input.setPointerCapture(start.pointerId);
        const rows = Array.from($("rows").children)
          .slice(1)
          .filter((r) => !r.hidden);
        const index = rows.indexOf(head.parentElement);
        let end = index;
        input.onpointermove = (move) => {
          const hit = rows.findIndex((row) => {
            const rect = row.getBoundingClientRect();
            return move.clientY >= rect.top && move.clientY < rect.bottom;
          });
          if (hit !== -1) end = hit;
          rows.forEach((row, n) =>
            row.classList.toggle(
              "layerRange",
              n >= Math.min(index, end) && n <= Math.max(index, end),
            ),
          );
        };
        input.onpointercancel = input.onpointerup = (event) => {
          input.onpointercancel =
            input.onpointerup =
            input.onpointermove =
              null;
          for (const row of rows) row.classList.remove("layerRange");
          if (event.type === "pointercancel" || end === index) return;
          stop();
          checkpoint(label);
          const value = !input.checked;
          for (const n of interval(index, end))
            for (const p of leaves(rows[n].layerNode)) p[property] = value;
          refresh();
        };
      };
    head.append(input);
  }
}
// Use the average pitch for drag distances. Individual fitted cells can
// differ by one layout unit, which adds up across a long scrub.
function framePitch(cell) {
  const row = cell.parentElement;
  return (row.lastElementChild.getBoundingClientRect().right -
    row.children[1].getBoundingClientRect().left) / (row.children.length - 1);
}
let manualZoom = $("frameWidth").value;
const fittingTimeline = () => $("frameWidth").value === "fit";
function updateRuler() {
  const rows = $("rows"), header = rows.firstElementChild;
  if (!header?.children[1] || !rows.clientWidth) return;
  const width = framePitch(header.children[1]);
  const dense = width < (fittingTimeline() ? 18 : 10);
  rows.classList.toggle("overview", dense);
  const count = header.children.length - 1;
  const gap = 14 + String(count).length * 7;
  // The final label extends left, while intermediate labels extend right.
  const endGap = gap + String(count).length * 7;
  const step = [5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
    .find((n) => n * width >= gap) ?? count;
  for (let n = 1; n <= count; n++) {
    const cell = header.children[n];
    if (dense && (n === 1 || n === count ||
      (n % step === 0 && (count - n) * width >= endGap)))
      cell.dataset.tick = n;
    else if (cell.hasAttribute("data-tick")) delete cell.dataset.tick;
  }
}
const rulerObserver = new ResizeObserver(updateRuler);
rulerObserver.observe($("rows"));
function zoomTimeline(value) {
  const rows = $("rows");
  $("frameWidth").value = value;
  const fit = fittingTimeline();
  if (!fit) manualZoom = value;
  $("fitTimeline").setAttribute("aria-pressed", String(fit));
  $("fitTimeline").title = fit ? "Restore previous zoom" : "Fit all frames";
  rows.classList.toggle("fitTimeline", fit);
  rows.style.setProperty("--frame-width", manualZoom + "px");
  rows.classList.toggle("narrow", !fit && Number(value) < 20);
  if (fit || Number(value) < 10) $("framePreview").value = "";
  updatePreviews();
  updateRuler();
  if (fit) rows.scrollLeft = 0;
  else $("centerFrame").click();
}
$("fitTimeline").onclick = () => zoomTimeline(fittingTimeline() ? manualZoom : "fit");
$("frameWidth").onchange = () => zoomTimeline($("frameWidth").value);
$("shortRows").onchange = () =>
  $("rows").classList.toggle("short", $("shortRows").checked);
$("tintRows").onchange = () =>
  $("rows").classList.toggle("untinted", !$("tintRows").checked);
let thumbnails;
async function previewCell(cell, copy, layer, f, mode) {
  const output = document.createElement("canvas");
  output.width = 64;
  output.height = 40;
  cell.prepend(output);
  const area =
    mode === "stage"
      ? { x: 0, y: 0, w: scene.width, h: scene.height }
      : layerBounds([layer], { [items.indexOf(layer)]: pose(layer, f) });
  const scale = Math.min(60 / Math.max(1, area.w), 36 / Math.max(1, area.h));
  const container = document.createElement("div");
  const view = {
    ...copy,
    width: 64,
    height: 40,
    symbols: {
      ...copy.symbols,
      [copy.root]: { frames: root.frames, children: [layer] },
    },
  };
  const player = await createPlayer({
    container,
    images,
    project: { scene: view, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    const clip = player.root;
    clip.enter(f);
    if (!layer.sync)
      clip.children[0].enter(
        (((layer.start ?? 1) + f - 2) % copy.symbols[layer.symbol].frames) + 1,
      );
    clip.scaleX = clip.scaleY = scale;
    clip.x = 32 - (area.x + area.w / 2) * scale;
    clip.y = 20 - (area.y + area.h / 2) * scale;
    player.redraw();
    output
      .getContext("2d")
      .drawImage(container.querySelector("canvas"), 0, 0, 64, 40);
  } finally {
    player.destroy();
  }
}
function updatePreviews() {
  thumbnails?.disconnect();
  const rows = $("rows"),
    mode = $("framePreview").value;
  rows.classList.toggle("preview", !!mode);
  rows.querySelectorAll("button canvas").forEach((canvas) => canvas.remove());
  if (!mode) return;
  const copy = canvasScene();
  copy.root = path.at(-1);
  const cells = new WeakMap(),
    tracks = timelineTracks();
  thumbnails = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        target.querySelector("canvas")?.remove();
        if (isIntersecting)
          previewCell(target, copy, ...cells.get(target), mode);
      }
    },
    { root: rows },
  );
  items.forEach((layer, i) => {
    Array.from(tracks[i + 1].children).forEach((cell, f) => {
      if (f && !cell.classList.contains("blank")) {
        cells.set(cell, [layer, f]);
        thumbnails.observe(cell);
      }
    });
  });
}
$("framePreview").onchange = () => {
  if ($("framePreview").value && (fittingTimeline() || Number(manualZoom) < 10))
    zoomTimeline(Number(manualZoom) < 10 ? "20" : manualZoom);
  else {
    updatePreviews();
    updateRuler();
  }
};
// Keep the playback display list flat. The editor stores folder headers at
// insertion positions and records the containing folder on each direct child.
const timelineTracks = () =>
  Array.from($("rows").querySelectorAll(":scope > .track")).sort(
    (a, b) => a.dataset.index - b.dataset.index,
  );
let dragLayer, folderSelection, layerClipboard, selectedLayers;
const leaves = (node) =>
  node.children ? node.children.flatMap(leaves) : [node.value];
function copyBranch(node) {
  const copy = { value: clone(node.value) };
  if (node.children) copy.children = node.children.map(copyBranch);
  return copy;
}
function detachBranches(branches) {
  for (const branch of branches) {
    const siblings = branch.parent.children;
    siblings.splice(siblings.indexOf(branch), 1);
  }
}
function layerCommand(op) {
  const { tree, node, branches } = folderSelection;
  const siblings = node.parent?.children;
  const index = siblings?.indexOf(node);
  if (op === "Copy" || op === "Cut") {
    layerClipboard = {
      branches: branches.map(copyBranch),
      frames: root.frames,
    };
    if (op === "Copy")
      return note("Copied " + branches.map((b) => b.value.name).join(", "));
  }
  if (op === "Delete" || op === "Cut") {
    checkpoint(op + " layers");
    detachBranches(branches);
    const removed = new Set(branches.flatMap(leaves).map((p) => p.name));
    for (const p of items) {
      if (removed.has(p.name)) detachSoundLayer(p);
      if (removed.has(p.mask)) delete p.mask;
      if (removed.has(p.name) && p.ik) releaseBranches(p.name);
      if (boneReferences.some((key) => removed.has(p.ik?.[key]))) {
        releaseBranches(p.name);
        delete p.ik;
      }
    }
    return saveTree(tree);
  }
  const paste = op === "Paste";
  const source = paste ? layerClipboard : { branches, frames: root.frames };
  if (!source) return note("Copy a layer or folder first.");
  const copies = source.branches.map(copyBranch);
  const layers = copies.flatMap(leaves);
  if (layers.some((p) => !symbol(p) || recursive(p.symbol)))
    return note("Cannot paste missing or recursive symbols.");
  if (root.stateButton && source.frames > 4)
    return note("Button timelines have four states.");
  checkpoint(op + " layers");
  const used = new Set(items.map((p) => p.name));
  const names = new Map();
  function identify(branch) {
    const data = branch.value;
    if (branch.children) {
      data.id = crypto.randomUUID();
      for (const child of branch.children) identify(child);
    } else {
      const original = data.name;
      let suffix = 1;
      while (used.has(data.name)) data.name = original + "_copy" + suffix++;
      used.add(data.name);
      names.set(original, data.name);
    }
  }
  for (const copy of copies) {
    identify(copy);
    if (!paste && copy.children) copy.value.name += " copy";
  }
  for (const layer of layers) {
    duplicateMarkers(layer);
    if (names.has(layer.mask)) layer.mask = names.get(layer.mask);
    if (names.has(layer.motionGuide))
      layer.motionGuide = names.get(layer.motionGuide);
    if (layer.ik) {
      for (const key of armatureReferences)
        if (names.has(layer.ik[key])) layer.ik[key] = names.get(layer.ik[key]);
    }
  }
  if (paste && node.children) {
    node.children.push(...copies);
    node.value.closed = false;
  } else if (paste) siblings.splice(index, 0, ...copies);
  else {
    // Keep each duplicate in its original folder, including disjoint selections.
    for (const [i, branch] of branches.entries()) {
      const list = branch.parent.children;
      list.splice(list.indexOf(branch), 0, copies[i]);
    }
  }
  root.frames = Math.max(root.frames, source.frames);
  saveTree(tree);
}
for (const dialog of [$("folderMenu"), $("layerMenu")]) {
  const actions = document.createElement("div");
  actions.className = "bar";
  dialog.append(actions);
  for (const op of ["Copy", "Cut", "Paste", "Duplicate", "Delete"])
    button(actions, op + " layers", () => {
      dialog.close();
      layerCommand(op);
    });
}
combineMenu($("layerMenu"), () => selectedLayers);
function folderTree() {
  const folders = root.layerFolders ?? [];
  const parents = new Map(
    folders.map((f) => [f.id, { value: f, children: [] }]),
  );
  const tree = { value: {}, children: [] };
  const order = items.map((value) => ({ value }));
  for (const folder of folders.slice().reverse())
    order.splice(folder.at, 0, parents.get(folder.id));
  for (const node of order) {
    const parent = parents.get(node.value.folder) ?? tree;
    node.parent = parent;
    if (root.frontFirst) parent.children.unshift(node);
    else parent.children.push(node);
  }
  return tree;
}
function saveTree(tree) {
  const active = current();
  items.length = 0;
  root.layerFolders = [];
  function visit(parent) {
    for (const node of root.frontFirst
      ? parent.children.slice().reverse()
      : parent.children) {
      const data = node.value;
      data.folder = parent.value?.id;
      if (node.children) {
        data.at = items.length;
        root.layerFolders.push(data);
        visit(node);
      } else items.push(data);
    }
  }
  visit(tree);
  selected = items.indexOf(active);
  refresh();
}
function insertFolder(parent, index) {
  checkpoint("Insert folder");
  parent.children.splice(index, 0, {
    value: { name: "Folder", id: crypto.randomUUID() },
    children: [],
  });
  saveTree(folderSelection.tree);
}
$("rootFolder").onclick = () => {
  $("timelineMenu").close();
  insertFolder(folderSelection.tree, 0);
};
$("rootPaste").onclick = () => {
  $("timelineMenu").close();
  layerCommand("Paste");
};
$("newFolder").onclick = () => {
  $("layerMenu").close();
  const { node } = folderSelection;
  insertFolder(node.parent, node.parent.children.indexOf(node));
};
$("insideFolder").onclick = () => {
  $("folderMenu").close();
  insertFolder(folderSelection.node, 0);
};
$("renameFolder").onclick = () => {
  const name = $("folderName").value.trim();
  if (!name) return;
  checkpoint("Rename folder");
  folderSelection.node.value.name = name;
  $("folderMenu").close();
  refresh();
};
$("ungroupFolder").onclick = () => {
  const { tree, node } = folderSelection;
  checkpoint("Ungroup folder");
  const siblings = node.parent.children;
  siblings.splice(siblings.indexOf(node), 1, ...node.children);
  $("folderMenu").close();
  saveTree(tree);
};
for (const id of ["collapseFolders", "expandFolders"])
  $(id).onclick = () => {
    for (const folder of root.layerFolders)
      folder.closed = id === "collapseFolders";
    $("folderMenu").close();
    refresh();
  };
function folderRows(rows) {
  const tree = folderTree(),
    tracks = timelineTracks();
  dragLayer = null;
  const visible = [],
    picked = new Set();
  let anchor;
  function paintSelection() {
    selectedLayers = new Set(Array.from(picked).flatMap(leaves));
    for (const n of visible) {
      n.handle.classList.toggle("active", picked.has(n));
      n.handle.setAttribute("aria-pressed", String(picked.has(n)));
    }
  }
  function selectName(event, node) {
    stop();
    if (event.shiftKey && anchor) {
      picked.clear();
      for (const i of interval(visible.indexOf(anchor), visible.indexOf(node)))
        picked.add(visible[i]);
    } else {
      if (!event.ctrlKey && !event.metaKey) picked.clear();
      if (picked.has(node)) picked.delete(node);
      else picked.add(node);
      anchor = node;
    }
    paintSelection();
  }
  function selection(node) {
    if (!picked.has(node)) selectName({}, node);
    const branches = visible.filter((n) => {
      if (!picked.has(n)) return false;
      for (let parent = n.parent; parent; parent = parent.parent)
        if (picked.has(parent)) return false;
      return true;
    });
    return { tree, node, branches };
  }
  tracks[0].firstChild.firstChild.oncontextmenu = (event) => {
    event.preventDefault();
    stop();
    folderSelection = { tree, node: tree };
    showContext($("timelineMenu"), event);
  };
  function visit(node, depth, hidden) {
    const data = node.value;
    let row, head;
    if (node.children) {
      row = document.createElement("div");
      row.className = "folderRow";
      head = document.createElement("div");
      head.className = "layerHead";
      row.append(head);
      const fold = button(head, "", (event) => {
        if (event.target === arrow) {
          data.closed = !data.closed;
          refresh();
        } else selectName(event, node);
      });
      const arrow = document.createElement("span");
      arrow.className = "disclosure";
      arrow.textContent = data.closed ? "▸ " : "▾ ";
      fold.append(arrow, data.name);
      fold.setAttribute("aria-expanded", String(!data.closed));
      fold.oncontextmenu = (e) => {
        e.preventDefault();
        stop();
        folderSelection = selection(node);
        $("folderName").value = data.name;
        showContext($("folderMenu"), e);
      };
      layerSwitches(head, leaves(node), "folder " + data.name);
    } else {
      row = tracks[items.indexOf(data) + 1];
      head = row.firstChild;
      const open = head.firstChild.oncontextmenu;
      head.firstChild.oncontextmenu = (e) => {
        folderSelection = selection(node);
        open(e);
      };
    }
    row.layerNode = node;
    rows.append(row);
    row.hidden = hidden;
    const handle = head.firstChild;
    node.handle = handle;
    if (!hidden) {
      visible.push(node);
      if (data === current() || stagePicked?.has(data)) {
        anchor = node;
        picked.add(node);
      }
    }
    if (!node.children) {
      const activate = handle.onclick;
      handle.onclick = (e) => {
        if (e.shiftKey || e.ctrlKey || e.metaKey) selectName(e, node);
        else activate(e);
      };
    }
    handle.style.paddingLeft = 8 + depth * 12 + "px";
    handle.draggable = true;
    handle.ondragstart = (e) => {
      stop();
      dragLayer = selection(node).branches;
      e.dataTransfer.setData("text/plain", data.name);
    };
    handle.ondragend = () => (dragLayer = null);
    handle.ondragover = (e) => e.preventDefault();
    handle.ondrop = (e) => {
      e.preventDefault();
      if (!dragLayer || dragLayer.includes(node)) return;
      const parent = node.children && !e.shiftKey ? node : node.parent;
      for (let cursor = parent; cursor; cursor = cursor.parent)
        if (dragLayer.includes(cursor))
          return note("A folder cannot contain itself.");
      checkpoint("Reorder layers");
      detachBranches(dragLayer);
      if (parent === node) {
        node.children.push(...dragLayer);
        data.closed = false;
      } else
        parent.children.splice(parent.children.indexOf(node), 0, ...dragLayer);
      saveTree(tree);
    };
    if (node.children)
      for (const child of node.children)
        visit(child, depth + 1, hidden || data.closed);
  }
  for (const node of tree.children) visit(node, 0, false);
  stagePicked=null;
  selectionOverlay.firstElementChild.removeAttribute("d");
  paintSelection();
}
// A long exposure sheet can contain millions of empty cells. Keep all layer
// headers in the DOM for ordering and render cells near the viewport only.
let visibleTracks;
function timeline() {
  const frameFlags = new Map(Object.entries(root.labels).map(([text,n]) => [n,{type:"label",text}]));
  if (playbackRange && playbackRange[1] > root.frames)
    setPlaybackRange([Math.min(playbackRange[0], root.frames), root.frames]);
  visibleTracks?.disconnect();
  keySelection = [];
  selectedRows = [];
  const rows = $("rows"),
    sx = rows.scrollLeft,
    sy = rows.scrollTop;
  if (rows.firstElementChild) rulerObserver.unobserve(rows.firstElementChild.firstElementChild);
  rows.replaceChildren();
  const large = items.length * root.frames > 40000;
  if (large) {
    // Observe vertical proximity even when the ruler is scrolled far right.
    visibleTracks = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!target.isConnected) continue;
        if (isIntersecting && target.children.length === 1) target.renderCells();
        else if (!isIntersecting && target.children.length > 1)
          target.replaceChildren(target.firstElementChild);
      }
      if ($("framePreview").value) updatePreviews();
    }, { root: rows, rootMargin: "100px " + root.frames * 80 + "px" });
  }
  for (let i = -1; i < items.length; i++) {
    const row = document.createElement("div");
    row.className = "track";
    row.dataset.index = i;
    rows.append(row);
    const p = items[i];
    if (p?.rowHeight) row.style.setProperty("--height-factor", p.rowHeight);
    const head = document.createElement("div");
    head.className = "layerHead";
    row.append(head);
    button(
      head,
      i < 0
        ? sceneList(root).findLast((s) => s.start <= frame).name
        : (p.guide ? "⌖ " : "") + (p.layerName ?? p.name),
      () => {
        selected = i;
        refresh();
      },
      selected === i,
    );
    if (p)
      head.firstChild.oncontextmenu = (event) => {
        event.preventDefault();
        stop();
        guideSource = p;
        $("guideCommand").textContent = p.guide ? "Remove guide" : "Make guide";
        showContext($("layerMenu"), event);
      };
    head.oncontextmenu = (event) => { if (!event.defaultPrevented) head.firstChild.oncontextmenu?.(event); };
    if (p) layerSwitches(head, [p], p.name);
    else layerSwitches(head, items, "all layers", true);
    if (!p) {
      const handle = document.createElement("div");
      handle.id = "namesGrip";
      handle.title = "Resize layer names";
      head.append(handle);
      splitter(handle, head, "clientX", "--names", 140, () => 420);
    }
    function renderCells() {
      for (let f = 1; f <= root.frames; f++) {
        const mark =
          i < 0
            ? actions[f]
              ? "ƒ"
              : f === 1 || f % 5 === 0
                ? f
                : ""
            : p.keys?.[f]
              ? "◆"
              : f === (p.show?.[0] ?? 1)
                ? "●"
                : "";
        const cell = button(
          row,
          mark,
          () => {
            stop();
            selected = i;
            frame = f;
            refresh();
          },
          frame === f,
        );
        if (p && (p.keys?.[f] || f === (p.show?.[0] ?? 1))) cell.classList.add("exposureKey");
        if (i < 0) cell.oncontextmenu = (event) => {
          event.preventDefault();
          if (items.length) frameMenu(event, current() ?? items[0], Math.max(0,selected), f);
          else timelineTracks()[0].firstChild.firstChild.oncontextmenu(event);
        };
        if (i < 0 && root.stateButton)
          cell.textContent = ["", "Up", "Over", "Down", "Hit"][f];
        if (root.stateButton) cell.style.width = "58px";
        if (i < 0 && root.cues?.[f])
          cell.textContent += cuesAt(f).every((cue) => cue.guide) ? "⌖♪" : "♪";
        if (p && cueAt(f, p.name)) cell.classList.add("audioKey");
        cell.title = (i < 0 ? "Scene" : p.name) + " · " + f;
        if (p) {
          const v = pose(p, f);
          if (p.keys?.[f]?.split) cell.classList.add("motionSplit");
          if (p.keys?.[f]?.channels) cell.textContent = "◇";
          if (selectedRows.includes(i) && keySelection.includes(f)) cell.classList.add("keySelected");
          if (p.sync === "single" && p.drawings?.[f]) {
            cell.textContent = "◆";
            cell.setAttribute("aria-description", "Drawing " + p.drawings[f]);
          }
          if (!v.visible) cell.classList.add("blank");
          if (v.tween || p.track) cell.classList.add("motion");
        }
        const marker = p ? p.frameMarkers?.[f] : frameFlags.get(f);
        if (marker) markCell(cell, marker);
      }
      if (p && !p.locked) keyControls(row, p, i);
    }
    if (large && p) {
      row.renderCells = renderCells;
      visibleTracks.observe(row);
    } else renderCells();
  }
  folderRows(rows);
  updatePreviews();
  rulerObserver.observe(rows.firstElementChild.firstElementChild);
  updateRuler();
  rows.scrollLeft = fittingTimeline() ? 0 : sx;
  rows.scrollTop = sy;
}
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
function refresh() {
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
let pendingSound;
const soundEffects = {
  none: [
    [0, 1, 1],
    [1, 1, 1],
  ],
  left: [
    [0, 1, 0],
    [1, 1, 0],
  ],
  right: [
    [0, 0, 1],
    [1, 0, 1],
  ],
  ltr: [
    [0, 1, 0],
    [1, 0, 1],
  ],
  rtl: [
    [0, 0, 1],
    [1, 1, 0],
  ],
  in: [
    [0, 0, 0],
    [1, 1, 1],
  ],
  out: [
    [0, 1, 1],
    [1, 0, 0],
  ],
};
let soundPoints = soundEffects.none;
let soundZoom = 1,
  soundUnit = 1,
  audition;
function trimSeconds(key) {
  return +$("sound-" + key).value / soundUnit;
}
// Studio decodes and mixes on a 44.1 kHz timeline. Samples refer to
// that grid, even when a file was recorded at another sample rate.
const mixRate = 44100;
const cursor = $("soundCursor");
function snapSound(seconds) {
  const mode = $("soundSnap").value;
  const rate = mode === "frame" ? scene.fps : mixRate;
  return mode === "free" ? seconds : Math.round(seconds * rate) / rate;
}
function cursorTime() {
  return cursor.value === "" ? null : snapSound(cursor.valueAsNumber / soundUnit);
}
function positionSound(seconds) {
  cursor.value = seconds === null ? "" : +(seconds * soundUnit).toFixed(9);
  paintEnvelope();
}
cursor.oninput = paintEnvelope;
cursor.onchange = $("soundSnap").onchange = () => positionSound(cursorTime());
$("soundRuler").onclick = (event) => {
  const box = $("soundRuler").getBoundingClientRect();
  const asset = pendingSound ?? scene.sounds[$("sounds").value];
  positionSound(snapSound((event.clientX - box.left) * asset.duration / box.width));
};
function soundTime(unit) {
  const start = trimSeconds("start"),
    end = trimSeconds("end"),
    seek = cursorTime();
  soundUnit = { Seconds: 1, Frames: scene.fps, Samples: mixRate }[unit];
  const suffix = { Seconds: "s", Frames: "fr", Samples: "samples" }[unit];
  $("sound-start").value = start * soundUnit;
  $("sound-end").value = end * soundUnit;
  for (const name of ["Seconds", "Frames", "Samples"])
    $("sound" + name).setAttribute("aria-pressed", String(name === unit));
  $("soundIn").textContent = "Trim start (" + suffix + ")";
  $("soundOut").textContent = "Trim end (" + suffix + ")";
  $("soundSeek").textContent = "Play from (" + suffix + ")";
  cursor.step = unit === "Seconds" ? "0.001" : "1";
  positionSound(seek);
}
function zoomSound(factor) {
  const viewport = $("soundView");
  const center = viewport.scrollLeft + viewport.clientWidth / 2;
  soundZoom *= factor;
  paintEnvelope();
  viewport.scrollLeft = center * factor - viewport.clientWidth / 2;
}
for (const unit of ["Seconds", "Frames", "Samples"])
  $("sound" + unit).onclick = () => soundTime(unit);
$("soundZoomIn").onclick = () => zoomSound(2);
$("soundZoomOut").onclick = () => zoomSound(0.5);

function paintEnvelope() {
  const asset = pendingSound ?? scene.sounds?.[$("sounds").value];
  if (!asset) return;
  $("soundScale").style.width = soundZoom * 100 + "%";
  $("soundZoomOut").disabled = soundZoom === 1;
  $("soundZoomIn").disabled = soundZoom === 8;
  const ticks = soundZoom * 4;
  $("soundRuler").replaceChildren(
    ...Array.from({ length: ticks + 1 }, (_, i) => {
      const mark = document.createElement("span");
      mark.textContent = String(
        +((i / ticks) * asset.duration * soundUnit).toFixed(3),
      );
      return mark;
    }),
  );
  const width = 512 * soundZoom;
  $("wave").width = width;
  const ctx = $("wave").getContext("2d");
  ctx.fillStyle = "#7fe7da70";
  const step = width / asset.peaks.length;
  asset.peaks.forEach((v, i) =>
    ctx.fillRect(i * step, 50 - 49 * v, step - 1, Math.max(1, 98 * v)),
  );
  const left = (width * trimSeconds("start")) / asset.duration;
  const right = (width * trimSeconds("end")) / asset.duration;
  ctx.fillStyle = "#0009";
  ctx.fillRect(0, 0, left, 100);
  ctx.fillRect(right, 0, width, 100);
  ctx.fillRect(0, 42, width, 16);
  ctx.fillStyle = "#eef3f8";
  for (const edge of [left, right]) {
    ctx.fillRect(edge - 1, 0, 2, 100);
    ctx.fillRect(Math.max(0, Math.min(width - 10, edge - 5)), 44, 10, 12);
  }
  const pan = +$("sound-pan").value / 100;
  for (const index of [1, 2]) {
    const color = index === 1 ? "#ffb863" : "#c3a6ff";
    const level = Math.min(1, 1 + (index === 1 ? -pan : pan));
    const x = (p) => left + (right - left) * p[0];
    // The handles always represent the editable gain. The dotted trace
    // shows attenuation from the pan control even for a fully muted side.
    const y = (p, gain) =>
      index === 1 ? 38 - 31 * p[index] * gain : 62 + 31 * p[index] * gain;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    if (level < 1) {
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (const p of soundPoints) ctx.lineTo(x(p), y(p, level));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    for (const p of soundPoints) ctx.lineTo(x(p), y(p, 1));
    ctx.stroke();
    for (const p of soundPoints) {
      const px = Math.max(5, Math.min(width - 5, x(p))),
        py = y(p, 1);
      ctx.fillStyle = "#111820";
      ctx.fillRect(px - 5, py - 5, 10, 10);
      ctx.fillStyle = color;
      ctx.fillRect(px - 3, py - 3, 6, 6);
    }
  }
  const seek = cursorTime();
  if (seek !== null) {
    ctx.fillStyle = "#7fe7da";
    ctx.fillRect((width * seek) / asset.duration, 0, 2, 100);
  }
}

// Capture the pointer on the canvas so a handle can be pulled outside to
// remove it. Keep the dialog layout stable until the gesture is committed.
$("wave").onpointerdown = (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  const wave = $("wave");
  const asset = pendingSound ?? scene.sounds[$("sounds").value];
  const duration = asset.duration;
  const start = trimSeconds("start"),
    end = trimSeconds("end");
  if (!(start < end)) return;
  const seconds = (e) => {
    const r = wave.getBoundingClientRect();
    return ((e.clientX - r.left) * duration) / r.width;
  };
  const height = (e) => {
    const r = wave.getBoundingClientRect();
    return ((e.clientY - r.top) * 100) / r.height;
  };
  const pos = seconds(event),
    y = height(event);
  const tolerance = (9 * duration) / wave.getBoundingClientRect().width;
  const original = clone(soundPoints);
  const trim = y >= 42 && y <= 58;
  const edge = Math.abs(pos - start) < Math.abs(pos - end) ? "start" : "end";
  const channel = y < 50 ? 1 : 2;
  const level = (e) =>
    Math.max(
      0,
      Math.min(
        1,
        Math.round(
          (100 * (channel === 1 ? 38 - height(e) : height(e) - 62)) / 31,
        ) / 100,
      ),
    );
  const local = (e) => (snapSound(seconds(e)) - start) / (end - start);
  let index;
  if (trim) {
    if (Math.abs(pos - trimSeconds(edge)) > tolerance) return;
  } else {
    const time = local(event);
    index = -1;
    let nearest = tolerance;
    for (const [i, p] of soundPoints.entries()) {
      const distance = Math.abs(p[0] - time) * (end - start);
      if (distance <= nearest) {
        index = i;
        nearest = distance;
      }
    }
    if (index < 0) {
      if (time <= 0 || time >= 1 || soundPoints.length >= 8) return;
      index = soundPoints.findIndex((p) => p[0] > time);
      const a = soundPoints[index - 1],
        b = soundPoints[index];
      // Interpolate the untouched channel so adding a handle is neutral.
      const point = a.map(
        (v, k) => v + ((b[k] - v) * (time - a[0])) / (b[0] - a[0]),
      );
      point[channel] = level(event);
      soundPoints.splice(index, 0, point);
      paintEnvelope();
    }
  }
  const interior = index > 0 && index < soundPoints.length - 1;
  wave.setPointerCapture(event.pointerId);
  wave.onpointermove = (move) => {
    if (trim) {
      const t = snapSound(seconds(move));
      if (
        $("soundSnap").value !== "free" &&
        (edge === "start" ? t >= end : t <= start)
      ) return;
      const v =
        edge === "start"
          ? Math.min(end - 1 / mixRate, Math.max(0, t))
          : Math.max(start + 1 / mixRate, Math.min(duration, t));
      $("sound-" + edge).value = v * soundUnit;
    } else {
      if (interior) {
        const before = soundPoints[index - 1][0],
          after = soundPoints[index + 1][0];
        const time = local(move);
        if ($("soundSnap").value === "free") {
          const gap = Math.min(0.001, (after - before) / 3);
          soundPoints[index][0] = Math.max(before + gap, Math.min(after - gap, time));
        } else if (time > before && time < after) soundPoints[index][0] = time;
      }
      soundPoints[index][channel] = level(move);
    }
    paintEnvelope();
  };
  wave.onpointerup = wave.onpointercancel = (up) => {
    wave.onpointermove = wave.onpointerup = wave.onpointercancel = null;
    if (up.type === "pointercancel") {
      soundPoints = original;
      $("sound-start").value = start * soundUnit;
      $("sound-end").value = end * soundUnit;
    } else if (!trim) {
      const r = wave.getBoundingClientRect();
      const view = $("soundView").getBoundingClientRect();
      if (
        interior &&
        (up.clientY < r.top ||
          up.clientY > r.bottom ||
          up.clientX < view.left ||
          up.clientX > view.right)
      )
        soundPoints.splice(index, 1);
      $("sound-effect").value = "custom";
    }
    editEnvelope();
  };
};

function editEnvelope() {
  const rows = $("soundPoints");
  rows.replaceChildren();
  $("soundEnvelope").hidden = $("sound-effect").value !== "custom";
  $("soundAdd").disabled = soundPoints.length >= 8;
  soundPoints.forEach((point, i) => {
    const fixed = i === 0 || i === soundPoints.length - 1;
    point.forEach((value, column) => {
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "100";
      input.step = "any";
      input.value = String(+(value * 100).toFixed(5));
      input.disabled = fixed && column === 0;
      input.setAttribute(
        "aria-label",
        ["Time", "Left", "Right"][column] + " percent " + (i + 1),
      );
      input.oninput = () => {
        point[column] = input.valueAsNumber / 100;
        paintEnvelope();
      };
      rows.append(input);
    });
    button(rows, "Remove", () => {
      soundPoints.splice(i, 1);
      editEnvelope();
    }).disabled = fixed;
  });
  paintEnvelope();
}
$("soundAdd").onclick = () => {
  let gap = 1;
  for (let i = 2; i < soundPoints.length; i++)
    if (
      soundPoints[i][0] - soundPoints[i - 1][0] >
      soundPoints[gap][0] - soundPoints[gap - 1][0]
    )
      gap = i;
  soundPoints.splice(
    gap,
    0,
    soundPoints[gap].map((v, k) => (v + soundPoints[gap - 1][k]) / 2),
  );
  editEnvelope();
};
$("sound-effect").onchange = () => {
  soundPoints = clone(soundEffects[$("sound-effect").value] ?? soundPoints);
  editEnvelope();
};
for (const id of ["sound-start", "sound-end", "sound-pan"])
  $(id).oninput = paintEnvelope;

const cuesAt = (time) => [].concat(root.cues?.[time] ?? []);
const cueAt = (time, layer) =>
  cuesAt(time).find((cue) => (cue.layer ?? "") === layer);
const soundLayer = () => $("soundLayer").value;

function writeCue(time, layer, value) {
  const list = cuesAt(time);
  const index = list.findIndex((cue) => (cue.layer ?? "") === layer);
  if (index >= 0) list.splice(index, 1);
  if (value) list.splice(index < 0 ? list.length : index, 0, value);
  root.cues ??= {};
  if (list.length) root.cues[time] = list.length === 1 ? list[0] : list;
  else delete root.cues[time];
}

// Keep a deleted visual layer's audio independently editable. Avoid
// attaching it to a new instance if the same name is later reused.
function detachSoundLayer(p) {
  const tracks = cueTracks(root.cues ?? {});
  if (!tracks.has(p.name)) return;
  let name = p.name + " · audio";
  while (tracks.has(name)) name += " +";
  for (const cue of Object.values(tracks.get(p.name))) {
    cue.layer = name;
    if (p.guide) cue.guide = true;
  }
}

function selectSoundTrack() {
  if (pendingSound || !$("sounds").length) return;
  $("sounds").value =
    cueAt(frame, soundLayer())?.id ?? streamCut()?.cue.id ?? $("sounds").value;
  showAudio($("sounds").value);
}
$("soundLayer").onchange = selectSoundTrack;

// Count authored cues in every definition. Repeated instances share a
// timeline and must not inflate the library reference count.
function soundUses(id) {
  return Object.values(scene.symbols)
    .flatMap((def) => Object.values(def.cues ?? {}).flat())
    .filter((cue) => cue.id === id);
}
function streamCut() {
  if (root.stateButton) return;
  const cues = cueTracks(root.cues ?? {}).get(soundLayer()) ?? {};
  const key = Object.keys(cues)
    .map(Number)
    .findLast((n) => n <= frame);
  const cue = cues[key];
  if (cue?.mode !== "stream" || key === frame || cue.loop) return;
  const [begin, end] = cue.segment ?? [0, (cue.end - cue.start) * cue.plays];
  const cut = begin + (frame - key) / scene.fps;
  if (cut < end) return { cue, begin, cut, end };
}
function finishSound() {
  $("soundDialog").close();
  refresh();
}
$("splitSound").onclick = () => {
  const { cue, begin, cut, end } = streamCut();
  checkpoint("Split sound");
  cue.segment = [begin, cut];
  writeCue(frame, soundLayer(), { ...clone(cue), segment: [cut, end] });
  finishSound();
};
$("removeSound").onclick = () => {
  checkpoint("Remove sound");
  writeCue(frame, soundLayer());
  finishSound();
};
$("moveSound").onclick = () => {
  const to = $("moveSoundFrame").valueAsNumber;
  const last = root.stateButton ? 3 : root.frames;
  if (!Number.isInteger(to) || to < 1 || to > last || cueAt(to, soundLayer())) {
    $("soundStatus").textContent =
      "Choose an empty sound frame from 1 to " + last + ".";
    return;
  }
  checkpoint("Move sound");
  writeCue(to, soundLayer(), cueAt(frame, soundLayer()));
  writeCue(frame, soundLayer());
  frame = to;
  finishSound();
};
let audioRequest,
  rememberedSync = "event";
function newSoundCue(asset) {
  return {
    mode: root.stateButton ? "event" : rememberedSync,
    volume: 1,
    plays: 1,
    start: 0,
    end: asset.duration,
  };
}
function putSound(asset, id, target) {
  if (root.stateButton && target?.frame === 4)
    return note("Hit defines the pointer area. Use Up, Over or Down for sound.");
  if (target && cueAt(target.frame, target.layer ?? "")) {
    note("This frame already has a cue. Use Audio to replace it.");
    return;
  }
  const existing =
    id ||
    Object.keys(scene.sounds ?? {}).find(
      (key) => scene.sounds[key].bytes === asset.bytes,
    );
  if (existing && !target) return note("This sound is already in the Library.");
  const key = existing ?? crypto.randomUUID();
  checkpoint("Import sound");
  scene.sounds ??= {};
  scene.sounds[key] ??= asset;
  if (target) {
    frame = target.frame;
    selected = items.findIndex((p) => p.name === target.layer);
    writeCue(frame, target.layer ?? "", {
      id: key, ...newSoundCue(asset), layer: target.layer,
    });
  }
  refresh();
  note(
    target ? "Sound placed at frame " + frame + "." : "Sound added to Library.",
  );
}
$("libraryAudio").onclick = () => $("librarySoundFile").click();
$("librarySoundFile").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  importSound(file, "library");
};
const soundType = "application/x-studio-sound";
$("work").addEventListener("dragover", (e) => {
  if (
    e.dataTransfer.types.some((type) => type === soundType || type === "Files")
  )
    e.preventDefault();
});
$("work").addEventListener(
  "drop",
  (e) => {
    const zone = e.target.closest("#surface,#rows,#assets");
    if (!zone || !e.dataTransfer) return;
    const file = e.dataTransfer.files[0];
    const id = e.dataTransfer.getData(soundType);
    if (!file && !Object.hasOwn(scene.sounds ?? {}, id)) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    if (file && !/\.(wav|mp3)$/i.test(file.name))
      return note("Choose a WAV or MP3 sound.");
    const row = e.target.closest(".track");
    const layer = items[row?.dataset.index];
    if (layer?.locked) return note("Unlock this layer before adding sound.");
    const cell = e.target.closest(".track > button");
    const target =
      zone.id === "assets"
        ? null
        : {
            frame: cell ? Array.from(row.children).indexOf(cell) : frame,
            layer: layer?.name,
          };
    if (file) importSound(file, "library", target);
    else putSound(scene.sounds[id], id, target);
  },
  true,
);
function soundOptions() {
  const mode = $("sound-mode").value;
  $("soundLoop").disabled = mode === "stop";
  const looping = $("soundLoop").checked && mode !== "stop";
  $("sound-plays").disabled = looping;
  $("soundExtend").disabled = mode !== "stream" || looping;
}
$("sound-mode").onchange = $("soundLoop").onchange = soundOptions;

function replaceLibrarySound(id, asset) {
  const uses = soundUses(id);
  for (const cue of uses) {
    const length = (Math.min(asset.duration, cue.end) - cue.start) * cue.plays;
    if (length <= 0 || (cue.segment && cue.segment[1] > length))
      throw Error("Replacement is too short for an existing trim or split.");
  }
  checkpoint("Replace sound");
  scene.sounds[id] = asset;
  for (const cue of uses)
    if (cue.end > asset.duration) cue.end = asset.duration;
  finishSound();
}
function showAudio(id) {
  stopAudition();
  soundZoom = 1;
  const asset = pendingSound ?? scene.sounds[id];
  const cue = cueAt(frame, soundLayer());
  const config = cue?.id === id ? { ...cue } : newSoundCue(asset);
  if (root.stateButton && config.mode === "stream") config.mode = "event";
  for (const key of ["mode", "volume", "plays", "start", "end"])
    $("sound-" + key).value = config[key];
  soundUnit = 1;
  cursor.value = "";
  $("soundSnap").value = "free";
  soundTime("Seconds");
  $("sound-guide").checked = !!config.guide;
  $("soundLoop").checked = !!config.loop;
  $("soundExtend").checked = false;
  soundOptions();
  $("sound-pan").value = (config.pan ?? 0) * 100;
  soundPoints = clone(config.envelope ?? soundEffects.none);
  $("sound-effect").value =
    Object.keys(soundEffects).find(
      (key) =>
        JSON.stringify(soundEffects[key]) === JSON.stringify(soundPoints),
    ) ?? "custom";
  editEnvelope();
  $("soundLibrary").hidden = !id;
  $("soundUses").textContent = "Cue uses · " + soundUses(id).length;
  const split = streamCut()?.cue.id === id;
  const placed = cue?.id === id;
  $("soundPlacement").hidden = !split && !placed;
  $("splitSound").hidden = !split;
  $("moveSound").hidden =
    $("moveSoundFrame").hidden =
    $("removeSound").hidden =
      !placed;
  $("moveSoundFrame").max = root.stateButton ? 3 : root.frames;
  $("moveSoundFrame").value = frame;
  $("soundStatus").textContent =
    asset.name +
    "  ·  " +
    asset.duration.toFixed(2) +
    " s" +
    (config.segment
      ? "  ·  Segment " +
        config.segment.map((t) => +t.toFixed(5)).join("–") +
        " s"
      : "");
  $("assignSound").disabled = !!root.stateButton && frame === 4;
}
$("audio").onclick = () => {
  stop();
  $("soundHeading").textContent = root.stateButton
    ? "Button sound · " + ["", "Up", "Over", "Down", "Hit (silent)"][frame]
    : "Frame audio";
  $("sound-mode").querySelector('[value="stream"]').disabled = !!root.stateButton;
  pendingSound = null;
  $("soundStatus").textContent = "";
  $("wave").getContext("2d").clearRect(0, 0, 512, 100);
  $("assignSound").disabled = true;
  $("soundLibrary").hidden = $("soundPlacement").hidden = true;
  $("soundEnvelope").hidden = true;
  $("sound-effect").value = "none";
  $("sound-pan").value = 0;
  soundPoints = clone(soundEffects.none);
  $("sounds").replaceChildren();
  for (const [id, data] of Object.entries(scene.sounds ?? {}))
    $("sounds").add(new Option(data.name, id));
  const picker = $("soundLayer");
  picker.replaceChildren(new Option("Timeline", ""));
  const tracks = cueTracks(root.cues ?? {});
  for (const p of items) {
    const option = new Option(p.layerName ?? p.name, p.name);
    option.disabled = !!p.locked;
    picker.add(option);
    tracks.delete(p.name);
  }
  for (const layer of tracks.keys())
    if (layer) picker.add(new Option(layer, layer));
  const first = cuesAt(frame)[0]?.layer;
  const target = current()?.name ?? first;
  for (const option of picker.options)
    if (option.value === target && !option.disabled) option.selected = true;
  selectSoundTrack();
  $("soundDialog").showModal();
  $("soundView").scrollLeft = 0;
};
$("soundDialog").addEventListener("close", () => {
  audioRequest = null;
});
$("sounds").onchange = () => {
  audioRequest = null;
  pendingSound = null;
  showAudio($("sounds").value);
};
$("soundFile").onchange = $("replaceSound").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  importSound(file, e.target.id);
};
async function importSound(file, action, target) {
  const request = (audioRequest = {});
  const timeline = root;
  const replace = action === "replaceSound";
  const id = $("sounds").value;
  try {
    if (
      4 * Math.ceil(file.size / 3) +
        new Blob([serializeProject()]).size -
        (replace ? scene.sounds[id].bytes.length : 0) >
      64 * 1024 * 1024
    )
      throw Error("Audio exceeds the local project size limit.");
    const bytes = await file.arrayBuffer();
    const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(
      bytes.slice(0),
    );
    if (request !== audioRequest || timeline !== root) return;
    const peaks = Array(128).fill(0);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) {
        const index = Math.floor((128 * i) / samples.length);
        peaks[index] = Math.max(peaks[index], Math.abs(samples[i]));
      }
    }
    let raw = "";
    for (let i = 0; i < bytes.byteLength; i += 32768)
      raw += String.fromCharCode(...new Uint8Array(bytes.slice(i, i + 32768)));
    const asset = {
      name: file.name,
      duration: buffer.duration,
      peaks,
      bytes: btoa(raw),
    };
    if (action === "library") return putSound(asset, null, target);
    if (replace) return replaceLibrarySound(id, asset);
    pendingSound = asset;
    $("sounds").selectedIndex = -1;
    showAudio("");
  } catch (error) {
    if (request === audioRequest) {
      if (action === "library") note("Sound import failed. " + error.message);
      else $("soundStatus").textContent = "Import failed. " + error.message;
    }
  }
}
function draftCue(asset) {
  const start = Math.max(0, trimSeconds("start")),
    end = Math.min(asset.duration, trimSeconds("end"));
  if (start >= end) {
    $("soundStatus").textContent = "Trim end must follow start.";
    return;
  }

  const pan = +$("sound-pan").value / 100;
  if (
    Math.abs(pan) > 1 ||
    soundPoints.some(
      (p, i) =>
        p.some((v) => !Number.isFinite(v) || v < 0 || v > 1) ||
        (i && p[0] <= soundPoints[i - 1][0]),
    )
  ) {
    $("soundStatus").textContent =
      "Use increasing times and levels from 0 to 100%. Pan must be between −100 and 100.";
    return;
  }
  const plays = Math.max(1, Math.min(99, Math.round(+$("sound-plays").value)));
  const current = cueAt(frame, soundLayer());
  const mode = $("sound-mode").value;
  const loop = mode !== "stop" && $("soundLoop").checked;
  const segment =
    !loop &&
    mode === "stream" &&
    current?.id === $("sounds").value &&
    current.segment;
  if (segment && segment[1] > (end - start) * plays) {
    $("soundStatus").textContent =
      "The trim or play count is too short for this split.";
    return;
  }
  return {
    mode,
    ...(loop ? { loop: true } : {}),
    ...(soundLayer() ? { layer: soundLayer() } : {}),
    ...(segment ? { segment } : {}),
    ...(pan ? { pan } : {}),
    ...($("sound-effect").value === "none" ? {} : { envelope: soundPoints }),
    start,
    end,
    volume: Math.max(0, Math.min(1, +$("sound-volume").value)),
    plays,
  };
}
function stopAudition() {
  audition?.close();
  audition = null;
  $("soundPlay").disabled = false;
  $("soundStop").disabled = true;
}
$("soundDialog").addEventListener("close", stopAudition);
$("soundStop").onclick = stopAudition;
$("soundPlay").onclick = async () => {
  const asset = pendingSound ?? scene.sounds[$("sounds").value];
  const cue = draftCue(asset);
  if (!cue) return;
  // Seek only the audition. Preserve the cue's trim, loop phase and any
  // stream split, including a split crossing the end of a play.
  const span = cue.end - cue.start;
  let [begin, finish] = cue.segment ?? [0, span * cue.plays];
  const seek = cursorTime();
  if (seek !== null) {
    const phase = seek - cue.start;
    let offset = Math.floor(begin / span) * span + phase;
    if (offset < begin) offset += span;
    if (phase < 0 || phase >= span || offset >= finish) {
      $("soundStatus").textContent = "Choose a position inside this trimmed segment or clear Play from.";
      return;
    }
    begin = offset;
  }
  const context = (audition = new AudioContext());
  $("soundPlay").disabled = true;
  $("soundStop").disabled = false;
  try {
    const bytes = Uint8Array.from(atob(asset.bytes), (c) => c.charCodeAt(0));
    const buffer = await context.decodeAudioData(bytes.buffer);
    if (audition !== context) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = !!cue.loop || cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    connectCue(source, context.destination, cue, context.currentTime, begin);
    source.onended = () => {
      if (audition === context) stopAudition();
    };
    source.start(
      0,
      cue.start + (begin % (cue.end - cue.start)),
      cue.loop ? undefined : finish - begin,
    );
  } catch (error) {
    if (audition === context) {
      stopAudition();
      $("soundStatus").textContent = "Sound preview failed. " + error.message;
    }
  }
};
$("assignSound").onclick = () => {
  const id = pendingSound ? crypto.randomUUID() : $("sounds").value;
  const asset = pendingSound ?? scene.sounds[id];
  const cue = draftCue(asset);
  if (!cue) return;
  let last = root.frames;
  if (!$("soundExtend").disabled && $("soundExtend").checked) {
    const duration = cue.segment
      ? cue.segment[1] - cue.segment[0]
      : (cue.end - cue.start) * cue.plays;
    last = Math.max(last, frame - 1 + Math.ceil(duration * scene.fps - 1e-8));
    if (last > 2000) {
      $("soundStatus").textContent =
        "Stream exceeds the 2,000 frame timeline limit.";
      return;
    }
  }
  if (!root.stateButton && (cue.mode === "stream" || cue.mode === "event"))
    rememberedSync = cue.mode;
  checkpoint("Assign sound");
  root.frames = last;
  scene.sounds ??= {};
  scene.sounds[id] = asset;
  if ($("sound-guide").checked) cue.guide = true;
  writeCue(frame, soundLayer(), { id, ...cue });
  selected = items.findIndex((p) => p.name === soundLayer());
  $("soundDialog").close();
  refresh();
};
$("cue").onchange = (e) => {
  checkpoint("Set sound cue");
  writeCue(frame, "", +e.target.value);
  note("Sound plays after the first click in Test Movie or the published app.");
  refresh();
};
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
      check.checked = layer === current() || (selectedLayers.has(layer) && !layer.locked);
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
  if (guideDrag && e.key === "Escape") return renderGuides();
  if ((e.ctrlKey || e.metaKey) && e.key === "'") {
    e.preventDefault();
    return $("grid").click();
  }
  if (tool === "bone" && e.key === "Escape") return choose("select");
  if (drag?.pull && e.key === "Escape") return $("surface").onpointercancel();
  if (selectionGesture && e.key==="Escape") return choose("select");
  if (selectionGesture?.polygon && e.key==="Enter") {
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
    scrubEnabled = !scrubEnabled;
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
    scrub: scrubEnabled ? "Disable sound scrubbing" : "Enable sound scrubbing",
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
  const limits = keySelection.length > 1
    ? [Math.min(...keySelection), Math.max(...keySelection)]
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
    paint();
    document.querySelectorAll(".track").forEach((row) => {
      row.querySelector(":scope > button.active")?.classList.remove("active");
      row.children[frame]?.classList.add("active");
    });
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
  const chosen = selectedRows.includes(selected) ? new Set(selectedRows.map(i => items[i])) : selectedLayers;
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
    folderSelection = { tree, node, branches: p ? [node] : [] };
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
  command("Paste", () => edit("Paste"), !layerClipboard);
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
function inkSettings() {
  return { width: 2, pattern: "", ...doc.inkBottle };
}
function bucketSettings() {
  return {
    gap: "0",
    gradient: "",
    endColor: "#ffffff",
    angle: 0,
    lock: "off",
    ...doc.bucket,
  };
}
function paintControls() {
  const inkTool = tool === "inkBottle";
  const s = inkTool ? inkSettings() : bucketSettings();
  const set = (k, v) => {
    s[k] = v;
    doc[tool] = s;
  };
  field(
    inkTool ? "Ink Bottle color" : "Bucket color",
    $("paint").value,
    (v) => ($("paint").value = v),
    "color",
  );
  if (inkTool) {
    field(
      "Ink Bottle width",
      s.width,
      (v) => set("width", Math.max(0.1, Math.min(v, 200))),
      "number",
    );
    options(
      "Ink Bottle style",
      s.pattern,
      { "": "Solid", dash: "Dashed", dot: "Dotted" },
      (v) => set("pattern", v),
    );
    return;
  }
  options(
    "Gap size",
    s.gap,
    {
      0: "Don’t close gaps",
      2: "Small · 2 px",
      4: "Medium · 4 px",
      8: "Large · 8 px",
    },
    (v) => set("gap", v),
  );
  options(
    "Bucket style",
    s.gradient,
    {
      "": "Solid",
      linear: "Linear gradient",
      radial: "Radial gradient",
      ...(s.bitmapFill ? { bitmap: "Sampled bitmap" } : {}),
    },
    (v) => {
      delete s.axis;
      set("gradient", v);
    },
  );
  if (s.gradient) {
    options("Lock sampled fill", s.lock, { off: "Off", on: "On" }, (v) =>
      set("lock", v),
    );
    if (s.gradient !== "bitmap")
      field("Bucket end color", s.endColor, (v) => set("endColor", v), "color");
    if (s.gradient === "linear")
      field(
        "Bucket angle",
        s.angle,
        (v) => {
          delete s.axis;
          set("angle", v);
        },
        "number",
      );
  }
}
function mapAxis(axis, m) {
  return axis.map(([x, y]) => {
    const p = m.transformPoint({ x, y });
    return [p.x, p.y];
  });
}
function samplePaint(d, m, line) {
  if (line) {
    $("paint").value = d.points ? d.fill : (d.lineColor ?? "#000000");
    doc.inkBottle = {
      width: d.points ? d.stroke : d.outline,
      pattern: d.pattern ?? "",
      lineCap: d.lineCap,
      lineJoin: d.lineJoin,
      miterLimit: d.miterLimit,
      lineScaleMode: d.lineScaleMode,
    };
    return choose("inkBottle");
  }
  $("paint").value = d.fill;
  const s = { gap: bucketSettings().gap, lock: "on" };
  if (d.bitmapFill) {
    s.gradient = "bitmap";
    const f = (s.bitmapFill = clone(d.bitmapFill));
    if (!f.locked) {
      const pos = m.transformPoint(f);
      f.x = pos.x;
      f.y = pos.y;
      f.rotation += (Math.atan2(m.b, m.a) * 180) / Math.PI;
      f.w *= Math.hypot(m.a, m.b);
      f.h *= Math.hypot(m.c, m.d);
    }
  } else if (d.gradient) {
    s.gradient = d.gradient;
    s.stops = clone(d.gradientStops);
    s.focal = d.gradientFocal;
    s.axis = mapAxis(gradientAxis(d), m);
    s.endColor = d.endColor ?? "#ffffff";
    s.angle = d.angle ?? 0;
  }
  doc.bucket = s;
  choose("bucket");
}
function applyBucket(d, m) {
  const s = bucketSettings();
  d.fill = $("paint").value;
  delete d.gradient;
  delete d.gradientStops;
  delete d.gradientFocal;
  delete d.gradientAxis;
  delete d.bitmapFill;
  if (s.gradient === "bitmap") {
    d.bitmapFill = { ...s.bitmapFill, locked: s.lock === "on" };
  } else if (s.gradient) {
    d.gradient = s.gradient;
    d.gradientFocal = s.focal;
    if (s.stops) {
      d.gradientStops = clone(s.stops);
      d.gradientStops[0].color = d.fill;
      d.gradientStops.at(-1).color = s.endColor;
    }
    d.angle = s.angle;
    d.endColor = s.endColor;
    if (s.lock === "on") {
      if (!s.axis) {
        s.axis = mapAxis(gradientAxis(d), m);
        doc.bucket = s;
      }
      d.gradientAxis = mapAxis(s.axis, m.inverse());
    }
  }
}
function applyInk(d) {
  const s = inkSettings();
  d.pattern = s.pattern;
  for (const key of ["lineCap", "lineJoin", "miterLimit", "lineScaleMode"])
    d[key] = s[key];
  if (d.points) {
    d.stroke = s.width;
    d.fill = $("paint").value;
    delete d.gradient;
    delete d.profile;
  } else {
    d.outline = s.width;
    d.lineColor = $("paint").value;
  }
}
// Filling a nearly closed Pen path uses SVG's implicit fill closure, leaving
// the original open stroke and its editable anchors unchanged.
function bucketGap(d, m, local) {
  const pencil = d.pencilMode;
  if (!pencil && !(d.anchors && d.openPath)) return false;
  const vertices = pencil ? d.points.map(([x, y]) => [x*d.w, y*d.h]) : d.anchors.map((n) => n.at);
  const svg = pencil ? "M" + vertices.join("L") + "Z" : d.art[0][6];
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe.isPointInPath(new Path2D(svg), local.x, local.y)) return false;
  const [a, b] = mapAxis([vertices[0], vertices.at(-1)], m);
  if (
    !d.penClosed &&
    Math.hypot(a[0] - b[0], a[1] - b[1]) > Number(bucketSettings().gap)
  )
    return "wide";
  return svg;
}
function usePaintTool({ x, y }) {
  const poses = resolvedPoses();
  for (let i = items.length - 1; i >= 0; i--) {
    const p = items[i],
      d = symbol(p);
    if (
      p.locked ||
      p.hidden ||
      !poses[i].visible ||
      ![
        "rect",
        "ellipse",
        "circle",
        "paint",
        "polystar",
        "path",
        "pencil",
        "line",
      ].includes(d.kind)
    )
      continue;
    const m = placementMatrix(poses[i], p);
    const local = m.inverse().transformPoint({ x, y });
    if (!Number.isFinite(local.x)) continue;
    const gap = tool === "bucket" && bucketGap(d, m, local);
    if (gap === "wide") return note("Opening exceeds the selected gap size.");
    const line = tool !== "bucket" && hasArtwork(p, "lines", local.x, local.y);
    if (!line && !gap && !hasArtwork(p, "fills", local.x, local.y)) continue;
    if (tool === "eyedropper") return samplePaint(d, m, line);
    checkpoint("Apply paint");
    selected = i;
    let target = d;
    if (gap && d.points) {
      const id = "fill" + crypto.randomUUID().slice(0, 6);
      target = scene.symbols[id] = {
        kind: "path",
        frames: 1,
        w: d.w,
        h: d.h,
        art: [["vector", 0, 0, d.w, d.h, "", gap]],
      };
      items.splice(i, 0, { ...clone(p), symbol: id, name: id });
    } else if (items.some((q) => q !== p && q.symbol === p.symbol)) {
      p.symbol = "shape" + crypto.randomUUID().slice(0, 6);
      target = scene.symbols[p.symbol] = clone(d);
    }
    if (tool === "inkBottle") applyInk(target);
    else {
      if (gap) target.openPath = false;
      if (target.recognized) target.fillOpacity = 1;
      applyBucket(target, m);
    }
    updateArt(target);
    refresh();
    return;
  }
  note("Click an editable fill or stroke.");
}
const brushSizing = {
  screen: "Fixed screen size",
  stage: "Zoom size with Stage",
};
function eraserSettings() {
  return {
    size: 24,
    mode: "normal",
    shape: "round",
    pressure: "off",
    angle: 0,
    sizing: "screen",
    ...doc.eraser,
  };
}
function eraserControls() {
  const settings = eraserSettings();
  const set = (key, value) => {
    settings[key] = value;
    doc.eraser = settings;
  };
  options(
    "Eraser mode",
    settings.mode,
    {
      normal: "Erase Normal",
      fills: "Erase Fills",
      lines: "Erase Lines",
      selected: "Erase Selected Fills",
      inside: "Erase Inside",
      faucet: "Faucet",
    },
    (mode) => set("mode", mode),
  );
  if (settings.mode === "faucet") return;
  options(
    "Eraser shape",
    settings.shape,
    { round: "Round", square: "Square" },
    (shape) => set("shape", shape),
  );
  options("Eraser sizing", settings.sizing, brushSizing, (sizing) =>
    set("sizing", sizing),
  );
  options(
    "Pen pressure",
    settings.pressure,
    { off: "Off", on: "On" },
    (pressure) => set("pressure", pressure),
  );
  const size = field(
    "Eraser size",
    settings.size,
    (v) => set("size", Math.max(1, Math.min(200, v))),
    "number",
  );
  size.min = 1;
  size.max = 200;
}
function hasArtwork(p, part, x, y, polygons) {
  let d = symbol(p);
  if (tool === "bucket" && d.recognized) d = { ...d, fillOpacity: 1 };
  if (part === "fills" && (d.points || d.openPath)) return false;
  if (part === "lines" && !d.points && !d.outline) return false;
  let width = 1,
    height = 1,
    scale = 1;
  if (polygons) {
    // Bound the temporary intersection test, keeping the saved cuts in vector form.
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const poly of polygons)
      for (const [u, v] of poly) {
        l = Math.min(l, u);
        t = Math.min(t, v);
        r = Math.max(r, u);
        b = Math.max(b, v);
      }
    const pad = (d.outline ?? d.stroke ?? 0) + 1;
    x = Math.max(l, (d.left ?? 0) - pad);
    y = Math.max(t, (d.top ?? 0) - pad);
    width = Math.min(r, (d.left ?? 0) + d.w + pad) - x;
    height = Math.min(b, (d.top ?? 0) + d.h + pad) - y;
    if (width <= 0 || height <= 0) return false;
    scale = Math.min(1, 1024 / Math.max(width, height));
  } else {
    x -= 0.5;
    y -= 0.5;
  }
  const canvas = new OffscreenCanvas(
      Math.ceil(width * scale),
      Math.ceil(height * scale),
    ),
    ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  if (polygons) ctx.clip(paintPath(polygons));
  probeArtwork(ctx, d, { ...p, ...pose(p, frame) }, part);
  return ctx
    .getImageData(0, 0, canvas.width, canvas.height)
    .data.some((v, i) => i % 4 === 3 && v > 0);
}
function finishErasure({ brush: { mode }, polys, x, y }) {
  const poses = resolvedPoses(),
    changes = [];
  const selection = selectedRows.includes(selected)
    ? selectedRows.map((i) => items[i])
    : Array.from(selectedLayers);
  for (let i = items.length - 1; i >= 0; i--) {
    const p = items[i],
      d = symbol(p);
    if (
      p.locked ||
      p.hidden ||
      !poses[i].visible ||
      ![
        "rect",
        "ellipse",
        "circle",
        "paint",
        "polystar",
        "path",
        "pencil",
        "line",
      ].includes(d.kind)
    )
      continue;
    if (
      mode === "selected" &&
      i !== selected &&
      !(selection.includes(current()) && selection.includes(p))
    )
      continue;
    const inv = placementMatrix(poses[i], p).inverse();
    if (!Number.isFinite(inv.a)) continue;
    const pt = inv.transformPoint({ x, y });
    let part = mode === "selected" || mode === "inside" ? "fills" : mode;
    if (mode === "faucet")
      part = hasArtwork(p, "lines", pt.x, pt.y) ? "lines" : "fills";
    if (
      (mode === "faucet" || mode === "inside") &&
      !hasArtwork(p, part, pt.x, pt.y)
    )
      continue;
    let polygons = [];
    if (mode !== "faucet") {
      const local = polys.map((poly) =>
        poly.map(([x, y]) => {
          const q = inv.transformPoint({ x, y });
          return [q.x, q.y];
        }),
      );
      if (!hasArtwork(p, part, 0, 0, local)) continue;
      polygons = local.map((poly) => poly.map(([a, b]) => [a / d.w, b / d.h]));
    }
    changes.push({ p, cut: { part, polygons } });
    if (mode === "inside" || mode === "faucet") break;
  }
  if (!changes.length) return note("No editable artwork under the eraser.");
  checkpoint("Erase artwork");
  for (const { p, cut } of changes) (p.erasures ??= []).push(cut);
  refresh();
}
function brushSettings() {
  return {
    size: 16,
    sizing: "screen",
    shape: "round",
    angle: 30,
    thickness: 30,
    pressure: "off",
    tilt: "off",
    mode: "normal",
    name: "",
    ...doc.brush,
  };
}
function brushControls(box) {
  const s = brushSettings(),
    presets = doc.brushes ?? [];
  const change = (key, value) => {
    s[key] = value;
    doc.brush = s;
  };
  const adjust = (title, key, min, max) => {
    const input = field(
      title,
      s[key],
      (value) => change(key, Math.min(max, Math.max(min, value))),
      "number",
    );
    input.min = min;
    input.max = max;
  };
  const select = (title, key, labels) =>
    options(title, s[key], labels, (value) => change(key, value));
  if (presets.length)
    options(
      "Brush preset",
      doc.brushPreset ?? "",
      {
        ...Object.fromEntries(presets.map((preset, i) => [i, preset.name])),
        "": "Custom",
      },
      (key) => {
        doc.brushPreset = key;
        doc.brush = { ...presets[key] };
      },
    );
  select("Paint mode", "mode", {
    normal: "Paint Normal",
    fills: "Paint Fills",
    behind: "Paint Behind",
    selection: "Paint Selection",
    inside: "Paint Inside",
  });
  field(
    "Brush color",
    $("paint").value,
    (value) => ($("paint").value = value),
    "color",
  );
  adjust("Brush size", "size", 1, 200);
  select("Brush sizing", "sizing", brushSizing);
  select("Tip shape", "shape", { round: "Round", angled: "Angled" });
  if (s.shape === "angled") {
    adjust("Tip angle", "angle", -180, 180);
    adjust("Tip thickness", "thickness", 1, 100);
  }
  select("Pen pressure", "pressure", { off: "Off", on: "On" });
  select("Pen tilt", "tilt", { off: "Off", on: "On" });
  field("Brush name", s.name, (v) => change("name", v.trim()));
  const save = () => {
    doc.brushes = presets;
    autosave();
    showInspector();
  };
  button(box, "Save brush", () => {
    doc.brushPreset = String(presets.length);
    presets.push({ ...s });
    save();
  }).disabled = !s.name;
  if (presets[doc.brushPreset]) {
    button(box, "Rename brush", () => {
      presets[doc.brushPreset].name = s.name;
      save();
    }).disabled = !s.name;
    button(box, "Remove brush", () => {
      presets.splice(Number(doc.brushPreset), 1);
      doc.brushPreset = "";
      save();
    });
  }
}
// The convex hull of two consecutive elliptical stamps covers the sweep,
// including abrupt pressure or tilt changes between pointer samples.
function brushSweep(a, b) {
  const sorted = [...a, ...b].sort(([x, y], [u, v]) => x - u || y - v);
  function half(vertices) {
    const chain = [];
    for (const pt of vertices) {
      while (chain.length > 1) {
        const [x, y] = chain.at(-2),
          [u, v] = chain.at(-1);
        if ((u - x) * (pt[1] - y) > (v - y) * (pt[0] - x)) break;
        chain.pop();
      }
      chain.push(pt);
    }
    chain.pop();
    return chain;
  }
  return [...half(sorted), ...half(sorted.reverse())];
}
function brushMove(event) {
  const s =
    drag?.brush ?? (tool === "eraser" ? eraserSettings() : brushSettings());
  const m = contextMatrix(),
    inverse = m.inverse();
  const rect = $("surface").getBoundingClientRect(),
    scale = scene.width / rect.width;
  // A stylus can report several positions, pressure peaks and changes of
  // direction per display frame. Update the SVG just once for the batch.
  const samples =
    drag && event.pointerType === "pen" && event.getCoalescedEvents?.();
  let stamp;
  for (const e of samples?.length ? samples : [event]) {
    const local = inverse.transformPoint({
      x: (e.clientX - rect.left) * scale,
      y: ((e.clientY - rect.top) * scene.height) / rect.height,
    });
    let x = local.x - offset("width"),
      y = local.y - offset("height");
    if (drag && !drag.last) Object.assign(drag, { x, y });
    if (drag && e.shiftKey) {
      if (Math.abs(x - drag.x) > Math.abs(y - drag.y)) y = drag.y;
      else x = drag.x;
    }
    let radius = s.size / 2,
      angle = s.shape === "angled" ? (s.angle * Math.PI) / 180 : 0;
    if (s.sizing === "screen") radius *= scale;
    let aspect = s.shape === "angled" ? s.thickness / 100 : 1;
    if (e.pointerType === "pen") {
      if (s.pressure === "on") radius *= Math.max(0.05, e.pressure);
      if (s.tilt === "on") {
        angle += Math.atan2(e.tiltY, e.tiltX);
        if (s.shape === "round")
          aspect = Math.max(
            0.1,
            Math.cos(
              (Math.min(90, Math.hypot(e.tiltX, e.tiltY)) * Math.PI) / 180,
            ),
          );
      }
      if (drag)
        (drag.samples ??= []).push([x, y, e.pressure, e.tiltX, e.tiltY]);
    }
    // Construct the tip in stage coordinates, then map its axes back into
    // the edited instance. A reflected or stretched parent must not distort it.
    const tip = (u, v) => [
      x + inverse.a * u + inverse.c * v,
      y + inverse.b * u + inverse.d * v,
    ];
    stamp =
      s.shape === "square"
        ? [
            tip(-radius, -radius),
            tip(radius, -radius),
            tip(radius, radius),
            tip(-radius, radius),
          ]
        : Array.from({ length: 24 }, (_, i) => {
            const a = (i * Math.PI) / 12,
              u = radius * Math.cos(a),
              v = radius * Math.sin(a) * aspect;
            return tip(
              u * Math.cos(angle) - v * Math.sin(angle),
              u * Math.sin(angle) + v * Math.cos(angle),
            );
          });
    if (m.a * m.d < m.b * m.c) stamp.reverse();
    if (drag) {
      const poly = drag.last ? brushSweep(drag.last, stamp) : stamp;
      drag.last = stamp;
      drag.polys.push(poly);
      drag.preview += "M" + poly.join("L") + "Z";
    }
  }
  const ghost = $("brushGhost");
  ghost.removeAttribute("hidden");
  ghost.setAttribute(
    "viewBox",
    [-offset("width"), -offset("height"), scene.width, scene.height].join(" "),
  );
  $("brushCursor").setAttribute("points", stamp.join(" "));
  if (drag) $("brushPreview").setAttribute("d", drag.preview);
}
$("surface").addEventListener("pointerleave", () =>
  $("brushGhost").setAttribute("hidden", ""),
);
function finishBrush() {
  const { brush, polys, x, y, samples } = drag;
  drag = null;
  $("brushPreview").removeAttribute("d");
  if (tool === "eraser") return finishErasure({ brush, polys, x, y });
  let index = items.length,
    target = -1;
  if (brush.mode === "behind") index = 0;
  if (brush.mode === "fills") {
    while (index > 0) {
      const d = symbol(items[index - 1]);
      if (!d.openPath && !d.points) break;
      index--;
    }
  }
  if (brush.mode === "selection" || brush.mode === "inside") {
    target = brush.mode === "selection" ? selected : stageIndex(x, y);
    const layer = items[target];
    if (!layer && brush.mode === "inside") index = 0;
    else {
      if (
        !layer ||
        layer.locked ||
        layer.hidden ||
        !pose(layer, frame).visible ||
        !symbol(layer).fill ||
        symbol(layer).openPath ||
        symbol(layer).points
      )
        return note("Select a visible, unlocked fill to paint.");
      index = target + 1;
    }
  }
  checkpoint("Brush stroke");
  const p = { name: "brush" + crypto.randomUUID().slice(0, 6) };
  paintShape(p, polys, $("paint").value);
  const d = symbol(p);
  d.brush = brush;
  if (samples)
    d.penSamples = samples.map(([u, v, ...pen]) => [
      (u - p.x) / d.w, (v - p.y) / d.h, ...pen,
    ]);
  if (target >= 0) {
    const layer = items[target],
      source = symbol(layer),
      v = resolvedPoses()[target],
      m = new DOMMatrix().translate(-p.x, -p.y).multiply(placementMatrix(v, layer));
    // Freeze the visible contour in stroke coordinates, including any
    // boundaries inherited from earlier Paint Inside strokes.
    const clip = (art, t) => ({
      art: clone(art),
      matrix: [t.a, t.b, t.c, t.d, t.e, t.f],
    });
    d.brushClip = clip(
      v.shape ? [["paint", 0, 0, shapePolygons(v.shape, source), 0, v.shape.fill]] : source.art,
      m,
    );
    const previous = source.brushClip;
    if (previous)
      d.brushClip.parents = [previous, ...(previous.parents ?? [])].map(
        (c) => clip(c.art, m.multiply(new DOMMatrix(c.matrix))),
      );
    // Eraser polygons use normalized local coordinates on each placement.
    for (const cut of layer.erasures ?? []) {
      if (cut.part === "lines") continue;
      const polygons = cut.polygons.map((poly) =>
        poly.map(([u, v]) => {
          const pt = m.transformPoint({ x: u * source.w, y: v * source.h });
          return [pt.x / d.w, pt.y / d.h];
        }),
      );
      (p.erasures ??= []).push({ part: "fills", polygons });
    }
  }
  if (frame > 1) p.show = [frame, root.frames];
  items.splice(index, 0, p);
  selected = brush.mode === "selection" ? target : index;
  refresh();
}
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
  const v = pose(p, frame);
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
  if (!items.some((p) => p.mergeDrawing || pullKinds.has(symbol(p).kind)))
    return;
  const start = point(e, false);
  const i = stageIndex(start.x, start.y);
  if (i < 0 || selectedLayers.has(items[i])) return;
  const hit = pullGeometry(items[i]);
  if (!hit) return;
  const m = contextMatrix();
  const scale = $("surface").getBoundingClientRect().width / scene.width;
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
  for (const p of items) {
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
        peers.push({ ...peer, index: i, reverse, t: reverse ? 1 - hit.t : hit.t });
      }
      break;
    }
  }
  return peers;
}
function pullPreview(e) {
  const { start, peers } = drag.pull;
  const end = point(e, false);
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= 3;
  drag.pull.moved = moved;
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
  const { owner, nodes, index } = pen;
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
    for (const peer of pullPeers({ ...source, index, vertex: true }).slice(1)) {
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
  const { p, peers, moved, vertex } = drag.pull;
  drag = null;
  $("surface").style.cursor = "default";
  if (moved) {
    checkpoint(vertex ? "Move shared vertex" : "Pull edge");
    for (const peer of peers) storePull(peer.p, peer.edited);
  }
  selected = items.indexOf(p);
  refresh();
}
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
// Selection gestures use timeline coordinates, even inside a transformed symbol.
// Preserve the result through one timeline redraw so row commands see the same set.
let selectionGesture, stagePicked;
const selectionOverlay = $("selectionOverlay");
function selectionOutline(pts) {
  selectionOverlay.setAttribute("viewBox",[-offset("width"),-offset("height"),scene.width,scene.height].join(" "));
  selectionOverlay.firstElementChild.setAttribute("d",pts);
}
function selectionCorners(p, value) {
  const b=bounds(p,value);
  return [[0,0],[b.w,0],[b.w,b.h],[0,b.h]].map(([x,y])=>{
    const q=b.matrix.transformPoint({x,y});
    return [q.x+b.x,q.y+b.y];
  });
}
const outlinePath = points => "M"+points.join("L")+"Z";
function redrawSelection(layers) {
  stagePicked = new Set(layers);
  selected = items.indexOf(layers.at(-1));
  refresh();
  const poses=resolvedPoses();
  selectionOutline(layers.map(p=>outlinePath(selectionCorners(p,poses[items.indexOf(p)]))).join(""));
}
$("alignObjects").onclick=()=>{
  stop();
  const poses=resolvedPoses();
  const layers=items.filter((p,i)=>selectedLayers.has(p) && poses[i].visible && !p.locked && !p.hidden);
  if (!layers.length) return note("Select visible unlocked layers to align.");
  $("alignStage").checked=layers.length===1;
  $("alignMessage").textContent="";
  $("sequenceDrawings").onclick = () => {
    const duration = $("holdDrawing").valueAsNumber;
    const message = $("alignMessage");
    if (layers.length < 2 || root.stateButton ||
        layers.some(p => p.keys || p.track || p.ik || p.guide || p.mask ||
          items.some(q => q.mask === p.name || usesBone(q, p.name)))) {
      message.textContent = "Choose at least two unkeyed drawings without masks, guides or bones.";
      return;
    }
    const last = frame + duration * layers.length - 1;
    if (!Number.isInteger(duration) || duration < 1 || last > 2000) {
      message.textContent = "Use whole frames and end by frame 2,000.";
      return;
    }
    checkpoint("Distribute to frames");
    const order = layers.slice();
    if (!!root.frontFirst !== $("reverseDrawings").checked) order.reverse();
    root.frames = Math.max(root.frames, last);
    for (const [i, p] of order.entries()) {
      const start = frame + i * duration;
      p.show = [start, start + duration - 1];
    }
    $("alignDialog").close();
    redrawSelection([order[0]]);
  };
  $("alignApply").onclick=()=>{
    const [axis,mode]=$("alignChoice").value.split("-");
    const extent=axis==="x"?"w":"h";
    const stage=$("alignStage").checked;
    if (!stage && layers.length<2 || mode==="space" && layers.length<2) {
      $("alignMessage").textContent="Select two or more layers, or align one object to the stage.";
      return;
    }
    const bounds=stage?{x:0,y:0,w:scene.width,h:scene.height}:layerBounds(layers,poses);
    const entries=layers.map(p=>({p,v:poses[items.indexOf(p)],b:layerBounds([p],poses)}));
    entries.sort((a,b)=>a.b[axis]-b.b[axis]);
    const total=entries.reduce((sum,entry)=>sum+entry.b[extent],0);
    const gap=(bounds[extent]-total)/Math.max(1,entries.length-1);
    let cursor=bounds[axis];
    checkpoint("Align or distribute");
    for (const {p,v,b} of entries) {
      const size=b[extent];
      const destination=mode==="space"?cursor:bounds[axis]+Number(mode)*(bounds[extent]-size);
      const pos={x:v.x,y:v.y};
      pos[axis]+=destination-b[axis];
      move(p,pos.x,pos.y);
      cursor+=gap+size;
    }
    $("alignDialog").close();
    redrawSelection(layers);
  };
  $("alignDialog").showModal();
};
function beginSelection(e) {
  const {x,y} = point(e,false);
  if (selectionGesture?.polygon) {
    selectionGesture.points.push([x,y]);
    selectionOutline(outlinePath(selectionGesture.points));
    return;
  }
  const polygon=tool==="lasso" && e.altKey;
  selectionGesture={polygon,points:[[x,y]],add:e.shiftKey};
  if (!polygon) $("surface").setPointerCapture(e.pointerId);
  selectionOutline("");
}
function extendSelection(e) {
  const {x,y}=point(e,false);
  const {points,polygon}=selectionGesture;
  if (polygon) return selectionOutline(outlinePath([...points,[x,y]]));
  if (tool==="marquee") {
    const [a,b]=points[0];
    points.splice(1,3,[x,b],[x,y],[a,y]);
  } else points.push([x,y]);
  selectionOutline(outlinePath(points));
}
function finishSelection() {
  const {points,add}=selectionGesture;
  selectionGesture=null;
  const region=new Path2D(outlinePath(points));
  const probe=document.createElement("canvas").getContext("2d");
  const poses=resolvedPoses();
  const layers=items.filter((p,i)=>{
    if (p.hidden || p.locked || !poses[i].visible) return false;
    if (add && selectedLayers.has(p)) return true;
    const corners=selectionCorners(p,poses[i]);
    const boundsPath=new Path2D(outlinePath(corners));
    if (corners.some(([x,y])=>probe.isPointInPath(region,x,y)) ||
        points.some(([x,y])=>probe.isPointInPath(boundsPath,x,y))) return true;
    // A narrow strip may cross two edges without enclosing a corner.
    const side=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
    return corners.some((a,n)=>{
      const b=corners[(n+1)%4];
      return points.some((c,m)=>{
        const d=points[(m+1)%points.length];
        return side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
      });
    });
  });
  choose("select");
  redrawSelection(layers);
}
$("surface").onpointerdown = (e) => {
  if (tool==="marquee" || tool==="lasso") {
    stop();
    return beginSelection(e);
  }
  stop();
  if (tool === "bone") return beginBone(e);
  if (pen) return penDown(e);
  if (["inkBottle", "bucket", "eyedropper"].includes(tool))
    return usePaintTool(point(e, false));
  if (tool === "brush" || tool === "eraser") {
    $("surface").setPointerCapture(e.pointerId);
    const erasing = tool === "eraser";
    const brush = erasing ? eraserSettings() : brushSettings();
    drag = { brush, polys: [], preview: "" };
    $("brushPreview").setAttribute("fill", erasing ? "#ffffffaa" : $("paint").value);
    return brushMove(e);
  }
  const { x, y } = point(e);
  let group, moving, originFrame = frame;
  if (tool === "select") {
    const hit = pullTarget(e);
    if (hit) {
      $("surface").setPointerCapture(e.pointerId);
      $("surface").style.cursor = "grabbing";
      drag = {
        x: e.clientX, y: e.clientY,
        pull: { ...hit, peers: pullPeers(hit) },
      };
      return;
    }
    const editing = $("editRange").classList.contains("active");
    selected = stageIndex(x,y);
    // An exposed onion skin can be the only visible drawing at this point.
    // Test the most recently painted skin first. Leave the playhead in place.
    if (editing && selected < 0) {
      const [first, last] = onionRange();
      for (let at = last; at >= first; at--) {
        if (at === frame) continue;
        selected = stageIndex(x, y, at);
        if (selected >= 0) {
          originFrame = at;
          break;
        }
      }
    }
    if (!editing && selected >= 0 && selectedLayers.size>1 && selectedLayers.has(current())) {
      moving=items.filter(p=>selectedLayers.has(p) && !p.locked && !p.hidden);
      stagePicked = new Set(moving);
    }
    if (selected >= 0 && editing) {
      const targets = selectedRows.includes(selected)
        ? selectedRows.map((i) => items[i])
        : Array.from(selectedLayers);
      group = targets.includes(current())
        ? targets.filter((p) => !p.locked && !p.hidden)
        : [current()];
    }
    refresh();
    if (selected < 0) return;
  }
  $("surface").setPointerCapture(e.pointerId);
  drag = { x, y, group, moving };
  if (tool === "pencil" || tool === "line") {
    drag.points = [[x, y]];
    if (tool === "pencil") {
      drag.pencil = pencilSettings();
      if (e.pointerType === "pen") drag.samples = [penSample(e)];
    }
  }
  if (drag.points || tool === "polystar") {
    $("sketch").setAttribute(
      "viewBox",
      [-offset("width"), -offset("height"), scene.width, scene.height].join(
        " ",
      ),
    );
    $("sketch").firstElementChild.setAttribute("stroke", $("paint").value);
    $("sketch").firstElementChild.setAttribute("stroke-width", drag.pencil?.width ?? 4);
    $("sketch").firstElementChild.setAttribute("points", drag.points ? x + "," + y : "");
    const preview = $("polyPreview");
    preview.setAttribute("points", "");
    preview.setAttribute("fill", $("paint").value);
    preview.setAttribute("stroke", polyTool.lineColor);
    preview.setAttribute("stroke-width", polyTool.outline);
    $("sketch").removeAttribute("hidden");
  }
  if (tool === "select") drag.origin = pose(current(), originFrame);
};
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
      note(command + " · " + before + " → " + (path.length - 1) + " segments");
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
    (pixels * scene.width) /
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
  for (const [i, p] of items.entries()) {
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
          scene.width,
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
  const matrix = placementMatrix(pose(p, frame), p);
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
  return { mode: "smooth", strength: 50, width: 4, ...doc.pencil };
}
// Use the same processed centerline for the live sketch and committed art.
// A sample carries pressure and tilt alongside its position, so simplification
// and smoothing cannot desynchronize the pen data from the vertices.
function pencilTrace({ points, samples, pencil, editing }) {
  let path = points.map(([x, y], i) => [x, y, ...(samples?.[i] ?? [])]);
  const { mode, strength } = pencil;
  if (mode === "ink" || path.length < 3 || !strength) return path;
  const scale = scene.width / $("surface").getBoundingClientRect().width;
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
  if (tool === "line") {
    drag.points.length = 1;
    if (e.shiftKey) {
      const dx = x - drag.x, dy = y - drag.y;
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const length = Math.hypot(dx, dy);
      x = drag.x + Math.round(length * Math.cos(angle));
      y = drag.y + Math.round(length * Math.sin(angle));
    }
  }
  if (drag.pencil) {
    if (e.shiftKey) {
      if (Math.abs(x - drag.x) > Math.abs(y - drag.y)) y = drag.y;
      else x = drag.x;
    }
    const last = drag.points.at(-1);
    if (drag.points.length > 1 && x === last[0] && y === last[1]) return;
  }
  drag.points.push([x, y]);
  if (drag.samples) drag.samples.push(penSample(e));
}
function boxAt(e) {
  if (tool === "polystar") {
    $("sketch").setAttribute("hidden", "");
    return polyBox(e);
  }
  if (drag.points) {
    extendStroke(e);
    if (drag.pencil) {
      const path = fittedPencil(drag);
      drag.points = path;
      if (drag.samples) drag.samples = path.map((pt) => pt.slice(2));
    }
    $("sketch").setAttribute("hidden", "");
    let x = Infinity,
      y = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const [a, b] of drag.points) {
      x = Math.min(x, a);
      right = Math.max(right, a);
      y = Math.min(y, b);
      bottom = Math.max(bottom, b);
    }
    return { x, y, w: Math.max(1, right - x), h: Math.max(1, bottom - y) };
  }
  const { x, y } = point(e);
  const w = Math.max(8, Math.abs(x - drag.x)),
    h = tool === "circle" ? w : Math.max(8, Math.abs(y - drag.y));
  if (["rect", "ellipse", "circle"].includes(tool)) {
    const a = e.shiftKey ? Math.max(w, h) : w;
    const b = e.shiftKey ? a : h;
    const centered = e.altKey;
    return {
      x: centered || x < drag.x ? drag.x - a : drag.x,
      y: centered || y < drag.y ? drag.y - b : drag.y,
      w: centered ? 2 * a : a,
      h: centered ? 2 * b : b,
      visible: true,
    };
  }
  return {
    x: Math.min(x, drag.x),
    y: Math.min(y, drag.y),
    w,
    h,
    visible: true,
  };
}
$("surface").onpointermove = (e) => {
  if (boneDrag) {
    const { x, y } = point(e, false);
    boneDrag.line.setAttribute("x2", x);
    boneDrag.line.setAttribute("y2", y);
    return;
  }
  if (selectionGesture) return extendSelection(e);
  if (pen) return penMove(e);
  if (tool === "brush" || tool === "eraser") return brushMove(e);
  if (!drag) {
    if (tool === "select") {
      const target = pullTarget(e);
      $("surface").style.cursor = target
        ? target.vertex ? "move" : "grab"
        : "default";
    }
    return;
  }
  if (drag.pull) return pullPreview(e);
  if (tool === "polystar") {
    $("polyPreview").setAttribute("points", polyBox(e).preview);
    return;
  }
  if (drag.points) {
    extendStroke(e);
    const preview = drag.pencil ? fittedPencil(drag) : drag.points;
    $("sketch").firstElementChild.setAttribute(
      "points",
      preview.map(([x, y]) => [x, y]).join(" "),
    );
    return;
  }
  if (tool === "select") {
    const pos = point(e),
      b = bounds(current(), drag.group ? drag.origin : undefined);
    highlight({ ...b, x: b.x + pos.x - drag.x, y: b.y + pos.y - drag.y });
  } else highlight(boxAt(e));
};
$("surface").onpointercancel = () => {
  if (drag?.pull) {
    selectionOutline("");
    $("surface").style.cursor = "default";
  }
  if (boneDrag) return cancelBone();
  if (selectionGesture) return choose("select");
  $("brushPreview").removeAttribute("d");
  if (pen?.drag) {
    pen.nodes = pen.drag.before;
    pen.index = pen.drag.index;
    delete pen.drag;
  }
  drag = null;
  $("sketch").setAttribute("hidden", "");
  paint();
};
$("surface").onpointerup = (e) => {
  if (boneDrag) return finishBone(e);
  if (selectionGesture) {
    if (selectionGesture.polygon) return;
    extendSelection(e);
    return finishSelection();
  }
  if (pen) return penUp();
  if (!drag) return;
  if (drag.pull) return finishPull(e);
  if (drag.brush) return finishBrush();
  checkpoint(tool === "select" ? "Move artwork" : "Draw " + tool);
  if (tool === "select") {
    const { x, y } = point(e);
    if (drag.moving) {
      const {moving}=drag;
      for (const layer of moving) {
        const pos=pose(layer,frame);
        move(layer,pos.x+x-drag.x,pos.y+y-drag.y);
      }
      drag=null;
      return redrawSelection(moving);
    }
    if (drag.group) {
      const [a, b] = onionRange();
      for (const layer of drag.group) {
        const keys = captureFrames(layer, a, b);
        for (const v of Object.values(keys)) {
          v.x += x - drag.x;
          v.y += y - drag.y;
        }
        replaceFrames(layer, a, b, keys);
      }
    } else
      move(current(), drag.origin.x + x - drag.x, drag.origin.y + y - drag.y);
  } else {
    const { x, y, w, h, phase } = boxAt(e),
      id = tool + crypto.randomUUID().slice(0, 6);
    const d = { kind: tool, w, h, frames: 1, fill: $("paint").value };
    if (drag.recognized && drag.recognized !== "line") {
      d.kind = drag.recognized;
      d.recognized = true;
      d.fillOpacity = 0;
      d.lineColor = d.fill;
      d.outline = drag.pencil.width;
    } else if (drag.points) {
      if (drag.recognized === "line") d.kind = "line";
      d.stroke = drag.pencil?.width ?? 4;
      if (drag.pencil) d.pencilMode = drag.pencil.mode;
      if (drag.samples) {
        d.profile = "pressure";
        d.samples = drag.samples;
      }
      d.points = drag.points.map(([a, b]) => [(a - x) / w, (b - y) / h]);
    }
    if (tool === "ellipse" || !mergeDrawing.classList.contains("active")) {
      Object.assign(d, clone(primitiveDefaults.get(tool)));
      if (d.openPath) d.outline = 1;
    }
    if (tool === "polystar") Object.assign(d, polyTool, { phase });
    if (doc.paintDefaults && ["rect","ellipse","circle","polystar"].includes(tool)) {
      const {lineColor,outline,fillOpacity,lineOpacity}=doc.paintDefaults;
      if (fillOpacity!==1) d.fillOpacity=fillOpacity;
      if (outline) Object.assign(d,{outline,lineColor,lineOpacity});
    }
    if (drawGradient) applyLinearGradient(d);
    if (tool === "button") d.button = "Button";
    if (tool === "output" || tool === "input") {
      d.field = tool;
      const end = point(e);
      if (end.x === drag.x && end.y === drag.y) {
        d.extending = true;
        d.h = 24;
      }
      d.text = tool === "output" ? "Text" : "";
      d.ink = "#16212c";
      d.fill = "#ffffff";
    }
    updateArt(d);
    const p = { name: id, symbol: id, x, y };
    if (
      ["rect", "circle"].includes(tool) && !drawGradient && !d.outline && d.fillOpacity===undefined &&
      frame === 1 &&
      mergeDrawing.classList.contains("active")
    )
      mergePaint(p, d);
    if (p.symbol === id) scene.symbols[id] = d;
    if (frame > 1)
      p.keys = {
        1: { x, y, visible: false },
        [frame]: { x, y, visible: true },
      };
    items.push(p);
    selected = items.length - 1;
    if (drawGradient) {
      drag = null;
      return startGradient(p);
    }
    choose("select");
  }
  drag = null;
  refresh();
};
const assistant = $("assistant");
let draft;
function clearDraft() {
  if (draft && assistant.open) addMessage($("aiStatus").textContent, "reply");
  draft = null;
  $("review").hidden = true;
  $("aiApply").disabled = true;
  $("aiCode").value = "";
  $("aiStatus").textContent = "";
  $("aiApply").textContent = "Apply to frame";
  $("editDraft").hidden = false;
  $("undoDraft").hidden = true;
  $("reviewHint").textContent = "Review the script before running it.";
}
$("ask").onclick = () => {
  stop();
  clearDraft();
  $("frameChip").textContent = "Frame " + String(frame).padStart(2, "0");
  $("aiContext").textContent =
    doc.name +
    "　 /　 " +
    $("crumbs").lastElementChild.textContent +
    "　 /　 " +
    $("frameChip").textContent;
  $("departExample").hidden = !items.some((x) => x.name === "departButton");
  $("provider").value = "openai";
  $("provider").onchange();
  $("chatHistory").replaceChildren();
  $("aiWelcome").hidden = false;
  assistant.showModal();
  $("aiPrompt").focus();
};
$("newChat").onclick = () => {
  clearDraft();
  $("aiPrompt").value = "";
  $("chatHistory").replaceChildren();
  $("aiWelcome").hidden = false;
  $("aiPrompt").focus();
};
$("aiPrompt").oninput = clearDraft;
$("departExample").onclick = () => {
  clearDraft();
  $("provider").value = "openai";
  $("provider").onchange();
  $("aiPrompt").value =
    'Make departButton jump to the "departure" label when clicked.';
};
$("provider").onchange = () => {
  const label =
    $("provider").value == "local" ? "Run local recipe" : "Send to OpenAI";
  $("aiGenerate").title = label;
  $("aiGenerate").setAttribute("aria-label", label);
};
$("rigExample").onclick = () => {
  clearDraft();
  $("aiPrompt").value =
    "Build a skeleton for the character with draggable hands and feet.";
};
$("orbExample").onclick = () => {
  clearDraft();
  $("aiPrompt").value =
    'Make a globular button that lights up on mouseover. When clicked, play "fun movie clip".';
};
async function ask(local) {
  clearDraft();
  const prompt = $("aiPrompt").value.trim();
  if (!prompt) {
    $("aiPrompt").focus();
    return;
  }
  addMessage(prompt, "user");
  assistant.setAttribute("aria-busy", "true");
  const busy = [
    $("aiGenerate"),
    $("provider"),
    $("newChat"),
    $("aiPrompt"),
    $("orbExample"),
    $("rigExample"),
    $("aiCancel"),
  ];
  for (const control of busy) control.disabled = true;
  const controller = new AbortController();
  $("stopGeneration").hidden = false;
  $("stopGeneration").onclick = () => controller.abort();
  assistant.oncancel = (e) => e.preventDefault();
  $("aiStatus").textContent = local
    ? "Compiling local recipe…"
    : "Requesting AS3 from OpenAI and checking it with the compiler…";
  try {
    const response = await fetch("/assistant", {
      signal: controller.signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project: doc,
        id: path.at(-1),
        frame,
        prompt,
        selection: current()?.name,
        local,
      }),
    });
    if (!response.ok) throw Error(await response.text());
    draft = await response.json();
    $("aiCode").value = draft.code;
    $("aiStatus").textContent = "Compiled · " + draft.summary;
    $("aiApply").disabled = false;
    $("review").hidden = false;
    $("aiPrompt").value = "";
    $("aiStatus").scrollIntoView({ block: "start" });
  } catch (err) {
    $("aiStatus").textContent = controller.signal.aborted
      ? "Generation stopped."
      : err.message;
  } finally {
    for (const control of busy) control.disabled = false;
    $("stopGeneration").hidden = true;
    assistant.removeAttribute("aria-busy");
    assistant.oncancel = null;
  }
}
$("aiGenerate").onclick = () => ask($("provider").value === "local");
$("editDraft").onclick = () => {
  assistant.close();
  openActions(false, true);
  $("script").value = draft.code;
  numberLines();
};
$("undoDraft").onclick = () => {
  history(past, future);
  $("aiApply").textContent = "Apply to frame";
  $("aiApply").disabled = false;
  $("editDraft").hidden = false;
  $("undoDraft").hidden = true;
  $("reviewHint").textContent = "Changes undone.";
};
function insertDraftItems() {
  for (const binding of draft.bindings ?? [])
    items.find((c) => c.name === binding.name).ik = binding.ik;
  Object.assign(scene.symbols, draft.defs);
  items.push(...draft.additions);
}
$("aiApply").onclick = () => {
  checkpoint("Apply assistant changes");
  insertDraftItems();
  actions[frame] = draft.code;
  $("aiApply").disabled = true;
  $("aiApply").textContent =
    "Applied to frame " + String(frame).padStart(2, "0");
  $("editDraft").hidden = true;
  $("undoDraft").hidden = false;
  $("reviewHint").textContent = "Test Movie to try the interaction.";
  refresh();
  note(
    "Applied AS3. Review in Actions or run Test Movie. Undo restores the previous version.",
  );
};
// Edit project-local definitions separately so pending frame edits survive
// file changes. Apply the entire draft as one undoable document operation.
let sourceDraft;
function selectSource() {
  const name = $("sourcePicker").value;
  $("formatSource").disabled = !name;
  $("sourceBody").disabled = $("removeSource").disabled = !name;
  $("sourceBody").value = sourceDraft.get(name) ?? "";
  $("sourceHelp").textContent =
    "One public type per file in the default package.";
}
function listSources(name) {
  const picker = $("sourcePicker");
  picker.replaceChildren();
  for (const key of sourceDraft.keys())
    picker.add(new Option(key + ".as", key));
  if (name) picker.value = name;
  selectSource();
}
$("manageSources").onclick = () => {
  sourceDraft = new Map(Object.entries(doc.sources ?? {}));
  $("sourceName").value = "";
  listSources();
  $("sourceFiles").showModal();
};
$("sourcePicker").onchange = selectSource;
$("sourceBody").oninput = () =>
  sourceDraft.set($("sourcePicker").value, $("sourceBody").value);
$("removeSource").onclick = () => {
  sourceDraft.delete($("sourcePicker").value);
  listSources();
};
for (const type of ["Class", "Interface"])
  $("add" + type).onclick = () => {
    const name = $("sourceName").value.trim().replace(/\.as$/, "");
    if (
      !/^[A-Z]\w*$/.test(name) ||
      /^(Main|Object|String|Number|Boolean|Function|Array|Class|Map|Language|Error|ArgumentError|TypeError|RangeError)$/.test(
        name,
      ) ||
      sourceDraft.has(name) ||
      Object.values(scene.symbols).some((d) => d.linkage === name)
    ) {
      $("sourceHelp").textContent =
        "Use a unique, non-reserved type starting with a capital letter.";
      return;
    }
    sourceDraft.set(
      name,
      "package {\n    public " +
        type.toLowerCase() +
        " " +
        name +
        " {\n        \n    }\n}\n",
    );
    $("sourceName").value = "";
    listSources(name);
    $("sourceBody").focus();
  };
$("saveSources").onclick = () => {
  checkpoint("Edit project sources");
  doc.sources = Object.fromEntries(sourceDraft);
  $("sourceFiles").close();
  refresh();
};

let mainSource = false;
const breakpoints = new Set();
$("lineNumbers").onclick = (event) => {
  const n = Number(event.target.dataset.line);
  if (!n) return;
  if (!breakpoints.delete(n)) breakpoints.add(n);
  numberLines();
};
function numberLines() {
  const count = $("script").value.split("\n").length;
  $("lineNumbers").replaceChildren(
    ...Array.from({ length: count }, (_, i) => {
      const n = i + 1,
        mark = document.createElement("span");
      mark.dataset.line = n;
      mark.textContent = n;
      mark.title = "Toggle breakpoint on line " + n;
      mark.classList.toggle("breakpoint", breakpoints.has(n));
      return mark;
    }),
  );
  $("lineNumbers").scrollTop = $("script").scrollTop;
}
// Match positions by non-whitespace characters so indentation and line
// breaks can change without moving the caret or breakpoints off their tokens.
function formatPositions(before, after, offsets) {
  let i = 0,
    j = 0;
  const mapped = new Map();
  for (const offset of [...offsets].sort((a, b) => a - b)) {
    while (i < offset) {
      if (!/\s/.test(before[i])) {
        while (j < after.length && /\s/.test(after[j])) j++;
        j++;
      }
      i++;
    }
    while (j < after.length && /\s/.test(after[j])) j++;
    mapped.set(offset, Math.min(j, after.length));
  }
  return mapped;
}
function bindFormat(button, field, isScript) {
  const active = () => (isScript ? mainSource : $("sourcePicker").value);
  button.onclick = async () => {
    const before = field.value,
      target = active(),
      dialog = field.closest("dialog");
    if (!before.trim()) return field.focus();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    dialog.addEventListener("close", cancel, { once: true });
    button.disabled = true;
    button.textContent = "Formatting…";
    try {
      const response = await fetch("/format", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: before }),
        signal: controller.signal,
      });
      const after = (await response.text()).replaceAll("\r\n", "\n");
      if (!dialog.open || active() !== target || field.value !== before) return;
      if (!response.ok) throw Error(after);
      field.focus();
      if (after === before) return;
      const start = field.selectionStart,
        end = field.selectionEnd;
      const lines = isScript ? [...breakpoints] : [];
      const starts = [0];
      for (const match of before.matchAll(/\n/g)) starts.push(match.index + 1);
      const offsets = lines
        .map((n) => starts[n - 1])
        .filter((n) => n !== undefined);
      const map = formatPositions(before, after, [start, end, ...offsets]);
      // Use Chrome's native editing transaction for Cmd/Ctrl+Z.
      field.select();
      if (!document.execCommand("insertText", false, after)) {
        field.value = after;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      field.setSelectionRange(map.get(start), map.get(end));
      if (isScript) {
        breakpoints.clear();
        for (const offset of offsets)
          breakpoints.add(after.slice(0, map.get(offset)).split("\n").length);
        numberLines();
      }
    } catch (error) {
      if (!controller.signal.aborted)
        alert("Unable to format ActionScript.\n" + error.message);
    } finally {
      dialog.removeEventListener("close", cancel);
      button.disabled = field.disabled;
      button.textContent = "Format";
    }
  };
}
bindFormat($("formatScript"), $("script"), true);
bindFormat($("formatSource"), $("sourceBody"), false);
let previousLines;
$("script").oninput = () => {
  const lines = $("script").value.split("\n");
  let start = 0,
    tail = 0;
  while (start < lines.length && lines[start] === previousLines[start]) start++;
  while (
    tail < Math.min(previousLines.length, lines.length) - start &&
    lines.at(-1 - tail) === previousLines.at(-1 - tail)
  )
    tail++;
  const old = [...breakpoints];
  breakpoints.clear();
  for (const n of old) {
    if (n > previousLines.length - tail)
      breakpoints.add(n + lines.length - previousLines.length);
    else if (n <= lines.length - tail) breakpoints.add(n);
  }
  previousLines = lines;
  numberLines();
};
$("script").onscroll = numberLines;
function loadSource(main) {
  breakpoints.clear();
  mainSource = main;
  $("frameSource").setAttribute("aria-pressed", String(!main));
  $("mainSource").setAttribute("aria-pressed", String(main));
  $("codeContext").textContent = main
    ? "Main.as"
    : $("crumbs").lastElementChild.textContent +
      "　/　Frame " +
      String(frame).padStart(2, "0");
  $("script").value = main ? doc.main : (actions[frame] ?? "");
  previousLines = $("script").value.split("\n");
  numberLines();
}
function openActions(main, editing = false) {
  $("manageSources").disabled = editing;
  $("mainSource").disabled = $("frameSource").disabled = editing;
  stop();
  loadSource(main);
  $("code").showModal();
}
$("actions").onclick = () => openActions(mainSource);
$("mainSource").onclick = () => loadSource(true);
$("frameSource").onclick = () => loadSource(false);
$("debugMovie").onclick = () => {
  const file = mainSource
    ? "Main.as"
    : (path.length > 1 ? path.at(-1) + "/" : "") + "frame" + frame + ".as";
  $("apply").click();
  compile(false, { file, lines: [...breakpoints] });
};
$("apply").onclick = () => {
  checkpoint("Apply ActionScript");
  if ($("mainSource").disabled) insertDraftItems();
  if (mainSource) doc.main = $("script").value;
  else if ($("script").value.trim()) actions[frame] = $("script").value;
  else delete actions[frame];
  $("code").close();
  refresh();
};
document
  .querySelectorAll("[data-close]")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
const iframe = document.querySelector("iframe");
$("deviceKind").onchange = () => {
  const fields = {
    key: [["Key code", 16777238, 0, 4294967295]],
    motion: [
      ["X (g)", 0],
      ["Y (g)", 0],
      ["Z (g)", 1],
    ],
    location: [
      ["Latitude", 0, -90, 90],
      ["Longitude", 0, -180, 180],
    ],
    touch: [
      ["Center X", scene.width / 2],
      ["Center Y", scene.height / 2],
    ],
  };
  $("deviceFields").replaceChildren(
    ...fields[$("deviceKind").value].map(([name, value, min, max]) => {
      const label = document.createElement("label"),
        input = document.createElement("input");
      input.type = "number";
      input.required = true;
      input.step = $("deviceKind").value === "key" ? "1" : "any";
      input.value = value;
      if (min !== undefined) {
        input.min = min;
        input.max = max;
      }
      label.append(name, input);
      return label;
    }),
  );
};
$("deviceInput").onsubmit = (e) => {
  e.preventDefault();
  const values = Array.from(
    $("deviceFields").querySelectorAll("input"),
    (input) => input.valueAsNumber,
  );
  iframe.contentWindow.postMessage(
    { as3Simulation: { kind: $("deviceKind").value, values } },
    "*",
  );
};
window.addEventListener("message", (event) => {
  if (
    event.source !== iframe.contentWindow ||
    typeof event.data?.as3Trace !== "string"
  )
    return;
  const output = $("outputLog");
  output.textContent = (output.textContent + event.data.as3Trace + "\n").slice(
    -32000,
  );
  output.scrollTop = output.scrollHeight;
});
$("movie").onclose = () => iframe.removeAttribute("srcdoc");
$("webTarget").onchange = () => { $("pwaHelp").hidden = $("webTarget").value !== "pwa"; };
async function compile(publish, debug) {
  const pwa = publish && $("webTarget").value === "pwa";
  const projectName = doc.name;
  const icon = $("art").querySelector("canvas");
  if (missingVideo()) return;
  stop();
  $("outputLog").textContent = "";
  $("error").textContent = "";
  $("simulator").hidden = true;
  iframe.hidden = true;
  $("result").textContent = "Compiling ActionScript…";
  $("movie").showModal();
  const response = await fetch("/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...doc, legacy: undefined, debug, audioProfiles: publish ? doc.audioProfiles : undefined }),
  });
  const body = await response.text();
  if (!response.ok) {
    $("result").textContent = "Build failed";
    $("error").textContent = body;
    return;
  }
  if (publish) {
    if (pwa) {
      $("movie").close();
      try {
        const { pwaFiles } = await import("./pwa.js");
        download(bundle(await pwaFiles(projectName, body, icon)), "-pwa.zip", projectName);
        note("PWA exported. Serve the extracted files over HTTPS or localhost.");
      } catch (error) { note("PWA export failed. " + error.message); }
      return;
    }
    download(body, ".html");
    $("movie").close();
    note("Standalone HTML exported.");
    // Keep compiled user code in the same isolated frame as Test Movie.
    const open = document.createElement("a");
    open.textContent = "Open in browser";
    open.target = "_blank";
    open.rel = "noopener";
    const page = document.implementation.createHTMLDocument(doc.name);
    const stage = page.createElement("iframe");
    stage.setAttribute("sandbox", "allow-scripts");
    stage.title = doc.name;
    stage.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
    stage.srcdoc = body;
    page.body.append(stage);
    const url = URL.createObjectURL(new Blob(["<!doctype html>", page.documentElement.outerHTML], {type:"text/html;charset=utf-8"}));
    open.href = url;
    open.style.color = "inherit";
    $("note").append(" ", open);
    clearTimeout(toastTimer);
    $("note").classList.remove("toast");
    setTimeout(() => { URL.revokeObjectURL(url); open.remove(); }, 300000);
    return;
  }
  $("result").textContent = debug
    ? "Debug Movie · Chrome DevTools"
    : "Test Movie";
  iframe.style.setProperty(
    "--preview-height",
    Math.max(384, scene.height) + "px",
  );
  $("simulator").hidden = false;
  $("deviceKind").onchange();
  iframe.hidden = false;
  iframe.srcdoc = body.replace("<title>", '<meta name="as3-preview"><title>');
}
$("test").onclick = () => compile(false);
let pendingAudioProfiles;
function publishSettings() {
  const sounds = Object.entries(scene.sounds ?? {});
  $("publishSound").hidden = !sounds.length;
  const fields = $("publishProfiles");
  fields.replaceChildren();
  pendingAudioProfiles = clone(doc.audioProfiles ?? {event:"source",stream:"source",assets:{}});
  const profiles = pendingAudioProfiles;
  function field(name, key, asset) {
    const label = document.createElement("label");
    label.textContent = name;
    const select = document.createElement("select");
    if (asset) select.add(new Option("Use document settings", ""));
    select.add(new Option("Keep source", "source"));
    select.add(new Option("MP3 · Mono · 22.05 kHz · 48 kbps", "voice"));
    select.add(new Option("MP3 · Stereo · 44.1 kHz · 128 kbps", "balanced"));
    select.add(new Option("MP3 · Stereo · 44.1 kHz · 192 kbps", "high"));
    select.setAttribute("aria-label", name);
    const target = asset ? profiles.assets : profiles;
    select.value = Object.hasOwn(target,key) ? target[key] : "";
    select.onchange = () => {
      if (select.value) Object.defineProperty(target,key,{value:select.value,enumerable:true,configurable:true});
      else delete target[key];
    };
    label.append(select);
    fields.append(label);
  }
  field("Event audio", "event", false);
  field("Stream audio", "stream", false);
  for (const [id, sound] of sounds) field("Override " + sound.name, id, true);
}
$("publish").onclick = () => {
  publishSettings();
  stop();
  $("publishName").textContent = doc.name;
  $("publishDialog").showModal();
};
$("publishForm").onsubmit = () => {
  $("publishDialog").close();
  const settings = pendingAudioProfiles;
  const next = settings.event === "source" && settings.stream === "source" &&
    !Object.keys(settings.assets).length ? undefined : settings;
  if (JSON.stringify(next) !== JSON.stringify(doc.audioProfiles)) {
    checkpoint("Set publish audio");
    doc.audioProfiles = next;
    refresh();
  }
  compile(true);
};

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
          zoom = null;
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
async function readImage(file, decode = true) {
  if (file.size > 48 * 1024 * 1024)
    throw Error("Choose an image under 48 MiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const [width, height] = bitmapSize(bytes);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768)
    raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const bitmap = btoa(raw);
  return {
    bitmap,
    width,
    height,
    image: decode ? await decodeBitmap(bitmap) : null,
  };
}

// GIF timestamps are in microseconds. Sample the frame visible at each
// document tick, never round a frame delay before accumulating the next.
function gifExposures(drawings, fps, repeats, available) {
  // GIF can only encode integer centiseconds. Recognize a constant-rate
  // export by checking every cumulative boundary against that resolution.
  // At 24 fps the 3rd boundary is 130 ms instead of 125 ms, for example.
  const stops = drawings.map(d => d.end * fps);
  if (stops.every((end, i) => Math.abs(end - (i+1)*1e6) <= 5000*fps))
    for (let i=0; i<stops.length; i++) stops[i] = (i+1)*1e6;
  const period = stops.at(-1);
  const loop = repeats === Infinity;
  let frames = Math.ceil((period * (loop ? 1 : repeats + 1)) / 1e6);
  // A fractional number of document frames in a looping GIF accumulates
  // phase. Sample through the existing timeline or until both clocks align.
  if (loop && period % 1e6) {
    const limit = Math.round(period);
    let a = limit,
      b = 1e6;
    while (b) [a, b] = [b, a % b];
    frames = Math.min(limit / a, Math.max(frames, available));
  }
  if (frames > 2000) throw Error("GIF exceeds 2,000 timeline frames.");
  const children = [];
  let index = 0,
    previous = -1;
  for (let n = 0; n < frames; n++) {
    const time = (n * 1e6) % period;
    if (time < previous) index = 0;
    previous = time;
    while (time >= stops[index]) index++;
    const { symbol, title } = drawings[index];
    if (children.at(-1)?.symbol === symbol) children.at(-1).show[1]++;
    else
      children.push({
        symbol,
        name: "drawing" + (n + 1),
        layerName: title,
        show: [n + 1, n + 1],
      });
  }
  return { frames, children, registration: { sync: loop ? "loop" : "once" } };
}
async function importGif(file) {
  if (!window.ImageDecoder)
    throw Error("GIF import requires WebCodecs ImageDecoder.");
  if (file.size > 48 * 1024 * 1024) throw Error("Choose a GIF under 48 MiB.");
  const timeline = root,
    start = frame,
    fps = scene.fps;
  const data = await file.arrayBuffer();
  const [w, h] = bitmapSize(data);
  const decoder = new ImageDecoder({
    data,
    type: "image/gif",
    preferAnimation: true,
  });
  const pending = new Map();
  try {
    await decoder.tracks.ready;
    const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
    if (frameCount > 1200 || frameCount * w * h > 128000000)
      throw Error(
        "Choose at most 1,200 GIF drawings and 128 megapixels total.",
      );
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.globalCompositeOperation = "copy";
    const drawings = [],
      defs = {};
    let end = 0,
      size = JSON.stringify(doc).length;
    for (let i = 0; i < frameCount; i++) {
      // The native decoder returns a complete presentation frame including
      // transparency, subrectangles and restore-background/previous disposal.
      const { image } = await decoder.decode({ frameIndex: i });
      try {
        ctx.drawImage(image, 0, 0);
        // Unspecified GIF delays use 100 ms. Keep explicit 10 ms frames.
        end += image.duration || 100000;
      } finally {
        image.close();
      }
      const bitmap = canvas.toDataURL().split(",")[1];
      size += bitmap.length;
      if (size > 64 * 1024 * 1024)
        throw Error("GIF frames exceed the 64 MiB project limit.");
      if (!pending.has(bitmap) && !images.has(bitmap))
        pending.set(bitmap, await decodeBitmap(bitmap));
      const symbol = "image" + crypto.randomUUID().slice(0, 10);
      const title = file.name + " · " + (i + 1);
      defs[symbol] = {
        kind: "bitmap",
        title,
        libraryPath: file.name,
        bitmap,
        w,
        h,
        frames: 1,
      };
      drawings.push({ symbol, title, end });
    }
    if (timeline !== root || fps !== scene.fps || start !== frame)
      throw Error("Timeline changed during import. Reopen the GIF.");
    const graphic = gifExposures(
      drawings,
      fps,
      repetitionCount,
      root.frames - start + 1,
    );
    const last = start + graphic.frames - 1;
    if (last > (root.stateButton ? 4 : 2000))
      throw Error("The GIF does not fit from this frame.");
    const id = "animation" + crypto.randomUUID().slice(0, 10);
    defs[id] = { title: file.name, w, h, ...graphic };
    checkpoint("Import GIF");
    Object.assign(scene.symbols, defs);
    for (const [key, image] of pending) images.set(key, image);
    pending.clear();
    root.frames = Math.max(root.frames, last);
    place(id, false, 0, 0, start);
    note(
      "Imported GIF · " +
        frameCount +
        " drawings · " +
        graphic.frames +
        " frames.",
    );
  } finally {
    decoder.close();
    for (const image of pending.values()) image.close();
  }
}
function sequenceDialog(files) {
  const list = files.map((file) => {
    const match = /^(.*?)(\d+)\.(?:png|jpe?g)$/i.exec(file.name);
    if (!match) throw Error("Select files ending in frame numbers, such as walk01.png.");
    return { file, prefix: match[1], number: Number(match[2]) };
  }).sort((a, b) => a.number - b.number);
  const first = list[0];
  const length = list.at(-1).number - first.number + 1;
  if (list.some((entry, i) =>
    !Number.isSafeInteger(entry.number) || entry.prefix !== first.prefix ||
    entry.number === list[i-1]?.number))
    throw Error("Use one filename prefix and distinct frame numbers.");
  if (list.length > 1200 || files.reduce((n, file) => n + file.size, 0) > 48 * 1024 * 1024)
    throw Error("Choose at most 1,200 images and 48 MiB.");
  const dialog = $("sequenceDialog");
  const start = frame;
  const before = JSON.stringify(doc);
  const timeline = root;
  $("sequenceTitle").textContent = first.file.name + " → " + list.at(-1).file.name;
  $("sequenceInfo").textContent = list.length + " images · " + (length - list.length) + " missing numbers · start at frame " + start;
  $("sequenceError").textContent = "";
  $("sequenceApply").onclick = async () => {
    const compact = $("sequenceGaps").value === "compact";
    const frames = compact ? list.length : length;
    const library = $("sequenceLibrary").checked;
    const scale = $("sequenceFit").checked;
    const pending = [];
    $("sequenceApply").disabled = true;
    try {
      if (frames > 1200) throw Error("Select Skip gaps for a sequence over 1,200 frames.");
      let pixels = 0;
      for (const {file,number} of list) {
        const {bitmap,width,height} = await readImage(file, false);
        pending.push({bitmap,width,height,image:null,file,number});
        if (!dialog.open) return;
        pixels += width * height;
        if (pixels > 128000000) throw Error("Use at most 128 megapixels across the sequence.");
      }
      pixels = 0;
      let width = 0, height = 0;
      for (const item of pending) {
        item.image = await decodeBitmap(item.bitmap);
        if (!dialog.open) return;
        pixels += item.image.width * item.image.height;
        if (pixels > 128000000) throw Error("Use at most 128 megapixels across the sequence.");
        width = Math.max(width,item.image.width);
        height = Math.max(height,item.image.height);
      }
      if (timeline !== root || before !== JSON.stringify(doc))
        throw Error("Timeline changed during import. Reopen the sequence.");
      const factor = scale ? Math.min(scene.width / width,scene.height / height) : 1;
      const children = [];
      checkpoint("Import image sequence");
      for (const [i,{bitmap,image,file,number}] of pending.entries()) {
        const id = "image" + crypto.randomUUID().slice(0,8);
        images.set(bitmap,image);
        scene.symbols[id] = {
          kind:"bitmap",title:file.name,frames:1,bitmap,
          w:image.width * factor,h:image.height * factor,
        };
        const at = compact ? i+1 : number - first.number + 1;
        children.push({symbol:id,name:"drawing"+at,layerName:file.name,show:[at,at]});
      }
      if ($("sequenceGaps").value === "hold")
        for (let i=1;i<children.length;i++)
          children[i-1].show[1] = children[i].show[0]-1;
      const id = "sequence" + crypto.randomUUID().slice(0,8);
      scene.symbols[id] = {title:first.prefix || "Sequence",children,frames,
        w:width*factor,h:height*factor,registration:{sync:"once"}};
      dialog.close();
      if (library) refresh();
      else {
        root.frames = Math.max(root.frames,start+frames-1);
        place(id,false,0,0,start);
      }
      note("Imported " + files.length + " drawings across " + frames + " frames.");
    } catch (err) {
      $("sequenceError").textContent = err.message;
    } finally {
      $("sequenceApply").disabled = false;
      for (const {bitmap,image} of pending)
        if (image && images.get(bitmap) !== image) image.close();
    }
  };
  dialog.showModal();
}
// Decode only selected bitmap planes after validating their own bounds.
// Photoshop group and mask dimensions are independent of the canvas size.
function psdDialog(file, psd, reader) {
  if (psd.bitsPerChannel !== 8 || psd.colorMode !== 3)
    throw Error("Save as an 8-bit RGB Photoshop document.");
  let pixels = 0, count = 0;
  function limit(w, h) {
    pixels += w * h;
    if (w < 0 || h < 0 || w > 8192 || h > 8192 || pixels > 64000000)
      throw Error("Photoshop image exceeds 8,192 px per side or 64 megapixels total.");
  }
  limit(psd.width, psd.height);
  const rows = [];
  function visit(layer, parents) {
    if (++count > 256) throw Error("Choose a Photoshop file with at most 256 layers.");
    for (const plane of [layer, layer.mask, layer.realMask])
      if (plane) limit(plane.right - plane.left, plane.bottom - plane.top);
    if (layer.children) {
      for (const child of layer.children) visit(child, [...parents, layer]);
      return;
    }
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = layer.right>layer.left && !layer.hidden && !parents.some(p => p.hidden);
    const path = parents.map(p => p.name).join("/");
    const name = layer.name || "Layer " + count;
    label.append(check, [path, name].filter(Boolean).join("/") +
      (layer.text ? " · Text" : "") + (layer.mask ? " · Mask" : ""));
    rows.push({ layer, check, name, path, label, parents });
  }
  for (const layer of psd.children) visit(layer, []);
  const dialog = $("psdDialog");
  $("psdLayers").replaceChildren(...rows.map(r => r.label).reverse());
  $("psdSummary").textContent = file.name + " · " + psd.width + " × " + psd.height;
  $("psdLayout").value = rows.some(({layer})=>layer.right>layer.left) ? "layers" : "composite";
  $("psdEditable").checked = false;
  $("psdError").textContent = "";
  const before = JSON.stringify(doc);
  const owner = root;
  dialog.onclose = () => {
    $("psdLayers").replaceChildren();
    $("psdApply").onclick = null;
    dialog.onclose = null;
  };
  $("psdApply").onclick = async () => {
    const layout = $("psdLayout").value;
    const composite = layout === "composite";
    const selection = composite
      ? [{ name:file.name, layer:{left:0,top:0,opacity:1}, path:"", parents:[] }]
      : rows.filter(row => row.check.checked);
    const defs = {}, children = [], cache = new Map();
    const currentImport = dialog.onclose;
    const editable = $("psdEditable").checked;
    $("psdApply").disabled = true;
    try {
      if (!selection.length) throw Error("Select at least one layer.");
      for (const { layer, name, path, parents } of selection) {
        const id = "ps" + crypto.randomUUID().slice(0, 10);
        const d = defs[id] = {frames:1, title:name, libraryPath:[file.name,path].filter(Boolean).join("/")};
        if (editable && layer.text && !layer.mask) {
          const text = layer.text;
          const style = text.style;
          const font = style.font.name;
          const color = style.fillColor;
          if (!Number.isFinite(style.fontSize) || style.fontSize <= 0 || style.fontSize > 1024 || ![color.r,color.g,color.b].every(Number.isFinite))
            throw Error("Use rasterized text for " + name + ".");
          Object.assign(d, {
            field:"output", canvasText:true, text:text.text, mode:"multiline",
            w:Math.max(1,layer.right - layer.left), h:Math.max(1,layer.bottom - layer.top),
            font:JSON.stringify(font) + ", sans-serif", size:style.fontSize,
            ink:"#"+[color.r,color.g,color.b].map(n => Math.round(n).toString(16).padStart(2,"0")).join(""),
            weight:/bold/i.test(font) ? 700 : 400, align:"left",
          });
        } else {
          const data = composite ? reader.getCompositeImageData(psd) : reader.getLayerImageData(layer);
          if (!data) throw Error("No saved pixels for " + name + ". Choose another layer or the composite.");
          const mask = layer.mask;
          if (mask && !mask.disabled) {
            const m = reader.getLayerMaskImageData(layer);
            for (let y=0; y<data.height; y++) for (let x=0; x<data.width; x++) {
              const u=x+layer.left-mask.left, v=y+layer.top-mask.top;
              const gray = u>=0 && v>=0 && u<m.width && v<m.height
                ? m.data[(v*m.width+u)*4] : mask.defaultColor;
              data.data[(y*data.width+x)*4+3] *= gray / 255;
            }
          }
          const c = document.createElement("canvas");
          d.w = c.width = data.width;
          d.h = c.height = data.height;
          c.getContext("2d").putImageData(data,0,0);
          d.kind = "bitmap";
          d.bitmap = c.toDataURL().split(",")[1];
          cache.set(d.bitmap,await decodeBitmap(d.bitmap));
        }
        const blend = layer.blendMode;
        const placement = {
          symbol:id, name:instanceName(name,children), layerName:name,
          x:layer.left, y:layer.top, alpha:parents.reduce((a,p)=>a*p.opacity,layer.opacity),
        };
        if (["multiply","screen","overlay","lighten","darken","difference"].includes(blend))
          placement.blendMode=blend;
        if (layout==="frames") placement.show=[children.length+1,children.length+1];
        children.push(placement);
      }
      if (!dialog.open || currentImport !== dialog.onclose || root !== owner || JSON.stringify(doc)!==before)
        throw Error("Document changed. Reopen the Photoshop file.");
      const id = "psd"+crypto.randomUUID().slice(0,10);
      const frames = layout==="frames" ? children.length : 1;
      defs[id] = { title:file.name, w:psd.width, h:psd.height, frontFirst:true, children, frames };
      checkpoint("Import Photoshop layers");
      Object.assign(scene.symbols,defs);
      for (const [key,value] of cache) images.set(key,value);
      const p = { name:instanceName(file.name,items), symbol:id, sync:"once" };
      root.frames = Math.max(root.frames,frame + frames - 1);
      if (frame>1) p.show=[frame,root.frames];
      selected=items.push(p)-1;
      dialog.close();
      refresh();
    } catch(e) {
      for (const image of cache.values()) image.close();
      $("psdError").textContent=e.message;
    } finally {
      $("psdApply").disabled = false;
    }
  };
  dialog.showModal();
}
$("importSvg").onclick = () => $("svgFile").click();
$("svgFile").onchange = async (e) => {
  const file = e.target.files[0], owner = root;
  e.target.value = "";
  try {
    if (file.size > 2 * 1024 * 1024) throw Error("Choose an SVG under 2 MiB.");
    const { readSvg } = await import("./svg-import.js");
    const { id, defs, count, warnings } = readSvg(await file.text(), file.name);
    if (owner !== root) throw Error("Document changed. Reopen the SVG file.");
    checkpoint();
    Object.assign(scene.symbols, defs);
    const p = { name: instanceName(file.name, items), symbol: id };
    if (frame > 1) p.show = [frame, root.frames];
    selected = items.push(p) - 1;
    refresh();
    note("Imported SVG · " + count + " layers" +
      (warnings.length ? " · " + warnings.join("; ") : ""));
  } catch (error) {
    note("SVG import failed. " + error.message);
  }
};
$("importPsd").onclick = () => $("psdFile").click();
$("psdFile").onchange = async (e) => {
  const file=e.target.files[0];
  e.target.value="";
  try {
    if(file.size > 48*1024*1024) throw Error("Choose a PSD under 48 MiB.");
    await import("/ag-psd.js");
    const reader=window.agPsd;
    const psd=reader.readPsd(await file.arrayBuffer(), {
      useRawData:true, useRawThumbnail:true, skipThumbnail:true, totalMemoryLimit:128*1024*1024,
    });
    psdDialog(file,psd,reader);
  } catch(error) {
    note("PSD import failed. " + error.message);
  }
};
$("importImage").onclick = () => $("imageFile").click();
$("imageFile").onchange = async (e) => {
  const files = Array.from(e.target.files), file = files[0];
  e.target.value = "";
  try {
    if (files.length > 1) return sequenceDialog(files);
    if (file.type === "image/gif" || /\.gif$/i.test(file.name))
      return await importGif(file);
    if (file.size * 1.34 + JSON.stringify(doc).length > 3500000)
      throw Error("Image exceeds local project size limit.");
    const { bitmap, image } = await readImage(file);
    const id = "image" + crypto.randomUUID().slice(0, 8);
    const factor = Math.min(
      1,
      (scene.width * 0.8) / image.width,
      (scene.height * 0.8) / image.height,
    );
    checkpoint("Import image");
    images.set(bitmap, image);
    scene.symbols[id] = {
      kind: "bitmap",
      title: file.name,
      frames: 1,
      bitmap,
      w: Math.round(image.width * factor),
      h: Math.round(image.height * factor),
    };
    place(id, false);
  } catch (error) {
    note("Image import failed. " + error.message);
  }
};
import { readKit } from "./figma.js";
$("kit").onclick = () => {
  $("kitForm").reset();
  $("kitName").textContent = "Choose a kit JSON file";
  $("kitError").textContent = "";
  $("asClip").checked = $("linkedKit").checked;
  $("kitDialog").showModal();
};
$("kitFile").onchange = () => {
  $("kitName").textContent = $("kitFile").files[0].name;
  $("kitError").textContent = "";
};
$("kitForm").onsubmit = async (e) => {
  e.preventDefault();
  const selectedFile = $("kitFile").files[0];
  $("confirmkit").disabled = true;
  try {
    const { kit, warnings } = readKit(JSON.parse(await selectedFile.text()));
    if (!$("kitDialog").open || selectedFile !== $("kitFile").files[0]) return;
    checkpoint("Import Figma kit");
    $("linkedKit").checked = $("asClip").checked;
    $("kitDialog").close();
    doc.kit = [...(doc.kit ?? []), ...kit];
    $("libraryTab").click();
    refresh();
    note(
      "Library updated · " +
        kit.length +
        " Figma entries. Layout frozen, system fonts. " +
        warnings.join(" / "),
    );
    $("note").title = $("note").textContent;
    $("library").lastChild.scrollIntoView({ block: "nearest" });
  } catch (err) {
    $("kitError").textContent = err.message;
  } finally {
    $("confirmkit").disabled = false;
  }
};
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
