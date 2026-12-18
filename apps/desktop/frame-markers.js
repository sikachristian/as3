import { frameLabels } from "./player.js";
import { $, clone, note } from "./project-chooser.js";

export function createFrameMarkers(
  session,
  { symbol, current, checkpoint, refresh },
) {
  // Labels belong to the timeline. Comments and named anchors stay with their
  // layer, even on a held frame with no transform key.
  function readMarker(type) {
    const p = current(),
      mark = p?.frameMarkers?.[session.frame];
    const select = $("frameMark"),
      input = $("label");
    select.value = type ?? mark?.type ?? "label";
    for (const option of [...select.options].slice(1))
      option.disabled = !p || p.locked;
    input.disabled = select.value !== "label" && !!p.locked;
    input.setAttribute("aria-label", select.selectedOptions[0].text);
    input.value =
      select.value === "label"
        ? (Object.keys(session.root.labels).find(
            (n) => session.root.labels[n] === session.frame,
          ) ?? "")
        : mark?.type === select.value
          ? mark.text
          : "";
  }
  $("frameMark").onchange = (e) => {
    readMarker(e.target.value);
    $("label").focus();
  };
  $("label").onchange = (e) => {
    const p = current(),
      type = $("frameMark").value,
      text = e.target.value.trim();
    if (
      type !== "comment" &&
      text &&
      ((type === "anchor" && Object.hasOwn(session.root.labels, text)) ||
        session.items.some((layer) =>
          Object.entries(layer.frameMarkers ?? {}).some(
            ([n, mark]) =>
              mark.type === "anchor" &&
              mark.text === text &&
              !(type === "anchor" && layer === p && +n === session.frame),
          ),
        ))
    ) {
      readMarker(type);
      return note("Choose a name not used by another label or anchor.");
    }
    checkpoint("Set frame " + type);
    if (type === "label") {
      for (const name in session.root.labels)
        if (session.root.labels[name] === session.frame)
          delete session.root.labels[name];
      if (text)
        session.root.labels = { ...session.root.labels, [text]: session.frame };
    } else
      writeMarkers(
        p,
        session.frame,
        session.frame,
        text ? [[0, { type, text }]] : [],
      );
    refresh();
  };
  function markCell(cell, marker) {
    const badge = document.createElement("span");
    badge.className = "frameMark";
    badge.dataset.type = marker.type;
    badge.title = marker.text;
    cell.setAttribute(
      "aria-label",
      cell.title + " · " + marker.type + " · " + marker.text,
    );
    cell.append(badge);
  }
  function markerRange(layer, start, end) {
    return Object.entries(layer.frameMarkers ?? {})
      .filter(([n]) => n >= start && n <= end)
      .map(([n, m]) => [n - start, clone(m)]);
  }
  function writeMarkers(layer, start, end, marks = []) {
    if (!marks.length && !layer.frameMarkers) return;
    const table = (layer.frameMarkers ??= {});
    for (const n in table) if (n >= start && n <= end) delete table[n];
    const used = new Set(Object.keys(frameLabels(session.root)));
    for (const [offset, m] of marks) {
      if (m.type === "anchor") {
        const base = m.text;
        let version = 1;
        while (used.has(m.text)) m.text = base + "_copy" + version++;
        used.add(m.text);
      }
      table[start + offset] = m;
    }
    if (!Object.keys(table).length) delete layer.frameMarkers;
  }
  function retimeMarkers(layer, times, offset, copy) {
    const marks = times.flatMap((n) =>
      markerRange(layer, n, n).map(([, mark]) => [n, mark]),
    );
    if (!copy) for (const [n] of marks) writeMarkers(layer, n, n);
    for (const [n, mark] of marks)
      writeMarkers(layer, n + offset, n + offset, [[0, mark]]);
  }
  function duplicateMarkers(layer) {
    if (layer.frameMarkers)
      writeMarkers(layer, 1, Infinity, markerRange(layer, 1, Infinity));
  }

  function shiftAfter(data) {
    for (const f of Object.keys(data).reverse())
      if (+f > session.frame) {
        data[+f + 1] = data[f];
        delete data[f];
      }
  }
  function removeFrame() {
    if (session.root.stateButton) return;
    if (session.root.frames === 1) return;
    checkpoint("Remove frame");
    function remove(data) {
      delete data[session.frame];
      for (const n of Object.keys(data))
        if (+n > session.frame) {
          data[n - 1] = data[n];
          delete data[n];
        }
    }
    const before = (f) => (f > session.frame ? f - 1 : f);
    for (const p of session.items) {
      if (p.drawings) remove(p.drawings);
      if (p.syncOffsets) remove(p.syncOffsets);
      if (p.keys) remove(p.keys);
      if (p.frameMarkers) remove(p.frameMarkers);
      if (p.show) {
        const [a, b] = p.show;
        if (a === session.frame && b === session.frame) {
          delete p.show;
          p.keys = { 1: { visible: false } };
        } else p.show = [before(a), b === session.frame ? b - 1 : before(b)];
      }
      if (p.track) {
        const [key, a, b, from, to] = p.track;
        p.track[1] = before(a);
        p.track[2] = b === session.frame ? b - 1 : before(b);
        if (p.track[1] === p.track[2]) {
          p[key] = a === session.frame ? to : from;
          delete p.track;
        }
      }
    }
    if (session.root.sceneStarts) {
      const moves = {};
      for (const [f, name] of Object.entries(session.root.sceneStarts))
        moves[Math.min(session.root.frames - 1, before(+f))] = name;
      session.root.sceneStarts = moves;
    }
    remove(session.actions);
    if (session.root.cues) remove(session.root.cues);
    for (const name in session.root.labels) {
      if (session.root.labels[name] === session.frame)
        delete session.root.labels[name];
      else session.root.labels[name] = before(session.root.labels[name]);
    }
    session.root.frames--;
    for (const d of Object.values(session.scene.symbols))
      for (const p of d.children ?? []) {
        if (symbol(p) === session.root && p.start) p.start = before(p.start);
      }
    session.frame = Math.min(session.frame, session.root.frames);
    refresh();
  }
  $("cutFrame").onclick = removeFrame;
  function clearKey() {
    const p = current();
    if (!p?.keys?.[session.frame] || p.locked) return;
    checkpoint("Clear keyframe");
    delete p.keys[session.frame];
    if (!Object.keys(p.keys).length) delete p.keys;
    refresh();
  }
  return {
    readMarker,
    markCell,
    markerRange,
    writeMarkers,
    retimeMarkers,
    duplicateMarkers,
    shiftAfter,
    removeFrame,
    clearKey,
  };
}
