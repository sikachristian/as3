import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { wave } from "../audio.js";

export async function checkNestedAudio(page, upload, click, download) {
  const b = Buffer.alloc(44 + 44100 * 2);
  wave().copy(b, 0, 0, 44);
  b.writeUInt32LE(b.length - 8, 4);
  b.writeUInt32LE(44100, 24);
  b.writeUInt32LE(88200, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < 44100; i++)
    b.writeInt16LE(2000 * (1 + Math.floor(i / 4410)), 44 + 2 * i);
  const cue = {
    id: "tone",
    mode: "event",
    start: 0,
    end: 0.1,
    volume: 1,
    plays: 1,
  };
  const r = await page.evaluate(
    async ({ bytes, cue }) => {
      const { movieAudio } = await import("/movie-audio.js");
      const scene = (children, defs) => ({
        fps: 10,
        root: "root",
        sounds: { tone: { bytes } },
        includeHidden: false,
        symbols: { root: { frames: 4, children }, ...defs },
      });
      const sample = async (s, first = 1, count = 8) => {
        const pcm = await movieAudio(s, first, count);
        if (!pcm.length) return [];
        const v = new DataView(pcm.buffer);
        return Array.from({ length: count }, (_, i) =>
          Math.round(v.getInt16((i * 4410 + 2205) * 4, true) / 2000),
        );
      };
      const pulse = { frames: 3, cues: { 2: cue } };
      const pair = scene(
        [{ symbol: "wrapper" }, { symbol: "pulse", start: 2 }],
        {
          wrapper: { frames: 1, children: [{ symbol: "pulse" }] },
          pulse,
        },
      );
      const same = scene([{ symbol: "pulse" }, { symbol: "pulse" }], { pulse });
      const omitted = scene(
        [
          { symbol: "pulse", sync: "once" },
          { symbol: "pulse", guide: true },
          { symbol: "pulse", hidden: true },
          { symbol: "guide" },
          { symbol: "button" },
        ],
        {
          pulse,
          guide: { frames: 2, cues: { 1: { ...cue, guide: true } } },
          button: { frames: 4, stateButton: true, cues: { 2: cue } },
        },
      );
      const long = { ...cue, end: 0.6 };
      const start = { ...long, mode: "start" };
      const stop = { id: "tone", mode: "stop" };
      const stream = { ...long, mode: "stream" };
      const global = scene([{ symbol: "music" }, { symbol: "control" }], {
        music: { frames: 10, cues: { 1: long } },
        control: { frames: 10, cues: { 2: start, 4: stop, 5: start } },
      });
      // Initial entries visit the last child first, then the root's Stop.
      const initial = scene([{ symbol: "music" }], {
        music: { frames: 10, cues: { 1: long } },
      });
      initial.symbols.root.cues = { 1: stop };
      const scoped = scene(
        [{ symbol: "music", start: 2 }, { symbol: "other" }],
        {
          music: { frames: 5, cues: { 1: stream, 4: cue } },
          other: { frames: 11, cues: { 2: cue } },
        },
      );
      const oldStream = scene([{ symbol: "music", start: 4 }], {
        music: { frames: 5, cues: { 1: stream, 2: cue, 5: stream } },
      });
      const single = scene([{ symbol: "intro" }, { symbol: "frozen" }], {
        intro: { frames: 1, cues: { 1: cue } },
        frozen: { frames: 1, cues: { 1: stream } },
      });
      const carried = scene([{ symbol: "music" }], {
        music: {
          frames: 25,
          cues: { 1: { ...cue, end: 0.3, plays: 6 }, 2: 880 },
        },
      });
      const errors = [];
      for (const invalid of [
        scene([{ symbol: "root" }], {}),
        { ...same, fps: 120 },
      ]) {
        try {
          await movieAudio(invalid, 1, invalid.fps === 120 ? 80000 : 1);
        } catch (e) {
          errors.push(e.message);
        }
      }
      return {
        pair: await sample(pair),
        same: await sample(same, 3, 7),
        omitted: await sample(omitted),
        global: await sample(global),
        initial: await sample(initial),
        scoped: await sample(scoped),
        oldStream: await sample(oldStream),
        single: await sample(single),
        carried: await sample(carried, 15, 5),
        errors,
      };
    },
    { bytes: b.toString("base64"), cue },
  );
  assert.deepEqual(r, {
    pair: [1, 1, 0, 1, 1, 0, 1, 1],
    same: [0, 0, 2, 0, 0, 2, 0],
    omitted: [],
    global: [1, 2, 3, 0, 1, 2, 3, 4],
    initial: [],
    scoped: [2, 4, 1, 0, 1, 2, 3, 1],
    oldStream: [0, 1, 1, 1, 0, 0, 1, 1],
    single: [1, 0, 0, 0, 0, 0, 0, 0],
    carried: [3, 1, 2, 3, 0],
    errors: ["Recursive audio timeline", "Too many timeline sound cues"],
  });
  // A three-frame child must keep advancing through a four-frame root loop.
  // Decode both deliverables so an empty track or repeated root mix fails.
  const scene = {
    version: 1,
    width: 64,
    height: 32,
    fps: 10,
    root: "main",
    sounds: {
      tone: {
        name: "tone.wav",
        bytes: wave().toString("base64"),
        duration: 1,
        peaks: [],
      },
    },
    symbols: {
      main: {
        frames: 4,
        art: [["rect", 0, 0, 64, 32, "#113355"]],
        children: [{ name: "nested", symbol: "pulse" }],
      },
      pulse: { frames: 3, cues: { 2: cue }, art: [], children: [] },
    },
  };
  await upload({
    name: "Nested audio",
    scene,
    actions: {},
    main: "package { public class Main {} }",
  });
  // An otherwise silent parent must still audition the child.
  const preview = await page.evaluate(async () => {
    const proto = AudioBufferSourceNode.prototype;
    const original = proto.start;
    const play = document.getElementById("play");
    const heard = Promise.withResolvers();
    proto.start = function (...args) {
      if (this.context instanceof AudioContext)
        heard.resolve(this.buffer.getChannelData(0)[6615]);
      return original.apply(this, args);
    };
    try {
      play.click();
      return await Promise.race([heard.promise, new Promise((resolve) => setTimeout(() => resolve(0), 3000))]);
    } finally {
      play.click();
      proto.start = original;
    }
  });
  assert(preview > 0.03);
  for (const format of ["mov", "mp4"]) {
    await page.click("#exportMp4", { button: "right" });
    await page.selectOption("#movieFormat", format);
    await page.fill("#movieFirst", "3");
    await page.fill("#movieCount", "7");
    const movie = await download("movieRender");
    assert(movie.suggestedFilename().endsWith("." + format));
    const samples = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-i",
      await movie.path(),
      "-map",
      "0:a:0",
      "-ac",
      "1",
      "-ar",
      "44100",
      "-f",
      "s16le",
      "-",
    ]);
    const audible = Array.from({ length: 7 }, (_, i) => {
      let peak = 0;
      for (let n = 1200; n < 3200; n++)
        peak = Math.max(
          peak,
          Math.abs(samples.readInt16LE(2 * (4410 * i + n))),
        );
      return peak > 1000;
    });
    assert.deepEqual(audible, [false, false, true, false, false, true, false]);
  }
  await click("projects");
}
