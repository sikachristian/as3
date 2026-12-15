import { reveal } from "./inspector.js";
import { pose } from "../../packages/runtime/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

export async function checkMotionGraph(page, upload, click, download) {
  const keys = {
    1: { visible: true, tween: true, x: 10, y: 64, rotation: 5, alpha: 1 },
    5: {
      visible: true,
      tween: true,
      x: 25,
      y: 64,
      rotation: 25,
      alpha: 0.6,
      curves: { x: "out" },
    },
    9: { visible: true, x: 40, y: 64, rotation: 85, alpha: 0 },
  };
  const children = [
    { name: "source", symbol: "tile", keys },
    {
      name: "target",
      symbol: "tile",
      keys: {
        3: {
          visible: true,
          tween: true,
          x: 100,
          y: 64,
          rotation: 20,
          ease: "in",
          bendY: -10,
        },
        7: {
          visible: true,
          tween: true,
          x: 120,
          y: 80,
          rotation: 60,
          curves: { rotation: "smooth" },
        },
        15: { visible: true, x: 200, y: 96, rotation: 120 },
      },
    },
    { name: "short", symbol: "tile", keys: { 1: keys[1], 2: keys[9] } },
    {
      name: "partial",
      symbol: "tile",
      keys: { 1: { ...keys[1], channels: ["rotation"] }, 9: keys[9] },
    },
    {
      name: "guided",
      symbol: "tile",
      keys,
      motionPath: [
        [10, 10, 0],
        [30, 10, 20],
      ],
      orientPath: true,
    },
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 200,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 18, art: [["rect", 0, 0, 320, 200, "#ffffff"]], children },
      tile: {
        frames: 1,
        w: 14,
        h: 14,
        art: [["rect", 0, 0, 14, 14, "#abcdef"]],
      },
    },
  };
  await upload({
    name: "Motion graph",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const jump = (name, n) =>
    page.getByTitle(name + " · " + n, { exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const button = (name) =>
    page.getByRole("button", { name, exact: true, includeHidden: true });
  const command = async (name) => (await reveal(page, button(name))).click();
  const channel = async (name) =>
    (await reveal(page, field("Motion channel"))).selectOption(name);
  const graph = field("Motion property graph");
  const key = (t) => graph.locator('[aria-label="Motion graph key ' + t + '"]');
  const get = async (i = 0) =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children[i];
  async function drag(t, dx, dy, cancel = false) {
    await reveal(page, graph);
    await graph.scrollIntoViewIfNeeded();
    const b = await graph.boundingBox(),
      point = await key(t).boundingBox();
    const x = point.x + point.width / 2,
      y = point.y + point.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (dx * b.width) / 360, y + (dy * b.height) / 186, {
      steps: 3,
    });
    if (cancel) await graph.dispatchEvent("pointercancel");
    await page.mouse.up();
  }
  await jump("source", 1);
  await channel("x");
  assert.equal(await graph.locator("circle").count(), 3);
  assert.ok(await button("Delete motion key").isDisabled());
  await command("Copy property curve");
  await jump("target", 3);
  await command("Paste property curve");
  const ordinary = await get(1);
  const at = (p) => [3, 9, 15].map((t) => pose(p, t).x);
  assert.deepEqual(at(ordinary), [10, 25, 40]);
  assert.equal(pose(ordinary, 12).x, 36.25);
  assert.deepEqual(ordinary.keys[9].channels, ["x"]);
  for (let f = 3; f <= 15; f++) {
    const a = pose(children[1], f),
      b = pose(ordinary, f);
    assert.deepEqual([a.y, a.rotation], [b.y, b.rotation]);
  }
  await click("undo");
  assert.deepEqual(await get(1), children[1]);
  await command("Paste curve to fit range");
  const fitted = await get(1);
  assert.deepEqual(at(fitted), [100, 150, 200]);
  assert.equal(pose(fitted, 12).x, 187.5);
  await jump("target", 12);
  assert.equal(await field("X").inputValue(), "187.5");
  assert.match(await field("Motion graph value").textContent(), /187\.5/);
  await jump("short", 1);
  await command("Paste property curve");
  assert.match(await page.textContent("#note"), /longer tween/);
  assert.deepEqual(await get(2), children[2]);
  await jump("partial", 1);
  assert.equal(await graph.count(), 0);
  await jump("guided", 1);
  assert.equal(await graph.count(), 0);
  await channel("rotation");
  assert.equal(await graph.count(), 0);
  await jump("source", 3);
  await channel("x");
  await command("Add motion key");
  assert.deepEqual((await get()).keys[3].channels, ["x"]);
  await command("Delete motion key");
  assert.deepEqual(await get(), children[0]);
  await jump("source", 1);
  await drag(5, 40, -22, true);
  assert.deepEqual(await get(), children[0]);
  await drag(5, 40, -22);
  const moved = await get();
  assert.deepEqual(moved.keys[6].channels, ["x"]);
  assert.equal(moved.keys[5].channels.includes("x"), false);
  assert.equal(moved.keys[6].curves.x, "out");
  assert.ok(Math.abs(moved.keys[6].x - 30) < 0.4);
  for (let f = 1; f <= 9; f++)
    assert.equal(pose(moved, f).rotation, pose(children[0], f).rotation);
  await click("undo");
  await click("redo");
  assert.deepEqual(await get(), moved);
  await drag(6, 220, 0);
  assert.equal(await key(8).count(), 1);
  await click("undo");
  await key(1).click();
  assert.equal(await page.inputValue("#frame"), "1");
  const rect = await graph.boundingBox();
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 4);
  assert.equal(await page.inputValue("#frame"), "5");
  await command("Add motion key");
  assert.equal((await get()).keys[5].channels.includes("x"), true);
  await channel("alpha");
  await drag(9, -60, -180);
  assert.equal((await get()).keys[9].alpha, 1);
  await channel("rotation");
  await command("Paste property curve");
  assert.equal((await get()).keys[5].rotation, 25);
  await channel("y");
  await command("Copy property curve");
  assert.ok(await button("Paste curve to fit range").isDisabled());
  await channel("all");
  assert.equal(await graph.count(), 0);
  await channel("x");
  await jump("source", 12);
  assert.equal(await graph.count(), 0);
  await click("projects");
}
