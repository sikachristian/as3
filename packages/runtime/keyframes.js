import { easeAt, guidePose } from "./tween-guides.js";
import { tweenShape } from "./shape-tween.js";

const extraTransforms = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
export const transforms = [
  "x",
  "y",
  "scaleX",
  "scaleY",
  "rotation",
  "alpha",
  ...extraTransforms,
];
const properties = [...transforms, "shoulder", "flex", "wrist"];
const slides = ["elbowX", "elbowY", "wristX", "wristY"];
const jointProperties = [...properties, ...slides];
const noChannels = [];
const extendedJoints = [...extraTransforms, ...slides];

function mix(start, end, u) {
  return start + ((end ?? start) - start) * u;
}

// Ordinary keys share a single easing result. Direct property access avoids
// looking up the same two keys and resolving a curve for each channel.
function blendPose(value, from, to, u) {
  const bend = 4 * u * (1 - u);
  value.x = mix(value.x, to.x, u) + bend * (from.bendX ?? 0);
  value.y = mix(value.y, to.y, u) + bend * (from.bendY ?? 0);
  value.scaleX = mix(value.scaleX, to.scaleX, u);
  value.scaleY = mix(value.scaleY, to.scaleY, u);
  value.rotation = mix(value.rotation, to.rotation, u);
  value.alpha = mix(value.alpha, to.alpha, u);
  value.shoulder = mix(value.shoulder, to.shoulder, u);
  value.flex = mix(value.flex, to.flex, u);
  value.wrist = mix(value.wrist, to.wrist, u);
}

function hasExtraTransforms(key) {
  return (
    key.shearX != null ||
    key.shearY != null ||
    key.tiltX != null ||
    key.tiltY != null ||
    key.depth != null
  );
}

export function limitSlide(limits, value) {
  if (!limits?.length) return value;
  return Math.max(limits[0], Math.min(limits[1], value));
}
// Directed arcs count full revolutions in addition to reaching the
// authored end angle. Keep the sign of an exact half turn in nearest mode.
export function rotationDistance(delta, spin) {
  const arc = delta % 360;
  if (spin.direction === "none") return 0;
  if (spin.direction === "nearest")
    return Math.abs(arc) <= 180 ? arc : arc - Math.sign(arc) * 360;
  const sign = spin.direction === "cw" ? 1 : -1;
  return sign * (((arc * sign + 360) % 360) + spin.turns * 360);
}
export function sampleTrack(track, frame) {
  const [, a, b, start, end, ease] = track;
  const t = Math.max(0, Math.min(1, (frame - a) / (b - a)));
  return start + (end - start) * (ease === "quad" ? t * t : t);
}
// Integer frame keys are enumerated in order. Search outward from the
// current span only for properties with independent keyframes.
function channelFrame(frames, keys, index, step, name) {
  for (let i = index; i >= 0 && i < frames.length; i += step) {
    const channels = keys[frames[i]].channels;
    if (!channels || channels.includes(name)) return +frames[i];
  }
  return +frames[index];
}

export function pose(p, f) {
  return samplePose(p, f, false);
}

// The player reads channel values, while the editor also needs the key's
// metadata. Keep the same span selection and interpolation for both.
export function playbackPose(p, f) {
  return samplePose(p, f, true);
}

function samplePose(p, f, playback) {
  const { track, show, keys } = p;
  const value = {
    rotation: p.rotation ?? 0,
    fk: p.fk ?? false,
    shoulder: p.shoulder ?? 0,
    flex: p.flex ?? 0,
    wrist: p.wrist ?? 0,
    scaleX: p.scaleX ?? 1,
    scaleY: p.scaleY ?? 1,
    alpha: p.alpha ?? 1,
    x: p.x ?? 0,
    y: p.y ?? 0,
    visible: !show || (f >= show[0] && f <= show[1]),
  };
  if (p.colorEffect) value.colorEffect = p.colorEffect;
  // Most layers are flat. Avoid adding and then deleting five temporary
  // properties on every frame. A missing transform starts at zero.
  if (hasExtraTransforms(p))
    for (const k of extraTransforms) if (p[k]) value[k] = p[k];
  const translation = p.ik?.translation;
  if (translation) for (const key of slides) value[key] = p[key] ?? 0;
  if (track) value[track[0]] = sampleTrack(track, f);
  if (keys) {
    // Convert just the probed frame numbers. A second array for the entire
    // timeline on every layer and tick creates avoidable garbage.
    const frames = Object.keys(keys);
    let next = 0,
      end = frames.length;
    while (next < end) {
      const mid = (next + end) >>> 1;
      if (+frames[mid] <= f) next = mid + 1;
      else end = mid;
    }
    const a = next && +frames[next - 1],
      b = next < frames.length && +frames[next];
    if (a) {
      const from = keys[a];
      // A property key divides only the named channels. Interpolate the
      // others between their own surrounding keys, including independent bends.
      const sparse = from.channels || (b && keys[b].channels);
      const base = sparse && { ...value };
      // The player only reads transform and visibility fields for ordinary
      // placements. Leave authoring metadata on the source key.
      if (
        playback &&
        !p.ik &&
        !from.shape &&
        !("colorEffect" in from) &&
        !hasExtraTransforms(from)
      ) {
        value.x = from.x ?? value.x;
        value.y = from.y ?? value.y;
        value.scaleX = from.scaleX ?? value.scaleX;
        value.scaleY = from.scaleY ?? value.scaleY;
        value.rotation = from.rotation ?? value.rotation;
        value.alpha = from.alpha ?? value.alpha;
        value.visible = from.visible ?? value.visible;
      } else {
        Object.assign(value, from);
        if (f !== a) {
          delete value.channels;
          delete value.split;
          delete value.spin;
        }
      }
      if (from.shape) {
        value.shape = { ...from.shape };
        if (from.shape.style) value.shape.style = { ...from.shape.style };
      }
      if (from.tween && b && keys[b].visible) {
        const t = (f - a) / (b - a);
        const u = easeAt(from.ease, t);
        let channels = translation ? jointProperties : properties;
        if (!sparse && !from.curves && !from.spin) {
          blendPose(value, from, keys[b], u);
          // Shear, perspective and sliding joints return to their rest
          // values when omitted, unlike ordinary channels which hold.
          channels = translation
            ? extendedJoints
            : hasExtraTransforms(value) || hasExtraTransforms(keys[b])
              ? extraTransforms
              : noChannels;
        }
        for (const k of channels) {
          let left = a,
            right = b;
          if (sparse) {
            left = channelFrame(frames, keys, next - 1, -1, k);
            right = channelFrame(frames, keys, next, 1, k);
            value[k] = keys[left][k] ?? base[k] ?? 0;
          }
          if (value[k] === undefined) {
            if (keys[right][k] == null) continue;
            value[k] = 0;
          }
          const start = keys[left];
          // Share the exact Bezier solution across channels on this span.
          const curve = start.curves?.[k] || start.ease;
          const progress =
            left === a && right === b && curve === from.ease
              ? u
              : easeAt(curve, (f - left) / (right - left));
          // Legacy keys omit joint translations. At those keys the
          // joint returns to its authored rest position.
          const fallback =
            extraTransforms.includes(k) || (translation && slides.includes(k))
              ? (p[k] ?? 0)
              : value[k];
          const delta = (keys[right][k] ?? fallback) - value[k];
          const distance =
            k === "rotation" && start.spin
              ? rotationDistance(delta, start.spin)
              : delta;
          value[k] += distance * progress;
          if (k === "x" || k === "y") {
            const bend = k === "x" ? start.bendX : start.bendY;
            value[k] += 4 * progress * (1 - progress) * (bend ?? 0);
          }
        }
        if (f !== a && (value.colorEffect || keys[b].colorEffect)) {
          const neutral = [100, 100, 100, 100, 0, 0, 0, 0];
          const left = value.colorEffect?.values ?? neutral;
          const right =
            (keys[b].colorEffect ?? p.colorEffect)?.values ?? neutral;
          value.colorEffect = {
            mode: "advanced",
            values: left.map((start, i) => start + (right[i] - start) * u),
          };
        }
        if (from.shape && keys[b].shape && f !== a)
          value.shape = tweenShape(from, keys[b].shape, u);
      }
    }
    const span = p.rovingSpans?.find(
      ({ first, last }) => first <= f && f <= last,
    );
    if (span) {
      guidePose(
        value,
        {
          motionPath: span.path,
          rovingPath: true,
          orientPath: p.orientPath,
        },
        [span.first, span.last],
        f,
      );
    } else if (p.motionPath) guidePose(value, p, frames, f);
    else if (p.orientPath && a) {
      // Sample the same eased property curves as playback. At the endpoint
      // use the incoming tangent so the held final frame keeps its heading.
      const at = Math.min(f, frames.at(-1));
      const source = { ...p, orientPath: false };
      const left = pose(source, b ? at : at - 0.001);
      const right = pose(source, b ? at + 0.001 : at);
      const dx = right.x - left.x,
        dy = right.y - left.y;
      if (dx || dy) value.rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
  }
  if (translation) {
    for (const key of ["x", "y", ...slides])
      value[key] = limitSlide(translation[key], value[key]);
  }
  if (hasExtraTransforms(value))
    for (const k of extraTransforms) if (!value[k] && !p[k]) delete value[k];
  return value;
}
// Preserve the local Graphic clock when a scene is moved or duplicated.
// Each saved offset starts a new run, including a partially played video.
export function graphicElapsed(p, frame) {
  const from =
    p.syncOffsets && Object.keys(p.syncOffsets).findLast((n) => n <= frame);
  return from ? p.syncOffsets[from] + frame - from : frame - (p.show?.[0] ?? 1);
}
export function graphicFrame(p, frame, total) {
  // A placement owns the inclusive source range. The first displayed
  // frame can be offset within it, but looping always wraps to the in point.
  const [begin, end] = (p.sync && p.videoTrim) || [1, total];
  const first = Math.max(begin, Math.min(end, p.start ?? begin));
  if (p.sync === "single") {
    const held =
      p.drawings && Object.keys(p.drawings).findLast((n) => n <= frame);
    return held ? Math.max(begin, Math.min(end, p.drawings[held])) : first;
  }
  const source = first + Math.max(0, graphicElapsed(p, frame));
  return p.sync === "once"
    ? Math.min(end, source)
    : begin + ((source - begin) % (end - begin + 1));
}
