import { flvCues } from "./flv-cues.js";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const limit = 64 * 1024 * 1024;
const png = Buffer.from("89504e470d0a1a0a", "hex");

function demuxer(bytes) {
  if (bytes.toString("ascii", 0, 3) === "FLV") return "flv";
  if (bytes.toString("ascii", 4, 8) === "ftyp") return "mov";
  if (bytes.subarray(0, 4).toString("hex") === "1a45dfa3") return "matroska";
  throw Error("Select FLV, MP4, F4V or WebM footage.");
}

// Split only the local encoder's PNG output, never arbitrary uploaded PNGs.
function unpack(data) {
  const video = [];
  let w, h;
  for (let start = 0, end = 0; start < data.length; start = end) {
    if (!data.subarray(start, start + 8).equals(png))
      throw Error("Incomplete video frame.");
    const width = data.readUInt32BE(start + 16);
    const height = data.readUInt32BE(start + 20);
    w ??= width;
    h ??= height;
    if (
      width !== w ||
      height !== h ||
      Math.max(w, h) > 8192 ||
      video.length >= 1200 ||
      w * h * (video.length + 1) > 128000000
    )
      throw Error("Use a shorter clip or reduce the dimensions.");
    end = start + 8;
    do {
      const type = data.toString("ascii", end + 4, end + 8);
      end += data.readUInt32BE(end) + 12;
      if (end > data.length) throw Error("Incomplete video frame.");
      if (type === "IEND") break;
    } while (end < data.length);
    video.push(data.toString("base64", start, end));
  }
  if (!video.length) throw Error("No video frames found.");
  return { video, w, h };
}

function soundtrack(raw) {
  if (!raw.length)
    throw Error("No audio track found. Deselect Import soundtrack.");
  const wav = Buffer.alloc(44);
  wav.write("RIFF");
  wav.writeUInt32LE(raw.length + 36, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(44100, 24);
  wav.writeUInt32LE(176400, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(raw.length, 40);
  const peaks = Array(128).fill(0);
  for (let i = 0; i < raw.length; i += 4) {
    const j = Math.floor((i * 128) / raw.length);
    peaks[j] = Math.max(
      peaks[j],
      Math.abs(raw.readInt16LE(i)) / 32768,
      Math.abs(raw.readInt16LE(i + 2)) / 32768,
    );
  }
  return {
    duration: raw.length / 176400,
    peaks,
    bytes: Buffer.concat([wav, raw]).toString("base64"),
  };
}

let busy = false;
export async function importVideo(bytes, fps, audio) {
  if (busy) throw Error("Another video is decoding.");
  if (!(fps >= 1 && fps <= 120 && bytes.length <= limit))
    throw Error("Use 1–120 fps and a video under 64 MiB.");
  const format = demuxer(bytes);
  busy = true;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "studio-video-"));
    await writeFile(join(dir, "source"), bytes);
    // Fixed local input, no playlists, external data references or network.
    const args = [
      "-nostdin",
      "-v",
      "error",
      "-xerror",
      "-filter_threads",
      "1",
      "-protocol_whitelist",
      "file",
      "-threads",
      "2",
      "-max_pixels",
      "33554432",
      "-f",
      format,
      ...(format === "mov"
        ? ["-enable_drefs", "0", "-use_absolute_path", "0"]
        : []),
      "-i",
      "source",
    ];
    const decode = async (options) =>
      (
        await run("ffmpeg", [...args, ...options, "pipe:1"], {
          cwd: dir,
          windowsHide: true,
          encoding: "buffer",
          timeout: 60000,
          killSignal: "SIGKILL",
          maxBuffer: limit,
          windowsHide: true,
        })
      ).stdout;
    const result = unpack(
      await decode([
        "-map",
        "0:v:0",
        "-an",
        "-vf",
        "fps=" + fps + ":start_time=0:round=up",
        "-frames:v",
        "1201",
        "-pix_fmt",
        "rgba",
        "-c:v",
        "png",
        "-threads",
        "2",
        "-f",
        "image2pipe",
      ]),
    );
    if (format === "flv") result.embeddedCues = flvCues(bytes, fps, result.video.length);
    if (audio) {
      try {
        result.sound = soundtrack(await decode([
          "-map",
          "0:a:0",
          "-vn",
          "-t",
          String(result.video.length / fps),
          "-af",
          "aresample=async=1:first_pts=0",
          "-ac",
          "2",
          "-ar",
          "44100",
          "-f",
          "s16le",
        ]));
      } catch (error) {
        // An optional track must never prevent recovery of valid XFL video.
        if (audio !== "optional") throw error;
      }
    }
    return result;
  } catch (error) {
    if (error.code === "ENOENT")
      throw Error("Install FFmpeg to decode FLV and import soundtracks.");
    if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw Error("Use a shorter clip or reduce the dimensions.");
    if (error.stderr)
      throw Error(
        audio
          ? "Could not decode the movie and audio. Try deselecting Import soundtrack."
          : "Could not decode this movie.",
      );
    throw error;
  } finally {
    busy = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
