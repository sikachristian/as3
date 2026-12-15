import { connectCue } from "./player.js";

// Render one linear pass of the document timeline. Offline rendering keeps
// sample timing independent of the time spent drawing and encoding each frame.
export async function mixTimeline(scene) {
  const { frames, cues } = scene.symbols[scene.root];
  const times = Object.keys(cues).map(Number);
  const rate = 44100;
  const length = Math.round((frames * rate) / scene.fps);
  if (length * 4 > 128 * 1024 * 1024)
    throw Error("MP4 audio exceeds the 128 MiB PCM limit.");
  const context = new OfflineAudioContext(2, length, rate);
  const buffers = new Map();
  let active = [];
  for (const [i, frame] of times.entries()) {
    const cue = cues[frame];
    const when = (frame - 1) / scene.fps;
    if (typeof cue === "number") {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = cue;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.12, when + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.55);
      tone.connect(gain).connect(context.destination);
      tone.start(when);
      tone.stop(when + 0.56);
      continue;
    }
    active = active.filter(
      (voice) => Math.round(voice.until * rate) > Math.round(when * rate),
    );
    const matching = active.filter((voice) => voice.id === cue.id);
    if (cue.mode === "stop") {
      for (const voice of matching) {
        voice.source.stop(when);
        voice.until = when;
      }
      continue;
    }
    if (cue.mode === "start" && matching.length) continue;
    if (!buffers.has(cue.id)) {
      const raw = atob(scene.sounds[cue.id].bytes);
      const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      buffers.set(cue.id, await context.decodeAudioData(bytes.buffer));
    }
    const source = context.createBufferSource();
    source.buffer = buffers.get(cue.id);
    source.loop = cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    connectCue(source, context.destination, cue, when, 0);
    // A stream ends at the next key with a sound, even one for another asset.
    let until = when + (cue.end - cue.start) * cue.plays;
    if (cue.mode === "stream")
      until = Math.min(until, ((times[i + 1] ?? frames + 1) - 1) / scene.fps);
    source.start(when, cue.start);
    source.stop(until);
    active.push({ source, until, id: cue.id });
  }
  return context.startRendering();
}

export async function movieAudio(scene) {
  if (!Object.keys(scene.symbols[scene.root].cues ?? {}).length) return new Uint8Array();
  const mix = await mixTimeline(scene);
  const length = mix.length;
  const pcm = new Uint8Array(length * 4);
  const view = new DataView(pcm.buffer);
  let audible = false;
  for (let channel = 0; channel < 2; channel++) {
    const samples = mix.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const value = Math.max(
        -32768,
        Math.min(32767, Math.round(samples[i] * 32768)),
      );
      view.setInt16(i * 4 + channel * 2, value, true);
      if (value) audible = true;
    }
  }
  return audible ? pcm : new Uint8Array();
}
