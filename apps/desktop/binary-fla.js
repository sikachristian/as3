import { check, matrix, geometry } from "./binary-geometry.js";
import { readBinaryVideo } from "./binary-video.js";
import { readLegacyBitmaps } from "./binary-bitmap.js";
import { utf16, view, checkFlaSize, streams } from "./binary-container.js";
import { stringAt, metadata, records } from "./binary-records.js";
export { MAX_FLA_BYTES, checkFlaSize } from "./binary-container.js";

function measure(d) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const op of d.art) {
    left = Math.min(left, op[1]);
    right = Math.max(right, op[1] + op[3]);
    top = Math.min(top, op[2]);
    bottom = Math.max(bottom, op[2] + op[4]);
  }
  if (!Number.isFinite(left)) return;
  Object.assign(d, {
    left,
    top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  });
}
function bounds(d, symbols) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const p of d.children) {
    const c = symbols[p.symbol],
      angle = ((p.rotation ?? 0) * Math.PI) / 180;
    for (const x of [c.left, c.left + c.w])
      for (const y of [c.top, c.top + c.h]) {
        const localX = x + (p.shearX ?? 0) * y;
        const u =
            p.x +
            localX * (p.scaleX ?? 1) * Math.cos(angle) -
            y * (p.scaleY ?? 1) * Math.sin(angle),
          v =
            p.y +
            localX * (p.scaleX ?? 1) * Math.sin(angle) +
            y * (p.scaleY ?? 1) * Math.cos(angle);
        l = Math.min(l, u);
        r = Math.max(r, u);
        t = Math.min(t, v);
        b = Math.max(b, v);
      }
  }
  if (!Number.isFinite(l)) return;
  Object.assign(d, {
    left: l,
    top: t,
    w: Math.max(1, r - l),
    h: Math.max(1, b - t),
  });
}
// Recognize Flash 8 PCM streams only when the sound header and sample
// count match. Retain sample bytes, channel order and rate.
function readPcm(b, key, raw) {
  if (!raw || !raw.length || raw.length > 16000000) return;

  for (let i = 4; i < b.length - 12; i++) {
    if (
      b[i] !== 77 ||
      b[i - 1] !== key.length ||
      utf16.decode(b.subarray(i, i + 2 * key.length)) !== key
    )
      continue;
    const at = i + 2 * key.length,
      name = stringAt(b, at);
    const path = at + 4 + 2 * b[at + 3] + 2;
    if (!/\.wav$/i.test(name) || !stringAt(b, path)) continue;
    const header = path + 4 + 2 * b[path + 3] + 97;
    if (header + 6 > b.length || ![14, 15].includes(b[header])) continue;
    const channels = b[header] - 13,
      samples = view(b).getUint32(header + 2, true);
    if (samples * channels * 2 !== raw.length) continue;
    const count = samples,
      wav = new Uint8Array(44 + raw.length),
      data = view(wav),
      source = view(raw);
    wav.set(new TextEncoder().encode("RIFF    WAVEfmt "));
    wav.set([100, 97, 116, 97], 36);
    for (const [offset, value] of [
      [4, wav.length - 8],
      [16, 16],
      [24, 44100],
      [28, 88200 * channels],
      [40, raw.length],
    ])
      data.setUint32(offset, value, true);
    for (const [offset, value] of [
      [20, 1],
      [22, channels],
      [32, 2 * channels],
      [34, 16],
    ])
      data.setUint16(offset, value, true);
    const peaks = Array(128).fill(0);
    wav.set(raw, 44);
    for (let j = 0; j < count; j++) {
      const bin = Math.floor((j * peaks.length) / count);
      for (let k = 0; k < channels; k++)
        peaks[bin] = Math.max(
          peaks[bin],
          Math.abs(source.getInt16((j * channels + k) * 2, true)) / 32768,
        );
    }
    return { name, duration: count / 44100, peaks, bytes: encodeBytes(wav) };
  }
}
// Only recover a missing assembly if both files contain the same owner
// stream and the assembly exclusively places matching local library items.
// Numeric IDs by themselves are not portable between Flash documents.
async function companionSymbols(files, index, allowance, companion) {
  if (!companion) return [];
  checkFlaSize(companion);
  const donor = streams(await companion.arrayBuffer());
  const names = metadata(donor.get("Contents")).names;
  const missing = new Map();
  for (const [owner, def] of index)
    for (const layer of def.layers)
      for (const { items } of layer.row)
        for (const { ref } of items) {
          if (!ref || index.has("clip" + ref)) continue;
          if (!missing.has(ref)) missing.set(ref, []);
          missing.get(ref).push(owner);
        }

  const matches = new Map();
  function sameOwner(owner) {
    if (!matches.has(owner)) {
      const key = "Symbol " + owner.slice(4);
      const a = files.get(key),
        b = donor.get(key);
      matches.set(
        owner,
        owner.startsWith("clip") &&
          a &&
          b &&
          names.get(key) === index.get(owner).title &&
          a.length === b.length &&
          a.every((byte, i) => byte === b[i]),
      );
    }
    return matches.get(owner);
  }

  const recovered = [];
  for (const [ref, owners] of missing) {
    const key = "Symbol " + ref,
      bytes = donor.get(key),
      title = names.get(key);
    if (!bytes || !title || bytes.length > 262144 || !owners.every(sameOwner))
      continue;
    const id = "clip" + ref,
      scripts = [];
    // Detect foreign bitmap placements even if their IDs exist locally.
    const budget = {
      ...allowance,
      media: { has: () => true },
      videoPlacements: [],
      skips: 0,
    };
    let layers;
    try {
      layers = records(bytes, budget, title, scripts, id);
    } catch {
      continue;
    }
    const rows = layers.flatMap((layer) => layer.row);
    const items = rows.flatMap((row) => row.items);
    if (
      !items.length ||
      scripts.length ||
      budget.skips ||
      budget.videoPlacements.length ||
      rows.some((row) => row.sound) ||
      !items.every(({ ref: dep }) => {
        const name = names.get("Symbol " + dep);
        return (
          name &&
          index.get("clip" + dep)?.title === name &&
          !owners.includes("clip" + dep)
        );
      })
    )
      continue;
    recovered.push({
      id,
      title,
      layers,
      file: companion.name,
      placements: owners.length,
    });
  }
  // Resolve against the original library only, regardless of donor order.
  return recovered.map(({ layers, ...item }) => {
    index.set(item.id, { title: item.title, layers });
    return item;
  });
}

export async function readBinaryFla(file, main, companion) {
  checkFlaSize(file);
  if (companion) checkFlaSize(companion);
  return recoverStreams(streams(await file.arrayBuffer()), file.name, main, {
    companion,
  });
}
export async function recoverStreams(files, filename, main, limits = {}) {
  const meta = metadata(files.get("Contents"));
  const { width, height, fps } = meta;
  check(width > 0 && height > 0 && width <= 8192 && height <= 8192);
  const name = filename.replace(/\.fla$/i, ""),
    symbols = {},
    index = new Map(),
    scripts = [],
    warnings = [];
  const { images, skipped, references } = await readLegacyBitmaps(files);
  for (const [id, bitmap] of images) symbols["bitmap" + id] = bitmap;
  if (skipped)
    warnings.push(skipped + " unreadable or oversized bitmap records omitted.");
  const allowance = {
    edges: 3500000,
    max: 300000,
    skips: 0,
    fields: 4096,
    media: new Map([...references].filter(([, id]) => images.has(id))),
    videoPlacements: [],
    characters: 1048576,
  };
  for (const [stream, b] of files) {
    if (stream === "Contents" || stream.startsWith("M")) continue;
    const page = stream.startsWith("P"),
      id = page ? "scene" : "clip" + stream.split(" ")[1];
    if (page && index.has(id)) continue;
    const title =
      meta.names.get(stream) || stream.split(" ").slice(0, 2).join(" ");
    index.set(id, {
      title,
      blank: b.length >= 93 && b[88] === 5 && view(b).getUint32(89, true) === 0,
      layers: records(b, allowance, page ? "Scene 1" : title, scripts, id),
    });
  }
  check(index.has("scene"));
  let serial = 0,
    points = 0,
    omitted = 0;
  const linked = await companionSymbols(files, index, allowance, limits.companion);
  const libraryIds = new Set(index.keys()),
    missing = new Map();
  const visiting = new Set(),
    unresolved = [],
    emptySymbols = [];
  function build(id, depth = 0) {
    if (visiting.has(id) || depth > 16 || !index.has(id)) return null;
    if (symbols[id]) return symbols[id];
    visiting.add(id);
    const { title, layers } = index.get(id);
    const d = { title, frames: 1, art: [], children: [], labels: {} };
    let complexity = 1;
    const timeline =
      layers.length <= 128 &&
      (layers.some((l) => l.row.length > 1) ||
        (id !== "scene" && layers.some((l) => l.hidden || l.mask)));
    let activeMask, maskParent;
    for (const { row, label, hidden, locked, mask, parent } of layers) {
      const base = d.children.length;
      const simple = label && !/^(Layer|Camada)\s*\d*$/i.test(label);
      for (const [
        ri,
        { frame, duration, items, tween, frameLabel },
      ] of row.entries()) {
        if (frame > 2000) continue;
        if (frameLabel && !(frameLabel in d.labels))
          d.labels[frameLabel] = frame;
        const last = Math.min(2000, frame + duration - 1);
        d.frames = Math.max(d.frames, last);
        for (const {
          ref,
          art,
          media,
          field,
          label: instance,
          first,
          mode,
          ...t
        } of items) {
          let symbol;
          if (media) {
            symbol = "bitmap" + references.get(media);
          } else if (ref) {
            symbol = "clip" + ref;
            if (!libraryIds.has(symbol)) {
              // Keep timing and transforms editable without inventing artwork.
              missing.set(ref, (missing.get(ref) ?? 0) + 1);
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              symbols[symbol] ??= {
                title: "Missing symbol " + ref,
                missingReference: ref,
                left: 0,
                top: 0,
                w: 1,
                h: 1,
                frames: 1,
                art: [],
                children: [],
              };
            } else if (!build(symbol, depth + 1)) {
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              omitted++;
              continue;
            }
          } else if (field) {
            symbol = "text" + ++serial;
            symbols[symbol] = {
              ...field,
              title: instance || (simple ? label : title) + " Text " + frame,
            };
          } else {
            const cost = art.reduce((n, a) => n + a[6].length + 54, 0);
            if (
              points + cost > (limits.vectorBytes ?? 64 * 1024 * 1024) ||
              cost > 16 * 1024 * 1024
            ) {
              omitted++;
              continue;
            }
            points += cost;
            symbol = "drawing" + ++serial;
            const shape = (symbols[symbol] = {
              title: (simple ? label : title) + " Artwork " + frame,
              frames: 1,
              inlineArt: true,
              art,
            });
            measure(shape);
            if (art.some((op) => op.tile)) {
              // Apply a tile only to its own contour. Other colors and
              // outlines in the same Flash shape keep their drawing order.
              shape.children = [];
              shape.art = [];
              for (const op of art) {
                const tile = op.tile;
                delete op.tile;
                const part = "drawing" + ++serial;
                const def = (symbols[part] = {
                  title: shape.title + " Part",
                  inlineArt: true,
                  frames: 1,
                  art: [op],
                });
                measure(def);
                if (tile) {
                  const image = images.get(references.get(tile.media));
                  if (image && tile.scaleY > 0) {
                    def.bitmapFill = {
                      source: "bitmap" + references.get(tile.media),
                      x: tile.x,
                      y: tile.y,
                      w: (image.w * tile.scaleX) / 20,
                      h: (image.h * tile.scaleY) / 20,
                      rotation: tile.rotation,
                      skew: tile.skew,
                      locked: false,
                    };
                  } else {
                    omitted++;
                    def.art = [];
                  }
                }
                shape.children.push({
                  name: "instance" + serial,
                  symbol: part,
                  x: 0,
                  y: 0,
                });
              }
            }
          }
          const child = symbols[symbol];
          const size = child.complexity || 1;
          if (
            complexity + size > (limits.placements ?? 250000) ||
            d.children.length >= 4096
          ) {
            omitted++;
            continue;
          }
          complexity += size;
          const placement = {
            name: instance || "instance" + ++serial,
            symbol,
            ...t,
            show: [frame, last],
          };
          if (ref && child.frames > 1) {
            placement.sync = ["loop", "once", "single"][mode] || "loop";
            placement.start = Math.min(first + 1, child.frames);
          }
          const next = row[ri + 1]?.items[0];
          if (
            tween &&
            duration > 1 &&
            items.length === 1 &&
            ref &&
            next?.ref === ref &&
            frame + duration <= 2000
          ) {
            const transform = ({ x, y, scaleX, scaleY, alpha, rotation }) => ({
              x,
              y,
              scaleX,
              scaleY,
              alpha,
              rotation,
            });
            const end = transform(next);
            end.rotation -= 360 * Math.round((end.rotation - t.rotation) / 360);
            const start = transform(t);
            for (const key in end)
              end[key] -= (end[key] - start[key]) / duration;
            placement.keys = {
              [frame]: { ...start, visible: true, tween: true },
              [last]: { ...end, visible: true },
              [last + 1]: { visible: false },
            };
          }
          if (simple) placement.layerName = label;
          if (!timeline) {
            if (hidden && !mask) placement.hidden = true;
            if (locked) placement.locked = true;
          }
          d.children.push(placement);
        }
      }
      // Keep long exposure sheets in linked layer timelines, avoiding a full
      // grid of a separate row for every placement in the document timeline.
      if (timeline || (d.children.length - base) * d.frames > 1400) {
        const children = d.children.splice(base);
        const symbol = "layer" + ++serial;
        const layer = (symbols[symbol] = {
          title: label || title + " Layer",
          children,
          frames: d.frames,
          art: [],
          left: 0,
          top: 0,
          w: width,
          h: height,
        });
        if (children.length) bounds(layer, symbols);
        const track = {
          symbol,
          name: "instance" + serial,
          x: 0,
          y: 0,
          sync: "once",
          start: 1,
        };
        if (timeline) {
          track.layerName = label || layer.title;
          track.keys = {};
          for (const { frame, items } of row)
            if (frame <= d.frames)
              track.keys[frame] = {
                x: 0,
                y: 0,
                scaleX: 1,
                scaleY: 1,
                alpha: 1,
                rotation: 0,
                visible: items.length > 0,
              };
          if (locked) track.locked = true;
          if (hidden && !mask) track.hidden = true;
          if (mask) {
            // First masked layer is serialized just before its parent.
            activeMask = track.name;
            maskParent = undefined;
            if (d.children.length) d.children.at(-1).mask = activeMask;
          } else if (
            activeMask &&
            parent &&
            (!maskParent || parent === maskParent)
          ) {
            maskParent = parent;
            track.mask = activeMask;
          } else activeMask = undefined;
        }
        d.children.push(track);
      }
    }
    visiting.delete(id);
    if (
      !d.children.length &&
      id !== "scene" &&
      layers.length &&
      layers.every((layer) => layer.row.every((key) => !key.items.length)) &&
      index.get(id).blank
    ) {
      // Blank symbols can have a real duration and be targeted by scripts.
      emptySymbols.push(id);
      Object.assign(d, { left: 0, top: 0, w: 1, h: 1 });
      return (symbols[id] = d);
    }
    if (!d.children.length) {
      index.delete(id);
      return null;
    }
    d.complexity = complexity;
    bounds(d, symbols);
    return (symbols[id] = d);
  }
  const root = build("scene");
  for (const id of index.keys()) if (id !== "scene") build(id);
  const defs = Object.values(symbols);
  if (linked.length)
    warnings.push(linked.reduce((n, item) => n + item.placements, 0) +
      " placements linked from a matching companion FLA.");
  else if (limits.companion)
    warnings.push("No matching missing symbols found in the companion FLA.");
  const importReport = {
    linked,
    stageSource: meta.stageSource,
    hiddenLayers: [...index.values()].reduce(
      (n, d) => n + d.layers.filter((l) => l.hidden).length,
      0,
    ),
    missingReferences: Object.fromEntries(missing),
    layers: index.get("scene")?.layers.length ?? 0,
    frames: root?.frames ?? 1,
    expanded: root?.complexity ?? 0,
    bitmaps: images.size,
    drawings: defs.filter((d) => d.inlineArt).length,
    symbols: [...libraryIds].filter((k) => k !== "scene" && symbols[k]).length,
    omitted: omitted + allowance.skips,
  };
  for (const d of defs) delete d.complexity;
  if (!root) {
    const best = Object.entries(symbols)
      .filter(([, d]) => d.art.length || d.bitmap || d.text)
      .sort((a, b) => b[1].art.length - a[1].art.length)[0];
    if (!best) throw Error("No readable artwork in binary FLA.");
    const [symbol, d] = best,
      scale = Math.min(width / d.w, height / d.h) * 0.85;
    symbols.scene = {
      frames: 1,
      children: [
        {
          name: "instance1",
          symbol,
          x: width / 2 - (d.left + d.w / 2) * scale,
          y: height / 2 - (d.top + d.h / 2) * scale,
          scaleX: scale,
          scaleY: scale,
        },
      ],
      art: [],
    };
    warnings.push("Library preview only. Original stage unavailable.");
  }
  Object.assign(symbols.scene, {
    title: name,
    labels: symbols.scene.labels ?? {},
    scripts: {},
    art: [["rect", 0, 0, width, height, meta.bg]],
  });
  const sounds = {},
    videos = [];
  let soundBytes = 0;
  // Media IDs are the numeric part of the stream name. Newer files
  // append a timestamp. Keep unused library sounds as well as stage cues.
  let candidates = 0;
  for (const [key, raw] of files) {
    const match = /^(?:Media|M) (\d+)/.exec(key);
    if (!match) continue;
    // A valid PCM header and matching sample count take precedence over
    // signatures that can occur by chance in the first sample.
    if (++candidates > (limits.media ?? 512)) {
      omitted++;
      continue;
    }
    const asset = readPcm(files.get("Contents"), key, raw);
    if (asset) {
      if (
        soundBytes + asset.bytes.length >
        (limits.audioBytes ?? 32 * 1024 * 1024)
      ) {
        omitted++;
        continue;
      }
      sounds["sound" + match[1]] = asset;
      soundBytes += asset.bytes.length;
    } else if (raw[0] === 3 && raw[1] === 4) {
      const source = readBinaryVideo(raw);
      if (!source) {
        omitted++;
        continue;
      }
      const { flv, ...info } = source;
      videos.push({ ...info, id: match[1], bytes: encodeBytes(flv) });
    }
  }
  const fragments = [];
  let remaining = 16 * 1024 * 1024;
  for (const [key, raw] of files) {
    if (!key.startsWith("S")) continue;
    const id = "clip" + key.split(" ")[1];
    if (
      (!symbols[id] || unresolved.some((p) => p.owner === id)) &&
      raw.length <= remaining
    ) {
      fragments.push({ id, stream: key, bytes: encodeBytes(raw) });
      remaining -= raw.length;
    }
  }
  const slots = [...files.keys()]
    .filter((k) => k.startsWith("M "))
    .map((k) => k.split(" ")[1]);
  const videoPlacements = [];
  for (const placement of allowance.videoPlacements) {
    const match =
      videos.find((v) => v.id === String(placement.id)) ??
      videos.find((v) => v.id === slots[placement.id - 1]);
    if (
      match &&
      match.width === placement.width &&
      match.height === placement.height &&
      symbols[placement.symbol]
    )
      videoPlacements.push({ ...placement, id: match.id });
    else omitted++;
  }
  const cueRecords = [];
  for (const [symbol, { layers }] of index) {
    const target = symbols[symbol];

    for (const { row, label } of layers)
      for (const { sound, frame } of row) {
        if (!sound || frame > target.frames) continue;
        const id = "sound" + sound;
        cueRecords.push({ symbol, layer: label, frame, id });
        if (!sounds[id]) {
          omitted++;
          continue;
        }
        target.cues ??= {};
        if (target.cues[frame]) {
          omitted++;
          continue;
        }
        target.cues[frame] = {
          id,
          mode: "event",
          start: 0,
          end: sounds[id].duration,
          volume: 1,
          plays: 1,
        };
      }
  }
  warnings.push(
    "Binary FLA recovery · approximate vectors and timing. Text uses the first run style and local fonts. Scripts are inactive. Some media and effects excluded.",
  );

  if (videos.length)
    warnings.push(
      "Use Extract media for embedded FLV video. It is not on the Stage.",
    );
  importReport.omitted = omitted + allowance.skips;
  if (meta.stageSource !== "document")
    warnings.push(
      "Stage size inferred from " +
        (meta.stageSource === "publish" ? "publish settings." : "defaults."),
    );
  if (unresolved.length)
    warnings.push(
      unresolved.length + " placements have unresolved symbol references.",
    );
  if (fragments.length)
    warnings.push(
      "Extract media includes unresolved symbol streams for inspection.",
    );
  if (omitted || allowance.skips)
    warnings.push(omitted + allowance.skips + " records omitted.");
  // Start on a populated exposure when early frames contain only
  // unsupported media. Leave the timeline and its original indices intact.
  let first = 1,
    bestScore = -1;
  for (let n = 1; n <= symbols.scene.frames; n++) {
    let score = 0;
    for (const c of symbols.scene.children) {
      if (c.hidden) continue;
      const placements = c.symbol.startsWith("layer")
        ? symbols[c.symbol].children
        : [c];
      for (const p of placements)
        if (!p.show || (n >= p.show[0] && n <= p.show[1])) score++;
    }
    if (score > bestScore) {
      first = n;
      bestScore = score;
    }
    if (score >= 8) break;
  }
  return {
    name,
    main,
    actions: {},
    initialFrame: first,
    scene: {
      version: 1,
      includeHidden: false,
      sounds,
      width,
      height,
      fps,
      root: "scene",
      symbols,
    },
    legacy: {
      warnings,
      importReport,
      scripts,
      videos,
      fragments,
      cueRecords,
      videoPlacements,
      unresolved,
      emptySymbols,
      recovery: {
        videos: videos.length,
        symbolStreams: [...files.keys()].filter((key) => key.startsWith("S"))
          .length,
        recoveredSymbols: importReport.symbols,
        unresolvedPlacements: unresolved.length,
        bitmaps: images.size,
        blankSymbols: emptySymbols.length,
        fields: Object.keys(symbols).filter((key) => key.startsWith("text"))
          .length,
        sounds: Object.keys(sounds).length,
        scriptCount: scripts.length,
        cues: cueRecords.length,
        omitted: omitted + allowance.skips,
      },
    },
  };
}

function encodeBytes(bytes) {
  let encoded = "";
  for (let j = 0; j < bytes.length; j += 32768)
    encoded += String.fromCharCode(...bytes.subarray(j, j + 32768));
  return btoa(encoded);
}

// ZIP entry paths are generated locally. Original names and inactive source
// stay in the manifest, never in executable files or archive paths.
export function recoveredFiles({ legacy, scene }) {
  const { videos, fragments, ...report } = legacy;
  const files = [],
    assets = [];
  function add(category, extension, data, info) {
    const path = category + "/" + (files.length + 1) + "." + extension;
    files.push([path, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
    assets.push({ path, ...info });
  }
  for (const [id, d] of Object.entries(scene.symbols))
    if (d.bitmap && /^bitmap\d+$/.test(id))
      add("images", d.bitmap.startsWith("/9j/") ? "jpg" : "png", d.bitmap, {
        id,
        title: d.title,
        width: d.w,
        height: d.h,
      });
  for (const [id, s] of Object.entries(scene.sounds))
    if (/^sound\d+$/.test(id))
      add("audio", "wav", s.bytes, { id, title: s.name, duration: s.duration });
  for (const { bytes, ...info } of videos) add("video", "flv", bytes, info);
  for (const { bytes, ...info } of fragments)
    add("unresolved", "bin", bytes, info);
  const manifest = JSON.stringify({ ...report, assets }, null, 2);
  files.push(["recovery.json", new TextEncoder().encode(manifest)]);
  return files;
}

export {
  matrix,
  geometry,
  metadata,
  records,
  measure,
  bounds,
  readPcm,
  streams,
};
