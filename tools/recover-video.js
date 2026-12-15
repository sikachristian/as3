// node tools/recover-video.js source.as3studio converted.as3studio
// FFmpeg is optional. Only decode the silent, VP6
// stream emitted by binary-video.js. Never resolve links inside the project.
import { execFile } from "node:child_process";
import { open, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const limit = 32 * 1024 * 1024;
function check(ok, message = "Invalid recovered VP6 video") {
  if (!ok) throw Error(message);
}
function timeline(input, source) {
  const { fps, frames, packets } = source;
  check(input.subarray(0, 13).toString("hex") === "464c5601010000000900000000");
  const slots = [];
  for (let pos = 13; pos < input.length;) {
    check(
      pos + 18 <= input.length &&
        input[pos] === 9 &&
        input.readUIntBE(pos + 8, 3) === 0,
    );
    const size = input.readUIntBE(pos + 1, 3);
    const time = input.readUIntBE(pos + 4, 3) + input[pos + 7] * 0x1000000;
    const slot = Math.round((time * fps) / 1000);
    check(
      size >= 3 &&
        pos + 15 + size <= input.length &&
        input.readUInt32BE(pos + 11 + size) === 11 + size,
    );
    check(
      slots.length < packets &&
        slot < frames &&
        Math.round((slot * 1000) / fps) === time,
    );
    check(
      slots.length
        ? slot > slots.at(-1)
        : slot === 0 && input[pos + 11] === 0x14,
    );
    check(input[pos + 11] === 0x14 || input[pos + 11] === 0x24);
    slots.push(slot);
    pos += 15 + size;
  }
  check(slots.length === packets);
  return slots;
}
async function decode(input, source) {
  const { width, height, packets } = source;
  const area = Math.ceil(width / 16) * Math.ceil(height / 16) * 256;
  const job = promisify(execFile)(
    "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-xerror",
      "-protocol_whitelist",
      "pipe",
      "-max_pixels",
      String(area),
      "-threads",
      "1",
      "-c:v",
      "vp6f",
      "-f",
      "flv",
      "-i",
      "pipe:0",
      "-map",
      "0:v:0",
      "-an",
      "-fps_mode",
      "passthrough",
      "-frames:v",
      String(packets),
      "-c:v",
      "png",
      "-threads",
      "1",
      "-pred",
      "mixed",
      "-compression_level",
      "9",
      "-f",
      "image2pipe",
      "pipe:1",
    ],
    {
      encoding: "buffer",
      maxBuffer: limit,
      timeout: 60000,
      killSignal: "SIGKILL",
      shell: false,
    },
  );
  // Early decoder exit can close the pipe before the write completes.
  job.child.stdin.on("error", () => {}).end(input);
  try {
    return (await job).stdout;
  } catch (error) {
    throw Error(
      error.code === "ENOENT"
        ? "Install FFmpeg on PATH to recover video."
        : "FFmpeg could not decode the recovered VP6 stream.",
      { cause: error },
    );
  }
}
function pngFrames(bytes, { width, height, packets }) {
  const images = [];
  let pos = 0;
  while (pos < bytes.length) {
    const start = pos;
    check(
      images.length < packets &&
        pos + 33 <= bytes.length &&
        bytes.subarray(pos, pos + 16).toString("hex") ===
          "89504e470d0a1a0a0000000d49484452",
    );
    check(
      bytes.readUInt32BE(pos + 16) === width &&
        bytes.readUInt32BE(pos + 20) === height,
    );
    pos += 8;
    while (true) {
      check(pos + 12 <= bytes.length);
      const size = bytes.readUInt32BE(pos),
        type = bytes.toString("ascii", pos + 4, pos + 8);
      pos += 12 + size;
      check(pos <= bytes.length);
      if (type === "IEND") break;
    }
    images.push(bytes.toString("base64", start, pos));
  }
  check(images.length === packets, "Incomplete FFmpeg output");
  return images;
}
function available(prefix, used) {
  let id = prefix,
    n = 2;
  while (used(id)) id = prefix + n++;
  return id;
}

export async function recoverVideo(doc, decoder = decode) {
  check(
    Array.isArray(doc.legacy?.videos) &&
      doc.legacy.videos.length &&
      doc.legacy.videos.length <= 16,
    "No supported recovered video or too many streams",
  );
  const result = structuredClone(doc);
  const {
    scene: { fps, symbols },
    legacy,
  } = result;
  check(Number.isInteger(fps) && fps >= 1 && fps <= 120);
  check(!legacy.convertedVideos, "Video already converted");
  const converted = new Map();
  let pixels = 0,
    total = 0;
  for (const source of legacy.videos) {
    const {
      id,
      width: w,
      height: h,
      frames: count,
      fps: rate,
      packets,
      bytes,
    } = source;
    check(typeof id === "string" && id && !converted.has(id));
    check(
      [w, h, count, packets].every((n) => Number.isInteger(n) && n > 0) &&
        w <= 4080 &&
        h <= 4080 &&
        count <= 65536 &&
        packets <= count &&
        Number.isFinite(rate) &&
        rate >= 1 &&
        rate <= 120,
    );
    const frames = Math.ceil((count * fps) / rate);
    pixels += Math.max(frames, packets) * w * h;
    check(
      frames <= 240 && pixels <= 32000000,
      "Exceeds Studio video frame or pixel budget",
    );
    check(
      typeof bytes === "string" &&
        bytes.length <= limit &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(bytes),
    );
    const input = Buffer.from(bytes, "base64");
    const slots = timeline(input, source);
    const images = pngFrames(await decoder(input, source), source);
    const video = [];
    let index = 0;
    for (let i = 0; i < frames; i++) {
      while (index + 1 < slots.length && slots[index + 1] * fps <= i * rate)
        index++;
      total += images[index].length;
      check(total <= limit, "Embedded video exceeds the project size budget");
      video.push(images[index]);
    }
    const key = available("recoveredVideo", (name) =>
      Object.hasOwn(symbols, name),
    );
    symbols[key] = {
      kind: "video",
      title: "Recovered video " + (converted.size + 1),
      frames,
      video,
      w,
      h,
      registration: { sync: "once" },
    };
    converted.set(id, key);
  }
  const placements = legacy.videoPlacements ?? [];
  check(Array.isArray(placements) && placements.length <= 4096);
  for (const {
    id,
    symbol,
    frame,
    x,
    y,
    scaleX,
    scaleY,
    rotation,
  } of placements) {
    const key = converted.get(id);
    check(
      key && Object.hasOwn(symbols, symbol),
      "Missing recovered video or parent symbol",
    );
    const parent = symbols[symbol];
    check(
      [x, y, scaleX, scaleY, rotation].every(Number.isFinite) &&
        Number.isInteger(frame) &&
        frame > 0,
    );
    const last = frame + symbols[key].frames - 1;
    check(last <= 1e6 && Number.isInteger(parent.frames));
    parent.frames = Math.max(parent.frames, last);
    const items = (parent.children ??= []);
    const name = available("video", (n) =>
      items.some((item) => item.name === n),
    );
    items.push({
      name,
      symbol: key,
      x,
      y,
      scaleX,
      scaleY,
      rotation,
      sync: "once",
      show: [frame, last],
    });
  }
  legacy.convertedVideos = Object.fromEntries(converted);
  return result;
}

export async function recoverVideoFile(input, output, decoder = decode) {
  const file = await open(input, "r");
  let doc;
  try {
    const info = await file.stat();
    check(
      info.isFile() && info.size <= limit,
      "Expected a local Studio project up to 32 MiB",
    );
    doc = JSON.parse(await file.readFile("utf8"));
  } finally {
    await file.close();
  }
  const data = JSON.stringify(await recoverVideo(doc, decoder));
  check(Buffer.byteLength(data) <= 2 * limit, "Output exceeds 64 MiB");
  await writeFile(output, data, { flag: "wx" });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [input, output, ...extra] = process.argv.slice(2);
    check(
      input &&
        output &&
        !extra.length &&
        [input, output].every((p) => /\.as3studio$/i.test(p)),
      "Usage: node tools/recover-video.js input.as3studio output.as3studio",
    );
    await recoverVideoFile(input, output);
    console.log("Saved recovered video to", output);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
