import { readText } from "./xfl-text.js";
import { readShape } from "./xfl-shape.js";
// Experimental translation of a restricted vector timeline. Only write files
// the reader can reconstruct. Never run ActionScript from imported archives.
const ns = "http://ns.adobe.com/xfl/2008/";
function supported(value) {
  if (!value)
    throw Error(
      "Unsupported XFL. Import supports static nested vector symbols or shared rectangular layers. Export requires shared rectangular layers.",
    );
  return value;
}
function xml(root, attributes, content) {
  const node = document.implementation.createDocument(ns, root).documentElement;
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  node.innerHTML = content;
  return new TextEncoder().encode(new XMLSerializer().serializeToString(node));
}
function frames(layer, content, placement) {
  return (
    '<DOMLayer name="' + layer + '"' +
    (placement?.locked ? ' locked="true"' : '') +
    (placement?.hidden ? ' visible="false"' : '') +
    (placement?.guide ? ' layerType="guide"' : '') +
    '><frames>' + content + "</frames></DOMLayer>"
  );
}
function attribute(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
// Flash uses a full affine matrix. Preserve both columns for rotated,
// mirrored, skewed and collapsed drawings, including the singular case.
export function readMatrix(m) {
  const a = num(m, "a", 1), b = num(m, "b");
  const c = num(m, "c"), d = num(m, "d", 1);
  const scaleX = Math.hypot(a, b);
  const pos = {
    x: num(m, "tx"), y: num(m, "ty"),
    rotation: (scaleX ? Math.atan2(b,a) : Math.atan2(-c,d)) * 180 / Math.PI,
    scaleX, scaleY: scaleX ? (a*d-b*c)/scaleX : Math.hypot(c,d),
  };
  if (scaleX && Math.abs(a*c+b*d) > Number.EPSILON * scaleX * Math.hypot(c,d))
    pos.shearX = (a*c+b*d)/(scaleX*scaleX);
  return pos;
}

export function readLayer(layer, p) {
  if (layer.getAttribute("layerType") === "guide") p.guide = true;
  if (p.guide || layer.getAttribute("visible") === "false") p.hidden = true;
  if (layer.getAttribute("locked") === "true") p.locked = true;
}
export function frameMark(frame, marks, index) {
  const text = frame.getAttribute("name");
  const type = frame.getAttribute("labelType");
  if (text && (type === "comment" || type === "anchor")) {
    (marks.frameMarkers ??= {})[index] = { type, text };
    return;
  }
  return text;
}
function cell(index, content, label, marker) {
  return (
    '<DOMFrame index="' +
    index +
    (marker ? '" name="' + attribute(marker.text) + '" labelType="' +
        (marker.type === "comment" ? "comment" : "anchor")
      : label ? '" name="' + attribute(label) + '" labelType="name' : "") +
    '" duration="1" keyMode="9728"><elements>' +
    content +
    "</elements></DOMFrame>"
  );
}
function timeline(name, layers) {
  return (
    '<DOMTimeline name="' +
    attribute(name) +
    '"><layers>' +
    layers +
    "</layers></DOMTimeline>"
  );
}
const identifier = (s) => /^[a-zA-Z_]\w*$/.test(s) && !(s in Object.prototype);
export function writeXfl(doc, pose, matrix, scenes) {
  const { scene } = doc,
    root = scene.symbols[scene.root],
    files = [],
    seen = new Map();
  supported(
    root.children.length &&
      root.children.length * root.frames <= 12000 &&
      !Object.keys(doc.actions).length,
  );
  const layers = scenes.map(() => "");
  let includes = "";
  const entries = Object.entries(root.labels);
  const labels = new Map(entries.map(([name, f]) => [f, name]));
  supported(labels.size === entries.length);
  // Flash permits only one annotation per layer and frame.
  const labelLayers = new Map();
  for (const f of labels.keys()) {
    const layer = root.children.find(p => !p.frameMarkers?.[f]);
    if (!layer) throw Error("Free a layer on frame " + f + " to export its label alongside the annotations.");
    labelLayers.set(f, layer);
  }
  for (const p of root.children) {
    const d = scene.symbols[p.symbol];
    supported(
      identifier(p.name) &&
        d.kind === "rect" &&
        !d.radius &&
        !d.corners &&
        !d.gradient &&
        !d.bitmapFill &&
        !d.outline &&
        !p.effect &&
        !p.mask &&
        !p.ik &&
        /^#[\da-f]{6}$/i.test(d.fill),
    );
    if (!seen.has(d)) {
      const name = "Artwork" + (seen.size + 1);
      seen.set(d, name);
      const w = Math.round(d.w * 20),
        h = Math.round(d.h * 20);
      const shape =
        '<DOMShape><fills><FillStyle index="1"><SolidColor color="' +
        d.fill +
        '"/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|' +
        w +
        " 0|" +
        w +
        " " +
        h +
        "|0 " +
        h +
        '|0 0"/></edges></DOMShape>';
      files.push([
        "LIBRARY/" + name + ".xml",
        xml(
          "DOMSymbolItem",
          { name, symbolType: "movie clip" },
          "<timeline>" +
            timeline(name, frames("Art", cell(0, shape))) +
            "</timeline>",
        ),
      ]);
      includes += '<Include href="' + name + '.xml"/>';
    }
    for (const [i, section] of scenes.entries()) {
      let keys = "";
      for (let index = 0; index < section.numFrames; index++) {
        const frame = section.start + index;
        const v = pose(p, frame);
        supported(!v.shape);
        const m = matrix(v, p);
        const instance =
          '<DOMSymbolInstance name="' +
          p.name +
          '" libraryItemName="' +
          seen.get(d) +
          '"><matrix><Matrix a="' +
          m.a +
          '" b="' +
          m.b +
          '" c="' +
          m.c +
          '" d="' +
          m.d +
          '" tx="' +
          m.e +
          '" ty="' +
          m.f +
          '"/></matrix><color><Color alphaMultiplier="' +
          v.alpha +
          '"/></color></DOMSymbolInstance>';
        keys += cell(
          index,
          v.visible ? instance : "",
          p === labelLayers.get(frame) && labels.get(frame),
          p.frameMarkers?.[frame],
        );
      }
      layers[i] = frames(p.name, keys, p) + layers[i];
    }
  }
  files.push([
    "DOMDocument.xml",
    xml(
      "DOMDocument",
      {
        width: scene.width,
        height: scene.height,
        frameRate: scene.fps,
        backgroundColor: root.art[0][5],
        xflVersion: "2.2",
      },
      "<symbols>" +
        includes +
        "</symbols><timelines>" +
        scenes.map((section, i) => timeline(section.name, layers[i])).join("") +
        "</timelines>",
    ),
  ]);
  return files;
}
// Read project XML and supported local media in memory. Bound both
// compressed and inflated sizes.
// Keep sound members lazy. Only declarations in the Library should
// spend the importer's audio budget or trigger decoding.
const videoLimit = 64 * 1024 * 1024;
const videoMember = /^LIBRARY\/.*\.(mp4|webm)$/i;
const imageMember = /^LIBRARY\/.*\.(png|jpe?g|gif)$/i;
// Index local media caches without inflating unreferenced members.
const cacheMember = /^bin\/[^/\\]+\.dat$/i;
const audioMember = /^LIBRARY\/.*\.(wav|mp3)$/i;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++)
    value = (value >>> 1) ^ ((value & 1) * 0xedb88320);
  return value;
});
export function checksum(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return ~crc >>> 0;
}
function parseMember(bytes) {
  const text = new TextDecoder().decode(bytes);
  supported(!/<!DOCTYPE/i.test(text));
  const doc = new DOMParser().parseFromString(text, "application/xml");
  supported(
    !doc.querySelector("parsererror") &&
      doc.documentElement.namespaceURI === ns,
  );
  return doc;
}
// Recent Animate exports can contain large hand-drawn vector libraries.
const xflContentLimit = 48 * 1024 * 1024;
export async function readFolder(files, main, videoSound = false) {
  const docs = new Map();
  let total = 0, videoBytes = 0;
  for (const file of files) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (cacheMember.test(path)) {
      const data = docs.mediaData ??= new Map();
      if (data.size < 512) data.set(path, {
        size: file.size,
        read: async () => new Uint8Array(await file.arrayBuffer()),
      });
      continue;
    }
    const image = imageMember.test(path);
    const sound = audioMember.test(path);
    const video = videoMember.test(path);
    if (!image && !sound && !video && path !== "DOMDocument.xml" && !/^LIBRARY\/.*\.xml$/i.test(path))
      continue;
    if (sound) {
      const audio = docs.audio ??= new Map();
      if (audio.size < 512) audio.set(path, {
        size: file.size,
        read: async () => new Uint8Array(await file.arrayBuffer()),
      });
      continue;
    }
    if (video) {
      if (videoBytes + file.size > videoLimit) continue;
      videoBytes += file.size;
    } else total += file.size;
    supported(total <= xflContentLimit && docs.size + (docs.images?.size ?? 0) + (docs.video?.size ?? 0) < 512);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (image) (docs.images ??= new Map()).set(path, bytes);
    else if (video) (docs.video ??= new Map()).set(path, bytes);
    else docs.set(path, parseMember(bytes));
  }
  return project(docs, files[0].webkitRelativePath.split("/")[0], main, videoSound);
}
async function unpack(file) {
  // Read the directory and selected members only. Large media and other
  // unused ZIP entries need not be resident while project XML is decoded.
  const end = file.size - 22;
  supported(end >= 0);
  const footer = new DataView(await file.slice(end).arrayBuffer());
  const count = footer.getUint16(10, true), directory = footer.getUint32(16, true);
  supported(footer.getUint32(0, true) === 0x06054b50 && count <= 512 &&
    directory <= end && end - directory <= count * (46 + 3 * 65535));
  const buf = await file.slice(directory, end).arrayBuffer(),
    view = new DataView(buf);
  const word = (i) => view.getUint16(i, true),
    long = (i) => view.getUint32(i, true);
  const docs = new Map();
  let offset = 0, total = 0, videoBytes = 0;
  for (let n = 0; n < count; n++) {
    supported(offset + 46 <= buf.byteLength && long(offset) === 0x02014b50);
    const expected = long(offset + 16),
      local = long(offset + 42),
      length = long(offset + 20),
      size = long(offset + 24),
      method = word(offset + 10);
    const name = new TextDecoder().decode(
      buf.slice(offset + 46, offset + 46 + word(offset + 28)),
    );
    offset += 46 + word(offset + 28) + word(offset + 30) + word(offset + 32);
    async function read() {
      supported(local + 30 <= directory && [0, 8].includes(method));
      const header = new DataView(await file.slice(local, local + 30).arrayBuffer());
      const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      supported(header.getUint32(0, true) === 0x04034b50 && start + length <= directory);
      let stream = file.slice(start, start + length).stream();
      if (method === 8)
        stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const bytes = new Uint8Array(size);
      let i = 0;
      for await (const chunk of stream) {
        supported(i + chunk.length <= size);
        bytes.set(chunk, i);
        i += chunk.length;
      }
      supported(i === size && checksum(bytes) === expected);
      return bytes;
    }
    if (cacheMember.test(name)) {
      (docs.mediaData ??= new Map()).set(name, { size, read });
      continue;
    }
    const image = imageMember.test(name);
    const sound = audioMember.test(name);
    const video = videoMember.test(name);
    if (!image && !sound && !video && name !== "DOMDocument.xml" && !/^LIBRARY\/.*\.xml$/i.test(name))
      continue;
    if (sound) {
      (docs.audio ??= new Map()).set(name, { size, read });
      continue;
    }
    if (video) {
      if (videoBytes + size > videoLimit) continue;
      videoBytes += size;
    } else total += size;
    supported(total <= xflContentLimit && !docs.has(name));
    const bytes = await read();
    // FLA ZIPs can contain directory entries, publish settings and fonts.
    // Only project XML is input to the artwork importer.
    if (image) (docs.images ??= new Map()).set(name, bytes);
    else if (video) (docs.video ??= new Map()).set(name, bytes);
    else docs.set(name, parseMember(bytes));
  }
  return docs;
}
function num(el, name, fallback = 0) {
  const value = Number(el.getAttribute(name) ?? fallback);
  supported(Number.isFinite(value));
  return value;
}
export async function readXfl(file, main, companion, videoSound = false) {
  const { checkFlaSize, readBinaryFla } = await import("./binary-fla.js");
  checkFlaSize(file);
  if (new Uint8Array(await file.slice(0, 1).arrayBuffer())[0] === 0xd0) {
    return readBinaryFla(file, main, companion);
  }
  if (companion) throw Error("Choose a binary FLA as the main document. ZIP-based FLAs open separately.");
  return project(await unpack(file), file.name.slice(0, -4), main, videoSound);
}
function project(docs, name, main, videoSound) {
  const doc = supported(docs.get("DOMDocument.xml")),
    stage = doc.documentElement;
  const width = num(stage, "width", 550),
    height = num(stage, "height", 400),
    fps = num(stage, "frameRate", 24);
  supported(
    [width, height].every(
      (v) => Number.isInteger(v) && v > 0 && v <= 8192,
    ) &&
      fps >= 1 && fps <= 120 &&
      doc.querySelectorAll("timelines > DOMTimeline").length > 0,
  );
  if (
    [...docs.values()].some((xml) =>
      xml.querySelector("DOMFrame Actionscript,DOMFrame script,media,DOMOvalObject,DOMRectangleObject,DOMStaticText,DOMInputText,DOMGroup,DOMVideoInstance,filters > *,DOMFrame[soundName],DOMLayer[layerType=mask],DOMFrame[tweenType=motion],DOMFrame[tweenType=shape][duration],Color[tintMultiplier],Color[brightness],Color[redMultiplier],Color[greenMultiplier],Color[blueMultiplier],Color[redOffset],Color[greenOffset],Color[blueOffset],Color[alphaOffset],DOMSymbolInstance[blendMode]"),
    )
  ) {
    return import("./xfl-timeline.js").then(({ timelineProject }) =>
      timelineProject(
        docs,
        {
          name,
          main,
          actions: {},
          scene: { version: 1, width, height, fps, root: "scene", symbols: {} },
        },
        num,
        supported,
        videoSound,
      ),
    );
  }
  const warnings = new Set();
  for (const xml of docs.values()) {
    if (xml.querySelector("Actionscript,script"))
      warnings.add("ActionScript omitted");
    if (xml.querySelector("DOMFontItem"))
      warnings.add("Embedded fonts replaced with local fonts");
  }
  const importNotes = [...warnings];
  const root = {
    frames: 1,
    children: [],
    labels: Object.create(null),
    sceneStarts: {},
    scripts: {},
    art: [
      [
        "rect",
        0,
        0,
        width,
        height,
        stage.getAttribute("backgroundColor") ?? "#ffffff",
      ],
    ],
  };
  const symbols = { scene: root },
    names = new Map();
  const rectangle = /^!0 0\|(\d+) 0\|\1 (\d+)\|0 \2\|0 0$/;
  if (
    doc.querySelector("DOMShape") ||
    [...docs.values()].some((xml) => {
      const edges = xml.querySelectorAll("Edge");
      return (
        xml.querySelector(
          "DOMDynamicText, DOMSymbolInstance[symbolType=graphic], DOMSymbolItem DOMSymbolInstance, LinearGradient, RadialGradient",
        ) ||
        edges.length > 1 ||
        (edges.length === 1 && !rectangle.test(edges[0].getAttribute("edges")))
      );
    })
  ) {
    vectorArtwork(docs, doc, symbols);
    return {
      name,
      main,
      actions: {},
      importNotes,
      scene: { version: 1, width, height, fps, root: "scene", symbols },
    };
  }
  for (const inc of doc.querySelectorAll("symbols > Include")) {
    const sym = supported(docs.get("LIBRARY/" + inc.getAttribute("href")));
    const edge = supported(sym.querySelector("Edge"));
    const [_, x, y] = supported(rectangle.exec(edge.getAttribute("edges")));
    const fill = supported(sym.querySelector("SolidColor")).getAttribute(
      "color",
    );
    supported(
      sym.querySelectorAll("Edge").length === 1 &&
        /^#[\da-f]{6}$/i.test(fill) &&
        x > 0 &&
        y > 0,
    );
    const w = x / 20,
      h = y / 20,
      title = sym.documentElement.getAttribute("name"),
      id = "art" + (names.size + 1);
    symbols[id] = {
      kind: "rect",
      title,
      w,
      h,
      fill,
      frames: 1,
      art: [["rect", 0, 0, w, h, fill, 0]],
    };
    names.set(title, id);
  }
  let offset = 0;
  const sections = doc.querySelectorAll("timelines > DOMTimeline");
  const namesUsed = new Set();
  for (const section of sections) {
    const title = section.getAttribute("name") ?? "Scene 1";
    supported(title.trim() && !namesUsed.has(title));
    namesUsed.add(title);
    root.sceneStarts[offset + 1] = title;
    const layers = Array.from(
      section.querySelectorAll("layers > DOMLayer"),
    ).reverse();
    supported(!offset || layers.length === root.children.length);
    const used = new Set();
    for (const [i, layer] of layers.entries()) {
      const name = layer.getAttribute("name");
      supported(identifier(name) && !used.has(name));
      used.add(name);
      const p = root.children[i] ?? { name, keys: {} };
      supported(p.name === name);
      readLayer(layer, p);
      let end = offset;
      for (const frame of layer.querySelectorAll("frames > DOMFrame")) {
        const index = offset + num(frame, "index") + 1,
          last = index + num(frame, "duration", 1) - 1;
        supported(
          Number.isInteger(index) &&
            index === end + 1 &&
            Number.isInteger(last) &&
            last >= index &&
            last <= 2000 &&
            !frame.hasAttribute("tweenType"),
        );
        end = last;
        const label = frameMark(frame, p, index);
        if (label) {
          supported(!(label in root.labels));
          root.labels[label] = index;
        }
        const elements = supported(frame.querySelector("elements"));
        if (!elements.childElementCount) {
          p.keys[index] = { visible: false };
          continue;
        }
        const instance = supported(elements.querySelector("DOMSymbolInstance"));
        const id = names.get(instance.getAttribute("libraryItemName"));
        supported(
          elements.childElementCount === 1 &&
            id &&
            (!p.symbol || p.symbol === id),
        );
        p.symbol = id;
        const m = instance.querySelector("Matrix") ?? instance;
        p.keys[index] = {
          visible: true,
          ...readMatrix(m),
          alpha: num(
            instance.querySelector("Color") ?? instance,
            "alphaMultiplier",
            1,
          ),
        };
      }
      supported(end > offset);
      if (i === 0) root.frames = end;
      supported(end === root.frames);
      root.children[i] = p;
    }
    offset = root.frames;
  }
  supported(root.children.every((p) => p.symbol));
  supported(
    root.children.length * root.frames <= 12000 && root.children.length,
  );
  return {
    name,
    main,
    actions: {},
    importNotes,
    scene: { version: 1, width, height, fps, root: "scene", symbols },
  };
}

// Vector timelines can contain nested instances and several shapes per
// layer. Keep the original registration points, even outside the visible art.
function vectorArtwork(docs, doc, symbols) {
  const ids = new Map(),
    timelines = new Map();
  let serial = 0,
    remaining = 2000000,
    placements = 0;
  function register(id, xml) {
    const list = xml.querySelectorAll("DOMTimeline");
    supported(list.length === 1);
    timelines.set(id, list[0]);
  }
  register("scene", doc);
  for (const inc of doc.querySelectorAll("symbols > Include")) {
    const xml = supported(docs.get("LIBRARY/" + inc.getAttribute("href")));
    const title = xml.documentElement.getAttribute("name");
    supported(title && !ids.has(title));
    const id = "art" + ++serial;
    ids.set(title, id);
    symbols[id] = {
      title,
      xflType: xml.documentElement.getAttribute("symbolType") ?? "movie clip",
      frames: 1,
      children: [],
      art: [],
    };
    register(id, xml);
  }
  function vector(el) {
    remaining -= Array.from(
      el.querySelectorAll("Edge"),
      (edge) => edge.getAttribute("edges").length,
    ).reduce((a, b) => a + b, 0);
    supported(remaining >= 0);
    const art = readShape(el);
    const left = Math.min(...art.map((op) => op[1])),
      top = Math.min(...art.map((op) => op[2]));
    const w = Math.max(...art.map((op) => op[1] + op[3])) - left,
      h = Math.max(...art.map((op) => op[2] + op[4])) - top;
    return { frames: 1, left, top, w, h, art };
  }
  for (const [id, timeline] of timelines) {
    const def = symbols[id],
      used = new Set();
    for (const layer of [
      ...timeline.querySelectorAll("layers > DOMLayer"),
    ].reverse()) {
      const frames = layer.querySelectorAll("frames > DOMFrame");
      let end = 0;
      const marks = {};
      const first = def.children.length;
      for (const frame of frames) {
        const index = num(frame, "index") + 1;
        const last = index + num(frame, "duration", 1) - 1;
        supported(
          Number.isInteger(index) &&
            index > end &&
            Number.isInteger(last) &&
            last >= index &&
            last <= 2000,
        );
        if (frame.hasAttribute("tweenType"))
          throw Error(
            "Unsupported XFL tween. Bake the animation to keyframes before import.",
          );
        def.frames = Math.max(def.frames, last);
        end = last;
        const label = frameMark(frame, marks, index);
        if (label) {
          def.labels ??= Object.create(null);
          supported(!Object.hasOwn(def.labels, label));
          def.labels[label] = index;
        }
        for (const el of supported(frame.querySelector("elements")).children) {
          supported(++placements <= 2000);
          let name = el.getAttribute("name");
          if (!name || !identifier(name) || used.has(name)) {
            name = "instance" + placements;
            while (used.has(name)) name += "_";
          }
          used.add(name);
          const m = el.querySelector(":scope > matrix > Matrix") ?? el;
          const p = {
            name,
            ...readMatrix(m),
            alpha: num(el.querySelector("Color") ?? el, "alphaMultiplier", 1),
          };
          if (el.localName === "DOMSymbolInstance") {
            p.symbol = supported(ids.get(el.getAttribute("libraryItemName")));
            if (el.getAttribute("symbolType") === "graphic") {
              const loop = el.getAttribute("loop");
              p.sync =
                loop === "single frame"
                  ? "single"
                  : loop === "play once"
                    ? "once"
                    : "loop";
              p.start = num(el, "firstFrame") + 1;
            }
          } else {
            p.symbol = "part" + ++serial;
            if (el.localName === "DOMShape") {
              symbols[p.symbol] = vector(el);
            } else {
              supported(el.localName === "DOMDynamicText");
              const { definition, placement } = readText(el);
              symbols[p.symbol] = definition;
              p.alpha *= placement.alpha;
            }
            symbols[p.symbol].inlineArt = true;
            symbols[p.symbol].title = name;
          }
          readLayer(layer, p);
          p.show = [index, last];
          def.children.push(p);
        }
      }
      if (marks.frameMarkers) {
        if (!def.children[first]) {
          const symbol = "notes" + ++serial;
          symbols[symbol] = { title: "Annotations", frames: 1, w: 1, h: 1, art: [] };
          def.children.push({
            name: symbol, symbol, show: [1, end], hidden: true, guide: true,
            x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, alpha: 1,
          });
        }
        Object.assign(def.children[first], marks);
      }
    }
  }
  // Limit expanded tree size as well as archive size. Reject cyclic references.
  let budget = 12000;
  function bounds(id, depth) {
    supported(depth < 32 && --budget >= 0);
    const s = symbols[id];
    if (!timelines.has(id)) return;
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const p of s.children) {
      bounds(p.symbol, depth + 1);
      supported((p.start ?? 1) <= symbols[p.symbol].frames);
      const child = symbols[p.symbol],
        angle = (p.rotation * Math.PI) / 180;
      for (const dx of [0, child.w])
        for (const dy of [0, child.h]) {
          const localY = (child.top ?? 0) + dy;
          const u = ((child.left ?? 0) + dx + (p.shearX ?? 0) * localY) * p.scaleX,
            v = localY * p.scaleY;
          const x = p.x + u * Math.cos(angle) - v * Math.sin(angle),
            y = p.y + u * Math.sin(angle) + v * Math.cos(angle);
          l = Math.min(l, x);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y);
        }
    }
    if (id !== "scene")
      Object.assign(s, { left: l, top: t, w: r - l, h: b - t });
    supported(s.children.length && Number.isFinite(r - l + b - t));
  }
  for (const id of timelines.keys()) bounds(id, 0);
  for (const id of timelines.keys()) {
    const def = symbols[id];
    for (const p of def.children)
      if (p.show[0] === 1 && p.show[1] === def.frames) delete p.show;
  }
}
