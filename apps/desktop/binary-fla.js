import { recoverActions } from "./legacy-actions.js";
import { check, matrix, geometry } from "./binary-geometry.js";
import { readLegacyBitmaps } from "./binary-bitmap.js";
import { view, checkFlaSize, streams } from "./binary-container.js";
import { metadata, records } from "./binary-records.js";
export { MAX_FLA_BYTES, checkFlaSize } from "./binary-container.js";

import { companionSymbols } from "./binary-companion.js";
import { buildSymbols, measure, bounds } from "./binary-symbols.js";
import { recoverMedia, readPcm } from "./binary-media.js";
export { recoveredFiles } from "./binary-media.js";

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
    owners = [],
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
    while (owners.length < scripts.length) owners.push(id);
  }
  check(index.has("scene"));
  const linked = await companionSymbols(
    files,
    index,
    allowance,
    limits.companion,
  );
  const {
    root,
    libraryIds,
    missing,
    unresolved,
    emptySymbols,
    omitted: skippedSymbols,
  } = buildSymbols({
    index,
    symbols,
    images,
    references,
    width,
    height,
    limits,
  });
  const defs = Object.values(symbols);
  if (linked.length)
    warnings.push(
      linked.reduce((n, item) => n + item.placements, 0) +
        " placements linked from a matching companion FLA.",
    );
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
  const {
    sounds,
    videos,
    fragments,
    videoPlacements,
    cueRecords,
    omitted: skippedMedia,
  } = recoverMedia({ files, limits, symbols, index, allowance, unresolved });
  const omitted = skippedSymbols + skippedMedia;
  warnings.push(
    "Binary FLA recovery · approximate vectors and timing. Text uses the first run style and local fonts. Some media and effects excluded.",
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
  return recoverActions({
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
  }, meta.actionScriptVersion, owners);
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
