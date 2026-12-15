import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkPropertyKeys(page, upload, click, download) {
  const flight = {
    name: "flight",
    symbol: "box",
    keys: {
      1: {
        x: 8,
        y: 8,
        rotation: 0,
        visible: true,
        tween: true,
        ease: "in",
        bendY: 20,
        curves: { x: "smooth" },
      },
      9: { x: 200, y: 104, rotation: 90, visible: true },
    },
  };
  const scene = {
    version: 1,
    width: 320,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 9,
        art: [["rect", 0, 0, 320, 160, "#ffffff"]],
        children: [flight],
      },
      box: {
        w: 16,
        h: 16,
        frames: 1,
        art: [["rect", 0, 0, 16, 16, "#ff0000"]],
      },
    },
  };
  await upload({
    name: "Property keys",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const cell = (n) => page.getByTitle("flight · " + n, { exact: true });
  const action = async (n, label) => {
    await cell(n).click({ button: "right" });
    await page
      .locator("#frameMenu")
      .getByRole("button", { name: label, exact: true })
      .click();
  };
  const data = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children[0];
  const field = async (name, value) => {
    const t = await reveal(page, page.getByLabel(name, { exact: true }));
    await t.fill(String(value));
    await t.press("Tab");
  };
  await action(5, "Insert property key");
  const channel = await reveal(
    page,
    page.getByLabel("Property to key", { exact: true }),
  );
  await channel.selectOption("rotation");
  await click("addPropertyKey");
  await field("Rotation", 60);
  const curve = await reveal(
    page,
    page.getByLabel("Channel curve", { exact: true }),
  );
  await curve.selectOption("out");
  const keyed = await data();
  assert.deepEqual(keyed.keys[5].channels, ["rotation"]);
  assert.equal(pose(keyed, 3).rotation, 15);
  assert.equal(pose(keyed, 5).rotation, 60);
  assert.equal(pose(keyed, 7).rotation, 82.5);
  for (let f = 1; f <= 9; f++) {
    const a = pose(keyed, f),
      b = pose(flight, f);
    assert.deepEqual([a.x, a.y], [b.x, b.y]);
  }
  await field("Opacity %", 50);
  assert.deepEqual((await data()).keys[5].channels, ["rotation", "alpha"]);
  await field("X", 140);
  assert.ok((await data()).keys[5].channels.includes("x"));
  await click("undo");
  await click("undo");
  await cell(3).click();
  await cell(6).click({ modifiers: ["Shift"] });
  await action(4, "Split motion");
  assert.match(await page.locator("#note").textContent(), /single/);
  await cell(7).click();
  await action(7, "Split motion");
  const split = await data();
  assert.ok(split.keys[7].split);
  assert.equal(pose(split, 7).rotation, 82.5);
  assert.equal(pose(split, 7).x, pose(keyed, 7).x);
  await click("undo");
  assert.deepEqual((await data()).keys, keyed.keys);
  await click("redo");
  await cell(4).dblclick();
  assert.equal(await page.locator(".keySelected").count(), 6);
  await action(7, "Join motions");
  await cell(4).dblclick();
  assert.equal(await page.locator(".keySelected").count(), 8);
  await cell(1).click();
  assert.equal((await data()).keys[7].split, undefined);
  await action(1, "Split motion");
  assert.match(await page.locator("#note").textContent(), /inside/);
  await action(9, "Insert property key");
  assert.match(await page.locator("#note").textContent(), /inside/);
  await action(1, "Join motions");
  assert.match(await page.locator("#note").textContent(), /boundary/);
  await action(5, "Insert property key");
  await click("addPropertyKey");
  assert.deepEqual((await data()).keys[5].channels, ["rotation"]);
  await action(5, "Insert property key");
  await page.selectOption("#keyChannel", "scaleY");
  await click("addPropertyKey");
  await field("Scale Y %", 125);
  assert.equal(pose(await data(), 5).scaleY, 1.25);
  await action(5, "Clear keyframe");
  assert.equal((await data()).keys[5], undefined);
  await jumpNoKeys();
  await click("projects");
  delete flight.keys;
  await upload({
    name: "Unkeyed",
    scene,
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {} }",
  });
  await cell(4).click();
  await action(4, "Split motion");
  assert.match(await page.locator("#note").textContent(), /inside/);
  async function jumpNoKeys() {
    await action(9, "Clear keyframe");
    await action(1, "Clear keyframe");
    await action(4, "Split motion");
    assert.match(await page.locator("#note").textContent(), /inside/);
  }
  await click("projects");
}
