// Compare rendered movies locally without loading a movie's worth of pixels
// into memory. The CLI returns 1 for a difference and 2 for a failed decode.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { statSync } from "node:fs";

function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function probe(file) {
  if (!statSync(file).isFile()) throw Error("Expected a local movie file");
  const args = ["-v", "error", "-protocol_whitelist", "file"];
  const { streams } = JSON.parse(
    run("ffprobe", [
      ...args,
      "-show_entries",
      "stream=codec_type,width,height,start_time,duration,channels,sample_rate,channel_layout",
      "-of",
      "json",
      file,
    ]),
  );
  const picture = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  if (!picture) throw Error("No video stream in " + file);
  const timing = JSON.parse(
    run("ffprobe", [
      ...args,
      "-select_streams",
      "v:0",
      "-show_frames",
      "-show_entries",
      "frame=best_effort_timestamp_time,duration_time,pkt_duration_time",
      "-of",
      "json",
      file,
    ]),
  ).frames;
  const hash = (options) =>
    run("ffmpeg", [
      ...args,
      "-xerror",
      "-i",
      file,
      ...options,
      "-f",
      "framehash",
      "-hash",
      "sha256",
      "-",
    ])
      .split("\n")
      .filter((row) => /^\d+,/.test(row))
      .map((row) => {
        const fields = row.split(",").map((v) => v.trim());
        return {
          hash: fields[5],
          bytes: Number(fields[4]),
          pts: Number(fields[2]),
        };
      });
  const frames = hash([
    "-map",
    "0:v:0",
    "-fps_mode",
    "passthrough",
    "-pix_fmt",
    "rgba",
    "-c:v",
    "rawvideo",
    "-threads:v",
    "1",
  ]);
  if (!frames.length || timing.length !== frames.length)
    throw Error("Incomplete video frame timestamps");
  const samples = audio
    ? hash([
        "-map",
        "0:a:0",
        "-af",
        "asetnsamples=n=1024:p=0",
        "-c:a",
        "pcm_f32le",
      ])
    : [];
  return { picture, audio, timing, frames, samples };
}

function differences(a, b, match) {
  const ranges = [];
  let count = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] && b[i] && match(a[i], b[i])) continue;
    count++;
    if (ranges.at(-1)?.[1] === i) ranges.at(-1)[1]++;
    else ranges.push([i + 1, i + 1]);
  }
  return { count, ranges };
}

export function compareMovies(reference, candidate) {
  const a = probe(resolve(reference)),
    b = probe(resolve(candidate));
  const changes = {};
  for (const [name, left, right] of [
    ["video", a.picture, b.picture],
    ["audio", a.audio, b.audio],
  ]) {
    if (JSON.stringify(left) !== JSON.stringify(right))
      changes[name] = [left ?? null, right ?? null];
  }
  const pixels = differences(a.frames, b.frames, (x, y) => x.hash === y.hash);
  const timing = differences(
    a.timing,
    b.timing,
    (x, y) =>
      x.best_effort_timestamp_time === y.best_effort_timestamp_time &&
      (x.duration_time ?? x.pkt_duration_time) ===
        (y.duration_time ?? y.pkt_duration_time),
  );
  const audio = differences(
    a.samples,
    b.samples,
    (x, y) => x.hash === y.hash && x.pts === y.pts,
  );
  const summary = (item) => ({
    frames: item.frames.length,
    samplesPerChannel: item.audio
      ? item.samples.reduce((n, s) => n + s.bytes, 0) /
        (4 * item.audio.channels)
      : 0,
  });
  return {
    equal:
      !Object.keys(changes).length &&
      !pixels.count &&
      !timing.count &&
      !audio.count,
    reference: summary(a),
    candidate: summary(b),
    streamDifferences: changes,
    pixelFrames: pixels,
    timingFrames: timing,
    audioBlocks: audio,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv.length !== 4)
      throw Error(
        "Usage: node tools/compare-movies.js reference.mov candidate.mov",
      );
    const report = compareMovies(...process.argv.slice(2));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.equal ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
