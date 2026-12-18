import { streamVoices, decodeCue, playCue } from "./movie-audio.js";

export function createPlayhead(
  session,
  { $, note, checkpoint, paint, framePitch, refresh, setPlaybackRange, stop },
) {
  let onionAnchor = 1,
    customRange;

  let scrubAudio;

  function stopScrubbing() {
    scrubAudio?.context?.close();
    scrubAudio = null;
  }
  async function auditionFrame() {
    if (!session.scrubEnabled || session.previewMuted) return;
    const audition = (scrubAudio ??= {
      buffers: new Map(),
      playing: [],
    });
    const position = (session.frame - 1) / session.scene.fps;
    // Ignore stale completions even if the pointer returns to the same frame.
    const request = (audition.request = {});
    for (const source of audition.playing) source.stop();
    audition.playing.length = 0;
    try {
      audition.voices ??= streamVoices({
        ...session.scene,
        root: session.path.at(-1),
      });
      const active = audition.voices.filter(
        ({ start, until }) => start <= position && position < until,
      );
      if (!active.length) return;
      const context = (audition.context ??= new AudioContext());
      const buffers = active.map(({ cue }) => {
        if (!audition.buffers.has(cue.id))
          audition.buffers.set(
            cue.id,
            decodeCue(context, session.scene.sounds[cue.id]),
          );
        return audition.buffers.get(cue.id);
      });
      const decoded = await Promise.all([...buffers, context.resume()]);
      if (scrubAudio !== audition || audition.request !== request) return;
      const now = context.currentTime;
      for (const [i, { cue, start, until }] of active.entries()) {
        const source = playCue(context, decoded[i], cue, now, position - start);
        audition.playing.push(source);
        source.stop(
          now + Math.min(0.08, 1 / session.scene.fps, until - position),
        );
      }
    } catch (error) {
      if (scrubAudio === audition) {
        stopScrubbing();
        note("Sound scrubbing failed. " + error.message);
      }
    }
  }
  function scrubStart(event) {
    stop();
    const cell = event.currentTarget,
      header = cell.parentNode,
      start = session.frame;
    const initial = Array.from(header.children).indexOf(cell);
    const width = framePitch(cell);
    cell.setPointerCapture(event.pointerId);
    cell.onpointermove = (move) => {
      const next = Math.max(
        1,
        Math.min(
          session.root.frames,
          initial + Math.round((move.clientX - event.clientX) / width),
        ),
      );
      if (next === session.frame) return;
      session.frame = next;
      movePlayhead();
      $("frame").value = next;
      auditionFrame();
      paint(true);
    };
    cell.onpointerup =
      cell.onpointercancel =
      cell.onlostpointercapture =
        (end) => {
          cell.onpointerup =
            cell.onpointercancel =
            cell.onpointermove =
            cell.onlostpointercapture =
              null;
          stopScrubbing();
          if (end.type === "pointercancel") session.frame = start;
          else if (start === session.frame) return;
          // Pointer capture sends a click to the original cell after pointerup.
          // The ruler now survives a seek, so ignore that click until the next task.
          const click = cell.onclick;
          cell.onclick = null;
          setTimeout(() => {
            cell.onclick = click;
          }, 0);
          refreshPlayhead();
        };
  }
  // Navigation keeps the cells, frame selection and thumbnail observers intact.

  function movePlayhead() {
    for (const row of $("rows").querySelectorAll(".track")) {
      row.children[session.displayedFrame]?.classList.remove("active");
      row.children[session.frame]?.classList.add("active");
    }
    session.displayedFrame = session.frame;
  }
  function refreshPlayhead() {
    refresh("playhead");
  }
  $("centerFrame").onclick = () => {
    const rows = $("rows"),
      head = rows.firstElementChild,
      cell = head.children[session.frame];
    const width = head.firstElementChild.offsetWidth;
    rows.scrollLeft =
      cell.offsetLeft -
      width +
      (cell.offsetWidth - (rows.clientWidth - width)) / 2;
  };
  function markerStart(event) {
    stop();
    const cell = event.currentTarget,
      header = cell.parentNode;
    const loop =
      cell.classList.contains("loopEdge") &&
      !cell.classList.contains("ghostEdge");
    const [a, b] = loop ? session.playbackRange : onionRange(),
      f = Array.from(header.children).indexOf(cell);
    const width = framePitch(cell);
    cell.setPointerCapture(event.pointerId);
    cell.onpointerup = (end) => {
      cell.onpointerup = null;
      const delta = Math.round((end.clientX - event.clientX) / width);
      if (!delta) return;
      const center = $("anchorOnion").classList.contains("active")
        ? onionAnchor
        : session.frame;
      const left = f === a ? Math.max(1, Math.min(a + delta, b)) : a;
      const right =
        f === b ? Math.min(session.root.frames, Math.max(b + delta, a)) : b;
      if (loop) {
        setPlaybackRange([left, right]);
        return paint();
      }
      customRange = [left - center, right - center];
      $("onionSize").value = "custom";
      refresh();
    };
  }
  function onionRange() {
    const center = $("anchorOnion").classList.contains("active")
      ? onionAnchor
      : session.frame;
    const size = $("onionSize").value;
    if (size === "custom")
      return customRange.map((offset) =>
        Math.min(session.root.frames, Math.max(1, center + offset)),
      );
    const width = size === "all" ? session.root.frames : +size;
    return [
      Math.max(1, Math.min(session.root.frames, center) - width),
      Math.min(session.root.frames, center + width),
    ];
  }
  $("onionLines").onclick = () => {
    $("onion").classList.add("active");
    $("onionLines").classList.toggle("active");
    paint();
  };
  $("onion").onclick = () => {
    $("onionLines").classList.remove("active");
    $("editRange").classList.remove("active");
    $("onion").classList.toggle("active");
    paint();
  };
  $("editRange").onclick = () => {
    $("onion").classList.add("active");
    $("editRange").classList.toggle("active");
    paint();
  };
  $("anchorOnion").onclick = () => {
    onionAnchor = session.frame;
    $("anchorOnion").classList.toggle("active");
    $("onion").classList.add("active");
    paint();
  };
  $("onionSize").onchange = () => {
    $("onion").classList.add("active");
    paint();
  };
  const onionDefaults = {
    tint: false,
    before: "#007cff",
    after: "#ff375f",
    alpha: 30,
    drop: 0,
    step: 1,
    keys: false,
  };
  function onionFields(settings) {
    for (const key of Object.keys(onionDefaults)) {
      const input = $("onion" + key[0].toUpperCase() + key.slice(1));
      if (input.type === "checkbox") input.checked = settings[key];
      else input.value = settings[key];
    }
  }
  $("onion").oncontextmenu = (e) => {
    e.preventDefault();
    onionFields(session.doc.onion ?? onionDefaults);
    $("onionDialog").showModal();
  };
  $("onionReset").onclick = () => onionFields(onionDefaults);
  $("onionForm").onsubmit = () => {
    checkpoint("Set onion skin display");
    session.doc.onion = {
      tint: $("onionTint").checked,
      before: $("onionBefore").value,
      after: $("onionAfter").value,
      alpha: $("onionAlpha").valueAsNumber,
      drop: $("onionDrop").valueAsNumber,
      step: $("onionStep").valueAsNumber,
      keys: $("onionKeys").checked,
    };
    $("onion").classList.add("active");
    refresh();
  };
  return {
    stopScrubbing,
    scrubStart,
    movePlayhead,
    refreshPlayhead,
    markerStart,
    onionRange,
    onionDefaults,
  };
}
