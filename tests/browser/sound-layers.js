import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkSoundLayers(page, upload, click, download) {
  const tone = (name, level) => ({
    name,
    duration: 1,
    peaks: Array(128).fill(level / 128),
    bytes: wave()
      .fill(level + 128, 44)
      .toString("base64"),
  });
  await upload({
    name: "Layers",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 120,
      height: 80,
      fps: 10,
      root: "app",
      sounds: {
        a: tone("Lead", 8),
        b: tone("Rhythm", 16),
        g: tone("Guide", 32),
      },
      symbols: {
        app: {
          frames: 6,
          children: [
            { name: "front", symbol: "box" },
            { name: "back", symbol: "box", layerName: "Background" },
            { name: "guide", symbol: "box", guide: true },
            { name: "unused", symbol: "box" },
          ],
        },
        box: { frames: 1, art: [["rect", 0, 0, 10, 10, "#abcdef"]] },
      },
    },
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const cell = (i, f = 1) =>
    page.locator(`.track[data-index="${i}"] > button:nth-child(${f + 1})`);
  const inspect = async (target) => {
    if (await page.isHidden("#properties")) await click("propertiesTab");
    const group = page
      .locator("#properties > details[name=inspector]")
      .filter({ has: target });
    if ((await group.count()) && !(await group.evaluate((el) => el.open)))
      await group.locator(":scope > summary").click();
    return target;
  };
  const rename = async (name) => {
    const instance = await inspect(
      page.getByLabel("Instance", { exact: true }),
    );
    await instance.fill(name);
    await instance.press("Tab");
  };
  const action = async (label) =>
    (await inspect(page.getByText(label, { exact: true }))).click();
  await cell(3).click();
  await rename("spare");
  await action("Delete");
  await cell(0).click();
  const assign = async (layer, id, mode = "stream") => {
    await click("audio");
    await page.selectOption("#soundLayer", layer);
    await page.selectOption("#sounds", id);
    await page.selectOption("#sound-mode", mode);
    if (mode === "event") await page.fill("#sound-end", "0.1");
    await click("assignSound");
  };
  await assign("front", "a");
  await assign("back", "b");
  await assign("guide", "g");
  assert.equal(await page.locator(".audioKey").count(), 3);
  await page.selectOption("#cue", "440");
  assert.equal((await save()).scene.symbols.app.cues[1][3], 440);
  await page.selectOption("#cue", "0");
  await cell(0, 3).click();
  await assign("front", "a", "event");
  await cell(1, 3).click();
  await click("audio");
  assert.equal(await page.inputValue("#soundLayer"), "back");
  assert.equal(await page.inputValue("#sounds"), "b");
  await click("splitSound");
  await click("audio");
  await page.fill("#moveSoundFrame", "4");
  await click("moveSound");
  await click("audio");
  await page.fill("#moveSoundFrame", "3");
  await click("moveSound");
  await click("audio");
  await click("removeSound");
  assert.equal((await save()).scene.symbols.app.cues[3].id, "a");
  await click("undo");
  await cell(0).click();
  await rename("lead");
  await action("Raise layer");
  const saved = await save();
  const app = saved.scene.symbols.app;
  assert.deepEqual(
    app.cues[1].map((c) => c.layer),
    ["lead", "back", "guide"],
  );
  assert.deepEqual(
    app.cues[3].map((c) => c.layer),
    ["lead", "back"],
  );
  assert.deepEqual(app.cues[3][1].segment, [0.2, 1]);
  await click("projects");
  await upload(saved);
  assert.equal(await page.locator(".audioKey").count(), 5);
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const compiled = Buffer.from(
    html.split("data:text/javascript;base64,")[1].split('"')[0],
    "base64",
  ).toString();
  for (const id of ["a", "b"])
    assert(compiled.includes(saved.scene.sounds[id].bytes));
  assert(!compiled.includes(saved.scene.sounds.g.bytes));
  const result = await page.evaluate(async (scene) => {
    const { movieAudio } = await import("/movie-audio.js");
    const { publishedCues, createPlayer } = await import("/player.js");
    const def = scene.symbols.app;
    const omitted = new Set();
    const exported = publishedCues(def, omitted);
    // Remove the split on the second layer. Its continuous stream must
    // survive the event on the first layer, including after a seek.
    delete def.cues[1][1].segment;
    def.cues[3] = def.cues[3][0];
    const pcm = await movieAudio(scene);
    const view = new DataView(pcm.buffer);
    const levels = Array.from({ length: 6 }, (_, i) =>
      Math.round(view.getInt16((i * 4410 + 2205) * 4, true) / 2048),
    );
    const starts = [];
    const orig = AudioBufferSourceNode.prototype.start;
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      autoplay: true,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      player.setMuted(true);
      container.querySelector("canvas").click();
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts.push(args);
        return orig.apply(this, args);
      };
      for (const n of [1, 3]) {
        player.root.gotoAndPlay(n);
        player.redraw();
      }
    } finally {
      AudioBufferSourceNode.prototype.start = orig;
      player.destroy();
    }
    return {
      levels,
      starts: starts.map((row) => row.map((v) => +v.toFixed(5))),
      omitted: [...omitted],
      included: exported[1].map((c) => c.id),
    };
  }, saved.scene);
  assert.deepEqual(result, {
    levels: [3, 3, 3, 2, 2, 2],
    starts: [
      [0, 0, 0.2],
      [0, 0, 0.6],
      [0, 0, 0.1],
      [0, 0.2, 0.4],
    ],
    omitted: ["g"],
    included: ["a", "b"],
  });
  for (const name of ["guide", "lead"]) {
    await cell(app.children.findIndex((p) => p.name === name)).click();
    await action("Delete");
    app.children.splice(
      app.children.findIndex((p) => p.name === name),
      1,
    );
  }
  await click("audio");
  await page.selectOption("#soundLayer", "guide · audio");
  assert(await page.isChecked("#sound-guide"));
  await page.selectOption("#soundLayer", "lead · audio");
  assert.equal(await page.inputValue("#sounds"), "a");
  await click("removeSound");
  const remaining = (await save()).scene.symbols.app.cues[1];
  assert.deepEqual(
    remaining.map((c) => c.id),
    ["b", "g"],
  );
  await cell(0).click();
  await rename("lead");
  await action("Delete");
  const detached = (await save()).scene.symbols.app.cues;
  assert.equal(detached[1][0].layer, "lead · audio +");
  assert.equal(detached[3][0].layer, "lead · audio");
  await click("projects");
}
