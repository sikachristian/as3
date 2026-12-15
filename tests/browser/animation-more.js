import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkAnimationMore(page, upload, click, download) {
  const children = ["first", "second"].map((name, i) => ({
    name,
    symbol: "tile",
    keys: {
      1: {
        x: 20,
        y: 30 + 80 * i,
        rotation: 0,
        alpha: 1,
        tween: true,
        visible: true,
      },
      9: { x: 180, y: 30 + 80 * i, rotation: 80, alpha: 0.2, visible: true },
    },
  }));
  const scene = {
    version: 1,
    width: 320,
    height: 220,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 9, art: [["rect", 0, 0, 320, 220, "#ffffff"]], children },
      tile: {
        frames: 1,
        w: 16,
        h: 16,
        art: [["rect", 0, 0, 16, 16, "#3f86db"]],
      },
    },
  };
  await upload({
    name: "Easing handles",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const control = (label) => page.getByLabel(label, { exact: true });
  const set = async (label, value) => {
    const field = await reveal(page, control(label));
    await field.fill(String(value));
    await field.press("Tab");
  };
  const select = async (label, value) =>
    (await reveal(page, control(label))).selectOption(value);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const cell = (name, f) => page.getByTitle(name + " · " + f, { exact: true });
  const graph = page.locator("#properties canvas.curve");
  await cell("first", 1).click();
  await select("Motion channel", "x");
  assert.equal(await button("Paste curve").isDisabled(), true);
  await select("Channel curve", "custom");
  const drag = async (x, y, dx, dy, cancel = false) => {
    await graph.scrollIntoViewIfNeeded();
    const b = await graph.boundingBox();
    const at = (u, v) =>
      page.mouse.move(b.x + (u * b.width) / 360, b.y + (v * b.height) / 180);
    await at(x, y);
    await page.mouse.down();
    await at(x + dx, y + dy);
    if (cancel) await graph.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const handles = () =>
    Promise.all(
      ["Time 1", "Value 1", "Time 2", "Value 2"].map(async (label) =>
        Number(await control(label).inputValue()),
      ),
    );
  const preset = [0.25, 0.1, 0.25, 1];
  await drag(300, 150, -20, 10);
  await drag(95, 154, 0, 0);
  await drag(95, 154, 50, -42, true);
  assert.deepEqual(await handles(), preset);
  await drag(95, 154, 85, -48);
  const changed = await handles();
  assert.ok(Math.abs(changed[0] - 0.5) < 0.01);
  assert.ok(Math.abs(changed[1] - 0.4) < 0.01);
  await click("undo");
  assert.deepEqual(await handles(), preset);
  await click("redo");
  assert.deepEqual(await handles(), changed);
  await drag(95, 10, 0, 60);
  assert.ok(Math.abs((await handles())[3] - 0.625) < 0.01);
  for (const [label, value] of [
    ["Time 1", 0.5],
    ["Value 1", 0],
    ["Time 2", 0.5],
    ["Value 2", 0],
  ])
    await set(label, value);
  await button("Copy curve").click();
  const custom = [0.5, 0, 0.5, 0];
  const first = (await save()).scene.symbols.app.children[0];
  assert.deepEqual(first.keys[1].curves.x, custom);
  assert.equal(pose(first, 5).rotation, 40);
  assert.ok(Math.abs(pose(first, 5).x - 40) < 1e-5);
  await button("Apply curve to all").click();
  assert.equal(await control("Easing").inputValue(), "custom");
  assert.equal(await control("Motion channel").inputValue(), "all");
  const keyDefault = async (expected) => {
    await cell("first", 4).click({ button: "right" });
    await button("Insert property key").click();
    assert.equal(await page.inputValue("#keyChannel"), expected);
    await page.keyboard.press("Escape");
  };
  await keyDefault("x");
  const shared = (await save()).scene.symbols.app.children[0];
  assert.deepEqual(shared.keys[1].ease, custom);
  assert.equal(shared.keys[1].curves, undefined);
  // Tangents [0.5,0,0.5,0] yield y=u^3 where x=1.5u-1.5u²+u³.
  // Check samples independently of the editor's Bézier solver.
  for (const [f, progress] of [
    [1, 0],
    [3, 0.0082380241],
    [5, 0.125],
    [9, 1],
  ]) {
    await cell("first", f).click();
    const v = pose(shared, f);
    assert.ok(Math.abs(v.x - (20 + 160 * progress)) < 0.003);
    assert.ok(Math.abs(v.rotation - 80 * progress) < 0.003);
    assert.ok(Math.abs(v.alpha - (1 - 0.8 * progress)) < 0.0001);
    assert.ok(Math.abs(Number(await control("X").inputValue()) - v.x) < 0.001);
  }
  await cell("second", 1).click();
  await select("Easing", "in");
  await select("Easing", "custom");
  await button("Paste curve").click();
  assert.deepEqual(await handles(), custom);
  await button("Reverse curve").click();
  assert.deepEqual(await handles(), [0.5, 1, 0.5, 1]);
  await select("Motion channel", "rotation");
  await button("Paste curve").click();
  await select("Channel curve", "out");
  await select("Channel curve", "");
  await button("Paste curve").click();
  const saved = await save();
  const [a, b] = saved.scene.symbols.app.children;
  assert.deepEqual(a, shared);
  assert.deepEqual(b.keys[1].curves.rotation, custom);
  assert.deepEqual(b.keys[1].ease, [0.5, 1, 0.5, 1]);
  assert.equal(saved.scene.symbols.app.frames, 9);
  assert.ok(Math.abs(pose(b, 5).rotation - 10) < 1e-5);
  assert.ok(Math.abs(pose(b, 5).x - 160) < 1e-5);
  await click("projects");
  await upload(saved);
  await cell("second", 1).click();
  await select("Motion channel", "rotation");
  assert.deepEqual(await handles(), custom);
  await keyDefault("rotation");
  await click("projects");
}
