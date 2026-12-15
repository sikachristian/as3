import { organizeInspector, addMessage, icon } from "./workspace.js";
import {
  easeAt,
  solveBones,
  contour,
  sceneList,
  createPlayer,
  pose,
  decodeBitmap,
  placementMatrix,
} from "./player.js";
const $ = (id) => document.getElementById(id);
const [station, form, ink] = await (await fetch("/examples")).json();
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
    /Saved locally|exported|already exists|failed|Rendering PNG|Encoding WebM/i.test(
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
  scene = doc.scene;
  root = scene.symbols[path.at(-1)];
  root.labels ??= {};
  items = root.children ??= [];
  actions = path.length > 1 ? (root.actions ??= {}) : doc.actions;
}
function history(from, to) {
  to.push(snapshot());
  ({ doc, selected, frame, path, contexts } = from.pop());
  bind();
  refresh();
}
$("undo").onclick = () => history(past, future);
$("redo").onclick = () => history(future, past);
function choose(t) {
  tool = t;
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
let images;
async function openProject(data) {
  const cache = new Map();
  for (const d of Object.values(data.scene.symbols))
    if (d.bitmap) cache.set(d.bitmap, await decodeBitmap(d.bitmap));
  zoom = null;
  images = cache;
  $("onionSize").value = "2";
  $("onionLines").classList.remove("active");
  $("editRange").classList.remove("active");
  $("onion").classList.remove("active");
  $("anchorOnion").classList.remove("active");
  copiedPose = null;
  frameClipboard = null;
  layerClipboard = null;
  $("linkedKit").checked = false;
  $("search").value = "";
  doc = clone(data);
  path = [doc.scene.root];
  contexts = [];
  bind();
  selected = -1;
  frame = 1;
  past = [];
  future = [];
  $("home").hidden = true;
  $("work").hidden = false;
  choose("select");
  refresh();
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
import { readXfl, writeXfl, readFolder, checksum } from "./xfl.js";
function saveLegacy(extension) {
  try {
    download(bundle(writeXfl(doc, pose, placementMatrix)), extension);
    note(
      "Experimental XFL archive. Rectangles and transforms only. Keep your Studio project.",
    );
  } catch (error) {
    note(error.message);
  }
}
import { bitmapMovie, swfImages } from "./swf.js";
async function importMovie(file) {
  const { fps, images } = await swfImages(file);
  const root = {
    frames: images.length,
    labels: {},
    scripts: {},
    children: [],
    art: [],
  };
  const scene = {
    version: 1,
    width: 1,
    height: 1,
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
    scene.width = Math.max(scene.width, w);
    scene.height = Math.max(scene.height, h);
    scene.symbols[symbol] = {
      frames: 1,
      kind: "bitmap",
      title: "Image " + (i + 1),
      bitmap,
      w,
      h,
    };
    root.children.push({
      name: "image" + (i + 1),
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
const storage = "studio.v1";
$("restore").hidden = !localStorage.getItem(storage);
$("restore").onclick = () =>
  openProject(JSON.parse(localStorage.getItem(storage)));
$("projects").onclick = () => {
  stop();
  $("work").hidden = true;
  $("home").hidden = false;
  $("restore").hidden = false;
};
$("folderOpen").onclick = () => $("folderInput").click();
$("folderInput").onchange = async (event) => {
  const files = Array.from(event.target.files);
  event.target.value = "";
  try {
    await openProject(await readFolder(files, form.main));
  } catch (error) {
    alert(error.message);
  }
};
$("open").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  try {
    const file = e.target.files[0];
    e.target.value = "";
    if (/\.swf$/i.test(file.name)) return await importMovie(file);
    if (/\.(xfl|fla)$/i.test(file.name))
      return await openProject(await readXfl(file, form.main));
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
  }
  e.target.value = "";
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
function canvasScene(exporting = false) {
  const copy = clone({ ...scene, sounds: undefined });
  for (const data of Object.values(copy.symbols)) {
    delete data.scripts;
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
async function renderMovie() {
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
    if (container.querySelector("input,textarea,output,button"))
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
async function rasterize(swf = false) {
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
  if (!swf) main.art.shift();
  const container = document.createElement("div");
  const player = await createPlayer({
    container,
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    if (container.querySelector("input,textarea,output,button"))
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
    for (let i = 0; i < count; i++) {
      if (i) player.step();
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(container.querySelector("canvas"), 0, 0, w, h);
      const x = (i % cols) * w,
        y = Math.floor(i / cols) * h;
      sheet.getContext("2d").drawImage(tile, x, y);
      const file = "frames/" + String(i + 1).padStart(4, "0") + ".png";
      frames.push({ file, x, y, w, h, time: i / fps });
      // Avoid waiting for a separate browser idle period for each frame.
      files.push([
        file,
        Uint8Array.from(atob(tile.toDataURL().split(",")[1]), (ch) =>
          ch.charCodeAt(0),
        ),
      ]);
      note("Rendering PNG " + (i + 1) + " / " + count);
      if (i % 8 === 0) await new Promise(requestAnimationFrame);
    }
    if (swf) {
      download(bitmapMovie(w, h, fps, files), ".swf");
      return note("SWF 8 exported as bitmap frames without scripts or sound.");
    }
    files.push(
      ["sheet.png", await png(sheet)],
      [
        "sheet.json",
        new TextEncoder().encode(
          JSON.stringify(
            { width, height, fps, frames, labels: main.labels },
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
function download(content, extension) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content]));
  link.download = doc.name + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$("save").onclick = () => {
  download(JSON.stringify(doc, null, 2), ".as3studio");
  note("Saved locally");
};
$("name").onchange = (e) => {
  checkpoint();
  doc.name = e.target.value;
  refresh();
};
function resolvedPoses() {
  const poses = items.map((layer) => ({
    ...pose(layer, frame),
    placement: layer,
    name: layer.name,
  }));
  solveBones(poses);
  return poses;
}
$("bones").onchange = () => choose(tool);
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
      [u, c.lower, c.target].some(
        (v) => v.placement.locked || v.placement.hidden || !v.visible,
      )
    )
      continue;
    const { x, y, jx, jy, tx, ty, angle, elbow, target } = c;
    const goalX = target.x + (target.placement.pivotX ?? 0),
      goalY = target.y + (target.placement.pivotY ?? 0);
    element("path", {
      d: `M${x} ${y} L${jx} ${jy} L${tx} ${ty} L${goalX} ${goalY}`,
    });
    for (const [cx, cy, parent, limits] of [
      [x, y, 0, u.placement.ik.shoulderLimits],
      [jx, jy, angle, u.placement.ik.elbowLimits],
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
    for (const [part, cx, cy] of [
      ["root", x, y],
      ["bend", jx, jy],
      ["tip", goalX, goalY],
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
            const bend = part === "bend";
            const direction = Math.atan2(
              cy + dy - (bend ? y : jy),
              cx + dx - (bend ? x : jx),
            );
            const delta = direction - angle - (bend ? 0 : elbow);
            const turn = degrees(Math.atan2(Math.sin(delta), Math.cos(delta)));
            keyJoint(p, {
              fk: true,
              shoulder: degrees(angle) + (bend ? turn : 0),
              flex: degrees(elbow) + (bend ? 0 : turn),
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
function highlight(b) {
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
  const width = cell.getBoundingClientRect().width;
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
      row.children[frame].classList.remove("active");
      row.children[next].classList.add("active");
    }
    frame = next;
    $("frame").value = next;
    paint();
  };
  cell.onpointerup = cell.onpointercancel = (end) => {
    cell.onpointerup = cell.onpointercancel = cell.onpointermove = null;
    if (end.type === "pointercancel") frame = start;
    else if (start === frame) return;
    refresh();
  };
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
  const [a, b] = onionRange(),
    f = Array.from(header.children).indexOf(cell);
  const width = cell.getBoundingClientRect().width;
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
    cell.onpointerdown = edge ? markerStart : scrubStart;
  }
  for (const ghost of enabled ? [false, true] : [false]) {
    const copy = canvasScene();
    const levels = contextStack();
    copy.root = path.at(-1 - levels.length);
    const container = ghost ? document.createElement("div") : $("art");
    if (ghost) delete copy.symbols[copy.root].art;
    else
      for (const p of copy.symbols[path.at(-1)].children)
        if (!p.sync)
          p.start =
            (((p.start ?? 1) + frame - 2) % copy.symbols[p.symbol].frames) + 1;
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
  input.onchange = () => {
    checkpoint();
    change(type === "number" ? Number(input.value) : input.value);
    refresh();
  };
  label.append(input);
  $("properties").append(label);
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
function updateArt(d) {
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
      ],
    ];
  if (d.kind === "circle")
    d.art = [["circle", d.w / 2, d.w / 2, d.w / 2, d.fill]];
}
function move(p, x, y) {
  if (p.keys) {
    p.keys[frame] = { ...pose(p, frame), x, y, visible: true };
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
  select.setAttribute("aria-label", title);
  select.value = initial;
  select.onchange = () => {
    checkpoint();
    apply(select.value);
    refresh();
  };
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
let property = "x";
function curveEditor(box, key) {
  options(
    "Motion channel",
    property,
    {
      x: "X",
      y: "Y",
      rotation: "Rotation",
      alpha: "Opacity",
      scaleX: "Scale X",
      scaleY: "Scale Y",
    },
    (v) => (property = v),
  );
  const mode = key.curves?.[property] ?? "";
  const custom = Array.isArray(mode);
  options(
    "Channel curve",
    custom ? "custom" : mode,
    {
      "": "Use tween easing",
      linear: "Linear",
      in: "Ease in",
      out: "Ease out",
      smooth: "Ease in and out",
      custom: "Custom Bézier",
    },
    (v) => {
      key.curves = {
        ...key.curves,
        [property]: v === "custom" ? [0.25, 0.1, 0.25, 1] : v,
      };
    },
  );
  const graph = document.createElement("canvas");
  graph.className = "wide curve";
  graph.width = 360;
  graph.height = 180;
  graph.setAttribute("aria-label", property + " over time");
  const ctx = graph.getContext("2d");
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
    ctx.lineTo(10 + 2 * i, 170 - 160 * easeAt(mode || key.ease, i / 170));
  ctx.strokeStyle = "#81e3ce";
  ctx.lineWidth = 3;
  ctx.stroke();
  box.append(graph);
  if (custom) {
    for (const [i, label] of [
      "Time 1",
      "Value 1",
      "Time 2",
      "Value 2",
    ].entries()) {
      field(
        label,
        mode[i],
        (n) => {
          const next = [...mode];
          next[i] = Math.min(1, Math.max(0, n));
          key.curves = { ...key.curves, [property]: next };
        },
        "number",
      );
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
      checkpoint();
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
    };
  });
}
function validEase(value) {
  return (
    ["linear", "smooth", "in", "out"].includes(value) ||
    (Array.isArray(value) && value.length === 4 && value.every(Number.isFinite))
  );
}
function validMotion(data) {
  return (
    Array.isArray(data) &&
    data.length >= 2 &&
    data[0].at === 0 &&
    data.every(
      (key, i) =>
        Number.isInteger(key.at) &&
        key.at < 2000 &&
        (!i || key.at > data[i - 1].at) &&
        key.values.length === channels.length &&
        key.values.every(Number.isFinite) &&
        Number.isFinite(key.bendX) &&
        Number.isFinite(key.bendY) &&
        validEase(key.ease) &&
        Object.values(key.curves).every(validEase),
    )
  );
}
function applyMotion(p, data, event) {
  const last = frame + data.at(-1).at;
  if (last > 2000) return note("Motion exceeds the 2,000 frame limit.");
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
function inspect() {
  const box = $("properties");
  box.replaceChildren();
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
      button(box, "SWF bitmap frames", () => rasterize(true)).id = "swfExport";
      button(box, "XFL beta", () => saveLegacy(".xfl")).id = "xflExport";
      button(box, "FLA beta", () => saveLegacy(".fla")).id = "flaExport";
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
  if (!d.button && !d.field && !d.bitmap)
    field("AS3 class", d.linkage ?? "", (value) => {
      const name = value.trim();
      if (!name) {
        delete d.linkage;
        return;
      }
      if (
        !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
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
        ["ellipse", "circle", "rect"].includes(symbol(layer).kind)
      )
        masks[layer.name] = layer.name;
    const available = items.filter(
      (other) =>
        other !== p &&
        !other.ik &&
        !items.some(
          (owner) =>
            owner !== p &&
            (owner.ik?.lower === other.name || owner.ik?.target === other.name),
        ),
    );
    if (
      !items.some(
        (owner) => owner.ik?.lower === p.name || owner.ik?.target === p.name,
      )
    ) {
      const choices = (exclude) =>
        Object.fromEntries(
          available
            .filter((o) => o.name !== exclude)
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
        const c = resolvedPoses()[selected]._chain;
        if (c) {
          for (const [name, prop, angle] of [
            ["Shoulder", "shoulderLimits", c.angle],
            ["Elbow", "elbowLimits", c.elbow],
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
          { "": "Choose target", ...choices(rig.lower) },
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
  field("Instance", p.name, (n) => {
    if (!/^[A-Za-z_]\w*$/.test(n) || items.some((i) => i.name === n))
      return note("Use a unique AS3 identifier.");
    for (const layer of items) {
      if (layer.mask === p.name) layer.mask = n;
      if (layer.motionGuide === p.name) layer.motionGuide = n;
      if (layer.ik?.lower === p.name) layer.ik.lower = n;
      if (layer.ik?.target === p.name) layer.ik.target = n;
    }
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
  if (p.keys?.[frame]?.tween) {
    const key = p.keys[frame];
    options(
      "Easing",
      key.ease ?? "linear",
      {
        linear: "Linear",
        in: "Ease in",
        out: "Ease out",
        smooth: "Ease in and out",
      },
      (mode) => (key.ease = mode),
    );
    curveEditor(box, key);
    field("Bend X", key.bendX ?? 0, (n) => (key.bendX = n), "number");
    field("Bend Y", key.bendY ?? 0, (n) => (key.bendY = n), "number");
  }
  if (d.w && !d.children) {
    field(
      "Width",
      d.w,
      (w) => {
        d.w = Math.max(1, w);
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
          d.h = Math.max(1, h);
          updateArt(d);
        },
        "number",
      );
  }
  if (d.points) {
    const choices = { "": "Uniform", taper: "Taper", brush: "Thin ends" };
    if (d.samples)
      Object.assign(choices, {
        pressure: "Pen pressure",
        tilt: "Pressure and tilt",
      });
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
        { single: "Single line", multiline: "Multiline", password: "Password" },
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
    options(
      "Typeface",
      d.font ?? "system-ui",
      {
        "system-ui": "System",
        serif: "Serif",
        "sans-serif": "Sans serif",
        monospace: "Monospace",
      },
      (v) => (d.font = v),
    );
    options(
      "Weight",
      d.weight ?? "600",
      { 400: "Regular", 600: "Semibold", 700: "Bold" },
      (v) => (d.weight = v),
    );
    field("Type size", d.size ?? 18, (t) => (d.size = t), "number");
    field("Text color", d.ink ?? "#122633", (c) => (d.ink = c), "color");
  }
  if (["rect", "ellipse", "circle"].includes(d.kind)) {
    button(box, "Shape key", () => {
      checkpoint();
      p.keys ??= { 1: pose(p, 1) };
      const kind = d.kind === "circle" ? "ellipse" : d.kind;
      p.keys[frame] = {
        ...v,
        visible: true,
        shape: v.shape ?? { kind, points: contour(kind), fill: d.fill },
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
      if (shape.kind === "custom") choices.custom = "Interpolated";
      options("Key shape", shape.kind, choices, (kind) => {
        shape.kind = kind;
        shape.points = contour(kind);
      });
      shapeHintControls(box, p);
      field("Key fill", shape.fill, (c) => (shape.fill = c), "color");
    }
  }
  if (d.points || ["rect", "ellipse", "circle"].includes(d.kind)) {
    options(
      "Paint style",
      d.gradient ?? "",
      { "": "Solid", linear: "Linear gradient", radial: "Radial gradient" },
      (kind) => (d.gradient = kind),
    );
    if (d.gradient) {
      field(
        "End color",
        d.endColor ?? "#ffffff",
        (c) => (d.endColor = c),
        "color",
      );
      if (d.gradient === "linear")
        field("Angle", d.angle ?? 0, (a) => (d.angle = a), "number");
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
    if (d.kind === "rect")
      field(
        "Corner radius",
        d.radius ?? 0,
        (n) => {
          d.radius = Math.max(0, n);
          updateArt(d);
        },
        "number",
      );
  }
  if (d.fill)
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
        if (mode) p.sync = mode;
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
  if (!d.field && !d.button)
    button(box, "Edit symbol", () => navigate([...path, p.symbol])).className =
      "wide";
  if (!d.field && !d.button && !p.hidden && v.visible)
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
      if (layer.ik?.lower === p.name || layer.ik?.target === p.name)
        delete layer.ik;
    }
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
  if (p && !symbol(p).button && !symbol(p).field) editInPlace();
  else if (!p && contexts[path.length - 1]) navigate(path.slice(0, -1));
};
function place(id, save = true, x = 32, y = 32) {
  if (save) checkpoint();
  const name = "item" + crypto.randomUUID().slice(0, 6);
  items.push({ name, symbol: id, x, y, ...scene.symbols[id].registration });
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
    ...Object.keys(current().keys ?? {}).map(Number),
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
    key.tween = i > 0;
    if (i) {
      const from = p.keys[times[i - 1]];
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
function frameOperation(op) {
  stop();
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
    checkpoint();
    for (const layer of layers)
      replaceFrames(layer, a, b, reverseFrames(layer, a, b));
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
  $("frameMenu").showModal();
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
        const width = cell.getBoundingClientRect().width;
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
$("frameWidth").onchange = () => {
  const size = Number($("frameWidth").value);
  $("rows").style.setProperty("--frame-width", size + "px");
  $("rows").classList.toggle("narrow", size < 20);
};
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
$("framePreview").onchange = updatePreviews;
// Keep the playback display list flat. The editor stores folder headers at
// insertion positions and records the containing folder on each direct child.
const timelineTracks = () =>
  Array.from($("rows").querySelectorAll(":scope > .track")).sort(
    (a, b) => a.dataset.index - b.dataset.index,
  );
let dragLayer, folderSelection, layerClipboard;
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
      if (removed.has(p.mask)) delete p.mask;
      if (removed.has(p.ik?.lower) || removed.has(p.ik?.target)) delete p.ik;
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
      for (const key of ["lower", "target"])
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
    $("timelineMenu").showModal();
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
        $("folderMenu").showModal();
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
function timeline() {
  keySelection = [];
  selectedRows = [];
  const rows = $("rows"),
    sx = rows.scrollLeft,
    sy = rows.scrollTop;
  rows.replaceChildren();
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
        $("layerMenu").showModal();
      };
    if (p) layerSwitches(head, [p], p.name);
    else layerSwitches(head, items, "all layers", true);
    if (!p) {
      const handle = document.createElement("div");
      handle.id = "namesGrip";
      handle.title = "Resize layer names";
      head.append(handle);
      splitter(handle, head, "clientX", "--names", 140, () => 420);
    }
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
            : f === 1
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
      if (i < 0 && root.stateButton)
        cell.textContent = ["", "Up", "Over", "Down", "Hit"][f];
      if (root.stateButton) cell.style.width = "58px";
      if (i < 0 && root.cues?.[f]) cell.textContent += "♪";
      cell.title = (i < 0 ? "Scene" : p.name) + " · " + f;
      if (p) {
        const v = pose(p, f);
        if (!v.visible) cell.classList.add("blank");
        if (v.tween || p.track) cell.classList.add("motion");
      }
    }
    if (p && !p.locked) keyControls(row, p, i);
  }
  folderRows(rows);
  updatePreviews();
  rows.scrollLeft = sx;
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
  navigate([...path, librarySource]);
};
$("libraryDuplicate").onclick = () => {
  $("libraryMenu").close();
  checkpoint();
  duplicateDefinition(librarySource);
  refresh();
};
function filterLibrary() {
  const q = $("search").value.trim().toLowerCase();
  for (const item of $("library").children)
    item.hidden = !item.textContent.toLowerCase().includes(q);
  const count = $("library").querySelectorAll("button:not([hidden])").length;
  $("libraryCount").textContent =
    "Symbols　 /　 " + String(count).padStart(2, "0");
  $("emptyLibrary").hidden = !!count;
  $("emptyLibrary").textContent = q
    ? "No results. Try another name."
    : "Import an image or create your first symbol.";
}
$("search").oninput = filterLibrary;
// Follow the same midpoint quadratic segments as the pencil artwork.
function guideTable(guide, def) {
  const m = placementMatrix(pose(guide, 1), guide);
  const points = def.points.map(([x, y]) =>
    m.transformPoint({ x: x * def.w, y: y * def.h }),
  );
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
  let start = points[0];
  append(start);
  for (let i = 1; i < points.length - 1; i++) {
    const c = points[i],
      b = points[i + 1];
    const end = { x: (c.x + b.x) / 2, y: (c.y + b.y) / 2 };
    for (let j = 1; j <= 16; j++) {
      const t = j / 16,
        s = 1 - t;
      append({
        x: s * s * start.x + 2 * s * t * c.x + t * t * end.x,
        y: s * s * start.y + 2 * s * t * c.y + t * t * end.y,
      });
    }
    start = end;
  }
  append(points.at(-1));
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
  const soundCue = root.cues?.[frame];
  $("cue").value = soundCue?.id ? "custom" : (soundCue ?? 0);
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  $("duration").textContent = "/ " + root.frames + "  ·  " + scene.fps + " fps";
  $("frame").max = root.frames;
  $("frame").value = frame;
  $("label").value =
    Object.keys(root.labels).find((n) => root.labels[n] === frame) ?? "";
  $("library").replaceChildren();
  for (const id of Object.keys(scene.symbols))
    if (!recursive(id)) {
      const item = button($("library"), scene.symbols[id].title ?? id, () =>
        place(id),
      );
      const def = scene.symbols[id];
      item.dataset.kind = def.button
        ? "Button"
        : def.field
          ? "Input"
          : def.bitmap
            ? "Image"
            : def.kind
              ? "Graphic"
              : "MovieClip";
      item.prepend(icon(def.button ? "rectangle-horizontal" : "box"));
      item.title = "Place a linked instance";
      item.oncontextmenu = (event) => {
        event.preventDefault();
        stop();
        librarySource = id;
        const d = scene.symbols[id];
        $("libraryEdit").disabled = !!(d.field || d.button);
        $("libraryTitle").textContent = item.textContent;
        $("libraryMenu").showModal();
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
  $("figmaMode").hidden = !doc.kit?.length;
  for (const component of doc.kit ?? [])
    button($("library"), component.title, () =>
      placeComponent(component),
    ).dataset.kit = "true";
  filterLibrary();
  inspect();
  organizeInspector(
    current()?.name,
    path.length,
    current() && symbol(current()),
  );
  timeline();
  paint();
  localStorage.setItem(storage, JSON.stringify(doc));
}
$("frame").onchange = (e) => {
  frame = Math.max(1, Math.min(root.frames, Math.round(+e.target.value)));
  refresh();
};
$("label").onchange = (e) => {
  checkpoint();
  for (const name in root.labels)
    if (root.labels[name] === frame) delete root.labels[name];
  if (e.target.value) root.labels[e.target.value] = frame;
  refresh();
};
let pendingSound;
function showAudio(id) {
  const asset = pendingSound ?? scene.sounds[id];
  const cue = root.cues?.[frame];
  const config =
    cue?.id === id
      ? cue
      : { mode: "event", volume: 1, plays: 1, start: 0, end: asset.duration };
  for (const key of ["mode", "volume", "plays", "start", "end"])
    $("sound-" + key).value = config[key];
  const ctx = $("wave").getContext("2d");
  ctx.clearRect(0, 0, 512, 100);
  ctx.fillStyle = "#7fe7da";
  asset.peaks.forEach((v, i) =>
    ctx.fillRect(i * 4, 50 - 49 * v, 3, Math.max(1, 98 * v)),
  );
  $("soundStatus").textContent =
    asset.name + "  ·  " + asset.duration.toFixed(2) + " s";
  $("assignSound").disabled = false;
}
$("audio").onclick = () => {
  stop();
  pendingSound = null;
  $("soundStatus").textContent = "";
  $("wave").getContext("2d").clearRect(0, 0, 512, 100);
  $("assignSound").disabled = true;
  $("sounds").replaceChildren();
  for (const [id, data] of Object.entries(scene.sounds ?? {}))
    $("sounds").add(new Option(data.name, id));
  if ($("sounds").length) {
    $("sounds").value = root.cues?.[frame]?.id ?? $("sounds").value;
    showAudio($("sounds").value);
  }
  $("soundDialog").showModal();
};
$("sounds").onchange = () => {
  pendingSound = null;
  showAudio($("sounds").value);
};
$("soundFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  try {
    if (file.size * 1.34 + JSON.stringify(doc).length > 3500000)
      throw Error("Audio exceeds the local project size limit.");
    const bytes = await file.arrayBuffer();
    const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(
      bytes.slice(0),
    );
    const samples = buffer.getChannelData(0),
      peaks = Array(128).fill(0);
    for (let i = 0; i < samples.length; i++) {
      const index = Math.floor((128 * i) / samples.length);
      peaks[index] = Math.max(peaks[index], Math.abs(samples[i]));
    }
    let raw = "";
    for (let i = 0; i < bytes.byteLength; i += 32768)
      raw += String.fromCharCode(...new Uint8Array(bytes.slice(i, i + 32768)));
    pendingSound = {
      name: file.name,
      duration: buffer.duration,
      peaks,
      bytes: btoa(raw),
    };
    $("sounds").selectedIndex = -1;
    showAudio("");
  } catch (error) {
    $("soundStatus").textContent = "Import failed. " + error.message;
  }
};
$("assignSound").onclick = () => {
  const id = pendingSound ? crypto.randomUUID() : $("sounds").value;
  const asset = pendingSound ?? scene.sounds[id];
  const start = Math.max(0, +$("sound-start").value),
    end = Math.min(asset.duration, +$("sound-end").value);
  if (start >= end) {
    $("soundStatus").textContent = "Trim end must follow start.";
    return;
  }

  checkpoint();
  scene.sounds ??= {};
  scene.sounds[id] = asset;
  root.cues ??= {};
  root.cues[frame] = {
    id,
    mode: $("sound-mode").value,
    start,
    end,
    volume: Math.max(0, Math.min(1, +$("sound-volume").value)),
    plays: Math.max(1, Math.min(99, Math.round(+$("sound-plays").value))),
  };
  $("soundDialog").close();
  refresh();
};

$("cue").onchange = (e) => {
  checkpoint();
  root.cues ??= {};
  if (+e.target.value) root.cues[frame] = +e.target.value;
  else delete root.cues[frame];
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
        layer.ik?.lower,
        layer.ik?.target,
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
    p.keys ??= { 1: pose(p, 1) };
    delete p.track;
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
document.onkeydown = (e) => {
  if (
    $("work").hidden ||
    document.querySelector("dialog[open]") ||
    e.target.matches("input,textarea")
  )
    return;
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
function stop() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "▶ Play";
}
$("play").onclick = () => {
  if (timer) {
    stop();
    refresh();
    return;
  }
  $("play").textContent = "Ⅱ Pause";
  timer = setInterval(() => {
    frame = (frame % root.frames) + 1;
    $("frame").value = frame;
    paint();
    document.querySelectorAll(".track").forEach((row) => {
      row.querySelector(":scope > button.active")?.classList.remove("active");
      row.children[frame].classList.add("active");
    });
  }, 1000 / scene.fps);
};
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
$("surface").onpointerdown = (e) => {
  stop();
  const { x, y } = point(e);
  if (tool === "select") {
    const poses = resolvedPoses();
    selected = items.findLastIndex((p, i) => {
      if (p.locked || p.hidden) return false;
      const b = bounds(p, poses[i]),
        local = b.matrix.inverse().transformPoint({ x: x - b.x, y: y - b.y });
      return (
        b.visible &&
        local.x >= 0 &&
        local.x <= b.w &&
        local.y >= 0 &&
        local.y <= b.h
      );
    });
    refresh();
    if (selected < 0) return;
  }
  $("surface").setPointerCapture(e.pointerId);
  drag = { x, y };
  if (tool === "pencil" || tool === "line") {
    drag.points = [[x, y]];
    if (tool === "pencil" && e.pointerType === "pen")
      drag.samples = [penSample(e)];
    $("sketch").setAttribute(
      "viewBox",
      [-offset("width"), -offset("height"), scene.width, scene.height].join(
        " ",
      ),
    );
    $("sketch").firstElementChild.setAttribute("stroke", $("paint").value);
    $("sketch").firstElementChild.setAttribute("points", x + "," + y);
    $("sketch").removeAttribute("hidden");
  }
  if (tool === "select") drag.origin = pose(current(), frame);
};
function penSample(e) {
  return [e.pressure, Math.min(1, Math.hypot(e.tiltX, e.tiltY) / 90)];
}
function extendStroke(e) {
  const { x, y } = point(e);
  if (tool === "line") drag.points.length = 1;
  drag.points.push([x, y]);
  if (drag.samples) drag.samples.push(penSample(e));
}
function boxAt(e) {
  if (drag.points) {
    extendStroke(e);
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
  return {
    x: Math.min(x, drag.x),
    y: Math.min(y, drag.y),
    w,
    h,
    visible: true,
  };
}
$("surface").onpointermove = (e) => {
  if (!drag) return;
  if (drag.points) {
    extendStroke(e);
    $("sketch").firstElementChild.setAttribute("points", drag.points.join(" "));
    return;
  }
  if (tool === "select") {
    const pos = point(e),
      b = bounds(current());
    highlight({ ...b, x: b.x + pos.x - drag.x, y: b.y + pos.y - drag.y });
  } else highlight(boxAt(e));
};
$("surface").onpointercancel = () => {
  drag = null;
  $("sketch").setAttribute("hidden", "");
  paint();
};
$("surface").onpointerup = (e) => {
  if (!drag) return;
  checkpoint();
  if (tool === "select") {
    const { x, y } = point(e);
    if ($("editRange").classList.contains("active")) {
      const [a, b] = onionRange(),
        keys = captureFrames(current(), a, b);
      for (const v of Object.values(keys)) {
        v.x += x - drag.x;
        v.y += y - drag.y;
      }
      replaceFrames(current(), a, b, keys);
    } else
      move(current(), drag.origin.x + x - drag.x, drag.origin.y + y - drag.y);
  } else {
    const { x, y, w, h } = boxAt(e),
      id = tool + crypto.randomUUID().slice(0, 6);
    const d = { kind: tool, w, h, frames: 1, fill: $("paint").value };
    if (drag.points) {
      d.stroke = 4;
      if (drag.samples) {
        d.profile = "pressure";
        d.samples = drag.samples;
      }
      d.points = drag.points.map(([a, b]) => [(a - x) / w, (b - y) / h]);
    }
    if (tool === "button") d.button = "Button";
    if (tool === "output" || tool === "input") {
      d.field = tool;
      d.text = tool === "output" ? "Text" : "";
      d.ink = "#16212c";
      d.fill = "#ffffff";
    }
    updateArt(d);
    scene.symbols[id] = d;
    const p = { name: id, symbol: id, x, y };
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
let mainSource = false;
function numberLines() {
  const count = $("script").value.split("\n").length;
  $("lineNumbers").textContent = Array.from(
    { length: count },
    (_, i) => i + 1,
  ).join("\n");
  $("lineNumbers").scrollTop = $("script").scrollTop;
}
$("script").oninput = numberLines;
$("script").onscroll = numberLines;
function loadSource(main) {
  mainSource = main;
  $("frameSource").setAttribute("aria-pressed", String(!main));
  $("mainSource").setAttribute("aria-pressed", String(main));
  $("codeContext").textContent = main
    ? "Main.as"
    : $("crumbs").lastElementChild.textContent +
      "　/　Frame " +
      String(frame).padStart(2, "0");
  $("script").value = main ? doc.main : (actions[frame] ?? "");
  numberLines();
}
function openActions(main, editing = false) {
  $("mainSource").disabled = $("frameSource").disabled = editing;
  stop();
  loadSource(main);
  $("code").showModal();
}
$("actions").onclick = () => openActions(mainSource);
$("mainSource").onclick = () => loadSource(true);
$("frameSource").onclick = () => loadSource(false);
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
async function compile(publish) {
  stop();
  $("outputLog").textContent = "";
  $("error").textContent = "";
  iframe.hidden = true;
  $("result").textContent = "Compiling ActionScript…";
  $("movie").showModal();
  const response = await fetch("/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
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
    return;
  }
  $("result").textContent = "Test Movie";
  iframe.style.setProperty(
    "--preview-height",
    Math.max(384, scene.height) + "px",
  );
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

$("importImage").onclick = () => $("imageFile").click();
$("imageFile").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  try {
    if (file.size * 1.34 + JSON.stringify(doc).length > 3500000)
      throw Error("Image exceeds local project size limit.");
    const bytes = await file.arrayBuffer();
    let raw = "";
    for (let i = 0; i < bytes.byteLength; i += 32768)
      raw += String.fromCharCode(...new Uint8Array(bytes.slice(i, i + 32768)));
    const bitmap = btoa(raw),
      image = await decodeBitmap(bitmap);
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
    const entry = {
      name: id,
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
