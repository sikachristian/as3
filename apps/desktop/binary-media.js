import { readBinaryVideo } from "./binary-video.js";
import { utf16, view } from "./binary-container.js";
import { stringAt } from "./binary-records.js";

// Recognize Flash 8 PCM streams only when the sound header and sample
// count match. Retain sample bytes, channel order and rate.
export function readPcm(b, key, raw) {
  if (!raw || !raw.length || raw.length > 16000000) return;

  for (let i = 4; i < b.length - 12; i++) {
    if (
      b[i] !== 77 ||
      b[i - 1] !== key.length ||
      utf16.decode(b.subarray(i, i + 2 * key.length)) !== key
    )
      continue;
    const at = i + 2 * key.length,
      name = stringAt(b, at);
    const path = at + 4 + 2 * b[at + 3] + 2;
    if (!/\.wav$/i.test(name) || !stringAt(b, path)) continue;
    const header = path + 4 + 2 * b[path + 3] + 97;
    if (header + 6 > b.length || ![14, 15].includes(b[header])) continue;
    const channels = b[header] - 13,
      samples = view(b).getUint32(header + 2, true);
    if (samples * channels * 2 !== raw.length) continue;
    const count = samples,
      wav = new Uint8Array(44 + raw.length),
      data = view(wav),
      source = view(raw);
    wav.set(new TextEncoder().encode("RIFF    WAVEfmt "));
    wav.set([100, 97, 116, 97], 36);
    for (const [offset, value] of [
      [4, wav.length - 8],
      [16, 16],
      [24, 44100],
      [28, 88200 * channels],
      [40, raw.length],
    ])
      data.setUint32(offset, value, true);
    for (const [offset, value] of [
      [20, 1],
      [22, channels],
      [32, 2 * channels],
      [34, 16],
    ])
      data.setUint16(offset, value, true);
    const peaks = Array(128).fill(0);
    wav.set(raw, 44);
    for (let j = 0; j < count; j++) {
      const bin = Math.floor((j * peaks.length) / count);
      for (let k = 0; k < channels; k++)
        peaks[bin] = Math.max(
          peaks[bin],
          Math.abs(source.getInt16((j * channels + k) * 2, true)) / 32768,
        );
    }
    return { name, duration: count / 44100, peaks, bytes: encodeBytes(wav) };
  }
}

export function recoverMedia({
  files,
  limits,
  symbols,
  index,
  allowance,
  unresolved,
}) {
  let omitted = 0;
  const sounds = {},
    videos = [];
  let soundBytes = 0;
  // Media IDs are the numeric part of the stream name. Newer files
  // append a timestamp. Keep unused library sounds as well as stage cues.
  let candidates = 0;
  for (const [key, raw] of files) {
    const match = /^(?:Media|M) (\d+)/.exec(key);
    if (!match) continue;
    // A valid PCM header and matching sample count take precedence over
    // signatures that can occur by chance in the first sample.
    if (++candidates > (limits.media ?? 512)) {
      omitted++;
      continue;
    }
    const asset = readPcm(files.get("Contents"), key, raw);
    if (asset) {
      if (
        soundBytes + asset.bytes.length >
        (limits.audioBytes ?? 32 * 1024 * 1024)
      ) {
        omitted++;
        continue;
      }
      sounds["sound" + match[1]] = asset;
      soundBytes += asset.bytes.length;
    } else if (raw[0] === 3 && raw[1] === 4) {
      const source = readBinaryVideo(raw);
      if (!source) {
        omitted++;
        continue;
      }
      const { flv, ...info } = source;
      videos.push({ ...info, id: match[1], bytes: encodeBytes(flv) });
    }
  }
  const fragments = [];
  let remaining = 16 * 1024 * 1024;
  for (const [key, raw] of files) {
    if (!key.startsWith("S")) continue;
    const id = "clip" + key.split(" ")[1];
    if (
      (!symbols[id] || unresolved.some((p) => p.owner === id)) &&
      raw.length <= remaining
    ) {
      fragments.push({ id, stream: key, bytes: encodeBytes(raw) });
      remaining -= raw.length;
    }
  }
  const slots = [...files.keys()]
    .filter((k) => k.startsWith("M "))
    .map((k) => k.split(" ")[1]);
  const videoPlacements = [];
  for (const placement of allowance.videoPlacements) {
    const match =
      videos.find((v) => v.id === String(placement.id)) ??
      videos.find((v) => v.id === slots[placement.id - 1]);
    if (
      match &&
      match.width === placement.width &&
      match.height === placement.height &&
      symbols[placement.symbol]
    )
      videoPlacements.push({ ...placement, id: match.id });
    else omitted++;
  }
  const cueRecords = [];
  for (const [symbol, { layers }] of index) {
    const target = symbols[symbol];

    for (const { row, label } of layers)
      for (const { sound, frame } of row) {
        if (!sound || frame > target.frames) continue;
        const id = "sound" + sound;
        cueRecords.push({ symbol, layer: label, frame, id });
        if (!sounds[id]) {
          omitted++;
          continue;
        }
        target.cues ??= {};
        if (target.cues[frame]) {
          omitted++;
          continue;
        }
        target.cues[frame] = {
          id,
          mode: "event",
          start: 0,
          end: sounds[id].duration,
          volume: 1,
          plays: 1,
        };
      }
  }
  return { sounds, videos, fragments, videoPlacements, cueRecords, omitted };
}

function encodeBytes(bytes) {
  let encoded = "";
  for (let j = 0; j < bytes.length; j += 32768)
    encoded += String.fromCharCode(...bytes.subarray(j, j + 32768));
  return btoa(encoded);
}

// ZIP entry paths are generated locally. Original names and inactive source
// stay in the manifest, never in executable files or archive paths.
export function recoveredFiles({ legacy, scene }) {
  const { videos, fragments, ...report } = legacy;
  const files = [],
    assets = [];
  function add(category, extension, data, info) {
    const path = category + "/" + (files.length + 1) + "." + extension;
    files.push([path, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
    assets.push({ path, ...info });
  }
  for (const [id, d] of Object.entries(scene.symbols))
    if (d.bitmap && /^bitmap\d+$/.test(id))
      add("images", d.bitmap.startsWith("/9j/") ? "jpg" : "png", d.bitmap, {
        id,
        title: d.title,
        width: d.w,
        height: d.h,
      });
  for (const [id, s] of Object.entries(scene.sounds))
    if (/^sound\d+$/.test(id))
      add("audio", "wav", s.bytes, { id, title: s.name, duration: s.duration });
  for (const { bytes, ...info } of videos) add("video", "flv", bytes, info);
  for (const { bytes, ...info } of fragments)
    add("unresolved", "bin", bytes, info);
  const manifest = JSON.stringify({ ...report, assets }, null, 2);
  files.push(["recovery.json", new TextEncoder().encode(manifest)]);
  return files;
}
