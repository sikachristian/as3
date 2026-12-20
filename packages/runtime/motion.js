import { pose, limitSlide } from "./keyframes.js";
import { skinMesh } from "./skin-mesh.js";

export {
  pose,
  limitSlide,
  transforms,
  rotationDistance,
  sampleTrack,
  graphicElapsed,
  graphicFrame,
} from "./keyframes.js";
export { easeAt } from "./tween-guides.js";
export { paintSkin } from "./skin-mesh.js";

// Solve in parent coordinates. Each bone extends along local +X from its pivot.
function constrainRotation(angle, limits) {
  if (!limits) return angle;
  const normalized = Math.atan2(Math.sin(angle), Math.cos(angle));
  return Math.max(
    (limits[0] * Math.PI) / 180,
    Math.min((limits[1] * Math.PI) / 180, normalized),
  );
}
// The closed-form damped oscillator advances exactly one frame at a time.
// Rest positions change halfway between adjacent authored samples. Cache
// offsets by frame so scrubbing, repeated renders and playback agree.
const springHistories = new WeakMap();
function boneResponse(owner, target, frame, fps) {
  // Both placements are editable in place. Include their keyed curves,
  // defaults, mode switches and rig settings rather than relying on identity.
  const revision = JSON.stringify([owner, target, fps]);
  let history = springHistories.get(owner);
  if (history?.revision !== revision) {
    const { strength, damping } = owner.ik.spring;
    const omega = 3 + 0.27 * strength;
    const decay = (omega * damping) / 100;
    const frequency = Math.sqrt(Math.max(0, omega * omega - decay * decay));
    // Transition matrix for displacement and velocity, with the critical
    // damping limit sin(w*t)/w -> t when the frequency reaches zero.
    const transition = (t) => {
      const amplitude = Math.exp(-decay * t);
      const c = amplitude * Math.cos(frequency * t);
      const s =
        amplitude * (frequency ? Math.sin(frequency * t) / frequency : t);
      return [c + decay * s, s, -omega * omega * s, c - decay * s];
    };
    history = {
      revision,
      offsets: [[]],
      step: transition(1 / fps),
      half: transition(0.5 / fps),
    };
    springHistories.set(owner, history);
  }
  const { offsets, step, half } = history;
  while (offsets.length <= frame) {
    const n = offsets.length,
      upper = pose(owner, n);
    let rest;
    if (upper.fk) rest = [upper.shoulder, upper.flex, upper.wrist];
    else {
      const goal = pose(target, n);
      rest = [goal.x - upper.x, goal.y - upper.y];
    }
    const previous = offsets.at(-1),
      next = rest.map(() => 0),
      speed = rest.map(() => 0);
    // IK reach and FK angles have different units. Start from rest whenever
    // a keyed mode switch changes coordinate systems.
    if (previous.length === rest.length) {
      for (let k = 0; k < rest.length; k++) {
        const delta = history.rest[k] - rest[k],
          v = history.speed[k],
          x = previous[k];
        next[k] = step[0] * x + step[1] * v + half[0] * delta;
        speed[k] = step[2] * x + step[3] * v + half[2] * delta;
      }
    }
    history.speed = speed;
    history.rest = rest;
    offsets.push(next);
  }
  return offsets[frame];
}
// Local X is perpendicular to the parent bone. Local Y extends it.
// Solve with the translated chord, then convert back to joint angles
// before applying independent rotation limits.
function jointSegment(length, x, y) {
  return {
    length: Math.max(1e-6, Math.hypot(length + y, x)),
    tilt: Math.atan2(x, length + y),
  };
}
export function solveBones(children, frame = 1, fps = 24) {
  // Resolve parents before their branches, independently of paint order.
  // A missing parent or a circular link has no root, so it stays unsolved.
  let pending, queue;
  for (const child of children) {
    child._mesh = null;
    child._chain = null;
    child._covered = false;
    const rig = child.placement.ik;
    if (!rig) continue;
    queue ??= [];
    if (!rig.parent) queue.push([child]);
    else {
      pending ??= new Map();
      if (!pending.has(rig.parent)) pending.set(rig.parent, []);
      pending.get(rig.parent).push(child);
    }
  }
  if (!queue) return;
  // Rebuild after each display-list edit. Reverse insertion preserves the
  // first matching child when a script gives several siblings the same name.
  const byName = new Map();
  for (let i = children.length - 1; i >= 0; i--)
    byName.set(children[i].name, children[i]);
  for (const [upper, parent] of queue) {
    const p = upper.placement,
      rig = p.ik;
    const lower = byName.get(rig.lower);
    const target = byName.get(rig.target);
    if (!lower || !target) continue;
    let base = 0;
    if (parent) {
      const { x, y, jx, jy, wx, wy, tx, ty, angle, elbow, wrist } = parent;
      const [cx, cy, axis] = {
        shoulder: [x, y, parent.base],
        elbow: [jx, jy, angle],
        wrist: [wx, wy, angle + elbow],
        tip: [tx, ty, angle + elbow + wrist],
      }[rig.joint] ?? [x, y, parent.base];
      upper.x = cx - (p.pivotX ?? 0);
      upper.y = cy - (p.pivotY ?? 0);
      base = axis;
    } else if (rig.translation) {
      upper.x = limitSlide(rig.translation.x, upper.x);
      upper.y = limitSlide(rig.translation.y, upper.y);
    }
    const x = upper.x + (p.pivotX ?? 0),
      y = upper.y + (p.pivotY ?? 0);
    let dx = target.x + (target.placement.pivotX ?? 0) - x;
    let dy = target.y + (target.placement.pivotY ?? 0) - y;
    let shoulder = upper.shoulder,
      flex = upper.flex,
      wristAngle = upper.wrist;
    if (rig.spring?.enabled && frame > 1) {
      const response = boneResponse(p, target.placement, frame, fps);
      if (upper.fk) {
        shoulder += response[0];
        flex += response[1];
        wristAngle += response[2];
      } else {
        dx += response[0];
        dy += response[1];
      }
    }
    const { c = 0 } = rig;
    let a = rig.a,
      middle = rig.b,
      first = 0,
      second = 0;
    if (rig.translation) {
      const v = pose(p, frame);
      ({ length: a, tilt: first } = jointSegment(a, v.elbowX, v.elbowY));
      if (c)
        ({ length: middle, tilt: second } = jointSegment(
          middle,
          v.wristX,
          v.wristY,
        ));
    }
    const hand = c && byName.get(rig.hand);
    if (c && !hand) continue;
    const direction = rig.reverse ? -1 : 1;
    let wrist = 0,
      offset = 0,
      b = middle;
    if (c) {
      // Collapse the two outer bones into one chord. Pick its length
      // inside both triangle inequalities, then solve the original IK.
      const d = Math.hypot(dx, dy);
      const chord = Math.max(
        Math.abs(middle - c),
        Math.min(
          middle + c,
          d + a,
          Math.max(
            Math.abs(d - a),
            ((middle + c) * (1 + d / (a + middle + c))) / 2,
          ),
        ),
      );
      wrist = constrainRotation(
        upper.fk
          ? (wristAngle * Math.PI) / 180
          : second +
              direction *
                Math.acos(
                  Math.max(
                    -1,
                    Math.min(
                      1,
                      (chord * chord - middle * middle - c * c) /
                        (2 * middle * c),
                    ),
                  ),
                ),
        rig.wristLimits,
      );
      const rx = middle + c * Math.cos(wrist - second),
        ry = c * Math.sin(wrist - second);
      b = Math.max(1e-9, Math.hypot(rx, ry));
      offset = Math.atan2(ry, rx);
    }
    const cosine = (dx * dx + dy * dy - a * a - b * b) / (2 * a * b);
    const elbow = constrainRotation(
      upper.fk
        ? (flex * Math.PI) / 180
        : direction * Math.acos(Math.max(-1, Math.min(1, cosine))) -
            offset +
            first -
            second,
      rig.elbowLimits,
    );
    const angle =
      base +
      constrainRotation(
        upper.fk
          ? (shoulder * Math.PI) / 180
          : Math.atan2(dy, dx) -
              base -
              first -
              Math.atan2(
                b * Math.sin(elbow + second - first + offset),
                a + b * Math.cos(elbow + second - first + offset),
              ),
        rig.shoulderLimits,
      );
    upper.rotation = (angle * 180) / Math.PI + (rig.upperOffset ?? 0);
    lower.rotation = ((angle + elbow) * 180) / Math.PI + (rig.lowerOffset ?? 0);
    lower.x = x + a * Math.cos(angle + first) - (lower.placement.pivotX ?? 0);
    const jx = x + a * Math.cos(angle + first),
      jy = y + a * Math.sin(angle + first);
    lower.y = jy - (lower.placement.pivotY ?? 0);
    const wx = jx + middle * Math.cos(angle + elbow + second),
      wy = jy + middle * Math.sin(angle + elbow + second);
    const tx = wx + c * Math.cos(angle + elbow + wrist),
      ty = wy + c * Math.sin(angle + elbow + wrist);
    if (c) {
      hand.x = wx - (hand.placement.pivotX ?? 0);
      hand.y = wy - (hand.placement.pivotY ?? 0);
      hand.rotation =
        ((angle + elbow + wrist) * 180) / Math.PI + (rig.handOffset ?? 0);
      hand._covered = !!rig.skin;
    }
    if (upper.fk) {
      target.x = tx - (target.placement.pivotX ?? 0);
      target.y = ty - (target.placement.pivotY ?? 0);
    }
    upper._chain = {
      base,
      x,
      y,
      jx,
      jy,
      wx,
      wy,
      tx,
      ty,
      angle,
      elbow,
      wrist,
      lower,
      hand,
      target,
    };
    const linked = pending?.get(p.name);
    if (linked) {
      pending.delete(p.name);
      for (const child of linked) queue.push([child, upper._chain]);
    }
    if (rig.skin) {
      upper._mesh = skinMesh(
        {
          ...upper._chain,
          angle: angle + first,
          elbow: elbow + second - first,
          wrist: wrist - second,
        },
        { ...rig, a, b: middle },
      );
      lower._covered = true;
    }
  }
}
