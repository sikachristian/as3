import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";

export async function checkOnionLayers(page, upload, click, download) {
  const children = ["red", "fixed", "invisible", "blue"].map((name, i) => ({
    name,
    symbol: "tile",
    y: 16 + i * 40,
    locked: i === 1,
    hidden: i === 2,
    keys: {
      1: { x: 16, visible: true, tween: true },
      9: { x: 80, visible: true },
    },
  }));
  const scene = {
    version: 1,
    width: 320,
    height: 240,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 48, art: [["rect", 0, 0, 320, 240, "#ffffff"]], children },
      tile: {
        frames: 1,
        w: 24,
        h: 24,
        art: [["rect", 0, 0, 24, 24, "#2266aa"]],
      },
    },
  };
  await upload({
    name: "Edit multiple frames",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const cell = (name, n) => page.getByTitle(name + " · " + n, { exact: true });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children;
  const select = async () => {
    await cell("red", 3).click();
    await cell("blue", 7).click({ modifiers: ["Shift"] });
  };
  const selection = () =>
    page
      .locator(".keySelected")
      .evaluateAll((nodes) => nodes.map((n) => n.title));
  await select();
  const expected = await selection();
  assert.equal(expected.length, 15);
  await cell("Scene", 3).dragTo(cell("Scene", 5));
  await click("centerFrame");
  await page.selectOption("#framePreview", "fit");
  await cell("red", 5).locator("canvas").waitFor();
  const grip = await page.locator("#timelineGrip").boundingBox();
  await page.mouse.move(grip.x + 8, grip.y + 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 8, grip.y - 35);
  await page.mouse.up();
  assert.deepEqual(await selection(), expected);
  assert.equal(await page.inputValue("#frame"), "5");
  await page.selectOption("#framePreview", "");
  await click("onion");
  await page.selectOption("#onionSize", "2");
  await click("editRange");
  const move = async () => {
    const b = await page.locator("#surface").boundingBox();
    const at = (x, y) =>
      page.mouse.move(b.x + (x * b.width) / 320, b.y + (y * b.height) / 240);
    await at(56, 24);
    await page.mouse.down();
    await at(80, 40);
    await page.mouse.up();
  };
  const verify = async () => {
    const moved = await save();
    for (let i = 0; i < 4; i++)
      for (let f = 1; f <= 10; f++) {
        const old = pose(children[i], f),
          next = pose(moved[i], f);
        const shifted = (i === 0 || i === 3) && f >= 3 && f <= 7;
        assert.deepEqual(
          [next.x, next.y],
          [old.x + (shifted ? 24 : 0), old.y + (shifted ? 16 : 0)],
          children[i].name + " at frame " + f,
        );
      }
    assert.deepEqual(moved.slice(1, 3), children.slice(1, 3));
    await click("undo");
    assert.deepEqual(await save(), children);
  };
  await move();
  await verify();
  const layer = (name) =>
    page.locator(".layerHead").getByText(name, { exact: true });
  await layer("red").click();
  await layer("blue").click({ modifiers: ["Shift"] });
  await move();
  await verify();
  await layer("blue").click();
  await move();
  const single = await save();
  assert.equal(pose(single[0], 5).x, 72);
  assert.deepEqual(single[3], children[3]);
  await click("undo");
  await click("onion");
  const reset = await page.locator("#timelineGrip").boundingBox();
  await page.mouse.move(reset.x + 8, reset.y + 2);
  await page.mouse.down();
  await page.mouse.move(reset.x + 8, reset.y + 39);
  await page.mouse.up();
  await click("projects");
}
