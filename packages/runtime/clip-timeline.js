import { playbackPose } from "./keyframes.js";
import { graphicFrame, solveBones, sampleTrack } from "./motion.js";

export function frameLabels(def) {
  const labels = { ...def.labels };
  for (const layer of def.children ?? [])
    for (const f in layer.frameMarkers) {
      const mark = layer.frameMarkers[f];
      if (mark.type === "anchor" && !Object.hasOwn(labels, mark.text))
        Object.defineProperty(labels, mark.text, {
          value: +f,
          enumerable: true,
        });
    }
  return labels;
}
export function sceneList(def) {
  const targets = Object.entries(frameLabels(def));
  const entries = Object.entries({ 1: "Scene 1", ...def.sceneStarts });
  return entries.map(([key, name], i) => {
    const start = Number(key),
      limit = Number(entries[i + 1]?.[0] ?? def.frames + 1);
    const labels = targets
      .filter(([, f]) => f >= start && f < limit)
      .map(([name, f]) => ({ name, frame: f - start + 1 }))
      .sort((a, b) => a.frame - b.frame);
    return { name, start, numFrames: limit - start, labels };
  });
}
export function destination(clip, target, name) {
  const scene =
    name == null ? clip.currentScene : clip.scenes.find((s) => s.name === name);
  if (!scene) throw Error("Unknown scene " + name);
  const f =
    typeof target === "string"
      ? scene.labels.find((l) => l.name === target)?.frame
      : target;
  if (!Number.isInteger(f) || f < 1 || f > scene.numFrames)
    throw Error("Unknown frame " + target);
  return scene.start + f - 1;
}

export function applyFrame(clip, linearExport = false) {
  if (!clip.children.length) return;
  let needsSolve = false;
  for (const child of clip.children) {
    const p = child.placement;
    // Synchronized children can run scripts during enter() and change
    // earlier siblings. Revisit those lists and any current or former rig.
    if (p.sync || p.ik || child._chain || child._covered) needsSolve = true;
    // Held exposures and single-channel tracks don't need a full pose.
    if (!p.keys && !p.ik && !p.perspective) {
      child._shown =
        !p.show || (clip._frame >= p.show[0] && clip._frame <= p.show[1]);
      child._colorEffect = p.colorEffect;
      child._shape = undefined;
      if (p.sync && (!linearExport || child._shown))
        child.enter(graphicFrame(p, clip._frame, child.totalFrames));
      if (p.track) child[p.track[0]] = sampleTrack(p.track, clip._frame);
      continue;
    }
    const v = playbackPose(p, clip._frame);
    child._shown = v.visible;
    if (p.ik) {
      child.fk = v.fk;
      child.shoulder = v.shoulder;
      child.flex = v.flex;
      child.wrist = v.wrist;
    }
    child._shape = v.shape;
    child._colorEffect = v.colorEffect;
    if (p.perspective)
      child._plane = {
        tiltX: v.tiltX ?? 0,
        tiltY: v.tiltY ?? 0,
        depth: v.depth ?? 0,
      };
    // During script-free capture an unexposed Graphic has no observable
    // timeline. Seek it from the parent clock as soon as it reappears.
    if (p.sync && (!linearExport || v.visible))
      child.enter(graphicFrame(p, clip._frame, child.totalFrames));
    if (p.keys) {
      child.x = v.x;
      child.y = v.y;
      child.scaleX = v.scaleX;
      child.scaleY = v.scaleY;
      child.rotation = v.rotation;
      child.alpha = v.alpha;
      child.shearX = v.shearX;
      child.shearY = v.shearY;
      child.tiltX = v.tiltX;
      child.tiltY = v.tiltY;
      child.depth = v.depth;
    }
    if (p.track) child[p.track[0]] = v[p.track[0]];
  }
  if (needsSolve) solveBones(clip.children, clip._frame, clip._fps);
}
