import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkSoundFrames(page, upload, click, download) {
  const data = wave();
  for (let i = 0; i < 8000; i++)
    data[44 + i] = 128 + 8 * (1 + Math.floor(i / 800));
  const tone = {
    name: "Steps.wav",
    duration: 1,
    bytes: data.toString("base64"),
    peaks: Array(128).fill(0.5),
  };
  const event = (layer) => ({
    id: "tone",
    layer,
    mode: "event",
    start: 0,
    end: 0.1,
    volume: 0,
    plays: 1,
  });
  const lead = { ...event("lead"), mode: "stream", end: 1, volume: 1 };
  const box = {
    frames: 1,
    art: [["rect", 0, 0, 20, 20, "#334455"]],
    w: 20,
    h: 20,
  };
  const layers = [
    {
      name: "lead",
      symbol: "box",
      keys: { 1: { visible: true, x: 2 }, 7: { visible: true, x: 7 } },
    },
    {
      name: "back",
      symbol: "box",
      keys: {
        1: { visible: true, x: 3 },
        3: { visible: false },
        6: { visible: true, x: 9 },
      },
    },
    { name: "lock", symbol: "box", locked: true },
    { name: "other", symbol: "alt" },
  ];
  const project = {
    name: "Audio frames",
    main: "package {public class Main {}}",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 160,
      height: 120,
      fps: 10,
      sounds: { tone },
      symbols: {
        box,
        alt: box,
        app: {
          frames: 12,
          children: layers,
          cues: {
            1: lead,
            3: [event("lock"), event("other")],
            5: event("back"),
            7: event("lead"),
          },
        },
      },
    },
  };
  const cell = (layer, n) =>
    page.getByTitle(layer + " · " + n, { exact: true });
  const drag = async (from, a, to, b, copy = false) => {
    if (copy) await page.keyboard.down("Alt");
    await cell(from, a).dragTo(cell(to, b));
    if (copy) await page.keyboard.up("Alt");
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const read = async () => (await save()).scene.symbols.app;
  const op = (v) => page.selectOption("#frameOps", v);
  const find = (r, n, name = "lead") =>
    [].concat(r.cues[n] ?? []).find((c) => c.layer === name);
  const group = async (a, b) => {
    await cell("lead", a).click();
    await cell("back", b).click({ modifiers: ["Shift"] });
  };
  const message = async (pattern) =>
    assert.match(await page.innerText("#note"), pattern);
  await upload(project);
  await cell("lead", 3).click();
  await click("audio");
  await click("splitSound");
  const split = await save();
  const tail = { ...lead, segment: [0.2, 1] };
  assert.deepEqual(find(split.scene.symbols.app, 3), tail);
  await drag("lead", 3, "lock", 5);
  await message(/unlocked/);
  await drag("lead", 3, "lead", 7);
  await message(/empty sound/);
  await drag("lead", 3, "other", 3);
  await message(/empty sound/);
  await drag("lead", 3, "lead", 5);
  const moved = await save();
  const r = moved.scene.symbols.app;
  assert.deepEqual(r.children, layers);
  assert.deepEqual(r.cues[3], project.scene.symbols.app.cues[3]);
  assert.deepEqual(find(r, 5), tail);
  assert.deepEqual(find(r, 5, "back"), event("back"));
  const steps = await page.evaluate(async (scene) => {
    const { movieAudio } = await import("/movie-audio.js");
    const pcm = await movieAudio(scene);
    const view = new DataView(pcm.buffer);
    return Array.from({ length: 7 }, (_, i) =>
      Math.round(view.getInt16(4 * (i * 4410 + 500), true) / 2048),
    );
  }, moved.scene);
  assert.deepEqual(steps, [1, 2, 0, 0, 3, 4, 0]);
  await click("undo");
  assert.deepEqual(find(await read(), 3), tail);
  await click("redo");
  assert.deepEqual(find(await read(), 5), tail);
  await click("projects");
  await upload(moved);
  await cell("lead", 1).click();
  await cell("lead", 7).click({ modifiers: ["Shift"] });
  await op("reverse");
  const reversed = await read();
  assert.deepEqual(find(reversed, 3), tail);
  assert.deepEqual(find(reversed, 5, "back"), event("back"));
  assert.deepEqual(find(reversed, 1), event("lead"));
  assert.deepEqual(find(reversed, 7).segment, [0, 0.2]);
  await click("undo");
  await drag("lead", 5, "other", 8, true);
  assert.deepEqual(find(await read(), 8, "other"), { ...tail, layer: "other" });
  assert.deepEqual(find(await read(), 5), tail);
  await click("undo");
  await drag("lead", 7, "lead", 8);
  assert.deepEqual(find(await read(), 8), event("lead"));
  await click("undo");
  await drag("lead", 7, "lead", 5, true);
  await message(/empty sound/);
  await cell("lead", 5).click();
  await op("cut");
  const cut = await read();
  assert.deepEqual(cut.cues[5], event("back"));
  await cell("back", 8).click();
  await op("paste");
  assert.deepEqual(find(await read(), 8, "back"), { ...tail, layer: "back" });
  await click("undo");
  await click("undo");
  await group(4, 6);
  await drag("lead", 4, "lead", 8);
  const block = await read();
  assert.deepEqual(find(block, 9), tail);
  assert.deepEqual(find(block, 9, "back"), event("back"));
  assert.equal(block.cues[5], undefined);
  assert.equal(block.children[1].keys[8].visible, false);
  assert.deepEqual(block.cues[3], r.cues[3]);
  await click("undo");
  await group(4, 6);
  await drag("lead", 5, "lead", 6, true);
  const overlap = await read();
  assert.deepEqual(find(overlap, 6), tail);
  assert.deepEqual(find(overlap, 6, "back"), event("back"));
  await click("undo");
  await group(4, 6);
  await op("copy");
  await cell("lead", 8).click();
  await op("paste");
  const copied = await read();
  assert.deepEqual(find(copied, 9, copied.children[1].name), {
    ...tail,
    layer: copied.children[1].name,
  });
  await click("undo");
  await cell("lead", 5).click();
  await op("copy");
  await cell("other", 7).click();
  await op("paste");
  const inserted = await read();
  assert.deepEqual(find(inserted, 7, inserted.children[4].name), {
    ...tail,
    layer: inserted.children[4].name,
  });
  await click("projects");
  // A drawing, anchor and cue may occupy a single timeline cell. Moving
  // that cell must keep all three aligned, with or without a transform key.
  for (const keyed of [false, true]) {
    const linked = structuredClone(project);
    const timeline = linked.scene.symbols.app;
    linked.scene.symbols.box.frames = 4;
    timeline.children = [
      {
        name: "lead",
        symbol: "box",
        sync: "single",
        drawings: { 3: 2, 9: 4 },
        frameMarkers: {
          3: { type: "anchor", text: "arrival" },
          8: { type: "comment", text: "hold" },
        },
        ...(keyed
          ? { keys: { 1: { visible: true }, 3: { x: 5, visible: true } } }
          : {}),
      },
    ];
    timeline.cues = { 3: tail };
    await upload(linked);
    await drag("lead", 3, "lead", 5);
    const movedCell = await read();
    const layer = movedCell.children[0];
    assert.deepEqual(layer.drawings, { 5: 2, 9: 4 });
    assert.equal(layer.frameMarkers[3], undefined);
    assert.deepEqual(layer.frameMarkers[5], {
      type: "anchor",
      text: "arrival",
    });
    assert.deepEqual(movedCell.cues, { 5: tail });
    if (keyed) assert.equal(layer.keys[5].x, 5);
    await click("undo");
    await drag("lead", 3, "lead", 8);
    await message(/unmarked/);
    await drag("lead", 3, "lead", 9);
    await message(/without a drawing key/);
    await drag("lead", 3, "lead", 5, true);
    const dup = await read();
    assert.deepEqual(dup.children[0].drawings, { 3: 2, 5: 2, 9: 4 });
    assert.equal(dup.children[0].frameMarkers[5].text, "arrival_copy1");
    assert.equal(dup.children[0].frameMarkers[3].text, "arrival");
    assert.deepEqual(dup.cues, { 3: tail, 5: tail });
    await click("projects");

    if (keyed) {
      // Move across a second drawing key that has no matching transform key.
      timeline.children[0].drawings[5] = 3;
      await upload(linked);
      await cell("lead", 3).click();
      await cell("lead", 5).click({ modifiers: ["Shift"] });
      await drag("lead", 3, "lead", 5);
      const overlap = await read();
      assert.deepEqual(overlap.children[0].drawings, { 5: 2, 7: 3, 9: 4 });
      assert.deepEqual(overlap.cues, { 5: tail });
      await click("projects");
    }
  }
  const button = structuredClone(project);
  const btn = button.scene.symbols.app;
  btn.stateButton = true;
  btn.frames = 4;
  btn.cues = { 2: event("lead") };
  btn.children = [
    {
      name: "lead",
      symbol: "box",
      keys: {
        1: { visible: true },
        2: { visible: true },
        4: { visible: true },
      },
    },
    { name: "back", symbol: "box" },
  ];
  await upload(button);
  await cell("lead", 2).click();
  await cell("lead", 4).click({ modifiers: ["Shift"] });
  await op("reverse");
  await message(/Hit frame/);
  await cell("lead", 2).click();
  await drag("lead", 2, "lead", 4);
  await message(/Hit frame/);
  await cell("lead", 2).click();
  await op("copy");
  await cell("back", 4).click();
  await op("paste");
  await message(/Hit frame/);
  await group(2, 2);
  await drag("lead", 2, "lead", 4);
  await message(/Hit frame/);
  assert.deepEqual((await read()).cues, btn.cues);
  await click("projects");
}
