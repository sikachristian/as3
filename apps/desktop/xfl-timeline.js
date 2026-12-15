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
// A sound must be a local Library member. Ignore sourceExternalFilepath,
// which may refer to another computer, and never fetch a URL from the XML.
async function soundAsset(name, bytes) {
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const buffer = await decoder.decodeAudioData(bytes.slice().buffer);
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
export async function timelineProject(docs, project, num, check) {
  const { scene } = project,
    { symbols } = scene,
    doc = docs.get("DOMDocument.xml");
  const ids = new Map(),
    timelines = new Map(),
    warnings = new Set(),
    limit = { segments: 160000 };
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
    const xml = check(docs.get("LIBRARY/" + inc.getAttribute("href"))),
      title = xml.documentElement.getAttribute("name"),
      id = "clip" + ++serial;
    check(title && !ids.has(title));
    ids.set(title, id);
    symbols[id] = { title, frames: 1, labels: {}, children: [], art: [] };
    timelines.set(id, xml);
  }
  const sounds = new Map(), decoded = new Map();
  let pixels = 0;
  for (const media of doc.querySelectorAll("media > *")) {
    const title = media.getAttribute("name");
    legacy.media.push({ name: title, type: media.localName });
    if (media.localName === "DOMSoundItem" && title) {
      const path = "LIBRARY/" + (media.getAttribute("href") || title).replace(/^LIBRARY\//,"");
      const data = docs.audio?.get(path);
      if (data) {
        try {
          if (!decoded.has(path)) {
            const id = "sound" + (decoded.size + 1);
            const asset = await soundAsset(title, data);
            (scene.sounds ??= {})[id] = asset;
            decoded.set(path, id);
          }
          sounds.set(title, decoded.get(path));
          continue;
        } catch {
          warnings.add("Could not decode " + title);
        }
      }
    }
    const bytes = docs.png?.get("LIBRARY/" + media.getAttribute("href"));
    if (media.localName !== "DOMBitmapItem" || !bytes) {
      warnings.add(media.localName + " retained as a library reference only");
      continue;
    }
    const data = new DataView(bytes.buffer);
    const w = data.getUint32(16),
      h = data.getUint32(20);
    check(
      data.getUint32(0) === 0x89504e47 &&
        w > 0 &&
        h > 0 &&
        w <= 8192 &&
        h <= 8192 &&
        (pixels += w * h) <= 32000000,
    );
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
  function shape(el, title) {
    const bounds = box(),
      art = [],
      def = { title, frames: 1, art };
    const fills = new Map(),
      strokes = new Map();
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
      if (el.localName === "DOMRectangleObject") {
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
      for (const line of lines) art.push(["stroke", 0, 0, line, width, ink]);
    }
    return Object.assign(def, bounds.finish());
  }
  function transform(el) {
    const m = el.querySelector(":scope > matrix > Matrix") ?? el;
    const a = num(m, "a", 1),
      b = num(m, "b"),
      c = num(m, "c"),
      d = num(m, "d", 1),
      scaleX = Math.hypot(a, b);
    const ink = el.querySelector(":scope > color > Color") ?? el;
    const result = {
      x: num(m, "tx"), y: num(m, "ty"),
      rotation: (scaleX ? Math.atan2(b,a) : Math.atan2(-c,d)) * 180 / Math.PI,
      scaleX, scaleY: scaleX ? (a*d-b*c)/scaleX : Math.hypot(c,d),
      alpha: num(ink, "alphaMultiplier", 1),
    };
    // R * S * shearX reconstructs the second matrix column including
    // reflections. A zero first column is represented by the rotated Y axis.
    if (scaleX && a*c+b*d) result.shearX = (a*c+b*d)/(scaleX*scaleX);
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
    if (type === "DOMSymbolInstance" || type === "DOMBitmapInstance")
      return ids.get(el.getAttribute("libraryItemName"));
    const id = "part" + ++serial;
    if (type === "DOMGroup") {
      const children = [];
      for (const child of el.querySelector("members")?.children ?? []) {
        const symbol = instance(child, title, depth + 1);
        // CS5 can repeat the parent transform on a grouped shape.
        const matrix = child.querySelector(":scope > matrix > Matrix");
        const duplicate =
          matrix &&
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
    } else if (type === "DOMShape" || type === "DOMRectangleObject")
      symbols[id] = shape(el, title);
    else if (type === "DOMStaticText" || type === "DOMDynamicText") {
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
    for (const { layer, children } of [...records].reverse()) {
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
        const key = frame.getAttribute("name");
        if (key && !(key in def.labels)) def.labels[key] = start;
        for (const script of frame.querySelectorAll("Actionscript > script"))
          legacy.scripts.push({
            symbol: def.title ?? "Scene 1",
            layer: label,
            frame: start,
            source: script.textContent,
          });
        if (frame.getAttribute("tweenType") === "shape")
          warnings.add("Shape tweens kept as keyframes");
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
          if (
            layer.getAttribute("layerType") === "guide" ||
            layer.getAttribute("visible") === "false"
          )
            p.hidden = true;
          if (layer.getAttribute("layerType") === "guide") p.guide = true;
          if (layer.getAttribute("locked") === "true") p.locked = true;
          if (el.getAttribute("symbolType") === "graphic") {
            const mode = el.getAttribute("loop");
            p.sync = mode === "single frame" ? "single" : mode === "play once" ? "once" : "loop";
            const first = num(el,"firstFrame");
            if (first > 0) p.start = Math.floor(first)+1;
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
    }
    linkMasks(records, def, symbols, used, () => {
      check(++placements < 6000);
      return "mask" + ++serial;
    }, warnings);
  }
  // A single-color vector can be fully edited as Studio paint. Rebase
  // to its top left while preserving the original stage position.
  for (const parent of Object.values(symbols))
    for (const p of parent.children ?? []) {
      const v = symbols[p.symbol];
      if (v.art?.length !== 1 || v.art[0][0] !== "paint" || p.keys) continue;
      const [, , , paths, , fill] = v.art[0];
      const angle = (p.rotation * Math.PI) / 180,
        dx = (v.left + (p.shearX ?? 0) * v.top) * p.scaleX,
        dy = v.top * p.scaleY;
      p.x += dx * Math.cos(angle) - dy * Math.sin(angle);
      p.y += dx * Math.sin(angle) + dy * Math.cos(angle);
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
  let budget = 60000;
  function bounds(id, depth) {
    check(depth < 40 && --budget > 0);
    const def = symbols[id];
    if (!def.children) return;
    const b = box();
    for (const p of def.children) {
      bounds(p.symbol, depth + 1);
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
  }
  for (const id of Object.keys(symbols)) bounds(id, 0);
  if (legacy.scripts.length)
    warnings.add("ActionScript preserved as inactive source");
  legacy.warnings = [...warnings];
  return project;
}
