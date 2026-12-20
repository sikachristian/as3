import { easeAt, pose, rotationDistance } from "./player.js";
export const customEase = () => [0.25, 0.1, 0.25, 1];
export const curveLimit = (n) => Math.min(1, Math.max(0, n));
export const channels = ["x", "y", "rotation", "scaleX", "scaleY", "alpha"];

export function createMotionCurves(
  session,
  {
    clone,
    note,
    checkpoint,
    refreshPlayhead,
    paint,
    button,
    field,
    options,
    showInspector,
    editInspector,
    interval,
    reverseEase,
    refresh,
    stop,
  },
) {
  let copiedCurve;
  // Normalized cubic control pairs, followed by an interior knot and two
  // more controls for each extra segment. Endpoints (0,0),(1,1) stay implicit.
  function splitEase(mode, start) {
    const all = [0, 0, ...mode, 1, 1];
    const pts = Array.from({ length: 4 }, (_, i) =>
      all.slice(start + 2 * i, start + 2 * i + 2),
    );
    const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);
    const [a, b, c, d] = pts;
    const ab = mid(a, b),
      bc = mid(b, c),
      cd = mid(c, d);
    const left = mid(ab, bc),
      right = mid(bc, cd);
    const result = mode.slice();
    result.splice(
      start,
      4,
      ...ab,
      ...left,
      ...mid(left, right),
      ...right,
      ...cd,
    );
    return result;
  }
  function adjustEase(mode, i, value) {
    const next = mode.slice();
    const at = i - (i % 6);
    if (i % 6 === 4) {
      const start = at ? mode[at - 2] : 0;
      const end = mode[at + 6 + 4] ?? 1;
      const span = end - start;
      const time = Math.min(
        end - span * 0.001,
        Math.max(start + span * 0.001, value),
      );
      // Rescale adjacent handles so dragging a knot cannot invert time.
      for (const j of [at, at + 2])
        next[j] =
          start + ((mode[j] - start) * (time - start)) / (mode[i] - start);
      for (const j of [at + 6, at + 8])
        next[j] = end + ((mode[j] - end) * (end - time)) / (end - mode[i]);
      next[i] = time;
    } else if (i % 2) next[i] = curveLimit(value);
    else
      next[i] = Math.max(mode[at - 2] ?? 0, Math.min(mode[at + 4] ?? 1, value));
    return next;
  }
  function drawCurve(graph, mode) {
    const ctx = graph.getContext("2d");
    ctx.clearRect(0, 0, graph.width, graph.height);
    ctx.strokeStyle = "#414956";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(10 + i * 85, 10);
      ctx.lineTo(10 + i * 85, 170);
      ctx.moveTo(10, 10 + i * 40);
      ctx.lineTo(350, 10 + i * 40);
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i <= 170; i++)
      ctx.lineTo(10 + 2 * i, 170 - 160 * easeAt(mode, i / 170));
    ctx.strokeStyle = "#81e3ce";
    ctx.lineWidth = 3;
    ctx.stroke();
    if (!Array.isArray(mode)) return;
    ctx.lineWidth = 2;
    ctx.fillStyle = ctx.strokeStyle = "#ffc567";
    for (let i = 0; i < mode.length; i += 2) {
      const x = 10 + 340 * mode[i],
        y = 170 - 160 * mode[i + 1];
      ctx.beginPath();
      if (i % 6 === 4) {
        ctx.fillRect(x - 6, y - 6, 12, 12);
        continue;
      }
      const j = i % 6 === 0 ? i - 2 : i + 2;
      ctx.moveTo(
        10 + 340 * (mode[j] ?? +(j > 0)),
        170 - 160 * (mode[j + 1] ?? +(j > 0)),
      );
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  // A drag previews a single outgoing Bézier. Commit exactly once on release,
  // leaving its endpoints and the duration of the tween unchanged.
  function curveHandles(graph, mode, write) {
    graph.style.touchAction = "none";
    graph.style.cursor = "crosshair";
    graph.title = "Drag a gold handle to adjust timing, or enter values below.";
    graph.onpointerdown = (event) => {
      const rect = graph.getBoundingClientRect();
      const x = (e) => ((e.clientX - rect.left) * graph.width) / rect.width;
      const y = (e) => ((e.clientY - rect.top) * graph.height) / rect.height;
      const distance = (i) =>
        Math.hypot(
          x(event) - 10 - 340 * mode[i],
          y(event) - 170 + 160 * mode[i + 1],
        );
      let i = 0;
      for (let j = 2; j < mode.length; j += 2)
        if (distance(j) < distance(i)) i = j;
      if (distance(i) > 18) return;
      graph.setPointerCapture(event.pointerId);
      let next = mode;
      graph.onpointermove = (e) => {
        next = adjustEase(mode, i, mode[i] + (x(e) - x(event)) / 340);
        next = adjustEase(next, i + 1, mode[i + 1] - (y(e) - y(event)) / 160);
        drawCurve(graph, next);
      };
      graph.onpointercancel = graph.onpointerup = (e) => {
        graph.onpointermove = graph.onpointercancel = graph.onpointerup = null;
        if (e.type === "pointercancel") return drawCurve(graph, mode);
        if (next[i] !== mode[i] || next[i + 1] !== mode[i + 1])
          editInspector(write, next);
      };
    };
  }
  // Isolate the continuous visible tween containing the playhead. A blank or
  // held frame separates neighboring motions, even on the same layer.
  let copiedProperty;
  function graphSpan(p) {
    if (p.locked || p.hidden || !p.keys) return;
    const times = Object.keys(p.keys).map(Number);
    const connects = (i) => {
      const a = p.keys[times[i]],
        b = p.keys[times[i + 1]];
      return a?.visible && a.tween && b?.visible && !a.shape && !b.shape;
    };
    let start = times.findLastIndex((n) => n <= session.frame),
      end = start;
    if (times[start] !== session.frame && !connects(start)) return;
    while (connects(start - 1)) start--;
    while (connects(end)) end++;
    if (start < end) return times.slice(start, end + 1);
  }
  function propertyGraph(box, p, times) {
    const channel = session.property,
      first = times[0],
      last = times.at(-1);
    if (
      channel === "all" ||
      (p.motionPath && ["x", "y"].includes(channel)) ||
      (p.orientPath && channel === "rotation")
    )
      return;
    const relevant = (t) =>
      !p.keys[t].channels || p.keys[t].channels.includes(channel);
    const marks = times.filter(relevant);
    if (marks[0] !== first || marks.at(-1) !== last) return;
    const factor = ["scaleX", "scaleY", "alpha"].includes(channel) ? 100 : 1;
    // Display a continuous angle through full revolutions. Edits still
    // write the authored angle, so reapplying a turn never doubles it.
    const raw = (t) => pose(p, t)[channel] * factor;
    const offsets = new Map([[first, 0]]);
    if (channel === "rotation") {
      let offset = 0;
      for (let i = 1; i < marks.length; i++) {
        const from = marks[i - 1],
          to = marks[i],
          spin = p.keys[from].spin;
        if (spin && spin.direction !== "none") {
          const delta = raw(to) - raw(from);
          offset += rotationDistance(delta, spin) - delta;
        }
        offsets.set(to, offset);
      }
    }
    const read = (t) =>
      raw(t) +
      (offsets.size === 1 ? 0 : offsets.get(marks.findLast((n) => n <= t)));
    const limit = (value) =>
      channel === "alpha" ? Math.max(0, Math.min(100, value)) : value;
    const bend = { x: "bendX", y: "bendY" }[channel];
    const record = (t) => {
      const key = p.keys[t];
      return {
        at: t,
        value: raw(t),
        spin: channel === "rotation" ? key.spin : undefined,
        curve: key.curves?.[channel] || key.ease || "linear",
        bend: key[bend] ?? 0,
      };
    };
    const entries = marks.map(record);
    const low = Math.min(...entries.map((k) => k.value)),
      high = Math.max(...entries.map((k) => k.value));
    const values = interval(first, last).map(read);
    const min = Math.min(...values),
      max = Math.max(...values);
    const span = Math.max(max - min, 1);
    const x = (t) => 18 + (324 * (t - first)) / (last - first);
    const y = (v) => 92 - (66 * (2 * v - min - max)) / span;
    const graph = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    graph.className.baseVal = "wide curve";
    graph.setAttribute("viewBox", "0 0 360 186");
    graph.setAttribute("aria-label", "Motion property graph");
    graph.style.touchAction = "none";
    graph.style.cursor = "crosshair";
    const status = document.createElement("small");
    status.className = "wide";
    status.setAttribute("aria-label", "Motion graph value");
    box.append(graph, status);
    function draw(at, keys) {
      graph.replaceChildren();
      const node = (tag, attrs) => {
        const el = document.createElementNS(graph.namespaceURI, tag);
        for (const [name, v] of Object.entries(attrs)) el.setAttribute(name, v);
        graph.append(el);
        return el;
      };
      for (let i = 0; i <= 4; i++) {
        node("line", {
          x1: 18,
          x2: 342,
          y1: 26 + i * 33,
          y2: 26 + i * 33,
          stroke: "#414956",
        });
        node("line", {
          x1: 18 + i * 81,
          x2: 18 + i * 81,
          y1: 26,
          y2: 158,
          stroke: "#414956",
        });
      }
      const samples = Math.max(100, last - first);
      const points = Array.from({ length: samples + 1 }, (_, i) => {
        const t = first + ((last - first) * i) / samples;
        return x(t) + "," + y(read(t));
      });
      node("polyline", {
        points: points.join(" "),
        stroke: "#81e3ce",
        fill: "none",
        "stroke-width": 3,
      });
      node("line", {
        x1: x(at),
        x2: x(at),
        y1: 15,
        y2: 165,
        stroke: "#ffc567",
        "stroke-width": 2,
      });
      for (const t of keys) {
        const handle = node("circle", {
          cx: x(t),
          cy: y(read(t)),
          r: 8,
          fill: t === at ? "#ffc567" : "#81e3ce",
          stroke: "#191d25",
          "aria-label": "Motion graph key " + t,
        });
        handle.style.cursor = "grab";
        handle.dataset.frame = t;
      }
      const label = (x, y, text) =>
        (node("text", { x, y, fill: "#dce4ef", "font-size": 14 }).textContent =
          text);
      label(12, 14, +max.toFixed(2));
      label(12, 182, +min.toFixed(2));
      label(130, 182, "Frames " + first + "–" + last);
      status.textContent =
        "Frame " +
        at +
        " · " +
        channel +
        " = " +
        Number(read(at).toFixed(3)) +
        (factor === 100 ? "%" : "");
    }
    draw(session.frame, marks);
    // A full transform key can lose a single channel without disturbing
    // independent keys, timing, shape, or visibility on the same frame.
    function remove(t) {
      const key = p.keys[t];
      key.channels = (key.channels ?? channels).filter((k) => k !== channel);
      if (!key.channels.length) delete p.keys[t];
    }
    function put(t, value) {
      const key = (p.keys[t] ??= { ...pose(p, t), channels: [], tween: true });
      if (key.channels && !key.channels.includes(channel))
        key.channels.push(channel);
      key[channel] = limit(value) / factor;
      return key;
    }
    function write(t, source, ratio) {
      const key = put(t, source.value);
      if (t === last) return;
      if (channel === "rotation") key.spin = source.spin;
      key.curves = { ...key.curves, [channel]: clone(source.curve) };
      if (bend) key[bend] = source.bend * ratio;
    }
    graph.onpointerdown = (start) => {
      stop();
      const rect = graph.getBoundingClientRect();
      const from = Number(start.target.dataset.frame);
      if (!from) {
        session.frame = Math.max(
          first,
          Math.min(
            last,
            Math.round(
              first +
                ((((start.clientX - rect.left) * 360) / rect.width - 18) *
                  (last - first)) /
                  324,
            ),
          ),
        );
        return refreshPlayhead();
      }
      const i = marks.indexOf(from),
        source = entries[i],
        before = p.keys;
      const left = i ? marks[i - 1] + 1 : first,
        right = marks[i + 1] ? marks[i + 1] - 1 : last;
      let to = from;
      graph.setPointerCapture(start.pointerId);
      graph.onpointermove = (e) => {
        const dx = ((e.clientX - start.clientX) * 360) / rect.width;
        const dy = ((e.clientY - start.clientY) * 186) / rect.height;
        const next = from + Math.round((dx * (last - first)) / 324);
        if (from !== first && from !== last)
          to = Math.max(left, Math.min(right, next));
        p.keys = clone(before);
        if (from !== to) remove(from);
        write(to, { ...source, value: source.value - (dy * span) / 132 }, 1);
        draw(
          to,
          marks.map((n) => (n === from ? to : n)),
        );
        paint();
      };
      graph.onpointerup = graph.onpointercancel = (e) => {
        graph.onpointermove = graph.onpointercancel = graph.onpointerup = null;
        const result = p.keys;
        p.keys = before;
        if (e.type === "pointerup") {
          if (result !== before) {
            checkpoint("Move motion key");
            p.keys = result;
          }
          session.frame = to;
        }
        refresh();
      };
    };
    const exists = marks.includes(session.frame);
    button(box, "Add motion key", () =>
      editInspector(() => {
        const key = put(session.frame, raw(session.frame));
        if (channel === "rotation") splitSpin(p, key);
      }),
    ).disabled = exists;
    button(box, "Delete motion key", () =>
      editInspector(() => remove(session.frame)),
    ).disabled = !exists || session.frame === first || session.frame === last;
    button(box, "Copy property curve", () => {
      copiedProperty = clone({ entries, low, high });
      showInspector();
      note("Copied the property curve.");
    });
    function paste(fit) {
      const { entries, low: a, high: b } = copiedProperty;
      const begin = entries[0].at,
        duration = entries.at(-1).at - begin;
      const target = entries.map(
        (k) => first + Math.round(((last - first) * (k.at - begin)) / duration),
      );
      if (new Set(target).size !== entries.length)
        return note("Choose a longer tween so the pasted keys stay distinct.");
      const ratio = fit ? (high - low) / (b - a) : 1;
      checkpoint("Paste property curve");
      for (const t of marks.slice(1, -1)) remove(t);
      for (const [i, k] of entries.entries()) {
        write(
          target[i],
          { ...k, value: fit ? low + (k.value - a) * ratio : k.value },
          ratio,
        );
      }
      refresh();
    }
    button(box, "Paste property curve", () => paste(false)).disabled =
      !copiedProperty;
    button(box, "Paste curve to fit range", () => paste(true)).disabled =
      !copiedProperty || copiedProperty.high === copiedProperty.low;
  }
  // A newly keyed angle lies partway through the original unwrapped arc.
  // Distribute its turns instead of replaying them at the new boundary.
  function splitSpin(p, key) {
    const times = Object.keys(p.keys)
      .map(Number)
      .filter(
        (t) => !p.keys[t].channels || p.keys[t].channels.includes("rotation"),
      );
    const left = times.findLast((t) => t < session.frame);
    const right = times.find((t) => t > session.frame);
    const start = p.keys[left];
    if (!start?.spin || !right || key.spin) return;
    const spin = start.spin;
    if (spin.direction === "none" || spin.direction === "nearest") {
      key.spin = { ...spin };
      return;
    }
    const origin = pose(p, left).rotation;
    const delta = rotationDistance(pose(p, right).rotation - origin, spin);
    const travel = key.rotation - origin;
    const part = (degrees) => ({
      direction: degrees < 0 ? "ccw" : "cw",
      turns: Math.floor(Math.abs(degrees) / 360),
    });
    start.spin = part(travel);
    key.spin = part(delta - travel);
  }
  function spinControls(box, p, key, span) {
    if (key.shape || p.orientPath || p.locked || p.hidden) return;
    if (key.channels && !key.channels.includes("rotation")) return;
    if (!span || span.at(-1) === session.frame) {
      const message = document.createElement("small");
      message.className = "wide";
      message.textContent = "Tween rotation needs a visible end key.";
      box.append(message);
      return;
    }
    options(
      "Tween rotation",
      key.spin?.direction ?? "auto",
      {
        auto: "Auto · authored angles",
        nearest: "Nearest",
        cw: "Clockwise",
        ccw: "Counterclockwise",
        none: "None",
      },
      (direction) => {
        if (direction === "auto") delete key.spin;
        else key.spin = { direction, turns: key.spin?.turns ?? 0 };
      },
    );
    if (["cw", "ccw"].includes(key.spin?.direction)) {
      const count = field(
        "Extra turns",
        key.spin.turns,
        (n) => {
          const turns = Math.max(
            0,
            Math.min(Number.MAX_SAFE_INTEGER, Math.round(n)),
          );
          key.spin = { ...key.spin, turns };
        },
        "number",
      );
      count.min = 0;
      count.step = 1;
    }
  }
  function motionChannel() {
    options(
      "Motion channel",
      session.property,
      {
        all: "Tween default",
        x: "X",
        y: "Y",
        rotation: "Rotation",
        alpha: "Opacity",
        scaleX: "Scale X",
        scaleY: "Scale Y",
      },
      (v) => (session.property = v),
    );
  }
  function curveEditor(box, key) {
    const all = session.property === "all";
    const override = all ? "" : (key.curves?.[session.property] ?? "");
    const mode = override || key.ease || "linear";
    const write = (value) => {
      if (all) key.ease = value;
      else key.curves = { ...key.curves, [session.property]: value };
    };
    if (!all)
      options(
        "Channel curve",
        Array.isArray(override) ? "custom" : override,
        {
          "": "Use tween easing",
          linear: "Linear",
          in: "Ease in",
          out: "Ease out",
          smooth: "Ease in and out",
          custom: "Custom Bézier",
        },
        (v) => write(v === "custom" ? customEase() : v),
      );
    const graph = document.createElement("canvas");
    graph.className = "wide curve";
    graph.width = 360;
    graph.height = 180;
    graph.setAttribute("aria-label", session.property + " curve over time");
    drawCurve(graph, mode);
    box.append(graph);
    button(box, "Copy curve", () => {
      copiedCurve = clone(mode);
      paste.disabled = false;
      note("Copied the easing curve.");
    });
    const paste = button(box, "Paste curve", () =>
      editInspector(write, clone(copiedCurve)),
    );
    paste.disabled = !copiedCurve;
    button(box, "Reverse curve", () => editInspector(write, reverseEase(mode)));
    const apply = button(box, "Apply curve to all", () => {
      checkpoint("Apply curve to all");
      key.ease = clone(mode);
      delete key.curves;
      session.property = "all";
      refresh();
    });
    apply.title = "Replace all channel overrides with this easing curve";
    if (Array.isArray(mode)) {
      curveHandles(graph, mode, write);
      for (let i = 0; i < mode.length; i++) {
        const segment = Math.floor(i / 6) + 1;
        if (i % 6 === 0) {
          const split = button(box, "Split curve " + segment, () =>
            editInspector(write, splitEase(mode, i)),
          );
          split.disabled = mode.length >= 94;
        }
        if (i % 6 === 4)
          button(box, "Remove curve point " + segment, () => {
            const joined = mode.slice();
            joined.splice(i - 2, 6);
            editInspector(write, joined);
          });
        const label =
          i % 6 >= 4
            ? "Curve point " + segment + (i % 2 ? " value" : " time")
            : (i % 2 ? "Value " : "Time ") +
              (2 * (segment - 1) + 1 + Math.floor((i % 6) / 2));
        const input = field(
          label,
          mode[i],
          (n) => write(adjustEase(mode, i, n)),
          "number",
        );
        input.min = 0;
        input.max = 1;
        input.step = "any";
      }
    }
  }
  return {
    graphSpan,
    propertyGraph,
    splitSpin,
    spinControls,
    motionChannel,
    curveEditor,
  };
}
