// Keep script-facing IDs stable when code or timeline bindings depend on them.
const roles = new Map(
  Object.entries({
    btplay: "Play Button",
    btstop: "Stop Button",
    btpause: "Pause Button",
    btfirst: "First Track Button",
    btlast: "Last Track Button",
    btprev: "Previous Track Button",
    btnext: "Next Track Button",
    progresso: "Playback Progress",
    artista: "Artist Text",
    musica: "Track Title",
    estado: "Playback Status",
    atual: "Elapsed Time",
    total: "Total Time",
    seekbar: "Seek Bar",
    bg: "Background",
    btn: "Button",
    txt: "Text",
    mc: "Movie Clip",
  }),
);
const generic =
  /^(?:(?:symbol|shape|graphic|layer|instance|picture|image|member|part|movie.?clip|artwork|item|asset|group|rectangle|path|vector|text|bitmap|clip|paint|sprite)[\s_\-\d]*|(?:item|img|kit|image|video)[a-f0-9]{6,}|\d+)$/i;
function words(value = "") {
  return value
    .replace(/\.(?:png|jpg|jpeg|webp|mp4|mov|gif)$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}
const reserved = new Set(
  "x y width height alpha visible name rotation scaleX scaleY mask parent root stage children graphics play stop currentFrame frames addChild removeChild visible enabled text button bitmap def placement enter playing listeners mouseEnabled mouseChildren tabEnabled tabChildren tabIndex blendMode currentLabel currentFrameLabel totalFrames numChildren useHandCursor hitArea dropTarget transform filters accessibilityProperties buttonMode mouseX mouseY dispatchEvent addEventListener removeEventListener getChildByName class function var const new return public protected private if else while default for import package extends static super this true false null undefined in is as with switch case break continue throw try catch finally delete typeof void do interface implements override get set constructor prototype".split(
    " ",
  ),
);
function unique(base, used, separator = " ") {
  let name = base,
    n = 2;
  while (used.has(name.toLowerCase())) name = base + separator + n++;
  used.add(name.toLowerCase());
  return name;
}
export function instanceName(title, items) {
  const parts = words(title)
    .replace(/\b[A-Z]{2,}\b/g, (s) => s[0] + s.slice(1).toLowerCase())
    .match(/[a-zA-Z0-9]+/g) ?? ["Artwork"];
  let id = parts.join("").slice(0, 65);
  id = id[0].toLowerCase() + id.slice(1);
  if (/^\d/.test(id) || reserved.has(id) || id in Object.prototype)
    id = "art" + id[0].toUpperCase() + id.slice(1);
  return unique(id, new Set(items.map((p) => p.name.toLowerCase())), "");
}
export function nameImport(project) {
  const { scene } = project,
    defs = scene.symbols,
    root = defs[scene.root];
  const mp3 = ["btplay", "btstop", "btpause", "seekbar"].every((n) =>
    root.children.some((p) => p.name === n),
  );
  const extra = mp3
    ? {
        up: "Volume Up Button",
        down: "Volume Down Button",
        pl: "Playlist Panel",
        ts: "Shuffle Button",
        tr: "Repeat Button",
        bg: "Seek Background",
        instance1: "Player Background",
        instance18: "Playlist Heading",
        instance19: "Playlist Divider",
      }
    : {};
  const role = (n) =>
    Object.hasOwn(extra, n) ? extra[n] : roles.get(n.toLowerCase());
  const titles = new Set(),
    done = new Set(),
    hints = new Map();
  for (const d of Object.values(defs))
    for (const p of d.children ?? []) {
      const hint = role(p.name) || (!generic.test(p.name) && words(p.name));
      if (hint && !hints.has(p.symbol)) hints.set(p.symbol, hint);
    }
  function visit(id, parent = "") {
    if (done.has(id)) return;
    done.add(id);
    const d = defs[id];
    if (!d) return;
    if (id !== scene.root) {
      const original = d.title?.trim() || "";
      const kind = d.field
        ? "Text"
        : d.bitmap
          ? "Image"
          : d.kind === "video"
            ? "Video"
            : d.children?.length
              ? "Clip"
              : d.frames > 1
                ? "Animation"
                : d.w > 6 * d.h
                  ? "Bar"
                  : d.h > 6 * d.w
                    ? "Line"
                    : "Shape";
      const authored = original && !generic.test(original) && !role(original);
      const hint = authored
        ? original
        : role(original) ||
          hints.get(id) ||
          d.text?.trim().slice(0, 38) ||
          [parent, kind].filter(Boolean).join(" ");
      d.title = unique(hint, titles);
      if (original && original !== d.title) d.originalTitle ??= original;
    }
    const children = d.children ?? [];
    const occupied = new Set();
    const anchors = children.filter((p) => {
      if (
        generic.test(p.name) ||
        role(p.name) ||
        reserved.has(p.name) ||
        occupied.has(p.name.toLowerCase())
      )
        return false;
      occupied.add(p.name.toLowerCase());
      return true;
    });
    const renamed = new Map();
    for (const p of children) {
      visit(p.symbol, (d.title || "Stage").slice(0, 52));
      if (anchors.includes(p)) continue;
      const title = role(p.name) || defs[p.symbol]?.title || "Artwork";
      const name = instanceName(title, anchors);
      if (p.name !== name) {
        renamed.set(p.name, name);
        p.originalName ??= p.name;
        p.name = name;
      }
      anchors.push(p);
    }
    for (const p of children)
      for (const field of ["mask", "motionGuide"])
        if (renamed.has(p[field])) p[field] = renamed.get(p[field]);
  }
  visit(scene.root);
  for (const id of Object.keys(defs)) visit(id);
  return project;
}

// Binary FLAs wrap an entire source layer in a synchronized symbol. Promote
// stage placements only. Nested clips retain their own local playback clocks.
export function stageClipLayers(project) {
  if (!project.legacy?.importReport || !project.legacy.recovery) return project;
  const { symbols, root } = project.scene;
  const stage = symbols[root];
  const masks = new Set(stage.children.map((p) => p.mask).filter(Boolean));
  const names = new Set(stage.children.map((p) => p.name.toLowerCase()));
  const labels = new Set();
  stage.children = stage.children.flatMap((track) => {
    const layer = symbols[track.symbol];
    // A mask must remain one composite silhouette for all its targets.
    if (!/^layer\d+$/.test(track.symbol) || masks.has(track.name) ||
        !layer.children.some((p) => /^clip\d+$/.test(p.symbol))) return [track];
    delete symbols[track.symbol];
    return layer.children.map((p) => {
      const title = symbols[p.symbol].title || p.name;
      const name = unique(p.name, names, "");
      const layerName = unique(title, labels);
      return {
        ...p, name, layerName,
        ...(track.hidden && { hidden: true }),
        ...(track.locked && { locked: true }),
        ...(track.mask && { mask: track.mask }),
      };
    });
  });
  project.legacy.importReport.stageLayers = stage.children.length;
  return project;
}
