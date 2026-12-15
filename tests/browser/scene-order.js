import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateScene } from "../../packages/scene/validate.js";
import { graphicFrame, pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";
export async function checkSceneOrder(page, upload, click, download) {
  const anchor = { type: "anchor", text: "open" };
  const comment = { type: "comment", text: "Wait for the blue cue" };
  const app = {
    frames: 7,
    sceneStarts: { 1: "Intro", 4: "Finale", 6: "Intro copy" },
    labels: { go: 2, end: 5, open_copy1: 6, go_copy1: 7 },
    scripts: { 2: "first.as", 5: "last.as" },
    cues: { 2: 440, 4: 880 },
    art: [["rect", 0, 0, 400, 240, "#ffffff"]],
    children: [
      {
        name: "actor",
        symbol: "tile",
        keys: {
          1: { visible: true, x: 10, tween: true, ease: "in" },
          3: { visible: true, x: 50, tween: true },
          6: { visible: true, x: 140 },
        },
        frameMarkers: { 2: anchor, 3: comment, 5: comment },
      },
      {
        name: "hidden",
        symbol: "tile",
        locked: true,
        hidden: true,
        show: [3, 5],
        sync: "loop",
        start: 2,
      },
      { name: "graphic", symbol: "tile", sync: "once", start: 2 },
      { name: "fixed", symbol: "tile", sync: "single", start: 2 },
      { name: "path", symbol: "tile", track: ["x", 2, 6, 50, 180, "quad"] },
      {
        name: "sparse",
        symbol: "tile",
        keys: {
          1: { x: 15, y: 25, tween: true, visible: true },
          3: { x: 80, tween: true, visible: true, channels: ["x"] },
          7: { x: 20, y: 105, visible: true },
        },
      },
    ],
  };
  const tile = {
    frames: 4,
    labels: { inner: 1 },
    w: 12,
    h: 12,
    art: [["rect", 0, 0, 12, 12, "#ff0000"]],
  };
  const doc = {
    name: "Order",
    main: "package { public class Main {} }",
    actions: { 2: 'trace("Intro");', 5: 'trace("Finale");' },
    scene: {
      version: 1,
      fps: 12,
      width: 400,
      height: 240,
      root: "app",
      symbols: { app, tile },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const at = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  const control = (name) =>
    page.locator("#properties").getByText(name, { exact: true });
  const run = async (name) => (await reveal(page, control(name))).click();
  const earlier = "Move scene earlier",
    later = "Move scene later",
    duplicate = "Duplicate scene";
  function verify(data, source) {
    validateScene(data.scene);
    assert.deepEqual(data.scene.symbols.tile, tile);
    const changed = data.scene.symbols.app;
    assert.equal(changed.frames, source.length);
    for (const [i, layer] of changed.children.entries()) {
      const before = app.children[i];
      for (const [j, frame] of source.entries()) {
        const state = (p, f) => {
          const v = pose(p, f);
          return [
            v.x,
            v.y,
            v.visible,
            p.sync && graphicFrame(p, f, tile.frames),
          ];
        };
        assert.deepEqual(
          state(layer, j + 1),
          state(before, frame),
          layer.name + " at " + (j + 1),
        );
      }
    }
    for (const [j, frame] of source.entries()) {
      assert.equal(changed.scripts[j + 1], app.scripts[frame]);
      assert.equal(changed.cues[j + 1], app.cues[frame]);
      assert.equal(data.actions[j + 1], doc.actions[frame]);
    }
    return changed;
  }
  await upload(doc);
  await at(2);
  assert(await control(earlier).isDisabled());
  await run(duplicate);
  assert.equal(await page.inputValue("#frame"), "5");
  const copied = await save();
  const doubled = verify(copied, [1, 2, 3, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(doubled.sceneStarts, {
    1: "Intro",
    4: "Intro copy 2",
    7: "Finale",
    9: "Intro copy",
  });
  assert.deepEqual(doubled.labels, {
    go: 2,
    go_copy2: 5,
    end: 8,
    open_copy1: 9,
    go_copy1: 10,
  });
  assert.deepEqual(doubled.children[0].frameMarkers, {
    2: anchor,
    3: comment,
    5: { ...anchor, text: "open_copy2" },
    6: comment,
    8: comment,
  });
  assert.equal(doubled.children[0].keys[4].ease, "in");
  assert.equal(doubled.children[0].keys[4].tween, true);
  await run(earlier);
  const first = (await save()).scene.symbols.app;
  assert.equal(first.sceneStarts[1], "Intro copy 2");
  assert.equal(first.labels.go_copy2, 2);
  assert.equal(first.children[0].frameMarkers[2].text, "open_copy2");
  await click("undo");
  assert.deepEqual(await save(), copied);
  await click("undo");
  assert.deepEqual((await save()).scene.symbols.app, app);
  await click("redo");
  await run(later);
  assert.equal(await page.inputValue("#frame"), "7");
  const moved = await save();
  const next = verify(moved, [1, 2, 3, 4, 5, 1, 2, 3, 6, 7]);
  assert.deepEqual(next.sceneStarts, {
    1: "Intro",
    4: "Finale",
    6: "Intro copy 2",
    9: "Intro copy",
  });
  assert.equal(next.labels.go_copy2, 7);
  assert.equal(next.labels.end, 5);
  assert.deepEqual(next.children[0].frameMarkers[8], comment);
  await run(later);
  assert(await control(later).isDisabled());
  verify(await save(), [1, 2, 3, 4, 5, 6, 7, 1, 2, 3]);
  await click("projects");
  await upload(moved);
  assert.deepEqual(await save(), moved);
  const playback = await page.evaluate(async (scene) => {
    const { createPlayer, MovieClip } = await import("/player.js");
    const events = [];
    class Main extends MovieClip {}
    for (const n of Object.keys(scene.symbols.app.scripts))
      Main.prototype["frame" + n] = function () {
        events.push([this.currentScene.name, this.currentFrame]);
      };
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: () => Main },
    });
    try {
      const r = player.root;
      r.gotoAndPlay("end", "Finale");
      player.step();
      const boundary = [r.currentScene.name, r.currentFrame, r.actor.x];
      player.step();
      const moved = [
        r.currentScene.name,
        r.currentFrame,
        r.actor.x,
        r.graphic.currentFrame,
      ];
      r.gotoAndStop("go", "Intro");
      const before = [r.actor.x, r.graphic.currentFrame];
      r.gotoAndStop("go_copy2", "Intro copy 2");
      return {
        events,
        boundary,
        moved,
        before,
        after: [r.actor.x, r.graphic.currentFrame],
      };
    } finally {
      player.destroy();
    }
  }, moved.scene);
  assert.deepEqual(playback, {
    events: [
      ["Finale", 2],
      ["Intro copy 2", 2],
      ["Intro", 2],
      ["Intro copy 2", 2],
    ],
    boundary: ["Intro copy 2", 1, 10],
    moved: ["Intro copy 2", 2, 20, 3],
    before: [20, 3],
    after: [20, 3],
  });
  await click("extend");
  assert.equal(
    (await save()).scene.symbols.app.children[1].syncOffsets[7],
    next.children[1].syncOffsets[6],
  );
  await click("cutFrame");
  assert.deepEqual(
    (await save()).scene.symbols.app.children[1].syncOffsets,
    next.children[1].syncOffsets,
  );
  await click("projects");
  const simple = {
    frames: 3,
    art: app.art,
    children: [],
    labels: { opening: 1 },
  };
  doc.actions = {};
  doc.scene.symbols.app = simple;
  await upload(doc);
  await run(duplicate);
  assert.deepEqual((await save()).scene.symbols.app.sceneStarts, {
    1: "Scene 1",
    4: "Scene 1 copy",
  });
  await click("projects");
  simple.frames = 1001;
  await upload(doc);
  await run(duplicate);
  assert.match(await page.textContent("#note"), /2,000 frames/);
  assert.equal((await save()).scene.symbols.app.frames, 1001);
  await click("projects");
}
