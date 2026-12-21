import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { crc32 } from "node:zlib";

const limit = 256 * 1024 * 1024;
const signature = Buffer.from("89504e470d0a1a0a", "hex");
const run = promisify(execFile);
function check(ok) {
  if (!ok) throw Error("Invalid or oversized MP4 export data");
}

// Accept canvas RGB/RGBA PNGs only. Check every frame before handing the
// stream to a decoder. Skip ancillary metadata, including color profiles.
function frames(body, offset, width, height, count) {
  const pieces = [];
  let chunks = 0;
  for (let n = 0; n < count; n++) {
    check(body.subarray(offset, offset + 8).equals(signature));
    pieces.push(signature);
    offset += 8;
    let first = true,
      pixels = false;
    for (;;) {
      check(++chunks <= 100000 && offset + 12 <= body.length);
      const size = body.readUInt32BE(offset);
      const end = offset + 12 + size;
      check(
        end <= body.length &&
          crc32(body.subarray(offset + 4, end - 4)) ===
            body.readUInt32BE(end - 4),
      );
      const kind = body.toString("latin1", offset + 4, offset + 8);
      const data = offset + 8;
      if (first) {
        check(
          kind === "IHDR" &&
            size === 13 &&
            body.readUInt32BE(data) === width &&
            body.readUInt32BE(data + 4) === height &&
            body[data + 8] === 8 &&
            [2, 6].includes(body[data + 9]) &&
            body.readUIntBE(data + 10, 3) === 0,
        );
        first = false;
      } else if (kind === "IDAT") {
        pixels ||= size > 0;
      } else if (kind === "IEND") {
        check(size === 0 && pixels);
      } else {
        check(
          /^[a-z][A-Za-z]{3}$/.test(kind) &&
            !["acTL", "fcTL", "fdAT"].includes(kind),
        );
        offset = end;
        continue;
      }
      pieces.push(body.subarray(offset, end));
      offset = end;
      if (kind === "IEND") break;
    }
  }
  check(offset === body.length);
  return pieces;
}

// One local export at a time bounds aggregate encoder CPU and temporary disk.
let running = false;
export async function encodeMP4(body, alpha = false, gif = null, milliseconds) {
  if (running) throw Error("An MP4 export is already running");
  check(Buffer.isBuffer(body) && body.length >= 24 && body.length <= limit);
  const width = body.readUInt32BE(0),
    height = body.readUInt32BE(4);
  const count = body.readUInt32BE(8),
    audio = body.readUInt32BE(12);
  const fps = body.readDoubleBE(16);
  const ms = Number(milliseconds);
  if (milliseconds !== undefined) {
    check(Number.isInteger(ms) && ms > 0 && ms <= 600000);
    check(ms * fps > (count - 1) * 1000 && ms <= count * 1000 / fps + (gif ? 20 : 1e-6));
    if (gif) check(ms >= 20 && ms % 10 === 0);
  }
  const duration = ms ? ms / 1000 : count / fps;
  check(
    width &&
      height &&
      width <= 8192 &&
      height <= 8192 &&
      width * height <= 16777216 &&
      count &&
      count <= 2000 &&
      width * height * count <= 2e9 &&
      fps >= 1 &&
      fps <= 120 &&
      duration <= 600,
  );
  check(
    24 + audio < body.length &&
      audio % 4 === 0 &&
      (!audio || Math.abs(audio / 4 - duration * 44100) <= 1),
  );
  if (gif) check(!audio && fps <= 50);
  const images = frames(body, 24 + audio, width, height, count);
  running = true;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "as3-mp4-"));
    await writeFile(join(dir, "frames.png"), images);
    if (audio)
      await writeFile(join(dir, "audio.pcm"), body.subarray(24, 24 + audio));
    // Fixed private filenames, demuxers and decoders. No URLs, shell,
    // playlists, imported paths or user-supplied options reach FFmpeg.
    await run(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-filter_threads",
        "1",
        "-protocol_whitelist",
        "file",
        "-f",
        "image2pipe",
        "-c:v",
        "png",
        "-threads",
        "1",
        "-max_pixels",
        // Older decoders also count aligned rows and scratch buffers here.
        // The PNG headers above must already match the stage exactly.
        String(32 * 1024 * 1024),
        "-framerate",
        String(fps),
        "-i",
        "frames.png",
        ...(audio
          ? [
              "-protocol_whitelist",
              "file",
              "-f",
              "s16le",
              "-ar",
              "44100",
              "-ac",
              "2",
              "-i",
              "audio.pcm",
            ]
          : []),
        "-map",
        "0:v:0",
        ...(audio
          ? [
              "-map",
              "1:a:0",
              "-c:a",
              ...(alpha ? ["pcm_s16le"] : ["aac", "-b:a", "160k"]),
            ]
          : ["-an"]),
        ...(gif
          ? [
              // Per-frame palettes avoid buffering the entire animation.
              "-vf",
              "split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1:dither=sierra2_4a",
              "-c:v", "gif", "-loop", gif.loop ? "0" : "-1",
              "-gifflags", "-offsetting-transdiff",
              ...(ms ? ["-final_delay", String(ms / 10 - Math.round((count - 1) * 100 / fps))] : []),
            ]
          : alpha
          ? ["-c:v", "png", "-pix_fmt", "rgba", "-threads:v", "2"]
          : [
              "-vf",
              "pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:black",
              "-c:v",
              "libx264",
              "-threads:v",
              "2",
              "-preset",
              "veryfast",
              "-crf",
              "18",
              "-pix_fmt",
              "yuv420p",
            ]),
        // Keep the authored presentation times. A fixed-duration export
        // shortens just the final packet, even for a fractional frame rate.
        ...(ms && !gif ? [
          "-bf", "0", "-enc_time_base:v", "1:1000000",
          "-fps_mode", "passthrough",
          "-bsf:v", "setts=duration=if(eq(N\\," + (count - 1) + ")\\," + ms * 1000 + "-PTS\\,DURATION)",
          "-movie_timescale", "1000000", "-video_track_timescale", "1000000",
        ] : []),
        ...(gif ? [] : ["-movflags", "+faststart"]),
        "-fs",
        String(limit),
        "-f",
        gif ? "gif" : alpha ? "mov" : "mp4",
        "movie.bin",
      ],
      {
        cwd: dir,
        windowsHide: true,
        timeout: 120000,
        killSignal: "SIGKILL",
        maxBuffer: 65536,
        windowsHide: true,
      },
    );
    const file = join(dir, "movie.bin");
    const { size } = await stat(file);
    check(size > 0 && size < limit);
    return await readFile(file);
  } catch (error) {
    if (error.code === "ENOENT")
      throw Error("Install FFmpeg with libx264 and AAC to export MP4");
    throw Error(
      "MP4, GIF or QuickTime encoding failed. Check FFmpeg support, input frames and export limits.",
      { cause: error },
    );
  } finally {
    running = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
