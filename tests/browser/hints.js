import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose, contour } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";
export async function checkHints(page, upload, click, download) {
  const shape = { kind: "rect", points: contour("rect"), fill: "#ff0000" };
  const layer = {
    name: "morph",
    symbol: "tile",
    x: 80,
    y: 40,
    keys: {
      1: { visible: true, tween: true, shape },
      5: { visible: true, shape },
    },
  };
  const scene = {
    version: 1,
    width: 320,
    height: 240,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        art: [["rect", 0, 0, 320, 240, "#ffffff"]],
        frames: 5,
        children: [layer],
      },
      tile: {
        ...shape,
        kind: "rect",
        w: 160,
        h: 160,
        frames: 1,
        art: [["rect", 0, 0, 160, 160, "#ff0000"]],
      },
    },
  };
  delete scene.symbols.tile.points;
  await upload({
    name: "Hints",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const jump = (n) => page.getByTitle("morph · " + n, { exact: true }).click();
  const command = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const marker = (part) =>
    page.getByLabel("Shape hint " + part, { exact: true });
  const drag = async (part, x, y, cancel = false) => {
    const rect = await page.locator("#surface").boundingBox();
    await marker(part).hover();
    await page.mouse.down();
    await page.mouse.move(
      rect.x + (x * rect.width) / 320,
      rect.y + (y * rect.height) / 240,
      { steps: 4 },
    );
    if (cancel) await marker(part).dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const color = () =>
    page
      .locator("#art canvas")
      .evaluate((c) => c.getContext("2d").getImageData(90, 50, 1, 1).data[1]);
  await jump(3);
  assert.equal(await color(), 0);
  await jump(1);
  await command("Add shape hint");
  assert.equal(await marker("a start").getAttribute("fill"), "#ff6464");
  await drag("a start", 160, 120);
  await drag("a start", 240, 120, true);
  assert.equal(await marker("a start").getAttribute("fill"), "#ff6464");
  await drag("a start", 240, 120);
  assert.equal(await marker("a start").getAttribute("fill"), "#ffdc54");
  await command("Show shape hints");
  assert.equal(await marker("a start").count(), 0);
  await command("Show shape hints");
  await jump(3);
  assert.equal(await color(), 0);
  await jump(5);
  await drag("a end", 160, 200);
  assert.equal(await marker("a end").getAttribute("fill"), "#65e897");
  await jump(3);
  assert.equal(await color(), 255);
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const p = saved.scene.symbols.app.children[0];
  assert.deepEqual(p.keys[1].hints, [[0, 24]]);
  assert.deepEqual(pose(p, 3).shape.points[0], [0.75, 0.75]);
  await jump(1);
  await command("Add shape hint");
  await drag("b start", 80, 120);
  await jump(5);
  await drag("b end", 160, 40);
  await jump(3);
  assert.equal(await color(), 255);
  await jump(1);
  await page.selectOption("#frameOps", "all");
  await page.selectOption("#frameOps", "reverse");
  await jump(3);
  assert.equal(await color(), 255);
  await click("undo");
  await jump(1);
  await drag("b start", 330, 120);
  assert.equal(await marker("b start").count(), 0);
  await jump(5);
  await command("Remove all shape hints");
  assert.equal(await marker("a end").count(), 0);
  await click("undo");
  await jump(1);
  await command("Remove all shape hints");
  await jump(3);
  assert.equal(await color(), 0);
  await click("projects");
}
