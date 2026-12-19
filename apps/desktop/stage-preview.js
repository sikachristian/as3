import { createPlayer, graphicFrame, pose } from "./player.js";

// Each independent MovieClip keeps the active timeline's elapsed ticks,
// even under a held Graphic or a parent that has already wrapped. enter()
// seeks synchronized children automatically using their parent's frame.
function independentFrame(p, def, at) {
  const start = p.start ?? 1;
  return def.stateButton ? start : ((start + at - 2) % def.frames) + 1;
}
// The editor mounts a script-free tree. Build its independent clocks once
// per mount in parent-first order, including children of held Graphics.
function independentClips(active, clips = []) {
  for (const child of active.children) {
    if (!child.placement.sync && child.def.frames > 1) clips.push(child);
    if (child.children.length) independentClips(child, clips);
  }
  return clips;
}
export function seekArtwork(active, at, clocks = independentClips(active)) {
  active.enter(at);
  for (const child of clocks)
    child.enter(independentFrame(child.placement, child.def, at));
}
function drawOnions(
  player,
  active,
  source,
  first,
  last,
  frame,
  output,
  settings,
) {
  output.width = source.width;
  output.height = source.height;
  const g = output.getContext("2d");
  const tint =
    settings.tint &&
    new OffscreenCanvas(source.width, source.height).getContext("2d");
  for (const child of active.children) child.visible = !child.placement.locked;
  const clocks = independentClips(active);
  for (let n = first; n <= last; n++) {
    const distance = Math.abs(n - frame);
    if (!distance || distance % settings.step) continue;
    if (
      settings.keys &&
      !active.children.some(
        ({ placement: p }) =>
          !p.locked &&
          (p.keys?.[n] || p.drawings?.[n] || n === (p.show?.[0] ?? 1)),
      )
    )
      continue;
    const opacity = settings.alpha - (distance - 1) * settings.drop;
    if (opacity <= 0) continue;
    g.globalAlpha = opacity / 100;
    seekArtwork(active, n, clocks);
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
    !p.show ||
    (at >= p.show[0] && at <= p.show[1]) ||
    (p.keys && pose(p, at).visible);
  function visit(id, at) {
    if (!active.has(id)) active.set(id, new Set());
    const frames = active.get(id);
    if (frames.has(at)) return;
    frames.add(at);
    for (const p of copy.symbols[id].children ?? []) {
      if (!exposed(p, at)) continue;
      const child = copy.symbols[p.symbol];
      visit(
        p.symbol,
        p.sync
          ? graphicFrame(p, at, child.frames)
          : independentFrame(p, child, frame),
      );
    }
  }
  visit(copy.root, frame);
  for (const [id, frames] of active) {
    const d = copy.symbols[id];
    if (!d.children) continue;
    const times = [...frames];
    d.children = d.children.filter((p) => times.some((at) => exposed(p, at)));
  }
}

// Forward kinematics moves the target itself. Restore its initial position
// before an arbitrary seek so a later IK frame can't inherit a previous pose.
function initialTargets(active, targets = []) {
  for (const child of active.children) {
    if (child.placement.ik) {
      const target = active.getChildByName(child.placement.ik.target);
      if (target) targets.push({ target, x: target.x, y: target.y });
    }
    initialTargets(child, targets);
  }
  return targets;
}

// The editor owns a script-free copy until the next edit. For a flat
// exposure sheet the only visual changes are the show/hide boundaries.
// Keep seeking the player even on held frames so its clock stays current.
function staticExposures(active) {
  const ranges = [];
  for (const child of active.children) {
    const p = child.placement;
    if (
      p.keys ||
      p.track ||
      p.ik ||
      p.sync ||
      child.children.length ||
      child.def.frames !== 1 ||
      child.def.video ||
      child.def.stateButton ||
      child.def.canvasText ||
      child.button
    )
      return null;
    if (p.show) ranges.push(p.show);
  }
  return ranges.length &&
    !active.def.video &&
    !active.def.stateButton &&
    !active.def.canvasText &&
    !active.button
    ? ranges
    : null;
}

function visibilityChanged(ranges, previous, frame) {
  for (const [start, end] of ranges) {
    if (
      (previous >= start && previous <= end) !==
      (frame >= start && frame <= end)
    )
      return true;
  }
  return false;
}

export function createStagePreview({ $, canvasScene, contextStack, offset }) {
  let mounted;
  let generation = 0;

  function dispose() {
    generation++;
    mounted?.player.destroy();
    mounted = undefined;
  }

  function draw({
    doc,
    path,
    frame,
    images,
    moving,
    enabled,
    first,
    last,
    settings,
  }) {
    const levels = contextStack();
    // Imported exposure sheets mount different subsets on each frame.
    const prune =
      !levels.length && !!(doc.legacy?.importReport || doc.legacy?.media);
    const reuse =
      moving &&
      mounted &&
      !prune &&
      !levels.length &&
      mounted.scale === devicePixelRatio;
    if (!reuse) dispose();
    const revision = generation;
    if (reuse) {
      for (const { target, x, y } of mounted.targets) {
        target.x = x;
        target.y = y;
      }
      seekArtwork(mounted.active, frame, mounted.clocks);
      if (
        !mounted.ranges ||
        visibilityChanged(mounted.ranges, mounted.frame, frame)
      )
        mounted.player.redraw();
      mounted.frame = frame;
      if (!enabled) return;
    }
    for (const ghost of enabled ? [false, true] : [false]) {
      if (reuse && !ghost) continue;
      const preview = !ghost && prune;
      const copy = canvasScene(false, preview);
      copy.root = path.at(-1 - levels.length);
      const container = ghost ? document.createElement("div") : $("art");
      if (ghost) delete copy.symbols[copy.root].art;
      if (preview) previewExposures(copy, frame);
      createPlayer({
        container,
        images,
        // Only the deep copy is isolated from live artwork edits.
        staticArtwork: !preview,
        project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
      }).then((player) => {
        // A rapid edit can supersede a pending asynchronous mount.
        if (revision !== generation) return player.destroy();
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
            frame,
            $("ghosts"),
            settings,
          );
        const targets = initialTargets(active);
        const clocks = independentClips(active);
        seekArtwork(active, frame, clocks);
        player.redraw();
        const ranges = staticExposures(active);
        if (ranges)
          container
            .querySelector("canvas")
            .addEventListener("contextrestored", player.resize);
        mounted = {
          player,
          active,
          targets,
          clocks,
          ranges,
          frame,
          scale: devicePixelRatio,
        };
      });
    }
  }
  return { draw, dispose };
}
