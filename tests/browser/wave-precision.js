import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkWavePrecision(page, upload, click, download) {
  const cue = {
    id: "voice",
    mode: "event",
    volume: 1,
    plays: 1,
    start: 0,
    end: 1,
  };
  const b = wave();
  b.fill(192, 44);
  const project = {
    name: "Sound precision",
    actions: {},
    main: "package { public class Main {} }",
    scene: {
      version: 1,
      width: 200,
      height: 160,
      root: "app",
      fps: 10,
      symbols: { app: { frames: 10, children: [], cues: { 1: cue } } },
      sounds: {
        voice: {
          name: "steady.wav",
          duration: 1,
          peaks: Array(128).fill(0.5),
          bytes: b.toString("base64"),
        },
      },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const drag = async (x, y, u, v) => {
    const box = await page.locator("#wave").boundingBox();
    const move = (a, b) =>
      page.mouse.move(box.x + a * box.width, box.y + b * box.height);
    await move(x, y);
    await page.mouse.down();
    await move(u, v);
    await page.mouse.up();
  };
  const seek = async (value) => {
    await page.fill("#soundCursor", value);
    await page.press("#soundCursor", "Tab");
  };
  const snap = (mode) => page.selectOption("#soundSnap", mode);
  const near = (n, ref, tol = 1e-7) =>
    assert.ok(Math.abs(n - ref) < tol, n + " expected near " + ref);
  const at = async (key) => Number(await page.inputValue("#sound-" + key));
  const position = async () => Number(await page.inputValue("#soundCursor"));
  const time = async () =>
    Number(
      await page.getByLabel("Time percent 2", { exact: true }).inputValue(),
    );
  const start = async () => {
    await page.evaluate(() => {
      const original = AudioBufferSourceNode.prototype.start;
      delete window.precision;
      AudioBufferSourceNode.prototype.start = function (...args) {
        AudioBufferSourceNode.prototype.start = original;
        window.precision = args;
        return original.apply(this, args);
      };
    });
    await click("soundPlay");
    await page.waitForFunction(() => window.precision);
    const result = await page.evaluate(() => window.precision);
    await page.locator("#soundStop").evaluate((stop) => stop.click());
    return result;
  };
  await upload(project);
  await click("audio");
  await snap("frame");
  await page.locator("#soundRuler").click();
  near(await position(), 0.5);
  await click("soundFrames");
  assert.equal(await position(), 5);
  await drag(0.005, 0.5, 0.18, 0.5);
  await drag(0.995, 0.5, 0.83, 0.5);
  await drag(0.2, 0.5, 0.81, 0.5);
  await drag(0.8, 0.5, 0.19, 0.5);
  assert.equal(await at("start"), 2);
  assert.equal(await at("end"), 8);
  await page.selectOption("#sound-effect", "ltr");
  await drag(0.42, 0.3, 0.51, 0.28);
  near(await time(), 50);
  await drag(0.5, 0.3, 0.64, 0.23);
  near(await time(), 200 / 3, 0.0001);
  await drag(0.6, 0.3, 0.18, 0.23);
  near(await time(), 200 / 3, 0.0001);
  await page.getByLabel("Left percent 2", { exact: true }).fill("25");
  await page.getByLabel("Right percent 2", { exact: true }).fill("50");
  await click("soundSamples");
  assert.equal(await position(), 22050);
  assert.equal(await at("start"), 8820);
  await snap("sample");
  await drag(0.6, 0.23, 0.83, 0.23);
  near(await time(), 200 / 3, 0.0001);
  await page.getByLabel("Left percent 2", { exact: true }).fill("25");
  await seek("22051.4");
  assert.equal(await position(), 22051);
  await page.press("#soundCursor", "ArrowUp");
  assert.equal(await position(), 22052);
  const [, offset, duration] = await start();
  near(offset, 22052 / 44100);
  near(duration, 0.8 - offset);
  for (const value of ["1", "35280"]) {
    await seek(value);
    await click("soundPlay");
    assert.match(
      await page.innerText("#soundStatus"),
      /inside this trimmed segment/,
    );
  }
  await seek("");
  await click("assignSound");
  const saved = await save();
  const placed = saved.scene.symbols.app.cues[1];
  near(placed.start, 0.2);
  near(placed.end, 0.8);
  near(placed.envelope[1][0], 2 / 3);
  assert.deepEqual(placed.envelope[1].slice(1), [0.25, 0.5]);
  // Constant half-amplitude mono source. Compare both channel peaks across
  // the head, middle and tail of each edited linear ramp.
  const peaks = await page.evaluate(async (scene) => {
    const { movieAudio } = await import("/movie-audio.js");
    const pcm = await movieAudio(scene, 1, 10);
    const samples = new DataView(pcm.buffer, pcm.byteOffset);
    return [0, 0.2, 0.4, 0.5, 0.6].map((time) =>
      [0, 1].map((ch) => {
        const from = Math.max(
          90,
          Math.min(Math.round(time * 44100), 0.6 * 44100 - 110),
        );
        let peak = 0;
        for (let i = 0; i < 20; i++)
          peak = Math.max(
            peak,
            Math.abs(samples.getInt16((from + i) * 4 + ch * 2, true)),
          );
        return peak / 16384;
      }),
    );
  }, saved.scene);
  const expected = [
    [1, 0],
    [0.625, 0.25],
    [0.25, 0.5],
    [0.125, 0.75],
    [0, 1],
  ];
  peaks.forEach((pair, i) =>
    pair.forEach((value, k) => near(value, expected[i][k], 0.025)),
  );
  await click("undo");
  assert.deepEqual((await save()).scene.symbols.app.cues[1], cue);
  await click("projects");
  const split = { ...cue, mode: "stream", segment: [0.75, 1.25], plays: 2 };
  project.scene.symbols.app.cues[1] = split;
  await upload(project);
  await click("audio");
  await seek("0.5");
  await click("soundPlay");
  assert.match(
    await page.innerText("#soundStatus"),
    /inside this trimmed segment/,
  );
  await seek("0.1");
  const [, phase, remaining] = await start();
  near(phase, 0.1);
  near(remaining, 0.15);
  await seek("");
  near((await start())[1], 0.75);
  await page.keyboard.press("Escape");
  await click("projects");
}
