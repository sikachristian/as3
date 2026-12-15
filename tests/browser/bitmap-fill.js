import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkBitmapFill(page, upload, click, download) {
  const bitmap = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 16;
    const g = c.getContext("2d");
    g.fillStyle = "#ff0000";
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#0000ff";
    g.fillRect(16, 0, 16, 16);
    return c.toDataURL().split(",")[1];
  });
  const doc = {
    name: "Bitmap",
    scene: {
      version: 1,
      width: 160,
      height: 120,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["rect", 0, 0, 160, 120, "#ffffff"]],
          children: [
            { symbol: "bands", name: "left", x: 8, y: 16 },
            { symbol: "box", name: "right", x: 40, y: 16 },
          ],
        },
        otherTile: {
          kind: "bitmap",
          title: "Another",
          frames: 1,
          bitmap,
          w: 32,
          h: 16,
        },
        bands: { kind: "bitmap", frames: 1, bitmap, w: 32, h: 16 },
        box: {
          kind: "rect",
          frames: 1,
          w: 48,
          h: 16,
          fill: "#3377ee",
          art: [["rect", 0, 0, 48, 16, "#3377ee"]],
        },
      },
    },
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
  };
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const control = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const action = async (label) =>
    (await reveal(page, page.getByText(label, { exact: true }))).click();
  const field = async (label, v) => {
    const target = await control(label);
    await target.fill(String(v));
    await target.press("Tab");
  };
  const pixels = async (target = page.locator("#art canvas")) =>
    target.evaluate((c) =>
      [12, 20, 28, 36, 44, 52, 60, 68, 76, 84].map((x) =>
        Array.from(c.getContext("2d").getImageData(x, 24, 1, 1).data),
      ),
    );
  const red = [255, 0, 0, 255],
    blue = [0, 0, 255, 255];
  const read = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  await upload(doc);
  await layer("left");
  const before = await pixels();
  await action("Break apart");
  assert.deepEqual(await pixels(), before);
  await click("undo");
  assert.equal((await read()).scene.symbols.app.children[0].symbol, "bands");
  await click("redo");
  await field("Tile width", 64);
  assert.deepEqual((await pixels()).slice(0, 4), [red, red, red, red]);
  await field("Tile rotation", 90);
  assert.deepEqual((await pixels()).slice(0, 4), [red, red, red, red]);
  await field("Tile Y", 16);
  assert.deepEqual((await pixels()).slice(0, 4), [blue, blue, blue, blue]);
  await field("Tile skew", 20);
  await field("Tile height", 24);
  await action("Reset bitmap fill");
  assert.deepEqual(await pixels(), before);
  await field("Tile X", 8);
  await action("Lock fill");
  await layer("right");
  await (await control("Bitmap fill")).selectOption("bands");
  await field("Tile X", 8);
  await action("Lock fill");
  const aligned = [red, red, blue, blue, red, red, blue, blue, red, red];
  assert.deepEqual(await pixels(), aligned);
  await action("Unlock fill");
  assert.notDeepEqual(await pixels(), aligned);
  await click("undo");
  await (await control("Bitmap fill")).selectOption("");
  assert.notDeepEqual(await pixels(), aligned);
  await click("undo");
  await (await control("Paint style")).selectOption("linear");
  assert.notDeepEqual(await pixels(), aligned);
  await click("undo");
  const saved = await read();
  assert.equal(saved.scene.symbols.bands.bitmap, bitmap);
  assert.equal(
    saved.scene.symbols[saved.scene.symbols.app.children[0].symbol].kind,
    "rect",
  );
  await click("projects");
  await upload(saved);
  await layer("right");
  assert.deepEqual(await pixels(), aligned);
  await click("test");
  const preview = page.frameLocator("iframe").locator("canvas");
  await preview.waitFor({ timeout: 20000 });
  assert.deepEqual(await pixels(preview), aligned);
  await page.click("#movie [data-close]");
  const result = await download("publish");
  await result.saveAs("coverage/Bitmap.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/Bitmap.html").href);
    assert.deepEqual(await pixels(offline.locator("canvas")), aligned);
  } finally {
    await offline.close();
  }
  await click("projects");
}
