import { jpegSize } from "./binary-bitmap.js";

// Match only bytes present in the selected archive or folder. Never open
// sourceExternalFilepath or resolve an href against the page's URL.
function libraryMedia(files, ref) {
  if (!ref || /[:\\?#]|^\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(ref)) return;
  const path = "LIBRARY/" + ref.replace(/^LIBRARY\//i, "");
  return files?.get(path) ?? files?.get(path.replaceAll("%20", " "));
}
function imageSize(bytes, check) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  check(bytes.length >= 13);
  if (data.getUint16(0) === 0xffd8) return jpegSize(bytes, data);
  if (data.getUint32(0) === 0x89504e47)
    return [data.getUint32(16), data.getUint32(20)];
  check(/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6))));
  const w = data.getUint16(6, true),
    h = data.getUint16(8, true);
  // createImageBitmap takes the first presentation frame. Check both the
  // logical canvas and the first image descriptor before decoding.
  let at = 13;
  if (bytes[10] & 128) at += 6 << (bytes[10] & 7);
  while (bytes[at] === 0x21) {
    at += 2;
    while (bytes[at]) at += 1 + bytes[at];
    at++;
  }
  check(
    bytes[at] === 0x2c &&
      at + 10 <= bytes.length &&
      data.getUint16(at + 1, true) + data.getUint16(at + 5, true) <= w &&
      data.getUint16(at + 3, true) + data.getUint16(at + 7, true) <= h,
  );
  return [w, h];
}
// In addition to the archive cap, reserve at most 32 MiB of input
// for sounds (about 43 MiB of base64) and 256 MiB of decoded channels.
// Inflate each selected source once, including failed decode attempts.
const maxSound = 16 * 1024 * 1024;
function reserveSound(docs, size, warnings) {
  if (size > maxSound || size > docs.soundBudget) {
    warnings.add("Sound exceeds the 16 MiB item or 32 MiB total audio limit.");
    return false;
  }
  docs.soundBudget -= size;
  return true;
}
async function readSoundData(docs, media, path, warnings) {
  const channels = media.getAttribute("format")?.endsWith("Stereo") ? 2 : 1;
  if (docs.sampleBudget <= 0 ||
      Number(media.getAttribute("sampleCount")) * channels > docs.sampleBudget) {
    warnings.add("Sound exceeds the decoded audio budget.");
    return;
  }
  const entry = docs.audio?.get(path);
  if (!entry?.size) return cachedSound(docs, media, path, warnings);
  docs.audio.delete(path);
  if (!reserveSound(docs, entry.size, warnings)) return;
  return entry.read();
}
// A cache is a fallback, not a replacement for the original file. Some
// 48 kHz WAVs are tagged 44 kHz in the XFL, so always prefer the WAV.
async function cachedSound(docs, media, path, warnings) {
  const key = "bin/" + media.getAttribute("soundDataHRef");
  const entry = docs.mediaData?.get(key);
  if (!entry || !reserveSound(docs, entry.size + 44, warnings)) return;
  // Each referenced member can be inflated only once, even on failure.
  docs.mediaData.delete(key);
  const raw = await entry.read();
  const sampleCount = Number(media.getAttribute("sampleCount"));
  const format = media.getAttribute("format");
  if (/\.mp3$/i.test(path)) {
    // Only the prefix is MPEG audio. The trailing byte and low-rate
    // stereo samples belong to the editor's preview cache.
    const length = Number(media.getAttribute("dataLength"));
    const cached = Number(media.getAttribute("cachedSampleCount"));
    if (
      Number.isSafeInteger(length) && length >= 4 &&
      Number.isSafeInteger(cached) && cached > 0 &&
      media.getAttribute("cacheFormat") === "5kHz 8bit Stereo" &&
      raw.length === length + 1 + 2 * cached &&
      raw[0] === 0xff && (raw[1] & 0xfe) === 0xfa
    ) return raw.slice(0, length);
    return;
  }
  const channels = format === "44kHz 16bit Stereo" ? 2 : 1;
  if (
    !/\.wav$/i.test(path) ||
    !/^44kHz 16bit (Mono|Stereo)$/.test(format) ||
    !Number.isSafeInteger(sampleCount) || sampleCount < 1 ||
    raw.length !== sampleCount * 2 * channels
  ) return;
  const bytes = new Uint8Array(44 + raw.length);
  const header = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF    WAVEfmt "));
  bytes.set(new TextEncoder().encode("data"), 36);
  header.setUint32(4, bytes.length - 8, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, 44100, true);
  header.setUint32(28, 88200 * channels, true);
  header.setUint16(32, channels * 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(40, raw.length, true);
  bytes.set(raw, 44);
  warnings.add("Recovered PCM from the XFL cache at the declared 44.1 kHz. Check playback speed.");
  return bytes;
}
// A sound must be a local Library member. Ignore sourceExternalFilepath,
// which may refer to another computer, and never fetch a URL from the XML.
async function soundAsset(name, bytes, docs) {
  // Only relax the original 8 MB ceiling for uncompressed PCM WAV.
  // Bound the sample expansion before handing large files to Web Audio.
  if (bytes.length > 8000000) {
    const header = new DataView(bytes.buffer, bytes.byteOffset);
    if (header.getUint32(0) !== 0x52494646 ||
        header.getUint32(8) !== 0x57415645 ||
        header.getUint32(12) !== 0x666d7420 ||
        header.getUint16(20, true) !== 1 ||
        header.getUint32(24, true) < 22050 ||
        header.getUint16(34, true) < 16) throw Error();
  }
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const buffer = await decoder.decodeAudioData(bytes.slice().buffer);
  docs.sampleBudget -= buffer.length * buffer.numberOfChannels;
  if (docs.sampleBudget < 0) throw Error();
  const peaks = Array(128).fill(0);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const bin = Math.floor(i * peaks.length / data.length);
      peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]));
    }
  }
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { name, duration: buffer.duration, peaks, bytes: btoa(raw) };
}

// XFL expresses trim and envelope marks in 44.1 kHz samples. Clip the
// gain curve at both trim edges before normalizing it to a single play.
function soundEnvelope(frame, first, last, num) {
  const points = [...frame.querySelectorAll("SoundEnvelope > SoundEnvelopePoint")];
  if (!points.length) {
    return new Map([
      ["left channel", [[0,1,0],[1,1,0]]],
      ["right channel", [[0,0,1],[1,0,1]]],
      ["fade left to right", [[0,1,0],[1,0,1]]],
      ["fade right to left", [[0,0,1],[1,1,0]]],
      ["fade in", [[0,0,0],[1,1,1]]],
      ["fade out", [[0,1,1],[1,0,0]]],
    ]).get(frame.getAttribute("soundEffect"));
  }
  const gain = (el, key) => Math.min(1, Math.max(0, num(el, key, 32768) / 32768));
  const curve = points.map((el) => [
    num(el, "mark44"), gain(el, "level0"), gain(el, "level1"),
  ]);
  if (curve.some(([mark], i) => i && mark <= curve[i - 1][0])) throw Error();
  function at(t) {
    const index = curve.findIndex(([x]) => x >= t);
    if (index < 0) return curve.at(-1).slice(1);
    if (index === 0) return curve[0].slice(1);
    const a = curve[index - 1], b = curve[index];
    return [1, 2].map(k => a[k] + (b[k] - a[k]) * (t - a[0]) / (b[0] - a[0]));
  }
  const inside = curve.filter(([x]) => x > first && x < last);
  if (inside.length > 6) throw Error();
  return [
    [0, ...at(first)],
    ...inside.map(([x,l,r]) => [(x - first) / (last - first), l, r]),
    [1, ...at(last)],
  ];
}
function readSoundCue(frame, id, duration, num) {
  const first = Math.max(0, num(frame, "inPoint44"));
  const length = Math.round(duration * 44100);
  const last = Math.min(length, num(frame, "outPoint44", length));
  const mode = frame.getAttribute("soundSync") ?? "event";
  if (first >= last || !["event","start","stop","stream"].includes(mode)) throw Error();
  const count = num(frame, "soundLoop", 1);
  const loop = frame.getAttribute("soundLoopMode") === "loop" || count === 32767;
  const cue = {
    id, mode, start: first / 44100, end: last / 44100, volume: 1,
    plays: loop ? 1 : Math.max(1, Math.min(99, Math.floor(count))),
  };
  if (loop && mode !== "stop") cue.loop = true;
  const envelope = soundEnvelope(frame, first, last, num);
  if (envelope) cue.envelope = envelope;
  return cue;
}
// Only resolve files already supplied in the archive or selected folder.
// Never fetch a URL from the XML or follow a local filesystem path.
function videoReader(docs, scene, warnings, videoSound, tracks) {
  const cache = new Map();
  const limit = 32 * 1024 * 1024;
  let pixels = 0, bytes = 0, audioBytes = 0;
  return async (media, title) => {
    const href = media.getAttribute("href");
    const source = libraryMedia(docs.video, href || title) ||
      (!href && libraryMedia(docs.video, media.getAttribute("sourceExternalFilepath")));
    if (!source) {
      warnings.add("Missing local video: " + title);
      return;
    }
    if (cache.has(source)) return cache.get(source);
    if (cache.size >= 16) {
      warnings.add("Video import limited to 16 sources");
      return;
    }
    cache.set(source, null);
    try {
      const response = await fetch("/import-video", {
        method: "POST",
        mode: "same-origin",
        redirect: "error",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Frame-Rate": String(scene.fps),
          "X-Soundtrack": videoSound ? "optional" : "false",
        },
        body: source,
      });
      if (!response.ok) throw Error();
      const { video, w, h, sound } = await response.json();
      const area = w * h * video.length;
      const size = video.reduce((n, frame) => n + frame.length + 3, 0);
      if (pixels + area > 128000000 || bytes + size > limit) {
        warnings.add("Video exceeds project budget: " + title);
        return;
      }
      pixels += area;
      bytes += size;
      const id = "video" + cache.size;
      scene.symbols[id] = {
        kind: "video", title, w, h, frames: video.length, video,
        registration: { sync: "once" },
      };
      cache.set(source, id);
      if (!videoSound)
        warnings.add("Video imported without soundtrack. Timeline sounds are separate.");
      else if (!sound)
        warnings.add("No usable soundtrack for " + title);
      else {
        audioBytes += sound.bytes.length;
        tracks.push({ id, sound, title });
      }
      // Reserve the available space for pictures first. Reclaim optional
      // tracks before a later video could be displaced by an earlier WAV.
      while (bytes + audioBytes > limit) {
        const removed = tracks.pop();
        audioBytes -= removed.sound.bytes.length;
        warnings.add("Soundtrack exceeds project budget: " + removed.title);
      }
      return id;
    } catch {
      warnings.add("Could not decode local video: " + title);
    }
  };
}
// Keep explicit timeline audio authoritative. Only auto-place a stream
// where no authored sound overlaps the exposure, once per video source.
function videoCues(def, scene, warnings) {
  const { fps } = scene;
  const spans = [];
  for (const [frame, value] of Object.entries(def.cues ?? {})) {
    for (const cue of [].concat(value)) {
      if (cue.guide || cue.mode === "stop") continue;
      const length = cue.loop ? Infinity : (cue.end - cue.start) * cue.plays;
      spans.push({ from: +frame, to: +frame + length * fps });
    }
  }
  for (const p of def.children) {
    const id = p.symbol + "Audio", sound = scene.sounds?.[id];
    if (!sound || p.hidden || p.sync === "single") continue;
    const [from, last] = p.show;
    const offset = ((p.start ?? 1) - 1) / fps;
    if (offset >= sound.duration) continue;
    const duration = (last + 1 - from) / fps;
    const loop = p.sync === "loop";
    const end = loop ? offset + duration : Math.min(offset + duration, sound.duration);
    const to = from + (end - offset) * fps;
    if (spans.some((span) => (!span.id || span.id === id) &&
      span.from < to - 1e-6 && span.to > from + 1e-6)) {
      warnings.add("Kept existing audio over " + p.name + ". Soundtrack available in Library.");
      continue;
    }
    const cue = {
      id, layer: "Video · " + p.name, mode: "stream", volume: 1,
      start: loop ? 0 : offset,
      end: loop ? sound.duration : end,
      plays: loop ? Math.ceil(end / sound.duration) : 1,
    };
    if (loop) cue.segment = [offset, end];
    def.cues ??= {};
    const existing = def.cues[from];
    def.cues[from] = existing ? [].concat(existing, cue) : cue;
    spans.push({ id, from, to });
  }
}

export { libraryMedia, imageSize, readSoundData, soundAsset, readSoundCue, videoReader, videoCues };
