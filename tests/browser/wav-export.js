import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";
import { reveal } from "./inspector.js";

export async function checkWavExport(page, upload, click, download) {
  const source = Buffer.alloc(44 + 22050 * 4);
  wave().copy(source, 0, 0, 44);
  source.writeUInt32LE(source.length - 8, 4);
  source.writeUInt16LE(2, 22);
  source.writeUInt32LE(44100, 24);
  source.writeUInt32LE(176400, 28);
  source.writeUInt16LE(4, 32);
  source.writeUInt16LE(16, 34);
  source.writeUInt32LE(source.length - 44, 40);
  for (let i = 0; i < 22050; i++) {
    const level = 1000 * (1 + Math.floor(i / 4410));
    source.writeInt16LE(level, 44 + i * 4);
    source.writeInt16LE(-level, 46 + i * 4);
  }
  const cue = {
    id: "test",
    mode: "stream",
    pan: -1,
    start: 0.1,
    end: 0.5,
    plays: 1,
    volume: 1,
  };
  const scene = {
    version: 1,
    root: "app",
    width: 300,
    height: 180,
    fps: 10,
    includeHidden: false,
    sounds: {
      test: {
        name: "test.wav",
        bytes: source.toString("base64"),
        duration: 0.5,
        peaks: [],
      },
    },
    symbols: {
      app: {
        frames: 4,
        art: [],
        cues: { 1: cue },
        children: [
          { name: "child", symbol: "pulse" },
          { name: "ignored", symbol: "pulse", hidden: true },
          { name: "guide", symbol: "pulse", guide: true },
        ],
      },
      pulse: {
        frames: 3,
        art: [],
        children: [],
        cues: { 2: { ...cue, start: 0, end: 0.1, pan: 1, mode: "event" } },
      },
    },
  };
  const doc = {
    name: "Soundtrack",
    scene,
    actions: {},
    main: "package { public class Main {} }",
  };
  const open = async () =>
    (await reveal(page, page.locator("#wavExport"))).click();
  const render = async (samples) => {
    const file = await download("movieRender");
    assert.equal(file.suggestedFilename(), "Soundtrack.wav");
    const bytes = await readFile(await file.path());
    assert.equal(bytes.length, 44 + 4 * samples);
    const header = Buffer.from(source.subarray(0, 44));
    header.writeUInt32LE(bytes.length - 8, 4);
    header.writeUInt32LE(bytes.length - 44, 40);
    assert.deepEqual(bytes.subarray(0, 44), header);
    return bytes.subarray(44);
  };
  await upload(doc);
  await open();
  assert.equal(await page.inputValue("#movieFormat"), "wav");
  assert.equal(await page.inputValue("#movieCount"), "4");
  assert(await page.locator("#movieSound").isHidden());
  await page.selectOption("#movieFormat", "mov");
  assert(await page.locator("#movieSound").isVisible());
  await page.uncheck("#movieSound");
  await page.selectOption("#movieFormat", "wav");
  await page.fill("#movieFirst", "3");
  await page.fill("#movieCount", "7");
  assert.match(
    await page.textContent("#movieSummary"),
    /Stereo · 44.1 kHz · 16-bit PCM .* 0.70 s/,
  );
  const bytes = await render(7 * 4410);
  // A four-frame root stream and an independent three-frame MovieClip
  // cross different loop boundaries. Check both signed channels in order.
  const samples = Array.from({ length: 7 }, (_, i) => {
    const n = (i * 4410 + 2205) * 4;
    return [bytes.readInt16LE(n), bytes.readInt16LE(n + 2)];
  });
  assert.deepEqual(samples, [
    [4000, 0],
    [5000, 0],
    [2000, -1000],
    [3000, 0],
    [4000, 0],
    [5000, -1000],
    [2000, 0],
  ]);
  await page.getByTitle("child · 2", { exact: true }).click();
  await page
    .getByTitle("child · 3", { exact: true })
    .click({ modifiers: ["Shift"] });
  await click("loopFrames");
  await page.click("#exportMp4", { button: "right" });
  assert.equal(await page.inputValue("#movieFormat"), "mp4");
  assert(await page.locator("#movieSound").isChecked());
  await page.selectOption("#movieFormat", "wav");
  assert.equal(await page.inputValue("#movieFirst"), "2");
  assert.equal(await page.inputValue("#movieCount"), "2");
  const range = await render(2 * 4410);
  assert.equal(range.readInt16LE(2205 * 4), 3000);
  assert.equal(range.readInt16LE(2205 * 4 + 2), -1000);
  await click("projects");

  // Preserve duration even when the entire selected range is silent.
  scene.fps = 24;
  scene.symbols.app = { frames: 3, art: [], children: [] };
  await upload(doc);
  await open();
  const silence = await render(Math.round((3 * 44100) / 24));
  assert(silence.every((n) => n === 0));
  await click("projects");

  scene.fps = 1;
  await upload(doc);
  await open();
  await page.fill("#movieCount", "2000");
  await click("movieRender");
  await page
    .locator("#note")
    .filter({ hasText: /WAV export failed.*128 MiB/ })
    .waitFor({ state: "attached" });
  await click("projects");
}
