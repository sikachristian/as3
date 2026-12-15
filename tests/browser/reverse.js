import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkReverse(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 360,
    height: 200,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 9,
        art: [["rect", 0, 0, 360, 200, "#ffffff"]],
        children: [
          {
            name: "flight",
            symbol: "tile",
            keys: {
              1: {
                x: 10,
                y: 20,
                tween: true,
                visible: true,
                ease: "in",
                bendY: -10,
                curves: { rotation: [0, 0, 1, 1] },
              },
              5: { x: 110, y: 20, rotation: 90, visible: true },
            },
          },
          { name: "target", symbol: "tile", x: 140, y: 80 },
          {
            name: "finish",
            symbol: "tile",
            x: 220,
            y: 100,
            keys: { 9: { x: 99, y: 12, visible: true } },
          },
        ],
      },
      tile: {
        frames: 1,
        art: [["rect", 0, 0, 20, 20, "#ff0000"]],
        w: 20,
        h: 20,
      },
    },
  };
  const flight = scene.symbols.app.children[0];
  Object.assign(flight.keys[1].curves, { y: [0.25, 0.1, 0.5, 1], x: "smooth" });
  Object.assign(flight.keys[5], { tween: true, ease: "out", bendX: 15 });
  flight.keys[9] = { visible: true, x: 200, y: 80, rotation: 180 };
  await upload({
    name: "Custom motion",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const { pose } = await import("../../packages/runtime/index.js");
  const reverse = async () => {
    await page.getByTitle("flight · 1", { exact: true }).click();
    await page.selectOption("#frameOps", "all");
    await page.selectOption("#frameOps", "reverse");
    return JSON.parse(
      await readFile(await (await download("save")).path(), "utf8"),
    ).scene.symbols.app.children[0];
  };
  const a = await reverse();
  assert.deepEqual(Object.keys(a.keys), ["1", "5", "9"]);
  assert.equal(a.keys[1].ease, "in");
  assert.equal(a.keys[5].ease, "out");
  assert.deepEqual(a.keys[5].curves.y, [0.5, 0, 0.75, 0.9]);
  const b = await reverse();
  for (let f = 1; f <= 9; f++) {
    const before = pose(flight, f);
    for (const name of ["x", "y", "rotation"]) {
      assert.ok(Math.abs(before[name] - pose(a, 10 - f)[name]) < 0.00001);
      assert.ok(Math.abs(before[name] - pose(b, f)[name]) < 0.00001);
    }
  }
  await page.getByTitle("flight · 5", { exact: true }).click();
  await click("empty");
  await reverse();
  await click("projects");
}
