import { reveal } from "./inspector.js";
import { pose } from "../../packages/runtime/index.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function checkMotionPath(page, upload, click, download) {
  const keys = {
    1: { x: 48, y: 104, visible: true, tween: true },
    9: { x: 208, y: 104, visible: true },
  };
  const children = [
    { name: "runner", symbol: "tile", keys },
    {
      name: "slow",
      symbol: "tile",
      keys: { 1: { ...keys[1], ease: "in" }, 9: keys[9] },
    },
    {
      name: "still",
      symbol: "tile",
      keys: { 1: keys[1], 9: { ...keys[9], x: 48 } },
    },
    {
      name: "spare",
      symbol: "tile",
      keys: { 1: { ...keys[1], channels: ["rotation"] }, 9: keys[9] },
    },
    { name: "invisible", symbol: "tile", hidden: true, keys },
    { name: "line", symbol: "route", x: 32, y: 40 },
    { name: "closed", symbol: "loop", x: 16, y: 16 },
  ];
  const route = {
    kind: "pencil",
    pencilMode: "straighten",
    w: 160,
    h: 96,
    frames: 1,
    points: [
      [0, 0],
      [1, 0],
    ],
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 0],
          [160, 0],
        ],
        2,
        "#123456",
      ],
    ],
  };
  const scene = {
    version: 1,
    width: 320,
    height: 208,
    fps: 24,
    root: "app",
    symbols: {
      app: { children, frames: 10, art: [["rect", 0, 0, 320, 208, "#ffffff"]] },
      tile: {
        frames: 1,
        w: 12,
        h: 12,
        art: [["rect", 0, 0, 12, 12, "#334455"]],
      },
      route,
      loop: {
        ...route,
        quadratic: true,
        points: [
          [0, 0],
          [1, 1],
          [0, 0],
        ],
      },
    },
  };
  const project = {
    name: "Motion paths",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  await upload(project);
  const jump = (name, n = 1) =>
    page.getByTitle(name + " · " + n, { exact: true }).click();
  const button = (name) =>
    page.getByRole("button", { name, exact: true, includeHidden: true });
  const command = async (name) => (await reveal(page, button(name))).click();
  const handle = (name) =>
    page.locator('#pathHandles [aria-label="' + name + '"]');
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layer = async (i = 0) => (await save()).scene.symbols.app.children[i];
  const drag = async (name, dx, dy, cancel = false) => {
    // The inspector can reflow the stage between consecutive edits.
    // Wait for a stable, hittable SVG control before measuring its center.
    await handle(name).hover();
    const box = await handle(name).boundingBox(),
      stage = await page.locator("#surface").boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert(await page.locator("#pathHandles").evaluate(
      (svg) => svg.hasPointerCapture(1),
    ), "Missed " + name + " at " + x + ", " + y);
    await page.mouse.move(
      x + (dx * stage.width) / scene.width,
      y + (dy * stage.height) / scene.height,
      { steps: 3 },
    );
    if (cancel)
      await page
        .locator("#pathHandles")
        .dispatchEvent("pointercancel", { pointerId: 1 });
    await page.mouse.up();
  };
  const snap = page.locator("#snap"),
    wasSnapping = await snap.isChecked();
  await snap.uncheck();
  await jump("runner");
  await command("Edit motion path");
  assert.equal(await handle("Motion path for runner").count(), 1);
  await command("Always show motion paths");
  assert.equal(await page.locator("#pathHandles polyline").count(), 4);
  assert.equal(await handle("Motion path for invisible").count(), 0);
  await command("Always show motion paths");
  await drag("Motion bend 1", 0, -40, true);
  assert.deepEqual((await layer()).keys, keys);
  await drag("Motion bend 1", 0, -40);
  const bent = await layer();
  assert.equal(pose(bent, 5).y, 64);
  await click("undo");
  assert.deepEqual((await layer()).keys, keys);
  await click("redo");
  await command("Orient to motion path");
  const oriented = await layer();
  assert.ok(Math.abs(pose(oriented, 1).rotation + 45) < 0.02);
  assert.ok(Math.abs(pose(oriented, 10).rotation - 45) < 0.02);
  await drag("Motion key 9", 16, 8);
  assert.deepEqual((await layer()).keys[9], { ...keys[9], x: 224, y: 112 });
  await page.keyboard.down("Shift");
  await drag("Motion key 9", 8, 0);
  await page.keyboard.up("Shift");
  assert.equal((await layer()).keys[1].x, 56);
  await click("undo");
  await command("Copy motion path");
  await command("Straighten motion path");
  assert.equal(pose(await layer(), 5).y, 108);
  await jump("slow");
  const before = await layer(1);
  assert.equal(pose(before, 5).x, 88);
  await command("Rove motion keys");
  assert.equal(pose(await layer(1), 5).x, 128);
  await command("Restore keyed motion");
  assert.deepEqual(await layer(1), before);
  await jump("still");
  await command("Orient to motion path");
  await command("Rove motion keys");
  assert.match(await page.textContent("#note"), /Move the object/);
  await jump("invisible");
  assert.equal(await button("Paste motion path").count(), 0);
  await jump("spare");
  assert.equal(await handle("Motion key 1").count(), 0);
  await jump("closed");
  await command("Copy stroke as motion path");
  assert.match(await page.textContent("#note"), /open stroke/);
  await jump("line");
  await command("Copy stroke as motion path");
  await jump("runner");
  await command("Paste motion path");
  const pasted = await layer();
  assert.deepEqual(pasted.motionPath, [
    [32, 40, 0],
    [192, 40, 160],
  ]);
  await drag("Motion path end", -160, 0);
  assert.deepEqual((await layer()).motionPath, pasted.motionPath);
  await page.keyboard.down("Shift");
  await drag("Motion path end", 0, 8);
  await page.keyboard.up("Shift");
  assert.equal((await layer()).motionPath[0][1], 48);
  await click("undo");
  await command("Reverse motion path");
  const reversed = await layer();
  assert.equal(pose(reversed, 1).x, 192);
  assert.equal(pose(reversed, 9).rotation, 180);
  await drag("Motion path bend", 0, 32);
  assert.ok(Math.abs(pose(await layer(), 5).y - 72) < 0.01);
  await drag("Motion path start", 8, 0);
  const moved = (await layer()).motionPath;
  assert.deepEqual(moved[0], [40, 40, 0]);
  assert.deepEqual(moved.at(-1).slice(0, 2), [192, 40]);
  await drag("Motion path end", 0, 16);
  const saved = await save();
  const adjusted = saved.scene.symbols.app.children[0];
  assert.deepEqual(adjusted.motionPath[0], [40, 40, 0]);
  assert.deepEqual(adjusted.motionPath.at(-1).slice(0, 2), [192, 56]);
  assert.deepEqual(saved.scene.symbols.route, route);
  await command("Edit motion path");
  assert.equal(await handle("Motion path bend").count(), 0);
  await click("projects");
  await upload(saved);
  await jump("runner", 5);
  const got = Number(await page.getByLabel("Y", { exact: true }).inputValue());
  assert.ok(Math.abs(got - pose(adjusted, 5).y) < 0.001);
  await snap.setChecked(wasSnapping);
  await click("projects");
}
