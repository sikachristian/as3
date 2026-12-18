import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

function footage(color, time, hz) {
  return execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=" + color + ":s=48x24:r=12:d=" + time,
    ...(hz
      ? [
          // Leave one Opus packet of lead-in. FFmpeg 5 otherwise shifts the
          // WebM timeline for negative audio timestamps and adds a video frame.
          "-itsoffset",
          "0.020",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=" + hz + ":duration=" + time,
          "-c:a",
          "libopus",
        ]
      : []),
    "-c:v",
    "libvpx",
    "-threads",
    "1",
    "-f",
    "webm",
    "pipe:1",
  ]);
}

export async function checkVideoRelink(page, upload, click, download) {
  const original = footage("red", 1, 440),
    revision = footage("blue", 1.5, 880);
  const project = {
    name: "Picture and sound",
    scene: {
      version: 1,
      width: 96,
      height: 48,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 16,
          children: [],
          art: [["rect", 0, 0, 96, 48, "#ffffff"]],
        },
      },
    },
    main: "package { public class Main {} }",
    actions: {},
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const library = async () => {
    if (await page.locator("#assets").isHidden()) await click("libraryTab");
  };
  const select = async (name, buffer, message) => {
    await page.setInputFiles("#videoFile", {
      name,
      buffer,
      mimeType: "video/webm",
    });
    await page
      .locator("#note")
      .filter({ hasText: message })
      .waitFor({ state: "attached", timeout: 15000 });
  };
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const selected = async () =>
    await reveal(page, page.getByLabel("Source soundtrack", { exact: true }));
  const context = async (kind) => {
    await library();
    await page
      .locator('#library [data-kind="' + kind + '"]')
      .first()
      .click({ button: "right" });
  };
  await upload(project);
  await page.fill("#frame", "3");
  await page.press("#frame", "Tab");
  await library();
  await page.check("#linkVideo");
  await page.locator("#videoOptions summary").click();
  await page.check("#videoAudio");
  await page.check("#videoAtFrame");
  await click("importVideo");
  await select("original.webm", original, "Linked original.webm");
  const saved = await save();
  const { symbols, sounds } = saved.scene;
  const app = symbols.app;
  const [p] = app.children;
  const id = p.symbol,
    sound = app.cues[3].id;
  assert.equal(symbols[id].soundtrack, sound);
  assert.equal(symbols[id].video, undefined);
  assert.equal(sounds[sound].name, "original.webm.wav");
  assert.equal(p.show[0], 3);
  Object.assign(p, {
    videoTrim: [2, 10],
    start: 4,
    videoCues: [{ name: "Cut", frame: 5, parameters: { shot: "A" } }],
  });
  Object.assign(app.cues[3], {
    start: 0.1,
    end: 0.6,
    volume: 0.47,
    pan: -0.2,
    envelope: [
      [0, 0, 1],
      [1, 1, 0],
    ],
    segment: [0.1, 0.4],
  });
  // An unavailable trim on a different timeline must block the whole edit.
  symbols.other = {
    frames: 14,
    children: [],
    art: [],
    cues: {
      1: { ...app.cues[3], end: 0.95 },
      12: { id: sound, mode: "stop", start: 0, end: 9, plays: 1, volume: 1 },
    },
  };
  await click("projects");
  await upload(saved);
  await context("Missing");
  assert.match(
    await page.getAttribute("#libraryVideoSound", "title"),
    /all 3 cues/,
  );
  await click("libraryVideoSound");
  await select(
    "short.webm",
    footage("green", 0.75, 330),
    "too short for an existing cue",
  );
  assert.deepEqual((await save()).scene, saved.scene);
  assert(await page.isDisabled("#undo"));
  await context("Missing");
  await click("libraryVideoSound");
  await select("silent.webm", footage("blue", 1), /Video import failed.*audio/);
  assert.deepEqual((await save()).scene, saved.scene);
  await context("Missing");
  await click("libraryVideoSound");
  await select("revision.webm", revision, "Updated soundtrack");
  const updated = await save();
  const after = updated.scene;
  assert.deepEqual(after.symbols.app, app);
  assert.deepEqual(after.symbols.other, symbols.other);
  assert.deepEqual(Object.keys(after.sounds), [sound]);
  assert.equal(after.symbols[id].videoSource, "revision.webm");
  assert.equal(after.symbols[id].frames, 18);
  assert.equal(after.sounds[sound].name, "revision.webm.wav");
  assert.notEqual(after.sounds[sound].bytes, sounds[sound].bytes);
  assert(after.sounds[sound].duration > 1.4);
  await click("undo");
  assert.deepEqual((await save()).scene, saved.scene);
  await click("redo");
  assert.deepEqual((await save()).scene, updated.scene);
  const choose = () =>
    page.getByTitle(p.name + " · 3", { exact: true }).click();
  await choose();
  assert.equal(await (await selected()).inputValue(), sound);
  await (await selected()).selectOption("");
  assert.equal((await save()).scene.symbols[id].soundtrack, undefined);
  await (await selected()).selectOption(sound);
  await action("Relink video…");
  await select("proxy.webm", footage("green", 0.25), "Linked proxy.webm");
  const proxy = await save();
  const clipped = proxy.scene.symbols.app.children[0];
  assert.deepEqual(clipped.videoTrim, [2, 3]);
  assert.equal(clipped.start, 3);
  assert.deepEqual(clipped.videoCues, p.videoCues);
  assert.deepEqual(proxy.scene.sounds, after.sounds);
  await click("projects");
  await upload(proxy);
  await choose();
  await action("Relink video + soundtrack…");
  await select("linked.webm", original, "Linked linked.webm");
  assert.deepEqual((await save()).scene.symbols.app, app);
  assert.equal((await save()).scene.sounds[sound].name, "linked.webm.wav");
  await action("Embed video");
  await action("Replace video…");
  await select("picture.webm", revision, "silent video frames");
  const picture = await save();
  assert.deepEqual(picture.scene.symbols.app, app);
  assert.equal(picture.scene.sounds[sound].name, "linked.webm.wav");
  assert.equal(picture.scene.symbols[id].soundtrack, sound);
  await action("Replace video + soundtrack…");
  await select("combined.webm", revision, "Updated soundtrack");
  const combined = await save();
  assert.equal(combined.scene.sounds[sound].name, "combined.webm.wav");
  assert.deepEqual(combined.scene.symbols.app, app);
  assert.equal(combined.scene.symbols[id].video.length, 18);
  await context("Video");
  await click("libraryCopy");
  await click("manageAssets");
  await click("assetPaste");
  await click("acceptTransfer");
  await page.click("#organizer [data-close]");
  const copied = (await save()).scene;
  const copy = Object.entries(copied.symbols).find(
    ([key, s]) => s.video && key !== id,
  )[1];
  assert.notEqual(copy.soundtrack, sound);
  assert.equal(
    copied.sounds[copy.soundtrack].bytes,
    copied.sounds[sound].bytes,
  );
  await click("projects");

  // Editing a trim intentionally discards the dormant source range.
  await upload(proxy);
  await choose();
  const out = await reveal(page, page.getByLabel("Video out", { exact: true }));
  await out.fill("2");
  await out.press("Tab");
  await action("Relink video…");
  await select("longer.webm", revision, "Linked longer.webm");
  const edited = (await save()).scene.symbols.app.children[0];
  assert.equal(edited.start, 2);
  assert.deepEqual(edited.videoTrim, [2, 2]);
  assert.equal(edited.videoHold, undefined);
  await click("projects");

  // A missing Library dependency must not offer a destructive update.
  delete combined.scene.sounds;
  delete combined.scene.symbols.app.cues;
  delete combined.scene.symbols.other;
  await upload(combined);
  await choose();
  assert.equal(await page.getByLabel("Source soundtrack").count(), 0);
  await context("Video");
  assert(await page.isHidden("#libraryVideoSound"));
  await page.keyboard.press("Escape");
  await page.locator(".track:first-child button:first-child").click();
  const known = await readFile(await (await download("videoExport")).path());
  await library();
  await page.locator("#videoOptions summary").evaluate((el) => {
    el.parentNode.open = true;
  });
  await page.uncheck("#videoPlace");
  await click("importVideo");
  await select("duration.webm", known, "Library only");
  const films = Object.values((await save()).scene.symbols).filter(
    (d) => d.video,
  );
  assert.equal(films.length, 2);
  assert.equal(films.at(-1).frames, 16);
  await click("projects");
}
