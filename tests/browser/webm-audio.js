import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { wave } from "../audio.js";

export async function checkWebMAudio(page, upload, click, download) {
  const stream = {
    mode: "stream",
    id: "tone",
    start: 0.1,
    end: 0.3,
    plays: 1,
    volume: 1,
  };
  const doc = {
    name: "Stereo",
    main: "package { public class Main {} }",
    actions: {},
    scene: {
      version: 1,
      width: 80,
      height: 40,
      fps: 10,
      root: "app",
      sounds: {
        tone: {
          name: "tone.wav",
          duration: 1,
          peaks: [],
          bytes: wave().toString("base64"),
        },
      },
      symbols: {
        app: {
          frames: 6,
          art: [["rect", 0, 0, 80, 40, "#000000"]],
          cues: { 1: { ...stream, pan: -1 }, 4: { ...stream, pan: 1 } },
          children: [
            {
              name: "box",
              symbol: "tile",
              keys: { 1: { visible: true, x: 0 }, 4: { visible: true, x: 40 } },
            },
          ],
        },
        tile: {
          frames: 1,
          w: 20,
          h: 20,
          art: [["rect", 0, 0, 20, 20, "#ff0000"]],
        },
      },
    },
  };
  await upload(doc);
  const options = async () => {
    await page.click("#exportMp4", { button: "right" });
    await page.selectOption("#movieFormat", "webm");
    await page.fill("#movieFirst", "4");
    await page.fill("#movieCount", "13");
  };
  const probe = async (file) =>
    JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        await file.path(),
      ]),
    );
  const quick = await download("videoExport");
  const { streams, format } = await probe(quick);
  assert.deepEqual(
    streams.map((s) => s.codec_name),
    ["vp8", "opus"],
  );
  assert.equal(+format.duration, 0.6);
  assert.equal(streams[1].channels, 2);
  assert.equal(+streams[1].sample_rate, 48000);
  await options();
  const movie = await download("movieRender");
  assert.equal(movie.suggestedFilename(), "Stereo.webm");
  assert.equal(+(await probe(movie)).format.duration, 1.3);
  const decode = async (...args) =>
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      await movie.path(),
      ...args,
      "-",
    ]);
  const pcm = await decode("-f", "s16le");
  assert.equal(pcm.length, 13 * 4800 * 4);
  const loud = (frame, channel) => {
    let peak = 0;
    for (let i = 1000; i < 3800; i++)
      peak = Math.max(
        peak,
        Math.abs(pcm.readInt16LE((frame * 4800 + i) * 4 + channel * 2)),
      );
    return peak > 2500;
  };
  const video = await decode("-f", "rawvideo", "-pix_fmt", "rgb24");
  assert.equal(video.length, 13 * 80 * 40 * 3);
  for (let f = 0; f < 13; f++) {
    assert.equal(loud(f, 0), [3, 4].includes(f % 6));
    assert.equal(loud(f, 1), [0, 1].includes(f % 6));
    assert.equal(video[3 * (f * 80 * 40 + 10 * 80 + 50)] > 180, f % 6 < 3);
  }
  await options();
  await page.uncheck("#movieSound");
  assert.equal((await probe(await download("movieRender"))).streams.length, 1);
  // A nonintegral Opus packet count must trim to the video duration.
  doc.scene.fps = 12;
  await upload(doc);
  await options();
  const fraction = await download("movieRender");
  const decoded = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    await fraction.path(),
    "-f",
    "s16le",
    "-",
  ]);
  assert.equal(decoded.length, 13 * 4000 * 4);
  const seek = await page.evaluate(
    async (base64) => {
      const video = document.createElement("video");
      const ready = new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = reject;
      });
      video.src = "data:video/webm;base64," + base64;
      await ready;
      const g = new OffscreenCanvas(80, 40).getContext("2d");
      const red = async (time) => {
        const done = new Promise((resolve) => (video.onseeked = resolve));
        video.currentTime = time;
        await done;
        g.drawImage(video, 0, 0);
        return g.getImageData(50, 10, 1, 1).data[0] > 180;
      };
      return [await red(1.04), await red(0.35)];
    },
    (await readFile(await fraction.path())).toString("base64"),
  );
  assert.deepEqual(seek, [true, false]);
  await page.evaluate(() => {
    window.savedAudioEncoder = window.AudioEncoder;
    window.AudioEncoder = undefined;
  });
  try {
    await click("videoExport");
    await page.getByText(/Opus encoding is unavailable/).waitFor();
    await page.evaluate(() => {
      window.AudioEncoder = class {
        static isConfigSupported() {
          return { supported: true };
        }
        constructor({ error, output }) {
          this.output = output;
          this.error = error;
        }
        configure() {}
        encode() {}
        flush() {
          this.state = "closed";
          this.error(new Error("Opus rejected"));
          throw Error("closed");
        }
      };
    });
    await click("videoExport");
    await page.getByText(/WebM export failed. Opus rejected/).waitFor();
    await page.evaluate(() => {
      window.AudioEncoder.prototype.flush = function () {
        throw Error("unexpected failure");
      };
      window.AudioEncoder.prototype.close = function () {};
    });
    await click("videoExport");
    await page.getByText(/WebM export failed. unexpected failure/).waitFor();
    await page.evaluate(() => {
      window.AudioEncoder.prototype.flush = function () {
        this.output(
          { byteLength: 1, timestamp: 0, copyTo() {} },
          { decoderConfig: { description: new ArrayBuffer(19) } },
        );
      };
    });
    await click("videoExport");
    await page.getByText(/Opus audio ended before the final frame/).waitFor();
    delete doc.scene.symbols.app.cues;
    await upload(doc);
    assert.equal(
      (await probe(await download("videoExport"))).streams.length,
      1,
    );
    // Reject a video missing frames instead of publishing a partial track.
    await page.evaluate(() => {
      window.savedVideoEncoder = window.VideoEncoder;
      window.VideoEncoder = class {
        configure() {}
        encode() {}
        flush() {}
        close() {}
      };
    });
    try {
      await click("videoExport");
      await page.getByText(/Reduce the video length or dimensions/).waitFor();
    } finally {
      await page.evaluate(() => {
        window.VideoEncoder = window.savedVideoEncoder;
        delete window.savedVideoEncoder;
      });
    }
  } finally {
    await page.evaluate(() => {
      window.AudioEncoder = window.savedAudioEncoder;
      delete window.savedAudioEncoder;
    });
  }
  await click("projects");
}
