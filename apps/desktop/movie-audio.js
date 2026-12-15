import { connectCue, cueTracks, publishedCues } from "./player.js";

const rate = 44100;
const pcmLimit = 128 * 1024 * 1024;

// Each independently placed MovieClip advances on every global tick, even
// when its parent wraps. A synchronized Graphic can contain such a clip,
// but does not itself dispatch sound. Guide placements omit the whole tree.
function scheduledCues(scene, ticks, exporting) {
  const events = [];
  const stack = new Set();
  let sequence = 0;
  function visit(id, start, sync) {
    if (stack.has(id)) throw Error("Recursive audio timeline");
    stack.add(id);
    const def = scene.symbols[id];
    if (!sync && !def.stateButton && def.cues) {
      const order = sequence++;
      const frames = exporting ? publishedCues(def) : def.cues;
      for (const cues of cueTracks(frames).values()) {
        const keys = Object.keys(cues).map(Number);
        const moving = def.frames > 1;
        for (const [i, key] of keys.entries()) {
          const cue = cues[key];
          const stream = cue.mode === "stream";
          if (!moving && (stream || key !== start)) continue;
          const index = [].concat(frames[key]).indexOf(cue);
          const span = (keys[i + 1] ?? def.frames + 1) - key;
          for (
            let tick = key - start;
            tick < ticks;
            tick += moving ? def.frames : ticks
          ) {
            // An instance may start inside a stream. Keep the original start
            // time so its loop offset and envelope continue in phase.
            if (tick < 0 && (!stream || tick + span <= 0)) continue;
            if (events.length >= 50000)
              throw Error("Too many timeline sound cues");
            events.push({
              tick,
              cue,
              stream,
              span,
              order,
              index,
            });
          }
        }
      }
    }
    for (const child of def.children ?? []) {
      if (child.guide || (child.hidden && scene.includeHidden === false))
        continue;
      visit(child.symbol, child.start ?? 1, child.sync);
    }
    stack.delete(id);
  }
  visit(scene.root, 1, false);
  // Initial frame entry runs children first. Later ticks run in display-list
  // order. Stream playback is scheduled after the frame's ordinary cues.
  return events.sort(
    (a, b) =>
      Math.max(0, a.tick) - Math.max(0, b.tick) ||
      Number(a.stream) - Number(b.stream) ||
      (a.tick === 0 && !a.stream ? b.order - a.order : a.order - b.order) ||
      a.index - b.index,
  );
}

// Apply Start/Stop across the shared sound library in chronological order.
// Work out cutoffs before scheduling the audio graph so starting a partial
// export mid-voice needs no full-length prerender of all skipped frames.
function voices(scene, ticks, exporting) {
  const all = [];
  let active = [];
  for (const event of scheduledCues(scene, ticks, exporting)) {
    const { cue, tick, span, stream } = event;
    event.start = tick / scene.fps;
    if (typeof cue === "number") {
      all.push(event);
      continue;
    }
    const when = Math.max(0, event.start);
    active = active.filter(
      (v) => Math.round(v.until * rate) > Math.round(when * rate),
    );
    const matching = active.filter((v) => v.cue.id === cue.id);
    if (cue.mode === "stop") {
      for (const v of matching) v.until = when;
      continue;
    }
    if (cue.mode === "start" && matching.length) continue;
    const [begin, finish] = cue.segment ?? [
      0,
      (cue.end - cue.start) * cue.plays,
    ];
    event.until = cue.loop ? ticks / scene.fps : event.start + (finish - begin);
    if (stream) event.until = Math.min(event.until, (tick + span) / scene.fps);
    active.push(event);
    all.push(event);
  }
  return all;
}

// Share trim, loop phase, stereo automation and stop rules with playback.
// Scrubbing decodes only sounds under the playhead, without rendering an
// entire offline mix for a short gesture on a long timeline.
export function streamVoices(scene) {
  return voices(scene, scene.symbols[scene.root].frames, false).filter(
    (voice) => voice.stream,
  );
}

export function decodeCue(context, sound) {
  const bytes = Uint8Array.from(atob(sound.bytes), (c) => c.charCodeAt(0));
  return context.decodeAudioData(bytes.buffer);
}

export function playCue(context, buffer, cue, t, elapsed) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = !!cue.loop || cue.plays > 1;
  source.loopStart = cue.start;
  source.loopEnd = cue.end;
  const offset = elapsed + (cue.segment?.[0] ?? 0);
  connectCue(source, context.destination, cue, t, offset);
  source.start(t, cue.start + (offset % (cue.end - cue.start)));
  return source;
}

function sampleCount(scene, count, rate, ms) {
  return Math.round(ms ? (ms * rate) / 1000 : (count * rate) / scene.fps);
}

export async function mixTimeline(
  scene,
  skip = 0,
  count = scene.symbols[scene.root].frames,
  exporting = false,
  rate = 44100,
  ms,
) {
  const length = sampleCount(scene, count, rate, ms);
  if (length * 4 > pcmLimit)
    throw Error("MP4 audio exceeds the 128 MiB PCM limit.");
  const list = voices(scene, skip + count, exporting);
  if (!list.length) return null;
  // Retain at most one second of lead-in for the short oscillator cues,
  // including the original phase and release at the start of a cut.
  const lead = Math.min(rate, Math.round((skip * rate) / scene.fps));
  const origin = Math.max(0, (skip - scene.fps) / scene.fps);
  const context = new OfflineAudioContext(2, length + lead, rate);
  const buffers = new Map();
  for (const { cue, start, until } of list) {
    const when = Math.max(0, start, origin);
    const t = when - origin;
    if (typeof cue === "number") {
      if (start < origin) continue;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = cue;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      tone.connect(gain).connect(context.destination);
      tone.start(t);
      tone.stop(t + 0.56);
      continue;
    }
    if (until <= when) continue;
    if (!buffers.has(cue.id))
      buffers.set(cue.id, await decodeCue(context, scene.sounds[cue.id]));
    const source = playCue(context, buffers.get(cue.id), cue, t, when - start);
    source.stop(until - origin);
  }
  return context.startRendering();
}

export async function movieAudio(
  scene,
  first = 1,
  count = scene.symbols[scene.root].frames,
  rate = 44100,
  ms,
) {
  const mix = await mixTimeline(scene, first - 1, count, true, rate, ms);
  if (!mix) return new Uint8Array();
  const length = sampleCount(scene, count, rate, ms);
  const pcm = new Uint8Array(length * 4);
  const view = new DataView(pcm.buffer);
  let audible = false;
  for (let channel = 0; channel < 2; channel++) {
    const samples = mix.getChannelData(channel).subarray(mix.length - length);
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

// WAV is a standalone audio file, so preserve the duration even for a
// completely silent range. Video exports may omit a silent track instead.
export async function timelineWav(scene, first, count, ms) {
  const length = sampleCount(scene, count, rate, ms) * 4;
  if (length > pcmLimit)
    throw Error("Reduce the WAV range to fit the 128 MiB PCM limit.");
  const pcm = await movieAudio(scene, first, count, rate, ms);
  const header = new DataView(new ArrayBuffer(44));
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, length + 36, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // integer PCM
  header.setUint16(22, 2, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 4, true);
  header.setUint16(32, 4, true);
  header.setUint16(34, 16, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, length, true);
  return new Blob([header, pcm.length ? pcm : new Uint8Array(length)], {
    type: "audio/wav",
  });
}
