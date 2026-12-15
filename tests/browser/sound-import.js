import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { wave } from "../audio.js";
export async function checkSoundImport(page, upload, click, download) {
  const stereo = Buffer.alloc(44 + 44100 * 4);
  wave().copy(stereo, 0, 0, 44);
  stereo.writeUInt32LE(stereo.length - 8, 4);
  stereo.writeUInt16LE(2, 22);
  stereo.writeUInt32LE(44100, 24);
  stereo.writeUInt32LE(176400, 28);
  stereo.writeUInt16LE(4, 32);
  stereo.writeUInt16LE(16, 34);
  stereo.writeUInt32LE(stereo.length - 44, 40);
  for (let i = 0; i < 44100; i++) {
    stereo.writeInt16LE(12000, 44 + i * 4);
    stereo.writeInt16LE(-6000, 46 + i * 4);
  }
  const mp3 = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", "pipe:0", "-f", "mp3", "pipe:1"],
    { input: stereo },
  );
  const scene = {
    version: 1,
    width: 80,
    height: 60,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 8,
        children: [
          { name: "top", symbol: "thing" },
          { name: "back", symbol: "thing", locked: true },
        ],
      },
      thing: { frames: 1, art: [["rect", 0, 0, 10, 10, "#123456"]] },
    },
  };
  await upload({
    name: "Audio",
    main: "package { public class Main {} }",
    actions: {},
    scene,
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const message = async (text) =>
    page.locator("#note").filter({ hasText: text }).waitFor();
  const seek = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  const drop = (selector, name, buffer) =>
    page.locator(selector).evaluate(
      (target, { name, raw }) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(
          new File([Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))], name),
        );
        for (const type of ["dragover", "drop"])
          target.dispatchEvent(
            new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer,
            }),
          );
      },
      { name, raw: buffer.toString("base64") },
    );
  const library = async () => {
    if (await page.isHidden("#assets")) await click("libraryTab");
  };
  // A non-audio drag must still reach the existing symbol placement path.
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", "shape");
    for (const type of ["dragover", "drop"])
      document
        .getElementById("surface")
        .dispatchEvent(new DragEvent(type, { bubbles: true, dataTransfer }));
  });
  await page.dispatchEvent("#surface", "drop");
  await library();
  const chooser = page.waitForEvent("filechooser");
  await click("libraryAudio");
  await (
    await chooser
  ).setFiles({ name: "Left.wav", mimeType: "audio/wav", buffer: stereo });
  const item = page
    .locator('#library [data-kind="Sound"]')
    .filter({ hasText: "Left.wav" });
  await item.waitFor();
  const before = (await save()).scene;
  assert.deepEqual(before.symbols.app.cues ?? {}, {});
  const id = Object.keys(before.sounds)[0];
  assert.equal(before.sounds[id].duration, 1);
  assert.equal(before.sounds[id].peaks.length, 128);
  await drop("#assets", "copy.wav", stereo);
  await message("already in the Library");
  await drop("#surface", "file.bin", Buffer.alloc(1));
  await message("Choose a WAV");
  await drop("#surface", "bad.wav", Buffer.alloc(1));
  await message("Sound import failed");
  const layer = '.track[data-index="0"] > button:nth-child(5)';
  await drop(
    '.track[data-index="1"] > button:nth-child(5)',
    "Left.wav",
    stereo,
  );
  await message("Unlock this layer");
  await drop(layer, "alias.wav", stereo);
  await message("Sound placed at frame 4");
  assert.equal(await page.inputValue("#frame"), "4");
  await page.locator(layer + ".audioKey").waitFor();
  await drop(layer, "copy.wav", stereo);
  await message("already has a cue");
  await click("audio");
  assert.equal(await page.inputValue("#sound-mode"), "event");
  await page.selectOption("#sound-mode", "stream");
  await page.check("#soundExtend");
  await page.fill("#sound-plays", "99");
  await click("assignSound");
  await page.getByText(/Stream exceeds/).waitFor();
  await page.fill("#sound-plays", "2");
  await click("assignSound");
  const extended = (await save()).scene;
  assert.equal(extended.symbols.app.frames, 51);
  assert.equal(extended.sounds[id].name, "Left.wav");
  assert.equal(extended.symbols.app.cues[4].layer, "top");
  assert.equal(extended.symbols.app.cues[4].id, id);
  assert.equal(Object.keys(extended.sounds).length, 1);
  await click("undo");
  assert.equal(await page.getAttribute("#frame", "max"), "8");
  await click("redo");
  await seek(7);
  await drop("#surface", "Right.mp3", mp3);
  await message("Sound placed at frame 7");
  await click("audio");
  assert.equal(await page.inputValue("#sound-mode"), "stream");
  await page.selectOption("#sound-mode", "event");
  await click("assignSound");
  await seek(1);
  await library();
  await item.dragTo(page.locator("#surface"));
  await message("Sound placed at frame 1");
  await item.dragTo(
    page.locator('.track[data-index="0"] > button:nth-child(3)'),
  );
  await message("Sound placed at frame 2");
  await item.click();
  assert.equal(await page.inputValue("#sound-mode"), "event");
  await page.fill("#sound-end", "0.1");
  await page.selectOption("#sound-effect", "in");
  await page.selectOption("#sound-effect", "custom");
  await click("soundAdd");
  await page.check("#soundLoop");
  assert(await page.isDisabled("#sound-plays"));
  assert(await page.isDisabled("#soundExtend"));
  await click("soundPlay");
  await page.locator("#soundStop:enabled").waitFor();
  await click("soundStop");
  await click("assignSound");
  const saved = (await save()).scene;
  const cues = saved.symbols.app.cues;
  assert.equal(cues[2].loop, true);
  assert.equal(cues[2].layer, "top");
  assert.equal(cues[1].mode, "event");
  assert.equal(saved.sounds[cues[7].id].name, "Right.mp3");
  assert(saved.sounds[cues[7].id].duration > 0.9);
  assert.equal(Object.keys(saved.sounds).length, 2);
  await click("projects");
  // Extending a split stream uses only the remaining segment duration.
  const split = { ...cues[4], segment: [0.25, 0.5] };
  await upload({
    name: "Split",
    main: "package { public class Main {} }",
    actions: {},
    scene: {
      ...saved,
      symbols: { app: { frames: 3, children: [], cues: { 1: split } } },
    },
  });
  await click("audio");
  await page.check("#soundExtend");
  await click("assignSound");
  assert.equal(await page.getAttribute("#frame", "max"), "6");
  await click("projects");
  const report = await page.evaluate(
    async ({ id, asset, cue }) => {
      const { movieAudio } = await import("/movie-audio.js");
      const { createPlayer } = await import("/player.js");
      const stop = { id, mode: "stop" };
      const stream = { ...cue, mode: "stream" };
      const root = {
        frames: 12,
        cues: { 1: cue, 5: stop, 6: stream, 11: stop },
      };
      const scene = {
        version: 1,
        width: 100,
        height: 100,
        root: "app",
        symbols: { app: root },
        fps: 10,
        sounds: { [id]: asset },
      };
      const pcm = await movieAudio(scene);
      const v = new DataView(pcm.buffer);
      const levels = Array.from({ length: 12 }, (_, i) => {
        const p = (4410 * i + 2205) * 4;
        return [v.getInt16(p, true), v.getInt16(p + 2, true)].map((n) =>
          Math.round(n / 100),
        );
      });
      // Exercise a normal tone immediately after the looping stream ends.
      root.cues[12] = 440;
      const container = document.createElement("div");
      const player = await createPlayer({
        container,
        autoplay: true,
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      try {
        player.setMuted(true);
        container.querySelector("canvas").click();
        for (const frame of [1, 5, 6, 9, 11, 12]) {
          player.root.gotoAndPlay(frame);
          player.redraw();
        }
      } finally {
        player.destroy();
      }
      return levels;
    },
    { id, asset: saved.sounds[id], cue: cues[2] },
  );
  assert.deepEqual(
    report,
    Array.from({ length: 12 }, (_, i) =>
      [4, 10, 11].includes(i) ? [0, 0] : [60, -30],
    ),
  );
}
