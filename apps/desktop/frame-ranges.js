import { graphicFrame, pose } from "./player.js";

export function createFrameRanges(
  session,
  { clone, symbol, interval, markerRange, writeMarkers, cueAt, writeCue },
) {
  // Keep complete tween intervals editable. Sample split intervals at each
  // authoring frame so an edit cannot distort the unselected half.
  function reverseEase(ease) {
    if (Array.isArray(ease)) {
      const reversed = [];
      for (let i = ease.length - 2; i >= 0; i -= 2)
        reversed.push(1 - ease[i], 1 - ease[i + 1]);
      return reversed;
    }
    if (ease === "in") return "out";
    if (ease === "out") return "in";
    return ease;
  }
  // Ease belongs to the outgoing segment. Its mirror starts at the former end.
  function reverseFrames(p, start, end) {
    const times = Object.keys(p.keys)
      .map(Number)
      .filter((f) => f >= start && f <= end);
    if (
      p.motionPath ||
      p.track ||
      p.show ||
      times[0] !== start ||
      times.some(
        (f, i) =>
          !p.keys[f].visible ||
          p.keys[f].spin?.direction === "none" ||
          (i > 0 && !p.keys[times[i - 1]].tween),
      )
    )
      return captureFrames(p, start, end, true);
    const result = {};
    let rotationStart;
    times.forEach((f, i) => {
      const key = pose(p, f);
      for (const name of ["ease", "curves", "bendX", "bendY", "spin"])
        delete key[name];
      delete key.hints;
      delete key.shapeBlend;
      key.tween = i > 0;
      if (i) {
        const from = p.keys[times[i - 1]];
        if (from.shapeBlend) key.shapeBlend = from.shapeBlend;
        if (from.hints) key.hints = from.hints.map(([a, b]) => [b, a]);
        key.ease = reverseEase(from.ease);
        key.bendX = from.bendX;
        key.bendY = from.bendY;
        if (from.curves)
          key.curves = Object.fromEntries(
            Object.entries(from.curves).map(([name, ease]) => [
              name,
              reverseEase(ease),
            ]),
          );
      }
      // Position-only keys don't interrupt the rotation interval.
      if (!key.channels || key.channels.includes("rotation")) {
        if (rotationStart?.spin) {
          const { direction, turns } = rotationStart.spin;
          key.spin = {
            direction: { cw: "ccw", ccw: "cw" }[direction] ?? direction,
            turns,
          };
          if (rotationStart !== p.keys[times[i - 1]]) {
            const curve =
              rotationStart.curves?.rotation || rotationStart.ease || "linear";
            (key.curves ??= {}).rotation = reverseEase(curve);
          }
        }
        rotationStart = p.keys[f];
      }
      result[end - f] = key;
    });
    return result;
  }
  function captureFrames(p, start, end, reverse = false) {
    const keys = {};
    const times = Object.keys(p.keys ?? {}).map(Number);
    let previous;
    for (let n = start; n <= end; n++) {
      const v = pose(p, n);
      const next = times.find((k) => k > n);
      const complete =
        !reverse && !p.track && v.tween && p.keys[n] && next <= end;
      const at = reverse ? end - n : n - start;
      if (!complete) v.tween = false;
      const signature = JSON.stringify(v);
      if (reverse || signature !== previous || p.keys?.[n]) keys[at] = clone(v);
      previous = signature;
      if (complete) n = next - 1;
    }
    return keys;
  }
  function replaceFrames(p, start, end, keys) {
    const before = captureFrames(p, 1, start - 1),
      after = captureFrames(p, end + 1, session.root.frames);
    const result = {};
    function add(base, values) {
      for (const [index, value] of Object.entries(values))
        result[base + Number(index)] = value;
    }
    add(1, before);
    add(start, keys);
    add(end + 1, after);
    delete p.track;
    delete p.show;
    p.keys = result;
  }
  // Cues are stored on the timeline, not in the placement. Snapshot them
  // before clearing overlapping rectangles, preserving each stream segment.
  function frameSounds(p, frames) {
    if (!session.root.cues) return [];
    const result = [];
    for (const n of frames) {
      const cue = cueAt(n, p.name);
      if (cue) result.push([n, clone(cue)]);
    }
    return result;
  }
  function captureTrack(layer, a, b) {
    return {
      layer: clone(layer),
      keys: captureFrames(layer, a, b),
      sounds: frameSounds(layer, interval(a, b)),
    };
  }
  function clearSounds(sounds) {
    for (const [n, cue] of sounds) writeCue(n, cue.layer);
  }
  function placeSounds(sounds, layer, offset) {
    for (const [n, cue] of sounds)
      writeCue(n + offset, layer.name, { ...clone(cue), layer: layer.name });
  }
  function blockedSounds(sounds, offset) {
    return sounds.some(
      ([n, cue]) =>
        !session.scene.sounds?.[cue.id] ||
        (session.root.stateButton &&
          (cue.mode === "stream" || n + offset === 4)),
    );
  }
  const soundConflict =
    "Choose an empty sound frame. Buttons cannot play streams or use the Hit frame.";
  function pasteLayer(p, { layer, keys, sounds }, end, start) {
    const marks = markerRange(layer, start, start + end - session.frame);
    if (p) {
      writeMarkers(p, session.frame, end);
      clearSounds(frameSounds(p, interval(session.frame, end)));
    }
    if (p && p.symbol === layer.symbol)
      replaceFrames(p, session.frame, end, clone(keys));
    else {
      if (p) replaceFrames(p, session.frame, end, { 0: { visible: false } });
      const copy = clone(layer);
      delete copy.mask;
      delete copy.ik;
      delete copy.show;
      delete copy.track;
      copy.name = "item" + crypto.randomUUID().slice(0, 8);
      delete copy.frameMarkers;
      delete copy.drawings;
      copy.keys = { 1: { visible: false } };
      replaceFrames(copy, session.frame, end, clone(keys));
      session.items.splice(++session.selected, 0, copy);
      p = copy;
    }
    if (layer.drawings && layer.sync === "single") {
      p.sync = "single";
      drawingRange(p, session.frame, end, (n) =>
        graphicFrame(layer, start + n, symbol(layer).frames),
      );
    }
    writeMarkers(p, session.frame, end, marks);
    placeSounds(sounds, p, session.frame - start);
  }
  function drawingRange(p, a, b, source) {
    const defs = symbol(p),
      table = { ...p.drawings };
    if (b < session.root.frames)
      table[b + 1] = graphicFrame(p, b + 1, defs.frames);
    let previous;
    for (let n = a; n <= b; n++) {
      const value = source(n - a);
      if (value !== previous) table[n] = value;
      else delete table[n];
      previous = value;
    }
    p.drawings = table;
  }
  return {
    reverseEase,
    reverseFrames,
    captureFrames,
    replaceFrames,
    frameSounds,
    captureTrack,
    clearSounds,
    placeSounds,
    blockedSounds,
    soundConflict,
    pasteLayer,
    drawingRange,
  };
}
