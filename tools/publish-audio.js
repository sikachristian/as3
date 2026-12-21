import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";

const run = promisify(execFile);
const formats = new Map([
  ["voice", ["22050", "1", "48k"]],
  ["balanced", ["44100", "2", "128k"]],
  ["high", ["44100", "2", "192k"]],
]);

async function compress(bytes, profile, dir) {
  if (profile === "source") return bytes;
  assert(formats.has(profile), "Unknown publish sound format");
  const [rate, channels, bitrate] = formats.get(profile);
  const raw = Buffer.from(bytes, "base64");
  assert(raw.length > 0 && raw.length <= 64 * 1024 * 1024, "Invalid publish sound size");
  const wav = raw.toString("ascii", 0, 4) === "RIFF";
  await writeFile(join(dir,"sound.bin"),raw);
  // Never pass a Library filename or project-provided codec to FFmpeg.
  await run("ffmpeg", [
    "-nostdin", "-v", "error", "-xerror", "-y", "-protocol_whitelist", "file",
    "-f", wav ? "wav" : "mp3", "-i", "sound.bin", "-map", "0:a:0",
    "-map_metadata", "-1", "-vn", "-c:a", "libmp3lame", "-ar", rate, "-ac", channels,
    "-b:a", bitrate, "-fs", "67108864", "-f", "mp3", "encoded.mp3",
  ], {cwd:dir, windowsHide:true, timeout:60000, killSignal:"SIGKILL", maxBuffer:65536});
  const data=await readFile(join(dir,"encoded.mp3"));
  assert(data.length > 0 && data.length < 67108864, "Published sound too large");
  return data.toString("base64");
}

// Operate on the private compiler copy. If one asset has two uses, retain
// its single voice identity for Start, Stop and script lookup.
export async function publishAudio(scene, settings, dir) {
  const streams=new Set(), events=new Set();
  for (const def of Object.values(scene.symbols)) {
    for (const cue of Object.values(def.cues ?? {}).flat()) {
      if (typeof cue === "number" || cue.mode === "stop") continue;
      (cue.mode === "stream" ? streams : events).add(cue.id);
    }
  }
  let total=0;
  for (const [id,sound] of Object.entries(scene.sounds)) {
    const original=sound.bytes;
    const override=Object.hasOwn(settings.assets,id) && settings.assets[id];
    const stream=override || settings.stream;
    const event=override || settings.event;
    const primary=streams.has(id) && !events.has(id) ? stream : event;
    sound.bytes=await compress(original,primary,dir);
    delete sound.streamBytes;
    if (streams.has(id) && primary !== stream)
      sound.streamBytes=await compress(original,stream,dir);
    total+=sound.bytes.length+(sound.streamBytes?.length ?? 0);
    assert(total<=96*1024*1024,"Reduce published audio size");
  }
}
