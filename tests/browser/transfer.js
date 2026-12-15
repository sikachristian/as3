import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkTransfer(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 240,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 12,
        art: [["rect", 0, 0, 240, 160, "#ffffff"]],
        children: [
          {
            name: "tile",
            symbol: "box",
            keys: {
              1: { x: 0, y: 0, visible: true },
              2: { visible: false },
              3: { x: 200, y: 0, visible: true },
            },
          },
          { name: "graphic", symbol: "box", sync: "loop" },
        ],
      },
      box: {
        frames: 1,
        w: 40,
        h: 40,
        art: [["rect", 0, 0, 40, 40, "#ff0000"]],
      },
    },
  };
  scene.symbols.other = structuredClone(scene.symbols.box);
  scene.symbols.app.children.push(
    { name: "locked", symbol: "box", locked: true },
    { name: "other", symbol: "other" },
  );
  await upload({
    name: "Frames",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const cell = (name, n) => page.getByTitle(name + " · " + n, { exact: true });
  const drag = async (name, n, copy = false) => {
    await cell("tile", 1).hover();
    if (copy) await page.keyboard.down("Alt");
    await page.mouse.down();
    const b = await cell(name, n).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + 8, { steps: 5 });
    await page.mouse.up();
    if (copy) await page.keyboard.up("Alt");
  };
  const layers = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children;
  await cell("tile", 1).hover();
  await page.mouse.down();
  await page.mouse.move(20, 20);
  await cell("tile", 1).dispatchEvent("pointercancel");
  await page.mouse.up();
  await drag("locked", 1);
  assert.match(await page.locator("#note").textContent(), /unlocked/);
  await cell("tile", 1).click();
  await cell("tile", 3).click({ modifiers: ["Meta"] });
  assert.equal(await page.locator(".keySelected").count(), 2);
  await drag("graphic", 5);
  assert.match(await page.locator("#note").textContent(), /continuous/);
  await cell("tile", 1).click();
  await cell("tile", 3).click({ modifiers: ["Shift"] });
  await drag("graphic", 5, true);
  const [src, dst] = await layers();

  assert.equal(src.keys[1].visible, true);
  assert.equal(dst.keys[6].visible, false);
  assert.equal(dst.keys[7].x, 200);
  await click("undo");
  await drag("other", 1);
  const moved = await layers();
  assert.equal(moved[0].keys[1].visible, false);
  assert.equal(moved[3].keys[1].visible, false);
  assert.equal(moved[4].symbol, "box");
  assert.equal(moved[4].keys[1].visible, true);
  await click("undo");
  assert.equal((await layers()).length, 4);
  await click("projects");
}
