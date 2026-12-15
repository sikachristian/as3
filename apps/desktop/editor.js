import { gallery, requestArchive, thumbnail } from "./gallery.js";
import { movieAudio, mixTimeline } from "./movie-audio.js";
import { organizeInspector, addMessage, icon } from "./workspace.js";
import {
  paintPath,
  shapePolygons,
  brushBoundary,
  probeArtwork,
  gradientAxis,
  easeAt,
  graphicFrame,
  extendingWidth,
  solveBones,
  contour,
  connectCue,
  cueTracks,
  publishedCues,
  sceneList,
  createPlayer,
  pose,
  decodeBitmap,
  placementMatrix,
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
function checkpoint() {
  past.push(snapshot());
  past = past.slice(-100);
  future = [];
}
function bind() {
  setPlaybackRange(null);
  scene = doc.scene;
  root = scene.symbols[path.at(-1)];
  root.labels ??= {};
  items = root.children ??= [];
  actions = path.length > 1 ? (root.actions ??= {}) : doc.actions;
}
function history(from, to) {
  if (pen) choose("select");
  to.push(snapshot());
  ({ doc, selected, frame, path, contexts } = from.pop());
  bind();
  refresh();
}
$("undo").onclick = () => history(past, future);
$("redo").onclick = () => history(future, past);
const toolPanels = { polystar: "PolyStar", pencil: "Pencil", brush: "Brush", eraser: "Eraser", inkBottle: "Ink Bottle", bucket: "Paint Bucket" };
function choose(t) {
  $("brushGhost").setAttribute("hidden", "");
  const hadPanel = toolPanels[tool] || pen;
  if (t === "pen" && pen) t = "select";
  pen = t === "pen" ? { nodes: [], adding: true, closed: false } : null;
  tool = t;
  if (toolPanels[tool]) $("propertiesTab").click();
  if (hadPanel || toolPanels[tool]) showInspector();
  if (t !== "select" || hadPanel) {
    editingStroke = null;
    $("pathHandles").replaceChildren();
  }
  $("joints").style.display =
    t === "select" && $("bones").checked ? "block" : "none";
  document
    .querySelectorAll("[data-tool]")
    .forEach((el) => el.classList.toggle("active", el.dataset.tool === t));
  $("surface").style.cursor = t === "select" ? "default" : "crosshair";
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
  audioRequest = null;
  rememberedSync = "event";
  $("linkVideo").checked = false;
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
for (const id of ["timing", "reach", "workshop", "posing"])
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
    await openProject(nameImport(await readFolder(files, form.main)));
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
      return await openProject(stageClipLayers(nameImport(await readXfl(file, form.main))));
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
// EBML element IDs follow the Matroska/WebM registry. Four-byte size
// fields and a fixed time base keep this writer limited to small movies.
function webMovie(width, height, fps, frames) {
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
    element([0x42, 0x87], bytes(2)),
    element([0x42, 0x85], bytes(2)),
  );
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0, (1000 * frames.length) / fps);
  const info = element(
    [0x15, 0x49, 0xa9, 0x66],
    element([0x2a, 0xd7, 0xb1], uint(1000000)),
    element([0x44, 0x89], duration),
    element([0x4d, 0x80], text("AS3 Studio")),
    element([0x57, 0x41], text("AS3 Studio")),
  );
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
  );
  const clusters = frames.map(({ timestamp, key, data }) =>
    element(
      [0x1f, 0x43, 0xb6, 0x75],
      element([0xe7], uint(Math.round(timestamp / 1000))),
      element([0xa3], bytes(0x81, 0, 0, key ? 128 : 0), data),
    ),
  );
  return new Blob(
    [header, element([0x18, 0x53, 0x80, 0x67], info, tracks, ...clusters)],
    { type: "video/webm" },
  );
}
$("exportMp4").onclick = quickMovie;
function quickMovie() {
  return exportMovie(1, scene.symbols[scene.root].frames, true, false);
}
function movieSummary() {
  const count = $("movieCount").valueAsNumber;
  $("movieSummary").textContent =
    scene.width +
    " × " +
    scene.height +
    " · " +
    scene.fps +
    " fps · " +
    (count / scene.fps).toFixed(2) +
    " s";
}
function chooseMovie() {
  $("movieForm").reset();
  const length = scene.symbols[scene.root].frames;
  $("movieFirst").max = length;
  const [first, last] =
    path.length === 1 && playbackRange ? playbackRange : [1, length];
  $("movieFirst").value = first;
  $("movieCount").value = last - first + 1;
  movieSummary();
  $("movieOptions").showModal();
}
$("exportMp4").oncontextmenu = (e) => {
  e.preventDefault();
  chooseMovie();
};
$("movieCount").oninput = movieSummary;
$("movieForm").onsubmit = (event) => {
  event.preventDefault();
  $("movieOptions").close();
  exportMovie(
    $("movieFirst").valueAsNumber,
    $("movieCount").valueAsNumber,
    $("movieSound").checked,
    $("movieFormat").value === "mov",
  );
};
async function exportMovie(first, count, sound, alpha) {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const { width, height, fps } = copy;
  const main = copy.symbols[copy.root];
  const format = alpha ? "MOV" : "MP4";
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
      count / fps > 600 ||
      fps > 120
    )
      throw Error(
        "Reduce the " + format + " length, dimensions or frame rate.",
      );
    const soundScene = { ...copy, sounds: scene.sounds };
    note("Preparing " + format + " audio…");
    player = await createPlayer({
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
      ? await movieAudio(soundScene, first, count)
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
      headers: { "X-Video-Format": format },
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
    note(format + " export failed. " + error.message);
  } finally {
    player?.destroy();
  }
}
async function renderMovie() {
  if (missingVideo()) return;
  const copy = canvasScene(true);
  const { width, height, fps } = copy;
  const count = copy.symbols[copy.root].frames;
  const container = document.createElement("div");
  const player = await createPlayer({
    container,
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  const frames = [];
  let encoder,
    problem,
    total = 0;
  try {
    if (
      container.querySelector("input,textarea,output,button[data-as3-button]")
    )
      return note(
        "Use Publish for native text and buttons. WebM needs canvas layers.",
      );
    encoder = new VideoEncoder({
      error: (e) => (problem = e),
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        total += data.byteLength;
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
        encoder.encode(frame, { keyFrame: i % fps === 0 });
      } finally {
        frame.close();
      }
      if (i % 8 === 7) await encoder.flush();
      note("Encoding WebM " + (i + 1) + " / " + count);
    }
    await encoder.flush();
    if (total > 250000000 || frames.length !== count)
      throw Error("Reduce the video length or dimensions.");
    download(webMovie(width, height, fps, frames), ".webm");
    note("WebM exported without scripts or audio.");
  } catch (e) {
    note("WebM export failed. " + (problem ?? e).message);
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
<title>AS3 Studio · CreateJS preview</title>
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
function download(content, extension, name = doc.name) {
  const link = document.createElement("a");
  const type = extension === ".html" ? "text/html;charset=utf-8" : "application/octet-stream";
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
        for (const p of copy.symbols[copy.root].children)
          if (!p.sync)
            p.start = (((p.start ?? 1) + at - 2) % copy.symbols[p.symbol].frames) + 1;
        player = await createPlayer({
          container, images,
          project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
        });
        player.root.enter(at);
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
  checkpoint();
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
  checkpoint();
  for (const layer of [p, target]) {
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
    checkpoint();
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
      checkpoint();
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
    layer.keys[frame] = { ...pose(layer, frame), ...patch };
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
    checkpoint();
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
      checkpoint();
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
      checkpoint();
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
      checkpoint();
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
          checkpoint();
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
function penOverlay(svg) {
  const { nodes, index, closed } = pen;
  if (!nodes.length) return;
  svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
  const group = document.createElementNS(svg.namespaceURI, "g");
  group.setAttribute("transform", penMatrix().toString());
  svg.append(group);
  const node = (type, attrs) => {
    const el = document.createElementNS(svg.namespaceURI, type);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, value);
    group.append(el);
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
  function dot([cx, cy], i, part, label, fill) {
    const el = node("circle", {
      cx,
      cy,
      r: 5,
      fill,
      "aria-label": label + " " + (i + 1),
    });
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
}
function penLocal(e, snap = true) {
  const { x, y } = penMatrix().inverse().transformPoint(point(e, snap));
  return [x, y];
}
function penDown(e, i, part) {
  if (i === undefined && !pen.adding) return choose("select");
  if (pen.adding && pen.owner && part === "anchor") {
    if (i === 0) return closePen();
    if (i === pen.nodes.length - 1) return choose("select");
  }
  const start = penLocal(e);
  if (!Number.isFinite(start[0]))
    return note("Restore the instance scale to edit anchors.");
  $("surface").setPointerCapture(e.pointerId);
  pen.drag = { before: clone(pen.nodes), index: pen.index, start, part };
  if (i === undefined) {
    const prev = pen.nodes.at(-1);
    if (prev && e.shiftKey) constrainPen(start, prev.at);
    i = pen.nodes.push(penNode(start)) - 1;
  }
  pen.index = i;
  drawPathHandles();
}
function constrainPen(point, origin) {
  const dx = point[0] - origin[0],
    dy = point[1] - origin[1],
    step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const length = Math.hypot(dx, dy);
  point[0] = origin[0] + Math.round(length * Math.cos(angle));
  point[1] = origin[1] + Math.round(length * Math.sin(angle));
}
function penMove(e) {
  const { nodes, index, drag } = pen;
  if (!drag) {
    if (pen.adding && nodes.length) {
      const at = penLocal(e);
      if (!Number.isFinite(at[0])) return;
      if (e.shiftKey) constrainPen(at, nodes.at(-1).at);
      drawPathHandles();
      $("pathHandles")
        .querySelector("path")
        .setAttribute("d", penPath([...nodes, penNode(at)], false));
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
    const key = part ?? "right";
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
function commitPen() {
  checkpoint();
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
  const d = symbol(pen.owner);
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
  refresh();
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
      checkpoint();
      d.openPath = !d.openPath;
      refresh();
    });
  } else {
    button(
      box,
      "Continue path",
      () => {
        pen.adding = true;
        pen.index = pen.nodes.length - 1;
        refresh();
      },
      pen.adding,
    );
    button(box, "Close Pen path", closePen);
  }
  button(box, "Add anchor", () =>
    insertPenAnchor(
      pen.closed ? pen.index : Math.min(pen.index, pen.nodes.length - 2),
    ),
  );
  button(box, "Delete anchor", () => {
    pen.nodes.splice(pen.index, 1);
    pen.index = Math.min(pen.index, pen.nodes.length - 1);
    commitPen();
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
        checkpoint();
        apply();
        refresh();
      },
      active,
    );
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
      checkpoint();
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
              checkpoint();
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
function drawPathHandles() {
  const svg = $("pathHandles"),
    p = current(),
    shape = p?.keys?.[frame]?.shape;
  svg.replaceChildren();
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
          past.push(before);
          past = past.slice(-100);
          future = [];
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
function jointOverlay() {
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
      [x, y, 0, u.placement.ik.shoulderLimits],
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
    for (const [part, cx, cy] of [
      ["root", x, y],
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
      handle.onpointerdown = (event) => {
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
          if (part === "root") keyJoint(p, { x: u.x + dx, y: u.y + dy });
          if (part === "root" || (part === "tip" && !u.fk)) {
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
              shoulder: degrees(angle) + (bend ? turn : 0),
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
            past.push(before);
            past = past.slice(-100);
            future = [];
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
  checkpoint();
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
      checkpoint();
      Object.assign(d, size, { extending: false });
    }
    refresh();
  };
};
function highlight(b) {
  const target = current();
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
  $("guide").style.backgroundSize = scale * 8 + "px " + scale * 8 + "px";
}
new ResizeObserver(() => {
  if (!$("work").hidden) layout();
}).observe($("mat"));
$("grid").onchange = () => ($("guide").hidden = !$("grid").checked);
let onionAnchor = 1,
  customRange;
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
    paint();
  };
  cell.onpointerup = cell.onpointercancel = (end) => {
    cell.onpointerup = cell.onpointercancel = cell.onpointermove = null;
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
function drawOnions(player, active, copy, source, first, last) {
  const output = $("ghosts");
  output.width = source.width;
  output.height = source.height;
  const g = output.getContext("2d");
  g.globalAlpha = 0.3;
  for (const child of active.children) child.visible = !child.placement.locked;
  for (let n = first; n <= last; n++) {
    if (n === frame) continue;
    active.enter(n);
    for (const child of active.children) {
      const p = child.placement;
      if (!p.sync)
        child.enter(
          (((p.start ?? 1) + n - 2) % copy.symbols[p.symbol].frames) + 1,
        );
    }
    player.redraw();
    g.drawImage(source, 0, 0);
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
      visit(p.symbol, p.sync ? graphicFrame(p, at, child.frames) : p.start ?? 1);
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
    const preview = !ghost && !levels.length && !!doc.legacy?.importReport;
    const copy = canvasScene(false, preview);
    copy.root = path.at(-1 - levels.length);
    const container = ghost ? document.createElement("div") : $("art");
    if (preview)
      copy.symbols[copy.root].children = copy.symbols[copy.root].children.map(
        (p) => ({ ...p }),
      );
    if (ghost) delete copy.symbols[copy.root].art;
    else
      for (const p of copy.symbols[path.at(-1)].children)
        if (!p.sync)
          p.start =
            (((p.start ?? 1) + frame - 2) % copy.symbols[p.symbol].frames) + 1;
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
          copy,
          container.querySelector("canvas"),
          first,
          last,
        );
      active.enter(frame);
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
    editInspector(change, type === "number" ? Number(input.value) : input.value);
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
  const { w, h } = d;
  if (d.corners) {
    const [a, b, c, z] = d.corners.map((n) =>
      Math.min(Math.abs(n), w / 2, h / 2),
    );
    const bend = (i, r, x, y) =>
      "A" + [r, r, 0, 0, +(d.corners[i] > 0), x, y].join(" ");
    return (
      "M" +
      a +
      " 0L" +
      (w - b) +
      " 0" +
      bend(1, b, w, b) +
      "L" +
      w +
      " " +
      (h - c) +
      bend(2, c, w - c, h) +
      "L" +
      z +
      " " +
      h +
      bend(3, z, 0, h - z) +
      "L0 " +
      a +
      bend(0, a, a, 0) +
      "Z"
    );
  }
  const { start, end, inner } = d.oval;
  const span = (end - start + 360) % 360 || 360;
  const x = w / 2,
    y = h / 2;
  // Two arcs allow a full ellipse without a seam. Reverse the inner
  // contour so the nonzero winding rule also works for masks.
  function arc(scale, reverse) {
    const rx = x * scale,
      ry = y * scale;
    const at = (t) => {
      const angle = ((start + span * t) * Math.PI) / 180;
      return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)].join(" ");
    };
    const step = "A" + [rx, ry, 0, 0, 1 - reverse].join(" ") + " ";
    return at(reverse) + step + at(0.5) + step + at(1 - reverse);
  }
  let svg = "M" + arc(1, 0);
  const separate = d.openPath || span === 360;
  if (inner) svg += (separate ? "M" : "L") + arc(inner / 100, 1);
  else if (!separate) svg += "L" + x + " " + y;
  return d.openPath ? svg : svg + "Z";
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
      checkpoint();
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
      checkpoint();
      d.oval = oval;
      d.openPath = !d.openPath;
      if (d.openPath && !d.outline) d.outline = 1;
      store();
      refresh();
    });
  }
  button(box, "Reset primitive", () => {
    checkpoint();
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
    checkpoint();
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
  select.onchange = () => editInspector(apply, select.value);
  label.append(select);
  $("properties").append(label);
}
async function framePicker(grid, p, start) {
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
          checkpoint();
          p.start = i;
          refresh();
        },
        i === (p.start ?? 1),
      );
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
      button(grid, "Earlier", () => framePicker(grid, p, start - 9));
    if (start + 9 <= d.frames)
      button(grid, "Later", () => framePicker(grid, p, start + 9));
  } finally {
    player.destroy();
  }
}
let property = "x", copiedCurve;
const customEase = () => [0.25, 0.1, 0.25, 1];
const curveLimit = (n) => Math.min(1, Math.max(0, n));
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
  for (const i of [0, 2]) {
    const x = 10 + 340 * mode[i], y = 170 - 160 * mode[i + 1];
    ctx.beginPath();
    ctx.moveTo(i ? 350 : 10, i ? 10 : 170);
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
    const i = distance(0) <= distance(2) ? 0 : 2;
    if (distance(i) > 18) return;
    graph.setPointerCapture(event.pointerId);
    const next = [...mode];
    graph.onpointermove = (e) => {
      next[i] = curveLimit(mode[i] + (x(e) - x(event)) / 340);
      next[i + 1] = curveLimit(mode[i + 1] - (y(e) - y(event)) / 160);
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
  const read = (t) => pose(p, t)[channel] * factor;
  const limit = (value) =>
    channel === "alpha" ? Math.max(0, Math.min(100, value)) : value;
  const bend = { x: "bendX", y: "bendY" }[channel];
  const record = (t) => {
    const key = p.keys[t];
    return {
      at: t,
      value: read(t),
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
          checkpoint();
          p.keys = result;
        }
        frame = to;
      }
      refresh();
    };
  };
  const exists = marks.includes(frame);
  button(box, "Add motion key", () =>
    editInspector(() => put(frame, read(frame))),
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
    checkpoint();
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
    checkpoint();
    key.ease = clone(mode);
    delete key.curves;
    property = "all";
    refresh();
  });
  apply.title = "Replace all channel overrides with this easing curve";
  if (Array.isArray(mode)) {
    curveHandles(graph, mode, write);
    for (const [i, label] of [
      "Time 1",
      "Value 1",
      "Time 2",
      "Value 2",
    ].entries()) {
      const input = field(
        label,
        mode[i],
        (n) => {
          const next = [...mode];
          next[i] = curveLimit(n);
          write(next);
        },
        "number",
      );
      input.min = 0;
      input.max = 1;
      input.step = "any";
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
      if (kind !== "Motion") checkpoint();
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
// A preset stores only transform channels. Leave artwork, visibility and rig
// references on the destination instead of copying source instance state.
const channels = ["x", "y", "rotation", "scaleX", "scaleY", "alpha"];
function motionSource(p) {
  const times = Object.keys(p.keys ?? {}).map(Number);
  if (times.length < 2 || !times.some((n) => p.keys[n].tween)) return null;
  return times.map((n) => {
    const v = pose(p, n);
    return {
      at: n - times[0],
      values: channels.map((k) => v[k]),
      tween: !!v.tween,
      ease: v.ease ?? "linear",
      bendX: v.bendX ?? 0,
      bendY: v.bendY ?? 0,
      curves: v.curves ?? {},
      channels: v.channels,
      split: v.split,
    };
  });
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
      value.length === 4 &&
      value.every(Number.isFinite) &&
      value[0] >= 0 &&
      value[0] <= 1 &&
      value[2] >= 0 &&
      value[2] <= 1)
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
        Array.isArray(key.values) &&
        key.values.length === channels.length &&
        key.values.every(Number.isFinite) &&
        Number.isFinite(key.bendX) &&
        Number.isFinite(key.bendY) &&
        (key.channels === undefined ||
          (Array.isArray(key.channels) &&
            key.channels.every((k) => channels.includes(k)))) &&
        validEase(key.ease) &&
        key.curves &&
        typeof key.curves === "object" &&
        !Array.isArray(key.curves) &&
        Object.entries(key.curves).every(
          ([k, v]) => channels.includes(k) && (v === "" || validEase(v)),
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
  checkpoint();
  for (const target of targets) placeMotion(target, clone(data), event, last);
}
function placeMotion(p, data, event, last) {
  const origin = pose(p, frame),
    reference = event.shiftKey ? data.at(-1) : data[0];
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
      visible: true,
    };
    for (const [i, channel] of channels.entries()) {
      target[channel] = origin[channel] + (key.values[i] - reference.values[i]);
    }
    target.alpha = Math.min(1, Math.max(0, target.alpha));
    keys[key.at] = target;
  }
  const next = Object.keys(p.keys ?? {})
    .map(Number)
    .find((n) => n > last);
  root.frames = Math.max(root.frames, last);
  replaceFrames(p, frame, next ? next - 1 : root.frames, keys);
}
function validFilters(items) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      (item) =>
        Object.hasOwn(filterNames, item.type) &&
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
  blur: "Blur",
  color: "Adjust color",
};
function newFilter(type) {
  return {
    type,
    x: 6,
    y: 6,
    radius: 6,
    color: type === "glow" ? "#ffffff" : "#000000",
    brightness: 100,
    contrast: 100,
    saturation: 100,
    hue: 0,
  };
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
      checkpoint();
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
    const param = (k, label, min, max) =>
      field(
        label,
        fx[k],
        (value) => (fx[k] = Math.max(min, Math.min(max, value))),
        "number",
      );
    if (fx.type === "color") {
      param("brightness", "Brightness %", 0, 400);
      param("contrast", "Contrast %", 0, 400);
      param("saturation", "Saturation %", 0, 400);
      param("hue", "Hue", -360, 360);
    } else {
      param("radius", "Softness", 0, 100);
      if (fx.type !== "blur")
        field("Effect color", fx.color, (c) => (fx.color = c), "color");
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
    checkpoint();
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
  }
  button(box, editingStroke === p ? "Finish outline" : "Edit outline", () => {
    choose("select");
    traceLoop = 0;
    editingStroke = editingStroke === p ? null : p;
    refresh();
  }).className = "wide";
}
function bitmapTools(box, p, d) {
  if (d.traced) traceControls(box, p, d);
  if (d.bitmap) button(box, "Trace Bitmap", () => traceBitmap(p, d, false)).className = "wide";
  if (d.bitmapFill && d.kind === "rect")
    button(box, "Magic Wand", () => traceBitmap(p, d, true)).className = "wide";

  if (d.bitmap) {
    button(box, "Break apart", () => {
      checkpoint();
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
      checkpoint();
      fill.locked = !fill.locked;
      refresh();
    },
    fill.locked,
  );
  button(box, "Reset bitmap fill", () => {
    checkpoint();
    d.bitmapFill = initialBitmapFill(fill.source);
    refresh();
  });
}
function showInspector() {
  inspect();
  organizeInspector(
    toolPanels[tool] ?? current()?.name,
    path.length,
    current() && symbol(current()),
  );
}
function editInspector(change, value) {
  if (toolPanels[tool]) {
    change(value);
    if (tool === "pencil" || tool === "brush" || tool === "eraser" || tool === "bucket" || tool === "inkBottle") autosave();
    showInspector();
    return;
  }
  checkpoint();
  change(value);
  refresh();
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
  const add = (point) => {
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
  for (const point of p.videoCues ?? []) add(point);
  status.textContent = duration + " source frames at " + scene.fps + " fps";
  $("addMarker").onclick = () => {
    add({
      frame: graphicFrame(p, frame, duration),
      name: "Cue " + (list.childElementCount + 1),
      parameters: {},
    });
    list.lastChild.children[1].select();
  };
  $("saveMarkers").onclick = () => run((points) => {
    checkpoint();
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
      numeric(scene, "width", "Width");
      numeric(scene, "height", "Height");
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
      button(box, "Silent WebM", renderMovie).id = "videoExport";
      options(
        "Publish hidden layers",
        scene.includeHidden === false ? "exclude" : "include",
        { include: "Include", exclude: "Exclude" },
        (v) => (scene.includeHidden = v === "include"),
      );
      field(
        "FPS",
        scene.fps,
        (v) => (scene.fps = Math.min(120, Math.max(1, Math.round(v)))),
        "number",
      );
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
        checkpoint();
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
      checkpoint();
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
  if (p.erasures)
    button(box, "Restore erased areas", () => {
      checkpoint();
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
    if (d.videoSource && d.video.length)
      button(box, "Embed video", () => {
        checkpoint();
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
    p.start = Math.min(p.start ?? 1, symbol(p).frames);
  });
  if (!d.field && !d.button) {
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
              delete rig.hand;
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
        const c = resolvedPoses()[selected]._chain;
        if (c) {
          boneTiming(box, p, c.target.placement);
          for (const [name, prop, angle] of [
            ["Shoulder", "shoulderLimits", c.angle],
            ["Elbow", "elbowLimits", c.elbow],
            ...(c.hand ? [["Wrist", "wristLimits", c.wrist]] : []),
          ]) {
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
                  shoulder: degrees(c.angle),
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
          (s) => (rig.target = s),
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
        ])
          button(
            box,
            label,
            () => {
              checkpoint();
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
      for (const key of boneReferences)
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
        if (p.track?.[0] === k) delete p.track;
        const target = p.keys ? (p.keys[frame] = { ...v }) : p;
        if (target.channels && !target.channels.includes(k))
          target.channels.push(k);
        target[k] = k === "alpha" ? Math.max(0, Math.min(1, value)) : value;
      },
      "number",
    );
  }
  field("Pivot X", p.pivotX ?? 0, (n) => (p.pivotX = n), "number");
  field("Pivot Y", p.pivotY ?? 0, (n) => (p.pivotY = n), "number");
  button(box, "Center pivot", () => {
    checkpoint();
    const b = bounds(p);
    p.pivotX = (d.left ?? 0) + b.w / 2;
    p.pivotY = (d.top ?? 0) + b.h / 2;
    refresh();
  });
  button(box, "Reset pivot", () => {
    checkpoint();
    delete p.pivotX;
    delete p.pivotY;
    refresh();
  });
  builtInMotion(box, p);
  presetLibrary(box, "Motion", motionSource(p), validMotion, (data, event) =>
    applyMotion(p, data, event),
  );
  button(box, "Copy pose", () => {
    copiedPose = clone(v);
    refresh();
  });
  button(box, "Paste pose", () => {
    checkpoint();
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
      editingStroke = editingStroke === p ? null : p;
      refresh();
    }).className = "wide";
    if (editingStroke === p && d.kind === "pencil" && !d.quadratic)
      pathCommands(box, d);
    const choices = { "": "Uniform", taper: "Taper", brush: "Thin ends" };
    if (d.samples)
      Object.assign(choices, {
        pressure: "Pen pressure",
        tilt: "Pressure and tilt",
      });
    if (!d.quadratic)
      options("Width profile", d.profile ?? "", choices, (v) => {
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
      checkpoint();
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
  if (d.points || ["rect", "ellipse", "circle", "path", "polystar"].includes(d.kind)) {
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
        delete d.bitmapFill;
        delete d.gradientAxis;
        d.gradient = kind;
      },
    );
    if (d.gradient) {
      field(
        "End color",
        d.endColor ?? "#ffffff",
        (c) => (d.endColor = c),
        "color",
      );
      if (d.gradient === "linear")
        field("Angle", d.angle ?? 0, (a) => { delete d.gradientAxis; d.angle = a; }, "number");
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
        }
        else delete p.sync;
      },
    );
    if (d.frames > 1) {
      const grid = document.createElement("div");
      grid.className = "wide poses";
      button(box, "Pick frame", () =>
        framePicker(grid, p, 1 + 9 * Math.floor(((p.start ?? 1) - 1) / 9)),
      ).className = "wide";
      box.append(grid);
    }
    field(
      "First frame",
      p.start ?? 1,
      (n) => (p.start = Math.min(d.frames, Math.max(1, Math.round(n)))),
      "number",
    );
  }
  if (!d.field && !d.button && !d.video)
    button(box, "Edit symbol", () => navigate([...path, p.symbol])).className =
      "wide";
  if (!d.field && !d.button && !d.video && !p.hidden && v.visible)
    button(box, "Edit in place", editInPlace).className = "wide";
  button(box, "Make unique", () => {
    checkpoint();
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
      checkpoint();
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
    checkpoint();
    const copy = clone(p);
    delete copy.ik;
    copy.name = "item" + crypto.randomUUID().slice(0, 6);
    items.splice(++selected, 0, copy);
    refresh();
  });
  button(box, "Delete", () => {
    checkpoint();
    for (const layer of items) {
      if (layer.mask === p.name) delete layer.mask;
      if (usesBone(layer, p.name)) delete layer.ik;
    }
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
  if (save) checkpoint();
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
    const [x1, y1, x2, y2] = ease;
    return [1 - x2, 1 - y2, 1 - x1, 1 - y1];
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
      (f, i) => !p.keys[f].visible || (i > 0 && !p.keys[times[i - 1]].tween),
    )
  )
    return captureFrames(p, start, end, true);
  const result = {};
  times.forEach((f, i) => {
    const key = pose(p, f);
    for (const name of ["ease", "curves", "bendX", "bendY"]) delete key[name];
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
function pasteLayer(p, layer, end, keys) {
  if (p && p.symbol === layer.symbol) replaceFrames(p, frame, end, clone(keys));
  else {
    if (p) replaceFrames(p, frame, end, { 0: { visible: false } });
    const copy = clone(layer);
    delete copy.mask;
    delete copy.ik;
    delete copy.show;
    delete copy.track;
    copy.name = "item" + crypto.randomUUID().slice(0, 8);
    copy.keys = { 1: { visible: false } };
    replaceFrames(copy, frame, end, clone(keys));
    items.splice(++selected, 0, copy);
  }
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
    checkpoint();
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
    checkpoint();
    root.frames = Math.max(root.frames, end);
    for (const { layer, keys } of tracks)
      pasteLayer(tracks.length === 1 ? p : null, layer, end, keys);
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
    checkpoint();
    for (const layer of layers) {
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
      tracks: layers.map((layer) => ({
        layer: clone(layer),
        keys: captureFrames(layer, a, b),
      })),
      length: b - a + 1,
    };
    note("Copied " + (b - a + 1) + " frames.");
    if (op === "copy") return;
    checkpoint();
    for (const layer of layers)
      replaceFrames(layer, a, b, { 0: { visible: false } });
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
    checkpoint();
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
  checkpoint();
  const key = pose(p, frame);
  delete key.channels;
  p.keys[frame] = { ...key, tween: true, split: true };
  refresh();
}
$("addPropertyKey").onclick = () => {
  const p = current();
  property = $("keyChannel").value;
  $("propertyDialog").close();
  checkpoint();
  const key = (p.keys[frame] ??= {
    ...pose(p, frame),
    channels: [],
    tween: true,
  });
  if (key.channels && !key.channels.includes(property))
    key.channels.push(property);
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
    if (!p.keys?.[f] && (f !== 1 || p.keys)) continue;
    cell.classList.add("keyHandle");
    cell.onpointerdown = (event) => {
      stop();
      dragged = false;
      cell.setPointerCapture(event.pointerId);
      const chosen =
        selected === i && keySelection.includes(f)
          ? keySelection.filter((n) => p.keys?.[n] || n === f)
          : [f];
      const picked = selectedRows.includes(i) && keySelection.includes(f);
      const span = picked ? keySelection : [f];
      const sources = picked ? selectedRows : [i];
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
        const moving = target === i && sources.length === 1 ? chosen : span;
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
        if (p.ik && target === i && (event.metaKey || event.ctrlKey))
          return shiftArmaturePose(p, f, dest, copy);
        if (target !== i || sources.length > 1) {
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
          const data = sources.map((index) => ({
            layer: clone(items[index]),
            keys: captureFrames(items[index], a, b),
          }));
          checkpoint();
          if (!copy)
            for (const index of sources)
              replaceFrames(items[index], a, b, { 0: { visible: false } });
          frame = a + offset;
          // Start at the bottom so extra symbol layers preserve stacking order.
          for (let j = data.length - 1; j >= 0; j--) {
            selected = items.indexOf(destinations[j]);
            pasteLayer(
              destinations[j],
              data[j].layer,
              b + offset,
              data[j].keys,
            );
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
        checkpoint();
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
  checkpoint();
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
      checkpoint();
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
          checkpoint();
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
    checkpoint();
    detachBranches(branches);
    const removed = new Set(branches.flatMap(leaves).map((p) => p.name));
    for (const p of items) {
      if (removed.has(p.name)) detachSoundLayer(p);
      if (removed.has(p.mask)) delete p.mask;
      if (boneReferences.some((key) => removed.has(p.ik?.[key]))) delete p.ik;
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
  checkpoint();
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
    if (names.has(layer.mask)) layer.mask = names.get(layer.mask);
    if (names.has(layer.motionGuide))
      layer.motionGuide = names.get(layer.motionGuide);
    if (layer.ik) {
      for (const key of boneReferences)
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
  checkpoint();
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
  checkpoint();
  folderSelection.node.value.name = name;
  $("folderMenu").close();
  refresh();
};
$("ungroupFolder").onclick = () => {
  const { tree, node } = folderSelection;
  checkpoint();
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
      if (data === current()) {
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
      checkpoint();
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
  paintSelection();
}
// A long exposure sheet can contain millions of empty cells. Keep all layer
// headers in the DOM for ordering and render cells near the viewport only.
let visibleTracks;
function timeline() {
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
          if (!v.visible) cell.classList.add("blank");
          if (v.tween || p.track) cell.classList.add("motion");
        }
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
$("libraryDuplicate").onclick = () => {
  $("libraryMenu").close();
  checkpoint();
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
  $("assetSample").replaceChildren();
  previewCell($("assetSample"), canvasScene(false, true),
    { name: "sample", symbol: assetList.value }, Number(assetFrame.value), "symbol");
}
function selectAsset() {
  $("assetMessage").textContent = "";
  const id = assetList.value;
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
  $("assetUses").textContent = refs.length + " placements" + (fill ? " · bitmap fill" : "") +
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
  checkpoint();
  scene.symbols[id].title = title;
  scene.symbols[id].libraryPath = folder;
  refresh();
  assetScope.selectedIndex = 0;
  organizeAssets(id);
};
$("assetSmooth").onchange = () => {
  checkpoint();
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
    checkpoint();
    images.set(bitmap, image);
    target.bitmap = bitmap;
    refresh();
    selectAsset();
  } catch (e) {
    $("assetMessage").textContent = "Image update failed. " + e.message;
  }
};
$("assetRemove").onclick = () => {
  checkpoint();
  delete scene.symbols[assetList.value];
  refresh();
  organizeAssets("");
};
$("assetReplace").onclick = () => {
  const id = assetList.value;
  checkpoint();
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
function updateGuides() {
  const tables = new Map();
  for (const p of items) {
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
    const path = tables.get(source);
    if (path.length > 1) p.motionPath = path;
    else delete p.motionPath;
  }
}
function refresh() {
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
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  $("duration").textContent = "/ " + root.frames + "  ·  " + scene.fps + " fps";
  $("frame").max = root.frames;
  $("frame").value = frame;
  $("label").value =
    Object.keys(root.labels).find((n) => root.labels[n] === frame) ?? "";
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
$("label").onchange = (e) => {
  checkpoint();
  for (const name in root.labels)
    if (root.labels[name] === frame) delete root.labels[name];
  if (e.target.value) root.labels[e.target.value] = frame;
  refresh();
};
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
function soundTime(frames) {
  const start = trimSeconds("start"),
    end = trimSeconds("end");
  soundUnit = frames ? scene.fps : 1;
  $("sound-start").value = start * soundUnit;
  $("sound-end").value = end * soundUnit;
  $("soundSeconds").setAttribute("aria-pressed", String(!frames));
  $("soundFrames").setAttribute("aria-pressed", String(frames));
  $("soundIn").textContent = frames ? "Trim start (fr)" : "Trim start (s)";
  $("soundOut").textContent = frames ? "Trim end (fr)" : "Trim end (s)";
  paintEnvelope();
}
function zoomSound(factor) {
  const viewport = $("soundView");
  const center = viewport.scrollLeft + viewport.clientWidth / 2;
  soundZoom *= factor;
  paintEnvelope();
  viewport.scrollLeft = center * factor - viewport.clientWidth / 2;
}
$("soundSeconds").onclick = () => soundTime(false);
$("soundFrames").onclick = () => soundTime(true);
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
  const local = (e) => (seconds(e) - start) / (end - start);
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
      const increment = 1 / 44100;
      const t = seconds(move);
      const v =
        edge === "start"
          ? Math.min(end - increment, Math.max(0, t))
          : Math.max(start + increment, Math.min(duration, t));
      $("sound-" + edge).value = +(v * soundUnit).toFixed(6);
    } else {
      if (interior) {
        const before = soundPoints[index - 1][0],
          after = soundPoints[index + 1][0];
        const gap = Math.min(0.001, (after - before) / 3);
        soundPoints[index][0] = Math.max(
          before + gap,
          Math.min(after - gap, local(move)),
        );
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
  checkpoint();
  cue.segment = [begin, cut];
  writeCue(frame, soundLayer(), { ...clone(cue), segment: [cut, end] });
  finishSound();
};
$("removeSound").onclick = () => {
  checkpoint();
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
  checkpoint();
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
  checkpoint();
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
  checkpoint();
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
  soundTime(false);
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
    const [begin, finish] = cue.segment ?? [
      0,
      (cue.end - cue.start) * cue.plays,
    ];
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
  checkpoint();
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
  checkpoint();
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
  checkpoint();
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
    if (p.keys) remove(p.keys);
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
  checkpoint();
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
    checkpoint();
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
        ...boneReferences.map((key) => layer.ik?.[key]),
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
  checkpoint();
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
      check.checked = layer === current();
      check.disabled = check.checked || !!layer.locked;
      label.append(check, layer.name);
      $("members").append(label);
    }
    openSymbolDialog(false);
    return;
  }
  checkpoint();
  if (mode === "extend") {
    root.frames++;
    for (const p of items) {
      if (p.keys) shiftAfter(p.keys);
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
  if (pen && ["Escape", "Enter"].includes(e.key)) {
    e.preventDefault();
    return choose("select");
  }
  if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
      !e.target.matches("select,[contenteditable=true]")) {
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
let previewAudio, previewMuted = false;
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
  if (command === "mute") {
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
$("play").oncontextmenu = (event) => {
  transportMenu.replaceChildren();
  for (const [id, label] of Object.entries({
    once: timer ? "Pause" : "Play once · Enter",
    buttons: "Preview buttons…",
    rewind: "Rewind · Home",
    back: "Step backward · ,",
    forward: "Step forward · .",
    last: "Go to end · End",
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
function nextPlaybackFrame() {
  const [a, b] = playbackRange ?? [1, root.frames];
  return frame < a || frame >= b ? a : frame + 1;
}
function stop() {
  previewAudio?.context.close();
  previewAudio=null;
  clearInterval(timer);
  timer = null;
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
  $("play").textContent = "Ⅱ Pause";
  startPreviewAudio();
  timer = setInterval(() => {
    if (once && frame >= last) {
      stop();
      refreshPlayhead();
      return;
    }
    frame = nextPlaybackFrame();
    syncPreviewAudio();
    $("frame").value = frame;
    paint();
    document.querySelectorAll(".track").forEach((row) => {
      row.querySelector(":scope > button.active")?.classList.remove("active");
      row.children[frame]?.classList.add("active");
    });
  }, 1000 / scene.fps);
}
function point(e, snap = true) {
  const rect = $("surface").getBoundingClientRect(),
    unit = snap && $("snap").checked ? 8 : 1;
  const local = contextMatrix()
    .inverse()
    .transformPoint({
      x: ((e.clientX - rect.left) * scene.width) / rect.width,
      y: ((e.clientY - rect.top) * scene.height) / rect.height,
    });
  return {
    x: Math.round(local.x / unit) * unit - offset("width"),
    y: Math.round(local.y / unit) * unit - offset("height"),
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
  delete d.gradientAxis;
  delete d.bitmapFill;
  if (s.gradient === "bitmap") {
    d.bitmapFill = { ...s.bitmapFill, locked: s.lock === "on" };
  } else if (s.gradient) {
    d.gradient = s.gradient;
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
  const vertices = pencil ? d.art[0][3] : d.anchors.map((n) => n.at);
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
    checkpoint();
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
      applyBucket(target, m);
    }
    updateArt(target);
    refresh();
    return;
  }
  note("Click an editable fill or stroke.");
}
function eraserSettings() {
  return {
    size: 24,
    mode: "normal",
    shape: "round",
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
  const d = symbol(p);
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
  probeArtwork(ctx, d, p, part);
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
  checkpoint();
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
  select("Brush sizing", "sizing", {
    screen: "Fixed screen size",
    stage: "Scale with stage",
  });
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
function brushMove(e) {
  let { x, y } = point(e, false);
  if (drag && e.shiftKey) {
    if (Math.abs(x - drag.x) > Math.abs(y - drag.y)) y = drag.y;
    else x = drag.x;
  }
  const s = drag?.brush ?? (tool === "eraser" ? eraserSettings() : brushSettings());
  const m = contextMatrix();
  let radius = s.size / 2,
    angle = (s.angle * Math.PI) / 180;
  if (s.sizing === "screen")
    radius *=
      scene.width /
      $("surface").getBoundingClientRect().width /
      Math.hypot(m.a, m.b);
  if (e.pointerType === "pen") {
    if (s.pressure === "on") radius *= Math.max(0.05, e.pressure);
    if (s.tilt === "on") angle += Math.atan2(e.tiltY, e.tiltX);
  }
  const stamp = s.shape === "square"
    ? [[x-radius,y-radius],[x+radius,y-radius],[x+radius,y+radius],[x-radius,y+radius]]
    : Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12,
      u = radius * Math.cos(a),
      v = radius * Math.sin(a) * (s.shape === "round" ? 1 : s.thickness / 100);
    return [
      x + u * Math.cos(angle) - v * Math.sin(angle),
      y + u * Math.sin(angle) + v * Math.cos(angle),
    ];
  });
  const ghost = $("brushGhost");
  ghost.removeAttribute("hidden");
  ghost.setAttribute(
    "viewBox",
    [-offset("width"), -offset("height"), scene.width, scene.height].join(" "),
  );
  $("brushCursor").setAttribute("points", stamp.join(" "));
  if (!drag) return;
  const poly = drag.last ? brushSweep(drag.last, stamp) : stamp;
  drag.last = stamp;
  drag.polys.push(poly);
  drag.preview += "M" + poly.join("L") + "Z";
  $("brushPreview").setAttribute("d", drag.preview);
}
$("surface").addEventListener("pointerleave", () =>
  $("brushGhost").setAttribute("hidden", ""),
);
function finishBrush() {
  const { brush, polys, x, y } = drag;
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
        !symbol(layer).fill ||
        symbol(layer).openPath ||
        symbol(layer).points
      )
        return note("Select a visible, unlocked fill to paint.");
      index = target + 1;
    }
  }
  checkpoint();
  const p = { name: "brush" + crypto.randomUUID().slice(0, 6) };
  paintShape(p, polys, $("paint").value);
  const d = symbol(p);
  d.brush = brush;
  if (target >= 0) {
    const layer = items[target],
      m = placementMatrix(resolvedPoses()[target], layer);
    d.brushClip = {
      art: clone(symbol(layer).art),
      matrix: [m.a, m.b, m.c, m.d, m.e - p.x, m.f - p.y],
    };
  }
  if (frame > 1) p.show = [frame, root.frames];
  items.splice(index, 0, p);
  selected = brush.mode === "selection" ? target : index;
  refresh();
}
function stageIndex(x,y, at = frame) {
    const poses = resolvedPoses(at);
    return items.findLastIndex((p, i) => {
      if (p.locked || p.hidden) return false;
      const b = bounds(p, poses[i]),
        local = b.matrix.inverse().transformPoint({ x: x - b.x, y: y - b.y });
      const d = symbol(p);
      if (p.erasures)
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
          : d.art[0][3];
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
$("surface").onpointerdown = (e) => {
  stop();
  if (pen) return penDown(e);
  if (["inkBottle", "bucket", "eyedropper"].includes(tool))
    return usePaintTool(point(e, false));
  if (tool === "brush" || tool === "eraser") {
    $("surface").setPointerCapture(e.pointerId);
    const erasing = tool === "eraser";
    const brush = erasing ? eraserSettings() : brushSettings();
    drag = { ...point(e, false), brush, polys: [], preview: "" };
    $("brushPreview").setAttribute("fill", erasing ? "#ffffffaa" : $("paint").value);
    return brushMove(e);
  }
  const { x, y } = point(e);
  let group, originFrame = frame;
  if (tool === "select") {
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
  drag = { x, y, group };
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
      checkpoint();
      d.points = path.map(([x, y]) => [x / d.w, y / d.h]);
      if (d.samples) d.samples = path.map((pt) => pt.slice(2));
      d.pencilMode ??= "ink";
      updateArt(d);
      refresh();
      note(command + " · " + before + " → " + (path.length - 1) + " segments");
    });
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
      const path = pencilTrace(drag);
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
  if (pen) return penMove(e);
  if (tool === "brush" || tool === "eraser") return brushMove(e);
  if (!drag) return;
  if (tool === "polystar") {
    $("polyPreview").setAttribute("points", polyBox(e).preview);
    return;
  }
  if (drag.points) {
    extendStroke(e);
    const preview = drag.pencil ? pencilTrace(drag) : drag.points;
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
  if (pen) return penUp();
  if (!drag) return;
  if (drag.brush) return finishBrush();
  checkpoint();
  if (tool === "select") {
    const { x, y } = point(e);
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
    if (drag.points) {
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
      ["rect", "circle"].includes(tool) &&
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
  checkpoint();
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
  checkpoint();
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
  checkpoint();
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
async function compile(publish, debug) {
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
    body: JSON.stringify({ ...doc, legacy: undefined, debug }),
  });
  const body = await response.text();
  if (!response.ok) {
    $("result").textContent = "Build failed";
    $("error").textContent = body;
    return;
  }
  if (publish) {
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
$("publish").onclick = () => {
  stop();
  $("publishName").textContent = doc.name;
  $("publishDialog").showModal();
};
$("publishForm").onsubmit = () => {
  $("publishDialog").close();
  compile(true);
};

$("videoPlace").onchange = () => {
  $("videoPlacement").disabled = !$("videoPlace").checked;
};
let replacementVideo;
function chooseVideo(id) {
  replacementVideo = id;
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
  const id = replacementVideo ?? "video" + crypto.randomUUID().slice(0, 8);
  const previous = scene.symbols[id];
  const linked = previous ? !!previous.videoSource : $("linkVideo").checked;
  try {
    const libraryOnly = !previous && !$("videoPlace").checked;
    const guide = !libraryOnly && $("videoTrace").checked;
    const mode = $("videoMode").value;
    const start = $("videoAtFrame").checked ? frame : 1;
    const extend = $("videoExtend").checked;
    const resize = $("videoResize").checked;
    const audio = !previous && $("videoAudio").checked;
    if (audio && !libraryOnly && cueAt(start, ""))
      throw Error(
        "A sound already starts on frame " +
          start +
          ". Import into the Library or choose another frame.",
      );
    let w, h, sound, embeddedCues;
    const video = [];
    let size =
      before.length - JSON.stringify(previous?.video ?? []).length + 512;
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
    if (audio || /\.(flv|f4v)$/i.test(file.name)) {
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
      media.muted = true;
      const ready = wait("onloadeddata");
      media.src = url;
      await ready;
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
    checkpoint();
    for (const [key, image] of cache) images.set(key, image);
    if (sound) {
      const key = crypto.randomUUID();
      (scene.sounds ??= {})[key] = { ...sound, name: file.name + ".wav" };
      if (!libraryOnly)
        writeCue(start, "", {
          id: key,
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
          if (p.symbol === id && p.start > frames) p.start = frames;
      refresh();
    } else {
      scene.symbols[id] = {
        kind: "video",
        title: file.name,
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
    note(message + (libraryOnly ? " Added to Library only." : ""));
  } catch (error) {
    note("Video import failed. " + error.message);
  } finally {
    URL.revokeObjectURL(url);
  }
};
async function readImage(file) {
  const bytes = await file.arrayBuffer();
  let raw = "";
  for (let i = 0; i < bytes.byteLength; i += 32768)
    raw += String.fromCharCode(...new Uint8Array(bytes.slice(i, i + 32768)));
  const bitmap = btoa(raw);
  return { bitmap, image: await decodeBitmap(bitmap) };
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
      let pixels = 0, width = 0, height = 0;
      for (const {file,number} of list) {
        const {bitmap,image} = await readImage(file);
        pending.push({bitmap,image,file,number});
        if (!dialog.open) return;
        pixels += image.width * image.height;
        if (pixels > 128000000) throw Error("Use at most 128 megapixels across the sequence.");
        width = Math.max(width,image.width);
        height = Math.max(height,image.height);
      }
      if (timeline !== root || before !== JSON.stringify(doc))
        throw Error("Timeline changed during import. Reopen the sequence.");
      const factor = scale ? Math.min(scene.width / width,scene.height / height) : 1;
      const children = [];
      checkpoint();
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
        if (images.get(bitmap) !== image) image.close();
    }
  };
  dialog.showModal();
}
$("importImage").onclick = () => $("imageFile").click();
$("imageFile").onchange = async (e) => {
  const files = Array.from(e.target.files), file = files[0];
  e.target.value = "";
  try {
    if (files.length > 1) return sequenceDialog(files);
    if (file.size * 1.34 + JSON.stringify(doc).length > 3500000)
      throw Error("Image exceeds local project size limit.");
    const { bitmap, image } = await readImage(file);
    const id = "image" + crypto.randomUUID().slice(0, 8);
    const factor = Math.min(
      1,
      (scene.width * 0.8) / image.width,
      (scene.height * 0.8) / image.height,
    );
    checkpoint();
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
    checkpoint();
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
  checkpoint();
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
