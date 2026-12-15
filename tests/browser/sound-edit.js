import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

function recording(seconds, base = 1000) {
  const b = Buffer.alloc(44 + 44100 * 2 * seconds);
  wave().copy(b, 0, 0, 44);
  b.writeUInt32LE(b.length - 8, 4);
  b.writeUInt32LE(44100, 24);
  b.writeUInt32LE(88200, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < 44100 * seconds; i++)
    b.writeInt16LE(base + Math.floor(i / 10), 44 + i * 2);
  return b;
}
export async function checkSoundEdit(page, upload, click, download) {
  const cue = {
    id: "bed",
    mode: "stream",
    start: 0,
    end: 3,
    volume: 1,
    plays: 1,
    pan: -0.25,
    envelope: [
      [0, 1, 0.25],
      [0.5, 0.4, 0.75],
      [1, 0.8, 1],
    ],
  };
  const libraryCue = { ...cue, start: 0.25, end: 0.75, mode: "event" };
  const source = {
    name: "original.wav",
    duration: 3,
    peaks: Array(128).fill(0.35),
    bytes: recording(3).toString("base64"),
  };
  const project = {
    name: "Sound edits",
    main: "package { public class Main {} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      fps: 24,
      width: 80,
      height: 60,
      symbols: {
        app: { frames: 96, children: [], cues: { 1: cue } },
        other: { frames: 3, cues: { 2: libraryCue } },
        empty: { frames: 1 },
      },
      sounds: { bed: source },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const seek = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  const uses = async (n) =>
    assert.equal(await page.textContent("#soundUses"), "Cue uses · " + n);
  const replace = async (seconds) =>
    page.setInputFiles("#replaceSound", {
      name: "new.wav",
      mimeType: "audio/wav",
      buffer: recording(seconds, 4000),
    });
  const closed = () =>
    page.locator("#soundDialog").waitFor({ state: "hidden" });
  await upload(project);
  await seek(25);
  await click("audio");
  await uses(2);
  await click("splitSound");
  await click("undo");
  assert.deepEqual((await save()).scene.symbols.app.cues, { 1: cue });
  await click("redo");
  await click("audio");
  await uses(3);
  for (const invalid of ["", "0", "97", "1"]) {
    await page.fill("#moveSoundFrame", invalid);
    await click("moveSound");
    await page.getByText(/Choose an empty sound frame/).waitFor();
  }
  await page.fill("#moveSoundFrame", "49");
  await click("moveSound");
  await click("undo");
  assert.equal(await page.inputValue("#frame"), "25");
  await click("redo");
  assert.equal(await page.inputValue("#frame"), "49");
  const moved = await save();
  const cues = moved.scene.symbols.app.cues;
  assert.deepEqual(cues, {
    1: { ...cue, segment: [0, 1] },
    49: { ...cue, segment: [1, 3] },
  });
  const report = await page.evaluate(
    async ({ before, after }) => {
      const { movieAudio } = await import("/movie-audio.js");
      const { createPlayer } = await import("/player.js");
      const [a, b] = await Promise.all([movieAudio(before), movieAudio(after)]);
      const samples = (pcm) => new DataView(pcm.buffer);
      const v = samples(a),
        w = samples(b);
      let maxError = 0;
      for (let i = 0; i < 44100 * 4; i += 2) {
        for (const pos of [i, 44100 * 4 + i, 44100 * 8 + i]) {
          const value = v.getInt16(pos, true);
          maxError = Math.max(
            maxError,
            Math.abs(
              w.getInt16(pos + (pos >= 44100 * 4 ? 44100 * 4 : 0), true) -
                value,
            ),
          );
        }
      }
      const starts = [];
      const orig = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts.push(args);
        return orig.apply(this, args);
      };
      const container = document.createElement("div");
      const player = await createPlayer({
        container,
        autoplay: true,
        project: { scene: after, link: ({ flash }) => flash.display.MovieClip },
      });
      try {
        player.setMuted(true);
        container.querySelector("canvas").click();
        starts.length = 0;
        for (const n of [1, 25, 49, 61]) {
          player.root.gotoAndPlay(n);
          player.redraw();
        }
      } finally {
        player.destroy();
        AudioBufferSourceNode.prototype.start = orig;
      }
      return {
        maxError,
        starts,
        gap: b.slice(44100 * 4, 44100 * 8).some(Boolean),
      };
    },
    { before: project.scene, after: moved.scene },
  );
  assert(
    report.maxError <= 2,
    "Resumed waveform and envelope must match the unsplit source",
  );
  assert.equal(report.gap, false);
  assert.deepEqual(report.starts, [
    [0, 0, 1],
    [0, 1, 2],
    [0, 1.5, 1.5],
  ]);
  await seek(25);
  await click("audio");
  assert(await page.isHidden("#splitSound"));
  await page.keyboard.press("Escape");
  await seek(49);
  await click("audio");
  await page.fill("#sound-end", "2");
  await click("assignSound");
  await page.getByText(/too short for this split/).waitFor();
  await page.fill("#sound-end", "3");
  await click("soundPlay");
  await click("soundStop");
  await click("assignSound");
  await click("audio");
  // An earlier replacement must not update the library if the selection
  // changes during decode, even when that decode eventually fails.
  for (const fail of [true, false]) {
    await page.evaluate(() => {
      const pending = Promise.withResolvers();
      const proto = OfflineAudioContext.prototype;
      const original = proto.decodeAudioData;
      window.pendingReplacement = pending;
      proto.decodeAudioData = function () {
        proto.decodeAudioData = original;
        pending.started = true;
        return pending.promise;
      };
    });
    await replace(4);
    await page.waitForFunction(() => window.pendingReplacement.started);
    await page.dispatchEvent("#sounds", "change");
    await page.evaluate(async (fail) => {
      const pending = window.pendingReplacement;
      if (fail) pending.reject(new Error("Discarded replacement"));
      else
        pending.resolve(new AudioBuffer({ length: 44100, sampleRate: 44100 }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      delete window.pendingReplacement;
    }, fail);
    assert.match(await page.textContent("#soundStatus"), /original.wav/);
  }
  await replace(2);
  await page.getByText(/too short for an existing trim/).waitFor();
  await replace(4);
  await closed();
  await click("undo");
  assert.equal((await save()).scene.sounds.bed.name, "original.wav");
  await click("redo");
  const changed = await save();
  assert.equal(changed.scene.sounds.bed.name, "new.wav");
  assert.equal(changed.scene.sounds.bed.duration, 4);
  assert.deepEqual(changed.scene.symbols.app.cues, cues);
  assert.deepEqual(changed.scene.symbols.other.cues[2], libraryCue);
  await click("projects");
  await upload(changed);
  await seek(49);
  await click("audio");
  await uses(3);
  await click("removeSound");
  await click("undo");
  await click("audio");
  await uses(3);
  await page.keyboard.press("Escape");
  await click("redo");
  await click("audio");
  await uses(2);
  await replace(2);
  await closed();
  const short = await save();
  assert.equal(short.scene.sounds.bed.duration, 2);
  assert.deepEqual(short.scene.symbols.app.cues, {
    1: { ...cue, end: 2, segment: [0, 1] },
  });
  assert.deepEqual(short.scene.symbols.other.cues[2], libraryCue);
  await click("projects");
}
