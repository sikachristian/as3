import { reveal } from "./inspector.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function checkGuides(page, upload, click, download) {
  const line = (name, points) => ({
    kind: "pencil",
    frames: 1,
    title: name,
    w: 100,
    h: 80,
    points,
    art: [
      ["stroke", 0, 0, points.map(([x, y]) => [x * 100, y * 80]), 2, "#00ff00"],
    ],
  });
  const keys = {
    1: { visible: true, x: 0, y: 0, tween: true },
    5: { visible: true, x: 50, y: 0 },
  };
  const scene = {
    version: 1,
    width: 240,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 6,
        art: [["rect", 0, 0, 240, 160, "#ffffff"]],
        children: [
          { name: "route", symbol: "line", guide: true, x: 20, y: 30 },
          { name: "dot", symbol: "point", guide: true },
          { name: "runner", symbol: "tile", keys },
          {
            name: "partner",
            symbol: "tile",
            keys: {
              1: { ...keys[1], ease: "in" },
              3: {
                visible: true,
                x: 25,
                y: 0,
                tween: true,
                rotation: 80,
                ease: "out",
              },
              5: { ...keys[5], rotation: 160 },
            },
          },
        ],
      },
      tile: {
        frames: 1,
        art: [["rect", 0, 0, 12, 12, "#ff0000"]],
        w: 12,
        h: 12,
      },
      line: line("Road", [
        [0, 0],
        [0.5, 1],
        [1, 0],
      ]),
      point: line("Point", [
        [0, 0],
        [0, 0],
      ]),
    },
  };
  await upload({
    name: "Guided animation",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: { 1: "stop();" },
  });
  const jump = (name, n = 1) =>
    page.getByTitle(name + " · " + n, { exact: true }).click();
  const read = (k) =>
    page.getByLabel(k, { exact: true }).inputValue().then(Number);
  const link = async (name) =>
    (
      await reveal(page, page.getByLabel("Motion guide", { exact: true }))
    ).selectOption(name);
  const command = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  await jump("runner");
  await link("dot");
  assert.equal(await read("X"), 0);
  await link("route");
  assert.equal(await read("X"), 20);
  assert.equal(await read("Y"), 30);
  await command("Orient to path");
  assert.ok((await read("Rotation")) > 45);
  await command("Reverse path");
  assert.equal(await read("X"), 120);
  assert.ok((await read("Rotation")) > 90);
  await jump("runner", 3);
  assert.ok((await read("Y")) > 60);
  await jump("runner", 6);
  assert.equal(await read("X"), 20);
  await jump("runner");
  await page
    .getByTitle("runner · 5", { exact: true })
    .click({ modifiers: ["Shift"] });
  await page.selectOption("#frameOps", "reverse");
  await jump("runner");
  assert.equal(await read("X"), 20);
  await click("undo");
  await jump("partner");
  await link("route");
  await jump("partner", 2);
  const early = [await read("X"), await read("Y")];
  await jump("partner");
  await page.selectOption("#frameOps", "reverse");
  assert.equal(await read("X"), 20);
  await page
    .getByTitle("partner · 5", { exact: true })
    .click({ modifiers: ["Shift"] });
  await page.selectOption("#frameOps", "reverse");
  await jump("partner");
  assert.equal(await read("X"), 120);
  await jump("partner", 2);
  assert.equal(await read("Rotation"), 140);
  await jump("partner", 4);
  assert.deepEqual([await read("X"), await read("Y")], early);
  await jump("partner", 6);
  assert.equal(await read("X"), 20);
  await link("");
  assert.equal(await read("X"), 0);
  await click("undo");
  await click("undo");
  await jump("partner", 2);
  assert.deepEqual([await read("X"), await read("Y")], early);
  await jump("partner");
  assert.equal(await read("X"), 20);
  await jump("route");
  const name = page.getByLabel("Instance", { exact: true });
  await reveal(page, name);
  await name.fill("road");
  await name.press("Tab");
  await jump("runner");
  assert.equal(
    await page.getByLabel("Motion guide", { exact: true }).inputValue(),
    "road",
  );
  await link("");
  assert.equal(await read("X"), 0);
  await jump("road");
  await command("Remove guide");
  await jump("partner");
  assert.equal(await read("X"), 0);
  await click("undo");
  await jump("partner");
  assert.equal(await read("X"), 20);
  const save = await download("save");
  const doc = JSON.parse(await readFile(await save.path(), "utf8"));
  assert.ok(doc.scene.symbols.app.children.at(-1).motionPath.length > 10);
  await click("test");
  const preview = page.frameLocator("iframe").locator("canvas");
  await preview.waitFor({ timeout: 15000 });
  const pixels = await preview.evaluate((el) =>
    [
      [25, 35],
      [120, 30],
    ].map(([x, y]) =>
      Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data),
    ),
  );
  assert.deepEqual(pixels, [
    [255, 0, 0, 255],
    [255, 255, 255, 255],
  ]);
  await page.click("#movie [data-close]");
  await click("projects");
}
