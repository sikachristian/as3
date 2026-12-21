import { readSource } from "./project-files.js";
import { recoverActions } from "./legacy-actions.js";
import { libraryMedia, imageSize, readSoundData, soundAsset, readSoundCue, videoReader, videoCues } from "./xfl-media.js";
import { readText } from "./xfl-text.js";
import { frameMark, readLayer, readMatrix } from "./xfl-common.js";
import { argb } from "./binary-bitmap.js";
import { readEffects } from "./effects.js";
import { createShapeReader, rebase } from "./xfl-shapes.js";
import { shapeSpans, linkMasks, finalizeSymbols } from "./xfl-layers.js";

// Timeline-oriented XFL import. XML is only used as data. Embedded scripts
// are archived separately from the editable copies used by Test Movie.
export async function timelineProject(docs, project, num, check, videoSound) {
  const { scene } = project,
    { symbols } = scene,
    doc = docs.get("DOMDocument.xml");
  const owners = [];
  const ids = new Map(),
    timelines = new Map(),
    warnings = new Set();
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
    // Keep Flash linkage identifiers separate from AS3 class names.
    for (const [key, attr] of [["classicLinkage", "linkageIdentifier"], ["classicClass", "linkageClassName"]]) {
      const value = xml.documentElement.getAttribute(attr);
      if (value) symbols[id][key] = value;
    }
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
  const { shape, origins } = createShapeReader(num, check);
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
      // Invalid text dimensions should not prevent recovery of other artwork.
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
    check(timeline.length === 1 || id === scene.root);
    const def = symbols[id],
      used = new Set();
    if (xml.querySelector("DOMSymbolItem > filters > *, DOMDocument > filters > *")) warnings.add("Filters omitted");
    // Keep the mask and parent layer indices local to each scene. Normalize
    // offsets once so labels, actions, tweens, events and cues all agree.
    for (const [index, section] of timeline.entries()) {
      if (timeline.length > 1) {
        const offset = index === 0 ? 0 : def.frames;
        const name = section.getAttribute("name") || "Scene " + (index + 1);
        (def.sceneStarts ??= {})[offset + 1] = name;
        def.frames = offset + 1;
        for (const frame of section.querySelectorAll("frames > DOMFrame"))
          frame.setAttribute("index", String(num(frame, "index") + offset));
      }
      readSection(section, id, def, used);
    }
    if (videoSound) videoCues(def, scene, warnings);
  }

  function readSection(section, id, def, used) {
    let soundTrack = 0;
    const records = Array.from(
      section.querySelectorAll("layers > DOMLayer"),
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
        // A button script belongs to the placement, not its parent frame.
        function archive(node, instance) {
          const sources = [];
          for (const script of node.querySelectorAll(
            ":scope > Actionscript > script, :scope > ActionScript > script, :scope > script",
          )) {
            const source = script.textContent;
            owners.push(id);
            legacy.scripts.push({
              symbol: def.title ?? "Scene 1", layer: label, frame: start, source,
              ...(instance && { kind: "instance" }),
            });
            sources.push(source);
          }
          return sources.join("\n");
        }
        archive(frame, false);
        for (const [j, el] of [
          ...(frame.querySelector("elements")?.children ?? []),
        ].entries()) {
          const title = el.getAttribute("name") || label + " " + start;
          const source = archive(el, true);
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
          if (source) p.actionSource = source;
          const variable = el.getAttribute("variableName");
          if (variable) p.asVariable = variable;
          if (el.hasAttribute("name") && name !== title) p.asName = title;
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
  }
  finalizeSymbols(symbols, root, warnings, check);
  legacy.importReport = {
    frames: root.frames, layers: root.children.length, symbols: ids.size,
    bitmaps: Object.values(symbols).filter(d => d.kind === "bitmap").length,
  };
  legacy.warnings = [...warnings];
  recoverActions(project, docs.actionScriptVersion, owners);
  if (project.actionScriptVersion && docs.sources) {
    const files = new Map();
    try {
      for (const source of docs.sources) await readSource(files, ...source);
      project.classicFiles = Object.fromEntries(files);
      legacy.warnings.push(files.size + " local ActionScript files. Review in Actions → Local files.");
    } catch (error) {
      // A malformed script attachment must not hide recoverable artwork.
      legacy.warnings.push("Local ActionScript files omitted. " + error.message);
    }
  }
  return project;
}
