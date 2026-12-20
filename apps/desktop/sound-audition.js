import { connectCue } from "./player.js";

export function setupAudition(session, { $, pending, draftCue, cursorTime }) {
  let audition;
  function stopAudition() {
    audition?.close();
    audition = null;
    $("soundPlay").disabled = false;
    $("soundStop").disabled = true;
  }
  $("soundDialog").addEventListener("close", stopAudition);
  $("soundStop").onclick = stopAudition;
  $("soundPlay").onclick = async () => {
    const asset = pending() ?? session.scene.sounds[$("sounds").value];
    const cue = draftCue(asset);
    if (!cue) return;
    // Seek only the audition. Preserve the cue's trim, loop phase and any
    // stream split, including a split crossing the end of a play.
    const span = cue.end - cue.start;
    let [begin, finish] = cue.segment ?? [0, span * cue.plays];
    const seek = cursorTime();
    if (seek !== null) {
      const phase = seek - cue.start;
      let offset = Math.floor(begin / span) * span + phase;
      if (offset < begin) offset += span;
      if (phase < 0 || phase >= span || offset >= finish) {
        $("soundStatus").textContent =
          "Choose a position inside this trimmed segment or clear Play from.";
        return;
      }
      begin = offset;
    }
    const context = (audition = new AudioContext());
    $("soundPlay").disabled = true;
    $("soundStop").disabled = false;
    try {
      const bytes = Uint8Array.from(atob(asset.bytes), (c) => c.charCodeAt(0));
      const buffer = await context.decodeAudioData(bytes.buffer);
      if (audition !== context) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = !!cue.loop || cue.plays > 1;
      source.loopStart = cue.start;
      source.loopEnd = cue.end;
      connectCue(source, context.destination, cue, context.currentTime, begin);
      source.onended = () => {
        if (audition === context) stopAudition();
      };
      source.start(
        0,
        cue.start + (begin % (cue.end - cue.start)),
        cue.loop ? undefined : finish - begin,
      );
    } catch (error) {
      if (audition === context) {
        stopAudition();
        $("soundStatus").textContent = "Sound preview failed. " + error.message;
      }
    }
  };
  return stopAudition;
}
