import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkSoundMore(page, upload, click, download) {
  const bytes = Buffer.alloc(44 + 44100 * 2);
  wave().copy(bytes, 0, 0, 44);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.writeUInt32LE(44100, 24);
  bytes.writeUInt32LE(88200, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  for (let i = 44; i < bytes.length; i += 2) bytes.writeInt16LE(16384, i);
  const data = bytes.toString("base64");
  const select = (effect) => page.selectOption("#sound-effect", effect);
  await click("blank");
  await click("audio");
  await select("left");
  await page.setInputFiles("#soundFile", {
    name: "tone.wav",
    mimeType: "audio/wav",
    buffer: bytes,
  });
  await page.getByText(/tone.wav.*1.00 s/).waitFor();
  assert(await page.isDisabled("#soundZoomOut"));
  await click("soundZoomIn");
  assert.equal(await page.locator("#soundRuler span").count(), 9);
  assert(
    await page
      .locator("#soundView")
      .evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollLeft > 0),
  );
  await click("soundZoomIn");
  await click("soundZoomIn");
  assert(await page.isDisabled("#soundZoomIn"));
  await click("soundZoomOut");
  await page.fill("#sound-start", "0.25");
  await page.fill("#sound-end", "0.75");
  await click("soundFrames");
  const fps = Number(
    await page.locator("#soundRuler span").last().textContent(),
  );
  assert.equal(fps, 24);
  assert.equal(await page.inputValue("#sound-start"), "6");
  assert.equal(await page.inputValue("#sound-end"), "18");
  await page.fill("#sound-end", "12");
  await click("soundSeconds");
  assert.equal(await page.inputValue("#sound-end"), "0.5");
  await page.fill("#sound-plays", "8");
  await select("ltr");
  // Inspect Web Audio scheduling on the unassigned draft, including its
  // loop and envelope, before the project has a library item or cue.
  await page.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype;
    const start = proto.start,
      ramp = AudioParam.prototype.linearRampToValueAtTime;
    const draft = (window.draftSound = { ramps: [] });
    draft.restore = () => {
      proto.start = start;
      AudioParam.prototype.linearRampToValueAtTime = ramp;
    };
    proto.start = function (...args) {
      draft.args = [this.loop, this.loopStart, this.loopEnd, ...args];
      draft.ended = this.onended;
      draft.context = this.context;
      return start.apply(this, args);
    };
    AudioParam.prototype.linearRampToValueAtTime = function (...args) {
      draft.ramps.push(args[0]);
      return ramp.apply(this, args);
    };
  });
  try {
    await click("soundPlay");
    await page.waitForFunction(() => window.draftSound.args);
    assert(await page.isDisabled("#soundPlay"));
    const draft = await page.evaluate(() => [
      window.draftSound.args,
      window.draftSound.ramps,
    ]);
    assert.deepEqual(draft[0], [true, 0.25, 0.5, 0, 0.25, 2]);
    assert.deepEqual(draft[1], [...Array(8).fill(0), ...Array(8).fill(1)]);
    await click("soundStop");
    await page.waitForFunction(
      () => window.draftSound.context.state === "closed",
    );
    await page.evaluate(() => window.draftSound.ended());
    assert(await page.isDisabled("#soundStop"));
  } finally {
    await page.evaluate(() => {
      window.draftSound.restore();
      delete window.draftSound;
    });
  }
  await page.fill("#sound-plays", "1");
  await click("soundPlay");
  await page.locator("#soundPlay:enabled").waitFor();
  await page.fill("#sound-start", "0");
  await page.fill("#sound-end", "1");
  // A cancelled decode must never start a stale voice or report its error.
  for (const fail of [true, false]) {
    const status = await page.evaluate(async (fail) => {
      const original = AudioContext.prototype.decodeAudioData;
      const pending = Promise.withResolvers();
      AudioContext.prototype.decodeAudioData = () => pending.promise;
      try {
        document.getElementById("soundPlay").click();
        document.getElementById("soundStop").click();
        if (fail) pending.reject(new Error("Old draft"));
        else
          pending.resolve(new AudioBuffer({ length: 50, sampleRate: 44100 }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        return document.getElementById("soundStatus").textContent;
      } finally {
        AudioContext.prototype.decodeAudioData = original;
      }
    }, fail);
    assert.match(status, /tone.wav/);
  }
  await select("custom");
  const value = (label) => page.getByLabel(label, { exact: true });
  assert.equal(await value("Right percent 1").inputValue(), "0");
  await click("soundAdd");
  await click("soundAdd");
  await click("soundAdd");
  await page.locator("#soundPoints button").nth(1).click();
  await page.locator("#soundPoints button").nth(2).click();
  assert.equal(await value("Time percent 2").inputValue(), "50");
  await value("Time percent 2").fill("0");
  await click("soundPlay");
  assert(await page.isDisabled("#soundStop"));
  await click("assignSound");
  await page.getByText(/Use increasing times/).waitFor();
  await value("Time percent 2").fill("50");
  await value("Right percent 2").fill("80");
  await value("Left percent 2").fill("55");
  await page.fill("#sound-pan", "25");
  await page.selectOption("#sound-mode", "stream");
  await click("assignSound");
  const project = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const root = project.scene.symbols[project.scene.root];
  const cue = root.cues[1];
  assert.equal(cue.pan, 0.25);
  assert.deepEqual(cue.envelope, [
    [0, 1, 0],
    [0.5, 0.55, 0.8],
    [1, 0, 1],
  ]);
  await click("projects");
  await upload(project);
  await click("audio");
  assert.equal(await page.inputValue("#sound-effect"), "custom");
  assert.equal(await value("Left percent 2").inputValue(), "55");
  await page.fill("#sound-pan", "0");
  await select("out");
  await click("assignSound");
  await click("audio");
  assert.equal(await page.inputValue("#sound-effect"), "out");
  await select("none");
  await click("assignSound");
  // Listen for the mixed buffer starting, then force a timeline jump.
  await page.evaluate(() => {
    const proto = AudioBufferSourceNode.prototype;
    window.previewStarts = [];
    window.originalStart = proto.start;
    proto.start = function (...args) {
      if (this.context instanceof AudioContext)
        window.previewStarts.push(args[1]);
      return window.originalStart.apply(this, args);
    };
  });
  try {
    await click("play");
    await page.waitForFunction(() => window.previewStarts.length > 0);
    const before = await page.inputValue("#frame");
    await page.waitForFunction(
      (value) => document.getElementById("frame").value !== value,
      before,
    );
    await page.evaluate(() => {
      const f = document.getElementById("frame");
      f.value = "30";
      f.dispatchEvent(new Event("change"));
    });
    await page.waitForFunction(() => window.previewStarts.some((s) => s > 1));
    await click("play");
  } finally {
    await page.evaluate(() => {
      AudioBufferSourceNode.prototype.start = window.originalStart;
      delete window.originalStart;
      delete window.previewStarts;
    });
  }
  // Pause during a pending mix. Neither success nor failure should restart
  // playback or show an error after this preview has been discarded.
  for (const fail of [false, true]) {
    const result = await page.evaluate(async (fail) => {
      const proto = OfflineAudioContext.prototype;
      const request = proto.startRendering;
      const pending = Promise.withResolvers();
      const started = Promise.withResolvers();
      const play = document.getElementById("play");
      const note = document.getElementById("note");
      proto.startRendering = function () {
        started.resolve();
        return pending.promise;
      };
      try {
        play.click();
        await started.promise;
        const initial = document.getElementById("frame").value;
        await new Promise((resolve) => {
          const advance = () =>
            document.getElementById("frame").value === initial
              ? requestAnimationFrame(advance)
              : resolve();
          advance();
        });
        play.click();
        if (fail) pending.reject(new Error("Discarded mix"));
        else
          pending.resolve(new AudioBuffer({ length: 100, sampleRate: 44100 }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
        return [play.textContent, note.textContent.includes("Discarded mix")];
      } finally {
        proto.startRendering = request;
      }
    }, fail);
    assert.deepEqual(result, ["▶ Play", false]);
  }
  await click("projects");
  // A broken library sound must leave the editor responsive.
  project.scene.sounds[cue.id].bytes = "invalid!";
  await upload(project);
  await click("audio");
  await click("soundPlay");
  await page.getByText(/Sound preview failed/).waitFor();
  await page.keyboard.press("Escape");
  await click("play");
  await page
    .locator("#note")
    .filter({ hasText: "Audio preview failed" })
    .waitFor();
  await click("play");
  await click("projects");

  const levels = await page.evaluate(async (bytes) => {
    const { movieAudio } = await import("/movie-audio.js");
    const { connectCue, createPlayer } = await import("/player.js");
    const cue = {
      id: "tone",
      mode: "stream",
      volume: 1,
      start: 0,
      end: 1,
      plays: 2,
    };
    const scene = {
      version: 1,
      root: "stage",
      fps: 10,
      width: 50,
      height: 50,
      symbols: { stage: { frames: 20, cues: {} } },
      sounds: { tone: { bytes } },
    };
    const sample = async (effect) => {
      scene.symbols.stage.cues[1] = { ...cue, ...effect };
      const pcm = await movieAudio(scene);
      const v = new DataView(pcm.buffer);
      return [0.25, 0.5, 0.75, 1.25].map((t) => {
        const p = t * 44100 * 4;
        return [v.getInt16(p, true), v.getInt16(p + 2, true)].map((n) =>
          Math.round(n / 163.84),
        );
      });
    };
    const balance = await sample({ pan: -0.5 });
    const cross = await sample({
      envelope: [
        [0, 1, 0],
        [1, 0, 1],
      ],
    });
    const ramp = await sample({
      envelope: [
        [0, 0, 0],
        [0.5, 1, 0.5],
        [1, 0, 0],
      ],
    });
    const fade = {
      ...cue,
      envelope: [
        [0, 0, 0],
        [0.5, 1, 0.5],
        [1, 0, 1],
      ],
    };
    const ctx = new OfflineAudioContext(2, 4410, 44100);
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 44100, 44100);
    source.buffer.getChannelData(0).fill(1);
    let invalid;
    try {
      connectCue(
        source,
        ctx.destination,
        {
          ...fade,
          envelope: [
            [0, 1, 1],
            [0, 1, 1],
            [1, 1, 0],
          ],
        },
        0,
        0,
      );
    } catch (error) {
      invalid = error.message;
    }
    connectCue(source, ctx.destination, fade, 0, 1.75);
    source.start(0, 0.75);
    const mix = await ctx.startRendering();
    const seek = [0, 1].map((ch) =>
      Math.round(mix.getChannelData(ch)[0] * 100),
    );
    scene.symbols.stage.cues[1] = fade;
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
      autoplay: true,
    });
    try {
      player.setMuted(true);
      container.querySelector("canvas").click();
      player.root.gotoAndPlay(18);
      player.redraw();
    } finally {
      player.destroy();
    }
    return { balance, cross, ramp, seek, invalid };
  }, data);
  assert.deepEqual(levels.balance, Array(4).fill([100, 50]));
  assert.deepEqual(levels.cross, [
    [75, 25],
    [50, 50],
    [25, 75],
    [75, 25],
  ]);
  assert.deepEqual(levels.ramp, [
    [50, 25],
    [100, 50],
    [50, 25],
    [50, 25],
  ]);
  assert.deepEqual(levels.seek, [50, 75]);
  assert.match(levels.invalid, /Invalid stereo/);
}
