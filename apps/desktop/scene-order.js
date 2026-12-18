import { graphicFrame, graphicElapsed, pose } from "./player.js";

export function createSceneOrder(
  session,
  {
    $,
    clone,
    note,
    symbol,
    checkpoint,
    button,
    captureFrames,
    refresh,
    setPlaybackRange,
    stop,
  },
) {
  // Scenes occupy consecutive spans of the document timeline. Symbols are
  // shared Library definitions. Move their exposures, never the definitions.
  function sceneOrderControls(box, list, current) {
    const i = list.indexOf(current);
    for (const [name, step, disabled] of [
      ["Duplicate scene", 0, false],
      ["Move scene earlier", -1, i === 0],
      ["Move scene later", 1, i === list.length - 1],
    ]) {
      const action = button(box, name, () => orderScenes(list, i, step, name));
      action.disabled = disabled;
      action.className = "wide";
    }
  }
  function orderScenes(list, index, step, command) {
    const active = list[index];
    const order = [...list];
    if (step) {
      order.splice(index, 1);
      order.splice(index + step, 0, active);
    } else {
      if (session.root.frames + active.numFrames > 2000)
        return note("Duplicating this scene would exceed 2,000 frames.");
      const base = active.name + " copy";
      let name = base,
        n = 2;
      while (list.some((s) => s.name === name)) name = base + " " + n++;
      order.splice(index + 1, 0, { ...active, name, duplicate: true });
    }
    const names = new Set(Object.keys(session.root.labels));
    for (const p of session.items)
      for (const marker of Object.values(p.frameMarkers ?? {}))
        if (marker.type === "anchor") names.add(marker.text);
    function copyName(name) {
      let id = 1;
      while (names.has(name + "_copy" + id)) id++;
      const copy = name + "_copy" + id;
      names.add(copy);
      return copy;
    }
    const starts = {},
      originals = [],
      copies = [];
    let length = 0;
    const parts = order.map((s) => {
      const first = length + 1;
      starts[first] = s.name;
      for (let n = 0; n < s.numFrames; n++)
        (s.duplicate ? copies : originals)[s.start + n] = ++length;
      return { ...s, first };
    });
    function events(source, markers = false) {
      const result = {};
      for (const at of Object.keys(originals)) {
        if (!Object.hasOwn(source, at)) continue;
        const value = source[at];
        result[originals[at]] = value;
        if (copies[at]) {
          const copy = clone(value);
          if (markers && copy.type === "anchor")
            copy.text = copyName(copy.text);
          result[copies[at]] = copy;
        }
      }
      return result;
    }
    const labels = [];
    for (const [name, at] of Object.entries(session.root.labels)) {
      labels.push([name, originals[at]]);
      if (copies[at]) labels.push([copyName(name), copies[at]]);
    }
    // Keep complete tweens editable. Spans cut by a scene boundary use the
    // same sampling as the frame clipboard. Guide and sparse channels can
    // depend on keys outside the selected scene, so sample those in full.
    function exposures(p) {
      const keys = {};
      const sample =
        p.motionPath ||
        p.orientPath ||
        p.rovingSpans ||
        Object.values(p.keys ?? {}).some((key) => key.channels);
      for (const { start, first, numFrames } of parts) {
        if (sample) {
          for (let n = 0; n < numFrames; n++) {
            const key = clone(pose(p, start + n));
            delete key.channels;
            delete key.rove;
            delete key.split;
            key.tween = false;
            keys[first + n] = key;
          }
        } else {
          const span = captureFrames(p, start, start + numFrames - 1);
          for (const [i, value] of Object.entries(span))
            keys[first + Number(i)] = value;
        }
      }
      p.keys = keys;
      for (const key of [
        "track",
        "show",
        "motionGuide",
        "motionPath",
        "rovingSpans",
        "orientPath",
        "reversePath",
        "rovingPath",
      ])
        delete p[key];
    }
    stop();
    checkpoint(command);
    for (const p of session.items) {
      if (p.drawings) {
        const drawings = events(p.drawings);
        for (const { start, first } of parts)
          drawings[first] = graphicFrame(
            { ...p, sync: "single" },
            start,
            symbol(p).frames,
          );
        p.drawings = drawings;
      }
      if (p.frameMarkers) p.frameMarkers = events(p.frameMarkers, true);
      if (p.sync && p.sync !== "single") {
        const offsets = events(p.syncOffsets ?? {});
        for (const { start, first } of parts)
          offsets[first] = graphicElapsed(p, start);
        p.syncOffsets = offsets;
      }
      if (p.keys || p.track || p.show) exposures(p);
    }
    session.actions = session.doc.actions = events(session.actions);
    if (session.root.scripts)
      session.root.scripts = events(session.root.scripts);
    if (session.root.cues) session.root.cues = events(session.root.cues);
    session.root.labels = Object.fromEntries(labels);
    session.root.sceneStarts = starts;
    session.root.frames = length;
    session.frame = copies[session.frame] ?? originals[session.frame];
    setPlaybackRange(null);
    refresh();
    $("centerFrame").click();
    note(
      command +
        " · " +
        parts.findLast((s) => s.first <= session.frame).name +
        ". Script text is unchanged.",
    );
  }
  return { sceneOrderControls };
}
