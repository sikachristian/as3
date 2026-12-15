import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

export async function checkVideoMore(page, upload, click, download) {
  const doc = {
    name: "Soundtrack",
    scene: {
      version: 1,
      width: 320,
      height: 180,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 4,
          art: [["rect", 0, 0, 320, 180, "#113355"]],
          children: [],
        },
      },
    },
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip { public function Main(){} } }",
    actions: {},
  };
  const flv = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=red:s=80x40:r=12:d=1",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=1",
    "-c:v",
    "flv",
    "-c:a",
    "aac",
    "-f",
    "flv",
    "pipe:1",
  ]);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const opts = async () => {
    if (await page.locator("#assets").isHidden()) await click("libraryTab");
    if (!(await page.locator("#videoOptions").evaluate((e) => e.open)))
      await page.locator("#videoOptions summary").click();
  };
  const choose = async (name = "example.flv", buffer = flv) =>
    page.setInputFiles("#videoFile", { name, mimeType: "video/x-flv", buffer });
  const status = async (fragment) =>
    page
      .locator("#note")
      .filter({ hasText: fragment })
      .waitFor({ state: "attached", timeout: 15000 });
  await upload(doc);
  await opts();
  await choose("broken.flv", Buffer.alloc(6));
  await status("Select FLV");
  await page.uncheck("#videoPlace");
  assert(await page.locator("#videoResize").isDisabled());
  await page.selectOption("#videoMode", "movie");
  await choose();
  await status("Library only");
  const library = await save();
  const item = Object.values(library.scene.symbols).find((d) => d.video);
  assert.deepEqual(item.registration, {});
  assert.equal(library.scene.symbols.app.children.length, 0);
  assert.equal(library.scene.symbols.app.frames, 4);
  assert.equal(library.scene.width, 320);
  await click("undo");
  await opts();
  await page.check("#videoPlace");
  await page.check("#videoResize");
  await page.check("#videoAtFrame");
  await page.check("#videoAudio");
  await page.selectOption("#videoMode", "loop");
  await page.fill("#frame", "3");
  await page.press("#frame", "Tab");
  await choose();
  await status("stereo sound");
  const saved = await save(),
    app = saved.scene.symbols.app;
  const placement = app.children[0],
    clip = saved.scene.symbols[placement.symbol];
  assert.deepEqual(placement.show, [3, clip.frames + 2]);
  assert.equal(placement.sync, "loop");
  assert.equal(app.frames, clip.frames + 2);
  assert.deepEqual([saved.scene.width, saved.scene.height], [80, 40]);
  assert.equal(app.cues[3].mode, "stream");
  const audio = saved.scene.sounds[app.cues[3].id],
    wav = Buffer.from(audio.bytes, "base64");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 44100);
  assert(audio.peaks.some((v) => v > 0.01));
  await choose();
  await status("A sound already starts");
  assert.deepEqual((await save()).scene, saved.scene);
  await click("projects");
  await upload(saved);
  await opts();
  await page.check("#videoAudio");
  await page.uncheck("#videoPlace");
  await choose("library.flv");
  await status("Library only");
  const reopened = await save();
  assert.equal(Object.keys(reopened.scene.sounds).length, 2);
  assert.deepEqual(reopened.scene.symbols.app.cues, app.cues);
  await click("projects");
  doc.scene.symbols.app.art = [["circle", 10, 10, 8, "#ffffff"]];
  await upload(doc);
  await opts();
  await page.uncheck("#videoExtend");
  await page.check("#videoResize");
  await choose();
  await status("silent video frames");
  assert.equal((await save()).scene.symbols.app.frames, 4);
  await click("projects");
}
