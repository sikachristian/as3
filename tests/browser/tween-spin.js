import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkTweenSpin(page, upload, click, download) {
  const children = [
    {
      name: "wheel",
      symbol: "tile",
      keys: {
        1: { x: 20, y: 45, rotation: 350, tween: true, visible: true },
        9: { x: 140, y: 45, rotation: 10, visible: true },
      },
    },
    { name: "copy", symbol: "tile", x: 50, y: 90, rotation: 30 },
    {
      name: "partial",
      symbol: "tile",
      keys: {
        1: {
          x: 30,
          y: 120,
          rotation: 0,
          tween: true,
          visible: true,
          spin: { direction: "cw", turns: 1 },
        },
        5: {
          x: 90,
          y: 120,
          channels: ["x"],
          tween: true,
          visible: true,
          ease: "in",
        },
        9: { x: 110, y: 120, rotation: 0, visible: true, tween: true },
      },
    },
    {
      name: "guide",
      symbol: "tile",
      orientPath: true,
      keys: {
        1: { x: 30, y: 150, tween: true, visible: true },
        9: { x: 120, y: 150, visible: true },
      },
    },
  ];
  await upload({
    name: "Wheel",
    main: "package { public class Main {} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 320,
      height: 180,
      fps: 24,
      symbols: {
        app: {
          frames: 9,
          children,
          art: [["rect", 0, 0, 320, 180, "#ffffff"]],
        },
        tile: {
          frames: 1,
          w: 16,
          h: 8,
          art: [["rect", 0, 0, 16, 8, "#ff4400"]],
        },
      },
    },
  });
  const cell = (name, f = 1) =>
    page.getByTitle(name + " · " + f, { exact: true }).click();
  const prop = (name) => reveal(page, page.getByLabel(name, { exact: true }));
  const set = async (name, value) => (await prop(name)).selectOption(value);
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children;
  const direction = (value) => set("Tween rotation", value);
  const turns = async (value) => {
    const count = await prop("Extra turns");
    await count.fill(String(value));
    await count.press("Enter");
  };
  const reverse = async (layer = 0) => {
    await cell(children[layer].name);
    await page.selectOption("#frameOps", "all");
    await page.selectOption("#frameOps", "reverse");
    return (await save())[layer];
  };
  const graph = page.getByLabel("Motion graph value");
  const midpoint = async (expected) => {
    await cell("wheel", 5);
    assert.equal(await graph.textContent(), "Frame 5 · rotation = " + expected);
    await cell("wheel");
  };
  const menu = async (label) => {
    await page
      .getByTitle("wheel · 5", { exact: true })
      .click({ button: "right" });
    await page
      .locator("#frameMenu")
      .getByRole("button", { name: label, exact: true })
      .click();
  };
  await cell("guide");
  assert.equal(await page.getByLabel("Tween rotation").count(), 0);
  await cell("partial", 5);
  assert.equal(await page.getByLabel("Tween rotation").count(), 0);
  assert.equal(pose(children[2], 5).rotation, 180);
  await cell("partial", 9);
  assert.equal(
    await page.getByText("Tween rotation needs a visible end key.").count(),
    1,
  );
  const sparse = await reverse(2);
  assert.deepEqual(sparse.keys[1].spin, { direction: "ccw", turns: 1 });
  assert.equal(sparse.keys[5].spin, undefined);
  assert.equal(pose(sparse, 3).rotation, -90);
  await cell("wheel");
  assert.equal(await (await prop("Tween rotation")).inputValue(), "auto");
  await set("Motion channel", "rotation");
  await midpoint(180);
  await cell("wheel", 5);
  await action("Add motion key");
  await click("undo");
  await cell("wheel");
  await direction("nearest");
  await midpoint(360);
  await menu("Split motion");
  assert.equal((await save())[0].keys[5].spin.direction, "nearest");
  await click("undo");
  await cell("wheel");
  await direction("none");
  await midpoint(350);
  await direction("ccw");
  await turns(-3);
  assert.equal(await (await prop("Extra turns")).inputValue(), "0");
  await turns(1.3);
  await midpoint(0);
  await menu("Insert property key");
  await page.selectOption("#keyChannel", "x");
  await click("addPropertyKey");
  assert.equal(pose((await save())[0], 7).rotation, -175);
  await click("undo");
  await menu("Insert property key");
  await page.selectOption("#keyChannel", "rotation");
  await click("addPropertyKey");
  assert.equal(pose((await save())[0], 7).rotation, -175);
  await click("undo");
  await cell("wheel");
  await direction("cw");
  await midpoint(540);
  await turns(2);
  await cell("wheel", 5);
  await action("Add motion key");
  const split = (await save())[0];
  assert.equal(pose(split, 3).rotation, 535);
  assert.equal(pose(split, 7).rotation, 905);
  await click("undo");
  await cell("wheel");
  await turns(1);
  await cell("wheel", 9);
  assert.match(await graph.textContent(), /rotation = 730$/);
  await cell("wheel");
  await set("Channel curve", "in");
  await midpoint(445);
  await action("Copy motion");
  await cell("copy");
  await action("Paste motion");
  const [wheel, copy] = await save();
  assert.deepEqual(copy.keys[1].spin, { direction: "cw", turns: 1 });
  assert.equal(copy.keys[1].curves.rotation, "in");
  assert.equal(pose(copy, 5).rotation, 125);
  assert.equal(pose(copy, 5).x, 110);
  assert.equal(pose(wheel, 9).rotation, 10);
  await cell("wheel");
  await action("Copy property curve");
  await cell("copy");
  await action("Paste property curve");
  assert.equal(pose((await save())[1], 5).rotation, 445);
  const reversed = await reverse();
  assert.deepEqual(reversed.keys[1].spin, { direction: "ccw", turns: 1 });
  for (let f = 1; f <= 9; f++)
    assert.equal(
      Math.abs(
        (pose(reversed, f).rotation - pose(wheel, 10 - f).rotation) % 360,
      ),
      0,
    );
  assert.deepEqual((await reverse()).keys[1].spin, wheel.keys[1].spin);
  await cell("wheel");
  await direction("nearest");
  assert.equal((await reverse()).keys[1].spin.direction, "nearest");
  await cell("wheel");
  await direction("auto");
  assert.equal((await save())[0].keys[1].spin, undefined);
  await reverse();
  await cell("wheel");
  await reverse();
  await cell("wheel");
  await set("Motion channel", "x");
  await action("Copy property curve");
  await action("Paste property curve");
  await cell("wheel", 5);
  await action("Add motion key");
  await click("undo");
  await cell("wheel");
  await direction("none");
  const held = await reverse();
  assert.equal(pose(held, 1).rotation, 350);
  assert.equal(pose(held, 2).rotation, 10);
  assert.equal(pose(held, 9).rotation, 10);
  const arcs = await page.evaluate(async () => {
    const { rotationDistance } = await import("/player.js");
    return [
      rotationDistance(180, { direction: "nearest", turns: 0 }),
      rotationDistance(-540, { direction: "nearest", turns: 0 }),
      rotationDistance(0, { direction: "cw", turns: 2 }),
      rotationDistance(720, { direction: "ccw", turns: 1 }),
    ];
  });
  assert.deepEqual(arcs, [180, -180, 720, -360]);
  await click("projects");
}
