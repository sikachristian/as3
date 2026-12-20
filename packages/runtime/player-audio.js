import { cueTracks, publishedCues, connectCue } from "./audio-cues.js";
import { soundClasses } from "./sound.js";

// Legacy timelines store a number or object directly at each frame.
// Only simultaneous cues need an array. A stream ends at the next key on
// its own layer, independent of keys on other layers of the same clip.
export function createPlayerAudio(scene, isRunning) {
  const streamBuffers = new Map();
  const buffers = new Map(),
    channels = new Set();
  let sound,
    pendingResume,
    pendingPause,
    volume,
    muted = false;
  function setMuted(value) {
    muted = value;
    if (volume) volume.gain.value = muted ? 0 : 1;
  }
  function audioOutput() {
    if (!sound) {
      sound = new AudioContext();
      volume = sound.createGain();
      volume.connect(sound.destination);
      setMuted(muted);
      pendingResume = sound.resume();
    }
    return volume;
  }
  function unlock() {
    if (isRunning() && sound) pendingResume = sound.resume();
    if (Object.values(scene.symbols).some((data) => data.cues)) audioOutput();
  }
  const voices = new Map();
  function decodeSound(encoded) {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer);
  }
  async function load(host) {
    host.addEventListener("click", unlock, true);
    for (const [id, data] of Object.entries(scene.sounds ?? {})) {
      buffers.set(id, await decodeSound(data.bytes));
      if (data.streamBytes)
        streamBuffers.set(id, await decodeSound(data.streamBytes));
      voices.set(id, new Set());
    }
  }
  function playCue(cue) {
    if (typeof cue === "number") return chime(cue);
    const active = voices.get(cue.id);
    if (cue.mode === "stop") {
      for (const source of active) source.stop();
      active.clear();
      return;
    }
    if (cue.mode === "start" && active.size) return;
    startVoice(
      cue,
      0,
      cue.loop ? undefined : (cue.end - cue.start) * cue.plays,
    );
  }
  function startVoice(cue, offset, duration) {
    const active = voices.get(cue.id);
    const source = sound.createBufferSource();
    source.buffer =
      cue.mode === "stream" && streamBuffers.has(cue.id)
        ? streamBuffers.get(cue.id)
        : buffers.get(cue.id);
    source.loop = !!cue.loop || cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    connectCue(source, volume, cue, sound.currentTime, offset);
    active.add(source);
    source.onended = () => active.delete(source);
    source.start(0, cue.start + (offset % (cue.end - cue.start)), duration);
    return source;
  }
  // A stream belongs to a clip and spans the interval up to its next cue.
  // Seek into the trimmed region on entry, including after a wrap or jump.
  const streaming = [];
  const buttonSounds = new WeakMap();
  function syncStream(track, root) {
    const { clip, times, voice } = track;
    const frame = clip._frame;
    // Integer frame keys are enumerated in order. Find both boundaries
    // with one upper-bound search, even on backward seeks and loop wraps.
    let low = 0,
      high = times.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (times[mid] <= frame) low = mid + 1;
      else high = mid;
    }
    const from = times[low - 1];
    const cue = track.cues[from];
    const playing =
      clip.isPlaying && clip.root === root && cue?.mode === "stream";
    const offset = (frame - from) / scene.fps;
    if (voice) {
      const drift = Math.abs(sound.currentTime - track.epoch - offset);
      if (
        playing &&
        from === track.from &&
        frame >= track.frame &&
        drift < 1.25 / scene.fps + 0.06
      ) {
        track.frame = frame;
        return;
      }
      if (voices.get(track.id).delete(voice)) voice.stop();
      track.voice = null;
    }
    if (!playing) return;
    const end = times[low] ?? clip.totalFrames + 1;
    // Segment positions are seconds across the original trimmed repeats.
    // Keep the stream clock local, but seek the source and envelope together.
    const [begin, finish] = cue.segment ?? [
      0,
      cue.loop ? Infinity : (cue.end - cue.start) * cue.plays,
    ];
    const duration =
      Math.min((end - from) / scene.fps, finish - begin) - offset;
    if (duration <= 0) return;
    track.id = cue.id;
    track.voice = startVoice(cue, begin + offset, duration);
    track.frame = frame;
    track.from = from;
    track.epoch = sound.currentTime - offset;
  }

  function chime(hz) {
    const tone = sound.createOscillator(),
      gain = sound.createGain(),
      t = sound.currentTime;
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    tone.connect(gain).connect(volume);
    tone.start(t);
    tone.stop(t + 0.56);
  }
  function register(clip, p, def) {
    const streams = [];
    const audible = def.cues && publishedCues(def);
    if (def.stateButton && audible)
      buttonSounds.set(clip, { cues: audible, state: 1 });
    else if (!p.sync && audible)
      for (const cues of cueTracks(audible).values()) {
        if (!Object.values(cues).some((cue) => cue.mode === "stream")) continue;
        const track = { clip, cues, times: Object.keys(cues).map(Number) };
        streams.push(track);
        streaming.push(track);
      }
    return { streams, audible };
  }
  function buttonState(clip, state, shown) {
    // Keep the interaction state separate from script seeks, parent
    // sync and frame-4 Hit probes. Legacy Stream cues on a button play
    // as events because the states have no independent playback clock.
    const button = buttonSounds.get(clip);
    if (button && button.state !== state) {
      button.state = state;
      const value = button.cues[state];
      if (
        value &&
        isRunning() &&
        shown &&
        clip.enabled &&
        (sound || navigator.userActivation.hasBeenActive)
      ) {
        audioOutput();
        for (const cue of [].concat(value)) playCue(cue);
      }
    }
  }
  function sync(root) {
    if (sound && isRunning())
      for (const track of streaming) syncStream(track, root);
  }
  function destroy(host) {
    for (const channel of channels) channel.stop();
    host.removeEventListener("click", unlock, true);
    // Closing the context can reject a pending transport change. Settle
    // these promises during teardown, including an immediate pause/resume.
    Promise.allSettled([pendingPause, pendingResume]);
    sound?.close();
  }
  return {
    classes: soundClasses(scene, buffers, channels, audioOutput),
    load,
    register,
    playCue,
    buttonState,
    setMuted,
    sync,
    destroy,
    get active() {
      return !!sound;
    },
    resume() {
      pendingResume = sound?.resume();
    },
    pause() {
      pendingPause = sound?.suspend();
    },
  };
}
