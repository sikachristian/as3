const extraTransforms = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
export const transforms = ["x", "y", "scaleX", "scaleY", "rotation", "alpha", ...extraTransforms];
const properties = [...transforms, "shoulder", "flex", "wrist"];
const slides = ["elbowX", "elbowY", "wristX", "wristY"];
const jointProperties = [...properties, ...slides];
export function limitSlide(limits, value) {
  if (!limits?.length) return value;
  return Math.max(limits[0], Math.min(limits[1], value));
}
// The time axis of a cubic Bezier is monotone when both control times are in [0,1].
export function easeAt(mode, t) {
  if (Array.isArray(mode)) {
    if (t === 0 || t === 1) return t;
    let i=0;
    while (i+4<mode.length && t>mode[i+4]) i+=6;
    const x0=mode[i-2] ?? 0, y0=mode[i-1] ?? 0;
    const x3=mode[i+4] ?? 1, y3=mode[i+5] ?? 1;
    const cubic=(a,b,c,d,u)=>{
      const v=1-u;
      return v*v*v*a+3*v*v*u*b+3*v*u*u*c+u*u*u*d;
    };
    let lo=0, hi=1;
    for (let j=0;j<30;j++) {
      const u=(lo+hi)/2;
      if(cubic(x0,mode[i],mode[i+2],x3,u)<t) lo=u;
      else hi=u;
    }
    return cubic(y0,mode[i+1],mode[i+3],y3,(lo+hi)/2);
  }
  if (mode === "in") return t * t;
  if (mode === "out") return t * (2 - t);
  if (mode === "smooth") return t * t * (3 - 2 * t);
  return t;
}
// Link the entire keyed span to an arc-length table baked by the editor.
// No guide artwork has to be published with the movie.
function guideSample(table, t) {
  // Equal offsets make hard stops. Use the last color at the boundary.
  let i = 0;
  while (i + 1 < table.length && table[i + 1][0] <= t) i++;
  const [start, ...values] = table[i];
  if (!table[i + 1] || t <= start) return values;
  const [end, ...next] = table[i + 1];
  return values.map((v, j) => v + (next[j] - v) * ((t - start) / (end - start)));
}
function guidePose(v, p, frames, f) {
  if (frames.length < 2 || f < frames[0]) return;
  const first = frames[0],
    end = frames.at(-1);
  const t = easeAt(
    p.rovingPath ? "linear" : p.keys[first].ease,
    Math.min(1, (f - first) / (end - first)),
  );
  const path = p.motionPath;
  const progress = Math.max(0, Math.min(1, p.reversePath ? 1 - t : t));
  const distance = progress * path.at(-1)[2];
  if (p.guideWidths) {
    const [scale] = guideSample(p.guideWidths, progress);
    v.scaleX *= scale;
    v.scaleY *= scale;
  }
  if (p.guideColors) {
    const [r, g, b, opacity] = guideSample(p.guideColors, progress);
    v.colorEffect = { mode: "advanced", values: [0, 0, 0, 100, r, g, b, 0] };
    v.alpha *= opacity;
  }
  let lo = 1,
    hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (path[mid][2] < distance) lo = mid + 1;
    else hi = mid;
  }
  const [x, y, start] = path[lo - 1],
    [a, b, finish] = path[lo];
  const u = (distance - start) / (finish - start);
  v.x = x + (a - x) * u;
  v.y = y + (b - y) * u;
  if (p.orientPath)
    v.rotation =
      (Math.atan2(b - y, a - x) * 180) / Math.PI + (p.reversePath ? 180 : 0);
}
// A hint pairs two contour samples. Interpolate the correspondence between
// successive pairs, wrapping at the contour seam. Ignore incomplete pairs.
function matchedContour(points, hints) {
  const anchors = hints.sort(([a], [b]) => a - b);
  if (!anchors.length) return points;
  const n = points.length;
  return points.map((_, i) => {
    const next = anchors.findIndex(([a]) => a > i);
    const [x, a] = anchors.at(next < 0 ? -1 : next - 1);
    const [y, b] = anchors[next < 0 ? 0 : next];
    const t = ((i - x + n) % n) / ((y - x + n) % n || n);
    const at = (a + t * ((b - a + n) % n || n)) % n;
    const j = Math.floor(at);
    return points[j].map((v, k) => v + (points[(j + 1) % n][k] - v) * (at - j));
  });
}
// Match winding while retaining the first sample as the seam. Explicit
// hints take priority over automatic corner alignment.
function shapeDestination(from, end) {
  const start = from.shape.points;
  const area = (points) =>
    points.reduce((sum, [x, y], i) => {
      const [a, b] = points[(i + 1) % points.length];
      return sum + x * b - y * a;
    }, 0);
  let points = end.points;
  let hints = (from.hints ?? []).filter(([a, b]) => a !== null && b !== null);
  if (area(start) * area(points) < 0) {
    points = [points[0], ...points.slice(1).reverse()];
    hints = hints.map(([a, b]) => [a, (points.length - b) % points.length]);
  }
  if (from.shapeBlend === "angular" && !hints.length) {
    // A direction change over 15 degrees is a corner. Only pair equal
    // corner counts, preserving cyclic order on asymmetric polygons.
    const corners = (points) =>
      points.flatMap(([x, y], i) => {
        const [a, b] = points.at(i - 1),
          [c, d] = points[(i + 1) % points.length];
        const dot = (x - a) * (c - x) + (y - b) * (d - y);
        return dot <
          Math.cos(Math.PI / 12) *
            Math.hypot(x - a, y - b) *
            Math.hypot(c - x, d - y)
          ? [i]
          : [];
      });
    const left = corners(start),
      right = corners(points);
    if (left.length === right.length) hints = left.map((n, i) => [n, right[i]]);
  }
  return matchedContour(points, hints);
}
function tweenShape(from, end, u) {
  const start = from.shape,
    destination = shapeDestination(from, end);
  const mix = (x, y) => x + (y - x) * u;
  const color = (a, b) =>
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const shape = {
    kind: "custom",
    points: start.points.map((pt, i) =>
      pt.map((x, j) => mix(x, destination[i][j])),
    ),
    fill: color(start.fill, end.fill),
  };
  if (start.hole || end.hole) shape.hole = mix(start.hole ?? 0, end.hole ?? 0);
  const a = start.style,
    b = end.style;
  if (a && b)
    shape.style = {
      gradient: (u < 0.5 ? a.gradient : b.gradient) || a.gradient || b.gradient,
      endColor: color(
        a.gradient ? a.endColor : start.fill,
        b.gradient ? b.endColor : end.fill,
      ),
      angle: mix(a.angle, b.angle),
      outline: Math.max(0, mix(a.outline, b.outline)),
      lineColor: color(a.lineColor, b.lineColor),
    };
  return shape;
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
export function pose(p, f) {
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
  if (p.colorEffect) value.colorEffect=p.colorEffect;
  for (const k of extraTransforms) value[k] = p[k] ?? 0;
  const translation = p.ik?.translation;
  if (translation)
    for (const key of slides) value[key] = p[key] ?? 0;
  if (track) value[track[0]] = sampleTrack(track, f);
  if (keys) {
    const frames = Object.keys(keys).map(Number);
    const a = frames.findLast((k) => k <= f);
    const b = frames.find((k) => k > f);
    if (a) {
      const from = keys[a];
      // A property key divides only the named channels. Interpolate the
      // others between their own surrounding keys, including independent bends.
      const sparse = from.channels || (b && keys[b].channels);
      const base = sparse && { ...value };
      Object.assign(value, from);
      if (f !== a) {
        delete value.channels;
        delete value.split;
        delete value.spin;
      }
      if (from.shape) {
        value.shape = { ...from.shape };
        if (from.shape.style) value.shape.style = { ...from.shape.style };
      }
      if (from.tween && b && keys[b].visible) {
        const t = (f - a) / (b - a);
        const u = easeAt(from.ease, t);
        for (const k of translation ? jointProperties : properties) {
          let left = a,
            right = b;
          if (sparse) {
            const applies = (n) =>
              !keys[n].channels || keys[n].channels.includes(k);
            left = frames.findLast((n) => n <= f && applies(n)) || a;
            right = frames.find((n) => n > f && applies(n)) || b;
            value[k] = keys[left][k] ?? base[k];
          }
          const start = keys[left];
          const progress = easeAt(
            start.curves?.[k] || start.ease,
            (f - left) / (right - left),
          );
          // Legacy keys omit joint translations. At those keys the
          // joint returns to its authored rest position.
          const fallback = extraTransforms.includes(k) || (translation && slides.includes(k))
            ? p[k] ?? 0 : value[k];
          const delta = (keys[right][k] ?? fallback) - value[k];
          const distance = k === "rotation" && start.spin
            ? rotationDistance(delta, start.spin)
            : delta;
          value[k] += distance * progress;
          if (k === "x" || k === "y") {
            const bend = k === "x" ? start.bendX : start.bendY;
            value[k] += 4 * progress * (1 - progress) * (bend ?? 0);
          }
        }
        if (f!==a && (value.colorEffect || keys[b].colorEffect)) {
          const neutral=[100,100,100,100,0,0,0,0];
          const left=value.colorEffect?.values ?? neutral;
          const right=(keys[b].colorEffect ?? p.colorEffect)?.values ?? neutral;
          value.colorEffect={mode:"advanced",values:left.map((start,i)=>start+(right[i]-start)*u)};
        }
        if (from.shape && keys[b].shape && f !== a)
          value.shape = tweenShape(from, keys[b].shape, u);
      }
    }
    const span = p.rovingSpans?.find(({ first, last }) => first <= f && f <= last);
    if (span) {
      guidePose(value, {
        motionPath: span.path, rovingPath: true, orientPath: p.orientPath,
      }, [span.first, span.last], f);
    } else if (p.motionPath) guidePose(value, p, frames, f);
    else if (p.orientPath && a) {
      // Sample the same eased property curves as playback. At the endpoint
      // use the incoming tangent so the held final frame keeps its heading.
      const at = Math.min(f, frames.at(-1));
      const source = { ...p, orientPath: false };
      const left = pose(source, b ? at : at - 0.001);
      const right = pose(source, b ? at + 0.001 : at);
      const dx = right.x - left.x, dy = right.y - left.y;
      if (dx || dy) value.rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
  }
  if (translation) {
    for (const key of ["x", "y", ...slides])
      value[key] = limitSlide(translation[key], value[key]);
  }
  for (const k of extraTransforms)
    if (!value[k] && !p[k]) delete value[k];
  return value;
}
// Preserve the local Graphic clock when a scene is moved or duplicated.
// Each saved offset starts a new run, including a partially played video.
export function graphicElapsed(p, frame) {
  const from = p.syncOffsets && Object.keys(p.syncOffsets).findLast(n => n <= frame);
  return from ? p.syncOffsets[from] + frame - from : frame - (p.show?.[0] ?? 1);
}
export function graphicFrame(p, frame, total) {
  // A placement owns the inclusive source range. The first displayed
  // frame can be offset within it, but looping always wraps to the in point.
  const [begin, end] = (p.sync && p.videoTrim) || [1, total];
  const first = Math.max(begin, Math.min(end, p.start ?? begin));
  if (p.sync === "single") {
    const held = p.drawings && Object.keys(p.drawings).findLast(n => n <= frame);
    return held ? Math.max(begin, Math.min(end, p.drawings[held])) : first;
  }
  const source = first + Math.max(0, graphicElapsed(p, frame));
  return p.sync === "once"
    ? Math.min(end, source)
    : begin + ((source - begin) % (end - begin + 1));
}
// A quadratic transition between the two rigid spans keeps the tangent
// continuous. Shared cross sections form a tapered strip in parent space.
function skinMesh(chain, rig) {
  const { x, y, jx, jy, wx, wy, angle, elbow, wrist } = chain;
  const { a, b, c = 0, skin } = rig;
  const end = angle + elbow;
  const bones = [
    [x, y, angle, 0],
    [jx, jy, end, a],
    [wx, wy, end + wrist, a + b],
  ];
  // Integrate the linear falloff on either side of each joint. Keep
  // the two falloffs disjoint, even for very short middle bones.
  const range = Math.min(a, c ? b / 2 : b, Math.max(1, skin.softness));
  const distal = Math.min(c, b / 2, Math.max(1, skin.softness));
  const sections = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      s = t * (a + b + c);
    const u = Math.max(0, Math.min(1, (s - a + range) / (2 * range)));
    const v = c
      ? Math.max(0, Math.min(1, (s - a - b + distal) / (2 * distal)))
      : 0;
    const first = Math.min(s, a - range) + range * (2 * u - u * u);
    const third = Math.max(0, s - a - b - distal) + distal * v * v;
    const second = Math.max(0, s - a - range) + range * u * u - third;
    const px =
      x +
      first * Math.cos(angle) +
      second * Math.cos(end) +
      third * Math.cos(end + wrist);
    const py =
      y +
      first * Math.sin(angle) +
      second * Math.sin(end) +
      third * Math.sin(end + wrist);
    const radius = (skin.width + (skin.tip - skin.width) * t) / 2;
    const normal = angle + elbow * u + wrist * v;
    sections.push(
      [-radius, radius].map((r, side) => {
        const binding = skin.bindings?.[2 * i + side];
        if (!binding)
          return [px - r * Math.sin(normal), py + r * Math.cos(normal)];
        // A manually assigned vertex retains its rest offset in the
        // coordinate system of each selected bone, with equal weights.
        let vx = 0,
          vy = 0;
        for (const id of binding) {
          const [ox, oy, theta, offset] = bones[id];
          vx += ox + (s - offset) * Math.cos(theta) - r * Math.sin(theta);
          vy += oy + (s - offset) * Math.sin(theta) + r * Math.cos(theta);
        }
        return [vx / binding.length, vy / binding.length];
      }),
    );
  }
  return sections;
}
// Map one right triangle of the source strip to three posed vertices.
function textureFace(ctx, image, a, b, c, u, v, du, dv) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineTo(...c);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (b[0] - a[0]) / du,
    (b[1] - a[1]) / du,
    (c[0] - a[0]) / dv,
    (c[1] - a[1]) / dv,
    ...a,
  );
  ctx.drawImage(image, -u, -v);
  ctx.restore();
}
export function paintSkin(ctx, clip) {
  const rows = clip._mesh;
  if (clip._texture && !clip._wire) {
    const source = clip._texture,
      h = source.height,
      step = source.width / (rows.length - 1);
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = rows[i - 1],
        [c, d] = rows[i];
      textureFace(ctx, source, a, c, b, (i - 1) * step, 0, step, h);
      textureFace(ctx, source, d, b, c, i * step, h, -step, -h);
    }
  } else {
    ctx.beginPath();
    for (const row of rows) ctx.lineTo(...row[0]);
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(...rows[i][1]);
    ctx.closePath();
    if (clip._wire) {
      ctx.strokeStyle = clip._wire;
      ctx.stroke();
    } else {
      ctx.fillStyle = clip.placement.ik.skin.color;
      ctx.fill();
    }
  }
}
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
  for (const [upper, parent] of queue) {
    const p = upper.placement,
      rig = p.ik;
    const lower = children.find((c) => c.name === rig.lower);
    const target = children.find((c) => c.name === rig.target);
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
    let shoulder = upper.shoulder, flex = upper.flex, wristAngle = upper.wrist;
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
    let a = rig.a, middle = rig.b, first = 0, second = 0;
    if (rig.translation) {
      const v = pose(p, frame);
      ({ length: a, tilt: first } = jointSegment(a, v.elbowX, v.elbowY));
      if (c) ({ length: middle, tilt: second } = jointSegment(middle, v.wristX, v.wristY));
    }
    const hand = c && children.find((child) => child.name === rig.hand);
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
          : second + direction *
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
        : direction * Math.acos(Math.max(-1, Math.min(1, cosine))) - offset + first - second,
      rig.elbowLimits,
    );
    const angle = base + constrainRotation(
      upper.fk
        ? (shoulder * Math.PI) / 180
        : Math.atan2(dy, dx) - base - first -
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
      hand.rotation = ((angle + elbow + wrist) * 180) / Math.PI + (rig.handOffset ?? 0);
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
        { ...upper._chain, angle: angle + first, elbow: elbow + second - first, wrist: wrist - second },
        { ...rig, a, b: middle },
      );
      lower._covered = true;
    }
  }
}
