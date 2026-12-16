import { primitivePath } from "./primitives.js";
import { readText } from "./xfl-text.js";
import { frameMark, readLayer, readMatrix } from "./xfl.js";
import { argb, jpegSize } from "./binary-bitmap.js";
import { readEffects } from "./effects.js";
// Timeline-oriented XFL import. XML is only used as data. Embedded scripts
// are kept outside the compiler inputs, along with their original locations.
const round = (n) => Math.round(n * 100) / 100;
function twips(token) {
  if (token[0] !== "#") return Number(token) / 20;
  const [whole, fraction = ""] = token.slice(1).split(".");
  // CS5 uses signed 24.8 hexadecimal coordinates.
  return (
    (((parseInt(whole, 16) << 8) >> 8) +
      parseInt(fraction.padEnd(2, "0"), 16) / 256) /
    20
  );
}
function paths(source, limit, check) {
  const result = [];
  let points;
  for (const [, op, args] of source
    .replace(/S\d+/g, "")
    .matchAll(/([!|\[])([^!|\[]+)/g)) {
    const v = args.trim().split(/\s+/).map(twips);
    check(
      v.length === (op === "[" ? 4 : 2) &&
        v.every(Number.isFinite) &&
        --limit.segments >= 0,
    );
    if (op === "!") {
      if (!points || points.at(-1)[0] !== v[0] || points.at(-1)[1] !== v[1]) {
        points = [v];
        result.push(points);
      }
    } else if (op === "|") {
      check(points);
      points.push(v);
    } else {
      check(points);
      const [x, y] = points.at(-1),
        [cx, cy, u, w] = v;
      const count = Math.min(
        12,
        Math.max(
          1,
          Math.ceil(Math.sqrt(Math.hypot(x + u - 2 * cx, y + w - 2 * cy))),
        ),
      );
      for (let j = 1; j < count; j++) {
        const t = j / count,
          s = 1 - t;
        points.push([
          s * s * x + 2 * s * t * cx + t * t * u,
          s * s * y + 2 * s * t * cy + t * t * w,
        ]);
      }
      points.push([u, w]);
    }
  }
  return result;
}
// Adobe stores oriented boundaries in pieces, often one segment per Edge.
// Follow endpoints so holes retain their opposite winding.
function join(paths) {
  const starts = new Map(),
    result = [];
  for (const line of paths) {
    const key = line[0].join();
    if (!starts.has(key)) starts.set(key, []);
    starts.get(key).push(line);
  }
  for (const group of starts.values())
    while (group.length) {
      const poly = group.pop().slice(),
        start = poly[0].join();
      while (poly.at(-1).join() !== start) {
        const next = starts.get(poly.at(-1).join())?.pop();
        if (!next) break;
        for (let i = 1; i < next.length; i++) poly.push(next[i]);
      }
      if (poly.length > 2)
        result.push(poly.map(([x, y]) => [round(x), round(y)]));
    }
  return result;
}
function box() {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  return {
    add(x, y) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    },
    finish() {
      return left === Infinity
        ? { w: 1, h: 1 }
        : {
            left,
            top,
            w: Math.max(1, right - left),
            h: Math.max(1, bottom - top),
          };
    },
  };
}
// A shape span joins independent drawings, not Library instances. Retain the
// source polygon's vertices when possible by splitting its longest edges.
function silhouette(d) {
  if (d.art.length !== 1 || d.gradient) return;
  const [kind, , , paths, , fill] = d.art[0];
  if (kind !== "paint" || paths.length !== 1 || fill.length !== 7) return;
  const polygon = paths[0];
  if (polygon[0].join() !== polygon.at(-1).join() || polygon.length > 97) return;
  const points = polygon.slice(0, -1).map(([x, y]) => [x - d.left, y - d.top]);
  const lengths = points.map(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return Math.hypot(x-u, y-v);
  });
  // Reserve a sample for every corner. Apportion the remaining samples by
  // edge length so two adjacent edges share exactly one corner sample.
  const perimeter = lengths.reduce((sum, n) => sum + n, 0);
  if (!perimeter) return;
  let distance = 0, used = 0;
  const sampled = [];
  for (const [i, [x, y]] of points.entries()) {
    const [u, v] = points[(i + 1) % points.length];
    distance += lengths[i];
    const extras = Math.round(distance / perimeter * (96 - points.length));
    const count = 1 + extras - used;
    used = extras;
    for (let j = 0; j < count; j++)
      sampled.push([x + (u-x)*j/count, y + (v-y)*j/count]);
  }
  return { kind: "custom", fill, points: sampled };
}

function rebase(p, v) {
  const angle = (p.rotation * Math.PI) / 180,
    dx = (v.left + (p.shearX ?? 0) * v.top) * p.scaleX,
    dy = v.top * p.scaleY;
  p.x += dx * Math.cos(angle) - dy * Math.sin(angle);
  p.y += dx * Math.sin(angle) + dy * Math.cos(angle);
}

function shapeSpans(frames, children, symbols, num, warnings) {
  const byStart = new Map(children.map(p => [p.show[0], p]));
  const removed = new Set();
  for (const [i, frame] of frames.entries()) {
    if (frame.getAttribute("tweenType") !== "shape") continue;
    const start = num(frame, "index") + 1, end = start + num(frame, "duration", 1);
    const p = byStart.get(start), q = byStart.get(end);
    const single = f => f?.querySelector("elements")?.children.length === 1 &&
      f.querySelector("elements").firstElementChild.localName === "DOMShape";
    if (!single(frame) || !single(frames[i+1]) || !q || q.keys) {
      warnings.add("Shape tweens kept as keyframes");
      continue;
    }
    const d = symbols[p.symbol], target = symbols[q.symbol];
    const first = p.keys?.[start].shape ?? silhouette(d);
    const last = silhouette(target);
    if (!first || !last) {
      warnings.add("Shape tweens kept as keyframes");
      continue;
    }
    function key(source, shape, x, y) {
      shape.points = shape.points.map(([u,v]) => [u / d.w, v / d.h]);
      return { x, y, scaleX: source.scaleX, scaleY: source.scaleY,
        alpha: source.alpha, rotation: source.rotation, shearX: source.shearX ?? 0, visible: true, shape };
    }
    if (!p.keys) {
      rebase(p, d);
      p.keys = { [start]: key(p, first, p.x, p.y) };
      d.kind = "paint";
      d.fill = first.fill;
      d.polygons = [first.points];
      d.art[0][3] = [first.points.map(([x,y]) => [x*d.w, y*d.h])];
      delete d.left;
      delete d.top;
    }
    const from = p.keys[start];
    from.tween = true;
    const ease = Math.max(-1, Math.min(1, num(frame, "acceleration") / 100));
    if (ease) from.ease = [1/3, (1+ease)/3, 2/3, (2+ease)/3];
    if (frame.getAttribute("shapeTweenBlend") === "angular") from.shapeBlend = "angular";
    rebase(q, target);
    p.keys[end] = key(q, last, q.x, q.y);
    p.show[1] = q.show[1];
    p.keys[p.show[1] + 1] = { visible: false };
    byStart.set(end, p);
    removed.add(q);
    delete symbols[q.symbol];
  }
  return children.filter(p => !removed.has(p));
}
// XFL stores parentLayerIndex in front-to-back order. A Studio mask
// references a single placement, so retain the whole mask layer as a
// synchronized Graphic. An empty exposure then clips everything without
// cutting or restarting any of the masked artwork's independent exposures.
function linkMasks(records, def, symbols, used, allocate, warnings) {
  let preceding;
  for (const [index, record] of records.entries()) {
    const { layer } = record;
    const type = layer.getAttribute("layerType");
    if (type === "mask") {
      preceding = record;
      let name = "maskLayer" + (index + 1);
      while (used.has(name)) name += "_";
      used.add(name);
      record.name = name;
      continue;
    }
    const parent = layer.hasAttribute("parentLayerIndex")
      ? records[Number(layer.getAttribute("parentLayerIndex"))]
      : type === "masked"
        ? preceding
        : undefined;
    const mask = parent?.name ? parent : parent?.mask;
    if (mask) {
      record.mask = mask;
      for (const p of record.children) {
        p.mask = mask.name;
        mask.active = true;
      }
    } else if (type === "masked")
      warnings.add("Masked layer without a mask parent");
  }
  for (const { layer, children, name, active } of records.reverse()) {
    if (!name) {
      def.children.push(...children);
      continue;
    }
    const title = layer.getAttribute("name") || "Mask";
    const symbol = allocate();
    // Layer visibility and locking belong on the outer placement. Unlocking
    // it should allow the user to edit the original contours in place.
    for (const child of children) {
      delete child.hidden;
      delete child.locked;
    }
    symbols[symbol] = { title, frames: def.frames, children, art: [] };
    const p = {
      name,
      symbol,
      sync: "once",
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      alpha: 1,
    };
    if (!active) p.guide = true;
    if (!active || layer.getAttribute("visible") === "false") p.hidden = true;
    if (layer.getAttribute("locked") === "true") p.locked = true;
    def.children.push(p);
  }
}
// Match only bytes present in the selected archive or folder. Never open
// sourceExternalFilepath or resolve an href against the page's URL.
function libraryMedia(files, ref) {
  if (!ref || /[:\\?#]|^\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(ref)) return;
  const path = "LIBRARY/" + ref.replace(/^LIBRARY\//i, "");
  return files?.get(path) ?? files?.get(path.replaceAll("%20", " "));
}
function imageSize(bytes, check) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  check(bytes.length >= 13);
  if (data.getUint16(0) === 0xffd8) return jpegSize(bytes, data);
  if (data.getUint32(0) === 0x89504e47)
    return [data.getUint32(16), data.getUint32(20)];
  check(/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6))));
  const w = data.getUint16(6, true),
    h = data.getUint16(8, true);
  // createImageBitmap takes the first presentation frame. Check both the
  // logical canvas and the first image descriptor before decoding.
  let at = 13;
  if (bytes[10] & 128) at += 6 << (bytes[10] & 7);
  while (bytes[at] === 0x21) {
    at += 2;
    while (bytes[at]) at += 1 + bytes[at];
    at++;
  }
  check(
    bytes[at] === 0x2c &&
      at + 10 <= bytes.length &&
      data.getUint16(at + 1, true) + data.getUint16(at + 5, true) <= w &&
      data.getUint16(at + 3, true) + data.getUint16(at + 7, true) <= h,
  );
  return [w, h];
}
// In addition to the archive cap, reserve at most 32 MiB of input
// for sounds (about 43 MiB of base64) and 256 MiB of decoded channels.
// Inflate each selected source once, including failed decode attempts.
const maxSound = 16 * 1024 * 1024;
function reserveSound(docs, size, warnings) {
  if (size > maxSound || size > docs.soundBudget) {
    warnings.add("Sound exceeds the 16 MiB item or 32 MiB total audio limit.");
    return false;
  }
  docs.soundBudget -= size;
  return true;
}
async function readSoundData(docs, media, path, warnings) {
  const channels = media.getAttribute("format")?.endsWith("Stereo") ? 2 : 1;
  if (docs.sampleBudget <= 0 ||
      Number(media.getAttribute("sampleCount")) * channels > docs.sampleBudget) {
    warnings.add("Sound exceeds the decoded audio budget.");
    return;
  }
  const entry = docs.audio?.get(path);
  if (!entry?.size) return cachedSound(docs, media, path, warnings);
  docs.audio.delete(path);
  if (!reserveSound(docs, entry.size, warnings)) return;
  return entry.read();
}
// A cache is a fallback, not a replacement for the original file. Some
// 48 kHz WAVs are tagged 44 kHz in the XFL, so always prefer the WAV.
async function cachedSound(docs, media, path, warnings) {
  const key = "bin/" + media.getAttribute("soundDataHRef");
  const entry = docs.mediaData?.get(key);
  if (!entry || !reserveSound(docs, entry.size + 44, warnings)) return;
  // Each referenced member can be inflated only once, even on failure.
  docs.mediaData.delete(key);
  const raw = await entry.read();
  const sampleCount = Number(media.getAttribute("sampleCount"));
  const format = media.getAttribute("format");
  if (/\.mp3$/i.test(path)) {
    // Only the prefix is MPEG audio. The trailing byte and low-rate
    // stereo samples belong to the editor's preview cache.
    const length = Number(media.getAttribute("dataLength"));
    const cached = Number(media.getAttribute("cachedSampleCount"));
    if (
      Number.isSafeInteger(length) && length >= 4 &&
      Number.isSafeInteger(cached) && cached > 0 &&
      media.getAttribute("cacheFormat") === "5kHz 8bit Stereo" &&
      raw.length === length + 1 + 2 * cached &&
      raw[0] === 0xff && (raw[1] & 0xfe) === 0xfa
    ) return raw.slice(0, length);
    return;
  }
  const channels = format === "44kHz 16bit Stereo" ? 2 : 1;
  if (
    !/\.wav$/i.test(path) ||
    !/^44kHz 16bit (Mono|Stereo)$/.test(format) ||
    !Number.isSafeInteger(sampleCount) || sampleCount < 1 ||
    raw.length !== sampleCount * 2 * channels
  ) return;
  const bytes = new Uint8Array(44 + raw.length);
  const header = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF    WAVEfmt "));
  bytes.set(new TextEncoder().encode("data"), 36);
  header.setUint32(4, bytes.length - 8, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, 44100, true);
  header.setUint32(28, 88200 * channels, true);
  header.setUint16(32, channels * 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(40, raw.length, true);
  bytes.set(raw, 44);
  warnings.add("Recovered PCM from the XFL cache at the declared 44.1 kHz. Check playback speed.");
  return bytes;
}
// A sound must be a local Library member. Ignore sourceExternalFilepath,
// which may refer to another computer, and never fetch a URL from the XML.
async function soundAsset(name, bytes, docs) {
  // Only relax the original 8 MB ceiling for uncompressed PCM WAV.
  // Bound the sample expansion before handing large files to Web Audio.
  if (bytes.length > 8000000) {
    const header = new DataView(bytes.buffer, bytes.byteOffset);
    if (header.getUint32(0) !== 0x52494646 ||
        header.getUint32(8) !== 0x57415645 ||
        header.getUint32(12) !== 0x666d7420 ||
        header.getUint16(20, true) !== 1 ||
        header.getUint32(24, true) < 22050 ||
        header.getUint16(34, true) < 16) throw Error();
  }
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const buffer = await decoder.decodeAudioData(bytes.slice().buffer);
  docs.sampleBudget -= buffer.length * buffer.numberOfChannels;
  if (docs.sampleBudget < 0) throw Error();
  const peaks = Array(128).fill(0);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const bin = Math.floor(i * peaks.length / data.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]));
    }
  }
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { name, duration: buffer.duration, peaks, bytes: btoa(raw) };
}

// XFL expresses trim and envelope marks in 44.1 kHz samples. Clip the
// gain curve at both trim edges before normalizing it to a single play.
function soundEnvelope(frame, first, last, num) {
  const points = [...frame.querySelectorAll("SoundEnvelope > SoundEnvelopePoint")];
  if (!points.length) {
    return new Map([
      ["left channel", [[0,1,0],[1,1,0]]],
      ["right channel", [[0,0,1],[1,0,1]]],
      ["fade left to right", [[0,1,0],[1,0,1]]],
      ["fade right to left", [[0,0,1],[1,1,0]]],
      ["fade in", [[0,0,0],[1,1,1]]],
      ["fade out", [[0,1,1],[1,0,0]]],
    ]).get(frame.getAttribute("soundEffect"));
  }
  const gain = (el, key) => Math.min(1, Math.max(0, num(el, key, 32768) / 32768));
  const curve = points.map((el) => [
    num(el, "mark44"), gain(el, "level0"), gain(el, "level1"),
  ]);
  if (curve.some(([mark], i) => i && mark <= curve[i - 1][0])) throw Error();
  function at(t) {
    const index = curve.findIndex(([x]) => x >= t);
    if (index < 0) return curve.at(-1).slice(1);
    if (index === 0) return curve[0].slice(1);
    const a = curve[index - 1], b = curve[index];
    return [1, 2].map(k => a[k] + (b[k] - a[k]) * (t - a[0]) / (b[0] - a[0]));
  }
  const inside = curve.filter(([x]) => x > first && x < last);
  if (inside.length > 6) throw Error();
  return [
    [0, ...at(first)],
    ...inside.map(([x,l,r]) => [(x - first) / (last - first), l, r]),
    [1, ...at(last)],
  ];
}
function readSoundCue(frame, id, duration, num) {
  const first = Math.max(0, num(frame, "inPoint44"));
  const length = Math.round(duration * 44100);
  const last = Math.min(length, num(frame, "outPoint44", length));
  const mode = frame.getAttribute("soundSync") ?? "event";
  if (first >= last || !["event","start","stop","stream"].includes(mode)) throw Error();
  const count = num(frame, "soundLoop", 1);
  const loop = frame.getAttribute("soundLoopMode") === "loop" || count === 32767;
  const cue = {
    id, mode, start: first / 44100, end: last / 44100, volume: 1,
    plays: loop ? 1 : Math.max(1, Math.min(99, Math.floor(count))),
  };
  if (loop && mode !== "stop") cue.loop = true;
  const envelope = soundEnvelope(frame, first, last, num);
  if (envelope) cue.envelope = envelope;
  return cue;
}
// Only resolve files already supplied in the archive or selected folder.
// Never fetch a URL from the XML or follow a local filesystem path.
function videoReader(docs, scene, warnings, videoSound, tracks) {
  const cache = new Map();
  const limit = 32 * 1024 * 1024;
  let pixels = 0, bytes = 0, audioBytes = 0;
  return async (media, title) => {
    const href = media.getAttribute("href");
    const source = libraryMedia(docs.video, href || title) ||
      (!href && libraryMedia(docs.video, media.getAttribute("sourceExternalFilepath")));
    if (!source) {
      warnings.add("Missing local video: " + title);
      return;
    }
    if (cache.has(source)) return cache.get(source);
    if (cache.size >= 16) {
      warnings.add("Video import limited to 16 sources");
      return;
    }
    cache.set(source, null);
    try {
      const response = await fetch("/import-video", {
        method: "POST",
        mode: "same-origin",
        redirect: "error",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Frame-Rate": String(scene.fps),
          "X-Soundtrack": videoSound ? "optional" : "false",
        },
        body: source,
      });
      if (!response.ok) throw Error();
      const { video, w, h, sound } = await response.json();
      const area = w * h * video.length;
      const size = video.reduce((n, frame) => n + frame.length + 3, 0);
      if (pixels + area > 128000000 || bytes + size > limit) {
        warnings.add("Video exceeds project budget: " + title);
        return;
      }
      pixels += area;
      bytes += size;
      const id = "video" + cache.size;
      scene.symbols[id] = {
        kind: "video", title, w, h, frames: video.length, video,
        registration: { sync: "once" },
      };
      cache.set(source, id);
      if (!videoSound)
        warnings.add("Video imported without soundtrack. Timeline sounds are separate.");
      else if (!sound)
        warnings.add("No usable soundtrack for " + title);
      else {
        audioBytes += sound.bytes.length;
        tracks.push({ id, sound, title });
      }
      // Reserve the available space for pictures first. Reclaim optional
      // tracks before a later video could be displaced by an earlier WAV.
      while (bytes + audioBytes > limit) {
        const removed = tracks.pop();
        audioBytes -= removed.sound.bytes.length;
        warnings.add("Soundtrack exceeds project budget: " + removed.title);
      }
      return id;
    } catch {
      warnings.add("Could not decode local video: " + title);
    }
  };
}
// Keep explicit timeline audio authoritative. Only auto-place a stream
// where no authored sound overlaps the exposure, once per video source.
function videoCues(def, scene, warnings) {
  const { fps } = scene;
  const spans = [];
  for (const [frame, value] of Object.entries(def.cues ?? {})) {
    for (const cue of [].concat(value)) {
      if (cue.guide || cue.mode === "stop") continue;
      const length = cue.loop ? Infinity : (cue.end - cue.start) * cue.plays;
      spans.push({ from: +frame, to: +frame + length * fps });
    }
  }
  for (const p of def.children) {
    const id = p.symbol + "Audio", sound = scene.sounds?.[id];
    if (!sound || p.hidden || p.sync === "single") continue;
    const [from, last] = p.show;
    const offset = ((p.start ?? 1) - 1) / fps;
    if (offset >= sound.duration) continue;
    const duration = (last + 1 - from) / fps;
    const loop = p.sync === "loop";
    const end = loop ? offset + duration : Math.min(offset + duration, sound.duration);
    const to = from + (end - offset) * fps;
    if (spans.some((span) => (!span.id || span.id === id) &&
      span.from < to - 1e-6 && span.to > from + 1e-6)) {
      warnings.add("Kept existing audio over " + p.name + ". Soundtrack available in Library.");
      continue;
    }
    const cue = {
      id, layer: "Video · " + p.name, mode: "stream", volume: 1,
      start: loop ? 0 : offset,
      end: loop ? sound.duration : end,
      plays: loop ? Math.ceil(end / sound.duration) : 1,
    };
    if (loop) cue.segment = [offset, end];
    def.cues ??= {};
    const existing = def.cues[from];
    def.cues[from] = existing ? [].concat(existing, cue) : cue;
    spans.push({ id, from, to });
  }
}
export async function timelineProject(docs, project, num, check, videoSound) {
  const { scene } = project,
    { symbols } = scene,
    doc = docs.get("DOMDocument.xml");
  const ids = new Map(),
    timelines = new Map(),
    warnings = new Set(),
    limit = { segments: 800000 };
  const legacy = (project.legacy = { scripts: [], media: [], warnings: [] });
  let serial = 0,
    placements = 0;
  const root = (symbols.scene = {
    frames: 1,
    labels: {},
    scripts: {},
    children: [],
    art: [
      [
        "rect",
        0,
        0,
        scene.width,
        scene.height,
        doc.documentElement.getAttribute("backgroundColor") ?? "#ffffff",
      ],
    ],
  });
  timelines.set("scene", doc);
  for (const inc of doc.querySelectorAll("symbols > Include")) {
    const href = inc.getAttribute("href");
    const xml = docs.get("LIBRARY/" + href);
    if (!xml) {
      warnings.add("Missing local symbol file: " + href);
      continue;
    }
    const title = xml.documentElement.getAttribute("name"),
      id = "clip" + ++serial;
    check(title && !ids.has(title));
    ids.set(title, id);
    symbols[id] = { title, frames: 1, labels: {}, children: [], art: [] };
    timelines.set(id, xml);
  }
  const tracks = [], videos = new Map();
  const readVideo = videoReader(docs, scene, warnings, videoSound, tracks);
  docs.soundBudget = 32 * 1024 * 1024;
  docs.sampleBudget = 64 * 1024 * 1024;
  const sounds = new Map(), decoded = new Map();
  const missing = [];
  let pixels = 0, imageBytes = 0;
  for (const media of doc.querySelectorAll("media > *")) {
    const title = media.getAttribute("name");
    legacy.media.push({ name: title, type: media.localName });
    if (media.localName === "DOMVideoItem" && title) {
      const video = await readVideo(media, title);
      if (video) videos.set(title, video);
      continue;
    }
    if (media.localName === "DOMSoundItem" && title) {
      const path = "LIBRARY/" + (media.getAttribute("href") || title).replace(/^LIBRARY\//,"");
      try {
        if (!decoded.has(path)) {
          const data = await readSoundData(docs, media, path, warnings);
          if (data) {
            const id = "sound" + (decoded.size + 1);
            const asset = await soundAsset(title, data, docs);
            (scene.sounds ??= {})[id] = asset;
            decoded.set(path, id);
          }
        }
        if (decoded.has(path)) {
          sounds.set(title, decoded.get(path));
          continue;
        }
      } catch {
        warnings.add("Could not decode " + title);
      }
    }
    const bytes = libraryMedia(docs.images, media.getAttribute("href") || title);
    if (
      media.localName === "DOMBitmapItem" &&
      !bytes?.length &&
      media.hasAttribute("bitmapDataHRef")
    ) {
      missing.push({
        title,
        key: "bin/" + media.getAttribute("bitmapDataHRef"),
      });
      continue;
    }
    if (media.localName !== "DOMBitmapItem" || !bytes?.length) {
      warnings.add(media.localName + " retained as a library reference only");
      continue;
    }
    // Repeated references still occupy space in the saved JSON.
    const [w, h] = imageSize(bytes, check);
    check(
      (imageBytes += bytes.length) <= 8000000 &&
        w > 0 &&
        h > 0 &&
        w <= 8192 &&
        h <= 8192 &&
        (pixels += w * h) <= 32000000,
    );
    addBitmap(title, bytes, w, h);
  }
  function addBitmap(title, bytes, w, h) {
    let raw = "";
    for (let i = 0; i < bytes.length; i += 8192)
      raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const id = "bitmap" + ++serial;
    ids.set(title, id);
    symbols[id] = {
      kind: "bitmap",
      title,
      frames: 1,
      w,
      h,
      bitmap: btoa(raw),
    };
    return id;
  }
  // Reserve the document budget for original images first. XFL and older
  // FLA use the same chunked, premultiplied ARGB data for lossless bitmaps.
  const recovered = new Map();
  let cacheBytes = 0;
  for (const { title, key } of missing) {
    if (recovered.has(key)) {
      ids.set(title, recovered.get(key));
      continue;
    }
    const entry = docs.mediaData?.get(key);
    if (entry && cacheBytes + entry.size <= 8000000) {
      docs.mediaData.delete(key);
      cacheBytes += entry.size;
      try {
        const raw = await entry.read();
        const data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
        check(data.getUint16(0) === 0x0305);
        const w = data.getUint16(4, true),
          h = data.getUint16(6, true);
        check(
          w > 0 &&
            h > 0 &&
            w <= 8192 &&
            h <= 8192 &&
            pixels + w * h <= 32000000,
        );
        // Charge attempted expansions too, even for malformed streams.
        pixels += w * h;
        const png = await argb(raw, data, w, h);
        check(imageBytes + png.length <= 8000000);
        imageBytes += png.length;
        recovered.set(key, addBitmap(title, png, w, h));
        continue;
      } catch {
        warnings.add("Could not decode cached bitmap " + title);
      }
    }
    warnings.add("DOMBitmapItem retained as a library reference only");
  }
  for (const { id, sound, title } of tracks) {
    const key = id + "Audio";
    scene.symbols[id].soundtrack = key;
    (scene.sounds ??= {})[key] = { ...sound, name: title + ".wav" };
  }
  function color(node) {
    const c = node?.getAttribute("color") ?? "#000000",
      a = node ? num(node, "alpha", 1) : 1;
    check(/^#[a-f\d]{6}$/i.test(c) && a >= 0 && a <= 1);
    return a === 1
      ? c
      : c +
          Math.round(255 * a)
            .toString(16)
            .padStart(2, "0");
  }
  const origins = new WeakMap();
  function shape(el, title) {
    const bounds = box(),
      art = [],
      def = { title, frames: 1, art };
    const fills = new Map(),
      strokes = new Map();
    const fill = el.querySelector(":scope > fill");
    const stroke = el.querySelector(":scope > stroke");
    const primitive = el.localName === "DOMOvalObject" ||
      (el.localName === "DOMRectangleObject" && (fill || stroke));
    if (primitive) {
      const w = num(el, "objectWidth"), h = num(el, "objectHeight");
      check(w > 0 && h > 0);
      origins.set(el, { left: num(el, "x"), top: num(el, "y") });
      Object.assign(def, { w, h, fill: "#000000", fillOpacity: 0 });
      if (el.localName === "DOMOvalObject") {
        def.kind = "ellipse";
        def.oval = {
          start: num(el, "startAngle"),
          end: num(el, "endAngle", 360),
          inner: Math.min(99, Math.max(0, num(el, "innerRadius"))),
        };
        def.openPath = el.getAttribute("closePath") === "false";
      } else {
        def.kind = "rect";
        def.corners = ["topLeft", "topRight", "bottomRight", "bottomLeft"].map(
          corner => num(el, corner + "Radius", num(el, "topLeftRadius")),
        );
        def.independent = new Set(def.corners).size > 1;
      }
      if (fill) fills.set("1", { item: fill, lines: [] });
      if (stroke) strokes.set("1", { item: stroke, lines: [] });
    }
    for (const item of el.querySelectorAll("FillStyle"))
      fills.set(item.getAttribute("index"), { item, lines: [] });
    for (const item of el.querySelectorAll("StrokeStyle"))
      strokes.set(item.getAttribute("index"), { item, lines: [] });
    for (const edge of el.querySelectorAll("Edge")) {
      const segments = paths(edge.getAttribute("edges") ?? "", limit, check);
      for (const line of segments) {
        if (line.length < 2) continue;
        fills.get(edge.getAttribute("fillStyle1"))?.lines.push(line);
        fills
          .get(edge.getAttribute("fillStyle0"))
          ?.lines.push([...line].reverse());
        strokes.get(edge.getAttribute("strokeStyle"))?.lines.push(line);
        for (const [x, y] of line) bounds.add(x, y);
      }
    }
    for (const { item, lines } of fills.values()) {
      const stops = item.querySelectorAll("GradientEntry"),
        ink = color(stops[0] ?? item.querySelector("SolidColor"));
      if (stops.length && fills.size === 1) {
        const m = item.querySelector("Matrix") ?? item;
        def.gradient = item.querySelector("RadialGradient")
          ? "radial"
          : "linear";
        def.angle = (Math.atan2(num(m, "b"), num(m, "a", 1)) * 180) / Math.PI;
        def.gradientStops = [...stops].map((node,i) => ({
          offset: Math.min(1, Math.max(0, num(node, "ratio", i / Math.max(1, stops.length-1)))),
          color: color(node).slice(0,7),
          alpha: num(node, "alpha", 1),
        })).sort((a,b) => a.offset - b.offset);
        def.fill = def.gradientStops[0].color;
        def.endColor = def.gradientStops.at(-1).color;
      }
      if (primitive) {
        def.fill = ink.slice(0, 7);
        def.fillOpacity = stops.length ? 1 : num(item.querySelector("SolidColor") ?? item, "alpha", 1);
      } else if (el.localName === "DOMRectangleObject") {
        const x = num(el, "x"),
          y = num(el, "y"),
          w = num(el, "objectWidth"),
          h = num(el, "objectHeight");
        bounds.add(x, y);
        bounds.add(x + w, y + h);
        art.push(["rect", x, y, w, h, ink, num(el, "topLeftRadius")]);
      } else {
        const polys = join(lines);
        if (polys.length) art.push(["paint", 0, 0, polys, 0, ink]);
      }
    }
    for (const { item, lines } of strokes.values()) {
      const width = num(item.querySelector("SolidStroke") ?? item, "weight", 1),
        ink = color(item.querySelector("SolidColor"));
      if (primitive) {
        def.outline = width;
        def.lineColor = ink.slice(0, 7);
        def.lineOpacity = num(item.querySelector("SolidColor") ?? item, "alpha", 1);
      }
      for (const line of lines) art.push(["stroke", 0, 0, line, width, ink]);
    }
    if (primitive) {
      art.push(["vector", 0, 0, def.w, def.h, def.fill, primitivePath(def)]);
      return def;
    }
    return Object.assign(def, bounds.finish());
  }
  const textAlpha = new WeakMap();
  function transform(el) {
    const m = el.querySelector(":scope > matrix > Matrix") ?? el;
    const ink = el.querySelector(":scope > color > Color") ?? el;
    const result = { ...readMatrix(m), alpha: num(ink, "alphaMultiplier", 1) * (textAlpha.get(el) ?? 1) };
    if (origins.has(el)) rebase(result, origins.get(el));
    if (ink !== el) {
      const factor = num(ink, "tintMultiplier");
      const rgb = ink.getAttribute("tintColor") ?? "#000000";
      check(/^#[a-f0-9]{6}$/i.test(rgb));
      const brightness = num(ink,"brightness");
      const names = ["red","green","blue"];
      const mult = names.map(k=>num(ink,k+"Multiplier",1-Math.abs(brightness)-factor)*100);
      const offsets = names.map((k,i)=>num(ink,k+"Offset",
        Math.max(0,brightness)*255 + factor*parseInt(rgb.slice(1+i*2,3+i*2),16)));
      const values = [...mult,100,...offsets,num(ink,"alphaOffset")];
      if (values.some((v,i)=>v !== (i<4 ? 100 : 0)))
        result.colorEffect = {mode:"advanced", values};
    }
    return result;
  }
  function instance(el, title, depth = 0) {
    check(depth < 24 && ++placements < 6000);
    const type = el.localName;
    if (type === "DOMVideoInstance") {
      const name = el.getAttribute("libraryItemName");
      const id = videos.get(name);
      if (id) return id;
      warnings.add("Unresolved video placement: " + name);
      return;
    }
    if (type === "DOMSymbolInstance" || type === "DOMBitmapInstance") {
      const name = el.getAttribute("libraryItemName");
      const symbol = ids.get(name);
      if (!symbol) warnings.add("Unresolved " + type + ": " + name);
      return symbol;
    }
    const id = "part" + ++serial;
    if (type === "DOMGroup") {
      const children = [];
      for (const child of el.querySelector("members")?.children ?? []) {
        const symbol = instance(child, title, depth + 1);
        // CS5 can repeat the parent transform on a grouped shape.
        const matrix = child.querySelector(":scope > matrix > Matrix");
        const duplicate =
          matrix && !textAlpha.has(child) && !origins.has(child) &&
          matrix.isEqualNode(el.querySelector(":scope > matrix > Matrix"));
        if (symbol) {
          children.push({
            name: "member" + children.length,
            symbol,
            ...(duplicate
              ? { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1 }
              : transform(child)),
          });
          readEffects(child, children.at(-1), num, check, warnings);
        }
      }
      symbols[id] = { title, frames: 1, children, art: [] };
    } else if (type === "DOMShape" || type === "DOMRectangleObject" || type === "DOMOvalObject")
      symbols[id] = shape(el, title);
    else if (["DOMStaticText", "DOMDynamicText", "DOMInputText"].includes(type)) {
      // Use the same first-run typography as simple XFL projects. Malformed
      // dimensions should not cost a recovered timeline its remaining artwork.
      if (el.querySelector("textRuns > DOMTextRun")) {
        try {
          const { definition, placement } = readText(el);
          if (type === "DOMInputText") {
            definition.field = "input";
            definition.canvasText = false;
          }
          symbols[id] = { title, ...definition };
          textAlpha.set(el, placement.alpha);
          return id;
        } catch {
          warnings.add("Using basic text styling: " + title);
        }
      }
      const attrs = el.querySelector("DOMTextAttrs") ?? el;
      symbols[id] = {
        title,
        frames: 1,
        field: "output",
        text: [...el.querySelectorAll("characters")]
          .map((n) => n.textContent)
          .join(""),
        size: num(attrs, "size", 12),
        ink: attrs.getAttribute("fillColor") ?? "#000000",
        w: Math.max(1, num(el, "width")),
        h: Math.max(1, num(el, "height")),
      };
    } else {
      warnings.add(type + " skipped");
      return;
    }
    return id;
  }
  for (const [id, xml] of timelines) {
    const timeline = xml.querySelectorAll("DOMTimeline");
    check(timeline.length === 1);
    const def = symbols[id],
      used = new Set();
    if (xml.querySelector("DOMSymbolItem > filters > *, DOMDocument > filters > *")) warnings.add("Filters omitted");
    let soundTrack = 0;
    const records = Array.from(
      timeline[0].querySelectorAll("layers > DOMLayer"),
      (layer) => ({ layer, children: [] }),
    );
    for (const record of [...records].reverse()) {
      const { layer, children } = record;
      const label = layer.getAttribute("name") ?? "Layer";
      const frames = [...layer.querySelectorAll("frames > DOMFrame")];
      const track = label + " · audio " + ++soundTrack;
      for (const [i, frame] of frames.entries()) {
        const start = num(frame, "index") + 1,
          end = start + num(frame, "duration", 1) - 1;
        check(
          Number.isInteger(start) &&
            Number.isInteger(end) &&
            start >= 1 &&
            end >= start &&
            end <= 2000,
        );
        def.frames = Math.max(def.frames, end);
        const sound = frame.getAttribute("soundName");
        if (sound) {
          const key = sounds.get(sound);
          if (!key) warnings.add("Missing sound: " + sound);
          else try {
            const cue = readSoundCue(frame, key, scene.sounds[key].duration, num);
            cue.layer = track;
            if (layer.getAttribute("layerType") === "guide") cue.guide = true;
            def.cues ??= {};
            const existing = def.cues[start];
            def.cues[start] = existing ? [].concat(existing, cue) : cue;
          } catch {
            warnings.add("Invalid sound cue: " + sound + " at " + start);
          }
        }
        const key = frameMark(frame, record, start);
        if (key && !(key in def.labels)) def.labels[key] = start;
        for (const script of frame.querySelectorAll("Actionscript > script"))
          legacy.scripts.push({
            symbol: def.title ?? "Scene 1",
            layer: label,
            frame: start,
            source: script.textContent,
          });
        for (const [j, el] of [
          ...(frame.querySelector("elements")?.children ?? []),
        ].entries()) {
          const title = el.getAttribute("name") || label + " " + start;
          const symbol = instance(el, title);
          if (!symbol) continue;
          let name = title.replace(/\W/g, "_");
          if (!/^[A-Za-z_]/.test(name) || name in Object.prototype)
            name = "asset_" + name;
          if (used.has(name)) name += "_" + placements;
          while (used.has(name)) name += "_";
          used.add(name);
          const pos = transform(el),
            p = { symbol, name, show: [start, end], ...pos };
          readEffects(el, p, num, check, warnings);
          readLayer(layer, p);
          const video = symbols[symbol].kind === "video";
          if (video || el.getAttribute("symbolType") === "graphic") {
            const mode = el.getAttribute("loop") ?? (video ? "play once" : "loop");
            p.sync = mode === "single frame" ? "single" : mode === "play once" ? "once" : "loop";
            const first = num(el,"firstFrame");
            if (first > 0) {
              p.start = Math.floor(first) + 1;
              if (video) p.start = Math.min(p.start, symbols[symbol].frames);
            }
          }
          if (frame.getAttribute("tweenType") === "motion") {
            const next = frames[i + 1]?.querySelector("elements")?.children[j];
            if (
              next &&
              next.getAttribute("libraryItemName") ===
                el.getAttribute("libraryItemName")
            ) {
              p.keys = { [start]: { ...pos, visible: true, tween: true } };
              if (end > start) {
                const to = transform(next),
                  last = { visible: true };
                // The next exposure owns the endpoint. Restrict the quadratic
                // ease to the visible part of this span, then normalize it
                // to a cubic with linear time so all in-betweens agree.
                const fraction = (end - start) / (end - start + 1);
                const amount = Math.min(1, Math.max(-1, num(frame, "acceleration") / 100));
                const t = fraction * (1 + amount * (1 - fraction));
                if (amount) {
                  const slope = fraction * (1 + amount) / t;
                  p.keys[start].ease = [1/3, slope/3, 2/3, (1+slope)/3];
                }
                const turn = frame.getAttribute("motionTweenRotate");
                const delta = to.rotation - pos.rotation;
                if (turn === "none") to.rotation = pos.rotation;
                else if (turn === "clockwise" || turn === "counter-clockwise") {
                  const sign = turn === "clockwise" ? 1 : -1;
                  const turns = Math.max(0, Math.floor(num(frame, "motionTweenRotateTimes")));
                  to.rotation = pos.rotation + sign * (((sign * delta % 360) + 360) % 360 + 360 * turns);
                } else if (Math.abs(delta) > 180)
                  to.rotation -= Math.sign(delta) * 360;
                const blend = (a, b) => a + (b - a) * t;
                for (const k of new Set([...Object.keys(pos), ...Object.keys(to)])) {
                  if (k === "colorEffect") {
                    const neutral=[100,100,100,100,0,0,0,0];
                    const source=pos.colorEffect?.values ?? neutral;
                    const target=to.colorEffect?.values ?? neutral;
                    last.colorEffect={mode:"advanced",values:source.map((v,i)=>blend(v,target[i]))};
                  } else last[k]=blend(pos[k] ?? 0,to[k] ?? 0);
                }
                p.keys[end] = last;
              }
              p.keys[end + 1] = { visible: false };
            }
          }
          children.push(p);
        }
      }
      record.children = shapeSpans(frames, children, symbols, num, warnings);
      if (record.frameMarkers) {
        if (!record.children.length) {
          const symbol = "notes" + ++serial;
          symbols[symbol] = { title: label, w: 1, h: 1, frames: 1, art: [] };
          record.children.push({ name: symbol, symbol, x: 0, y: 0, guide: true, hidden: true });
        }
        record.children[0].frameMarkers = record.frameMarkers;
      }
    }
    linkMasks(records, def, symbols, used, () => {
      check(++placements < 6000);
      return "mask" + ++serial;
    }, warnings);
    if (videoSound) videoCues(def, scene, warnings);
  }
  // A single-color vector can be fully edited as Studio paint. Rebase
  // to its top left while preserving the original stage position.
  for (const parent of Object.values(symbols))
    for (const p of parent.children ?? []) {
      const v = symbols[p.symbol];
      // A symbol can be declared after the instance referencing it.
      // Resolve its first frame only once all durations are known.
      if (p.sync && p.start > v.frames) {
        warnings.add("First frame outside symbol timeline: " + p.name);
        p.start = v.frames;
      }
      if (v.art?.length !== 1 || v.art[0][0] !== "paint" || p.keys) continue;
      const [, , , paths, , fill] = v.art[0];
      rebase(p, v);
      for (const path of paths)
        for (const point of path) {
          point[0] = round(point[0] - v.left);
          point[1] = round(point[1] - v.top);
        }
      v.kind = "paint";
      if (!v.gradient) v.fill = fill;
      v.polygons = paths.map((path) =>
        path.map(([x, y]) => [
          Math.round((100000 * x) / v.w) / 100000,
          Math.round((100000 * y) / v.h) / 100000,
        ]),
      );
      delete v.left;
      delete v.top;
    }
  // Long sequences reuse the same complex graphics in many exposures.
  // Measure each definition once while still bounding the expanded scene.
  const measured = new Map();
  function bounds(id, depth) {
    check(depth < 40);
    if (measured.has(id)) {
      const cached = measured.get(id);
      check(depth + cached.height < 40);
      return cached;
    }
    const def = symbols[id];
    const size = { count: 1, height: 0 };
    if (!def.children) return size;
    const b = box();
    for (const p of def.children) {
      const nested = bounds(p.symbol, depth + 1);
      size.count += nested.count;
      size.height = Math.max(size.height, nested.height + 1);
      check(size.count <= 250000);
      const child = symbols[p.symbol],
        angle = (p.rotation * Math.PI) / 180;
      if (p.show?.[0] === 1 && p.show[1] === def.frames) delete p.show;
      for (const x of [0, child.w])
        for (const y of [0, child.h]) {
          const u = ((child.left ?? 0) + x + (p.shearX ?? 0) * ((child.top ?? 0) + y)) * p.scaleX,
            v = ((child.top ?? 0) + y) * p.scaleY;
          b.add(
            p.x + u * Math.cos(angle) - v * Math.sin(angle),
            p.y + u * Math.sin(angle) + v * Math.cos(angle),
          );
        }
    }
    if (def !== root) Object.assign(def, b.finish());
    measured.set(id, size);
    return size;
  }
  for (const id of Object.keys(symbols)) bounds(id, 0);
  if (legacy.scripts.length)
    warnings.add("ActionScript preserved as inactive source");
  legacy.importReport = {
    frames: root.frames, layers: root.children.length, symbols: ids.size,
    bitmaps: Object.values(symbols).filter(d => d.kind === "bitmap").length,
  };
  legacy.warnings = [...warnings];
  return project;
}
