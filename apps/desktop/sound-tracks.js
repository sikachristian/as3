import { cueTracks } from "./player.js";

export function setupSoundTracks(session, { $, clone, checkpoint, refresh }) {
  const cuesAt = (time) => [].concat(session.root.cues?.[time] ?? []);
  const cueAt = (time, layer) =>
    cuesAt(time).find((cue) => (cue.layer ?? "") === layer);
  const soundLayer = () => $("soundLayer").value;

  function writeCue(time, layer, value) {
    const list = cuesAt(time);
    const index = list.findIndex((cue) => (cue.layer ?? "") === layer);
    if (index >= 0) list.splice(index, 1);
    if (value) list.splice(index < 0 ? list.length : index, 0, value);
    session.root.cues ??= {};
    if (list.length)
      session.root.cues[time] = list.length === 1 ? list[0] : list;
    else delete session.root.cues[time];
  }

  // Keep a deleted visual layer's audio independently editable. Avoid
  // attaching it to a new instance if the same name is later reused.
  function detachSoundLayer(p) {
    const tracks = cueTracks(session.root.cues ?? {});
    if (!tracks.has(p.name)) return;
    let name = p.name + " · audio";
    while (tracks.has(name)) name += " +";
    for (const cue of Object.values(tracks.get(p.name))) {
      cue.layer = name;
      if (p.guide) cue.guide = true;
    }
  }

  // Count authored cues in every definition. Repeated instances share a
  // timeline and must not inflate the library reference count.
  function soundUses(id) {
    return Object.values(session.scene.symbols)
      .flatMap((def) => Object.values(def.cues ?? {}).flat())
      .filter((cue) => cue.id === id);
  }
  function streamCut() {
    if (session.root.stateButton) return;
    const cues = cueTracks(session.root.cues ?? {}).get(soundLayer()) ?? {};
    const key = Object.keys(cues)
      .map(Number)
      .findLast((n) => n <= session.frame);
    const cue = cues[key];
    if (cue?.mode !== "stream" || key === session.frame || cue.loop) return;
    const [begin, end] = cue.segment ?? [0, (cue.end - cue.start) * cue.plays];
    const cut = begin + (session.frame - key) / session.scene.fps;
    if (cut < end) return { cue, begin, cut, end };
  }
  function finishSound() {
    $("soundDialog").close();
    refresh();
  }
  $("splitSound").onclick = () => {
    const { cue, begin, cut, end } = streamCut();
    checkpoint("Split sound");
    cue.segment = [begin, cut];
    writeCue(session.frame, soundLayer(), {
      ...clone(cue),
      segment: [cut, end],
    });
    finishSound();
  };
  $("removeSound").onclick = () => {
    checkpoint("Remove sound");
    writeCue(session.frame, soundLayer());
    finishSound();
  };
  $("moveSound").onclick = () => {
    const to = $("moveSoundFrame").valueAsNumber;
    const last = session.root.stateButton ? 3 : session.root.frames;
    if (
      !Number.isInteger(to) ||
      to < 1 ||
      to > last ||
      cueAt(to, soundLayer())
    ) {
      $("soundStatus").textContent =
        "Choose an empty sound frame from 1 to " + last + ".";
      return;
    }
    checkpoint("Move sound");
    writeCue(to, soundLayer(), cueAt(session.frame, soundLayer()));
    writeCue(session.frame, soundLayer());
    session.frame = to;
    finishSound();
  };
  return {
    cuesAt,
    cueAt,
    soundLayer,
    writeCue,
    detachSoundLayer,
    soundUses,
    streamCut,
    finishSound,
  };
}
