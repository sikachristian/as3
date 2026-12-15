import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkRanges(page, upload, click, download) {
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
  const op = (v) => page.selectOption("#frameOps", v);
  const count = () => page.locator(".keySelected").count();
  const layers = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children;
  await cell("tile", 1).click();
  await cell("other", 3).click({ modifiers: ["Shift"] });
  assert.equal(await count(), 9);
  await cell("tile", 1).dragTo(cell("graphic", 3));
  assert.match(await page.locator("#note").textContent(), /multiple layers/);
  await cell("tile", 1).click();
  await cell("other", 3).click({ modifiers: ["Shift"] });
  await cell("graphic", 2).click({ button: "right" });
  await page
    .locator("#frameMenu")
    .getByRole("button", { name: "Cut frames" })
    .click();
  const cut = await layers();
  assert.deepEqual(
    cut.map((p) => p.keys?.[1].visible),
    [false, false, undefined, false],
  );
  await click("undo");
  await cell("tile", 5).click();
  await op("paste");
  const pasted = await layers();
  assert.equal(pasted.length, 7);
  assert.deepEqual(
    pasted.slice(1, 4).map((p) => p.symbol),
    ["box", "box", "other"],
  );
  assert.equal(pasted[1].keys[7].x, 200);
  assert.equal(pasted[1].keys[8].visible, false);
  await click("undo");
  await cell("Scene", 1).click();
  await op("timeline");
  assert.equal(await count(), 36);
  await op("span");
  assert.match(await page.locator("#note").textContent(), /first/);
  await op("copy");
  await cell("locked", 1).click();
  await op("timeline");
  await op("all");
  assert.match(await page.locator("#note").textContent(), /first/);
  await click("projects");
}
