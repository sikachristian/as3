import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkMergeDrawing(page, upload, click, download) {
  const project = {
    name: "Paint",
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
    scene: {
      version: 1,
      width: 400,
      height: 320,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 2,
          art: [["rect", 0, 0, 400, 320, "#ffffff"]],
          children: [],
        },
      },
    },
  };
  await upload(project);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const art = ({ scene }) =>
    scene.symbols.app.children.map((p) => scene.symbols[p.symbol].art);
  const drag = async (x, y, a, b, color, tool = "rect") => {
    if (color) {
      await page.click('[data-tool="' + tool + '"]');
      await page.locator("#paint").evaluate((el, c) => (el.value = c), color);
    }
    const box = await page.locator("#surface").boundingBox();
    const go = (x, y) =>
      page.mouse.move(
        box.x + (box.width * x) / 400,
        box.y + (box.height * y) / 320,
      );
    await go(x, y);
    await page.mouse.down();
    await go(a, b);
    await page.mouse.up();
  };
  const red = "#ff0000",
    blue = "#0000ff";
  await drag(16, 16, 80, 80, red);
  await drag(32, 32, 96, 96, red);
  assert.equal(art(await save()).length, 2);
  await page.keyboard.press("v");
  await page.keyboard.press("j");
  assert.equal(
    await page.getAttribute("#mergeDrawing", "aria-pressed"),
    "true",
  );
  await drag(80, 64, 240, 224, red);
  await drag(112, 96, 176, 160, blue);
  const saved = await save();
  assert.deepEqual(
    art(saved).map((a) => (a[0][0] === "paint" ? a[0][3].length : a.length)),
    [1, 1, 4, 1],
  );
  await click("undo");
  assert.deepEqual(
    art(await save()).map((a) => a.length),
    [1, 1, 1],
  );
  // Reopening a document mid-drag must cancel the previous gesture.
  const stage = await page.locator("#surface").boundingBox();
  await page.mouse.move(stage.x + 128, stage.y + 112);
  await page.mouse.down();
  await upload(saved);
  await page.locator("#rows .track").nth(4).waitFor();
  await page.mouse.move(stage.x + 240, stage.y + 112);
  await page.mouse.up();
  assert.deepEqual(art(await save()), art(saved));
  await drag(128, 112, 240, 112);
  const pixel = (locator) =>
    locator.evaluate((c) =>
      Array.from(c.getContext("2d").getImageData(128, 112, 1, 1).data),
    );
  assert.deepEqual(
    await pixel(page.locator("#art canvas")),
    [255, 255, 255, 255],
  );
  await page.locator("#surface").click({ position: { x: 128, y: 112 } });
  assert.equal(await page.getByLabel("Instance", { exact: true }).count(), 0);
  await page.locator("#surface").click({ position: { x: 96, y: 112 } });
  const fill = await reveal(page, page.getByLabel("Fill", { exact: true }));
  await fill.fill("#00ff00");
  await fill.dispatchEvent("change");
  await drag(64, 80, 104, 144, "#00ff00");
  assert.equal(art(await save()).length, 4);
  await drag(216, 88, 296, 184, red);
  const result = art(await save());
  assert.equal(result.length, 4);
  assert.ok(result[2].every((op) => op[5] === "#00ff00"));
  await drag(224, 96, 272, 144, blue, "circle");
  assert.equal(art(await save()).length, 5);
  await drag(240, 112, 304, 240);
  assert.deepEqual(
    await page
      .locator("#art canvas")
      .evaluate((c) =>
        Array.from(c.getContext("2d").getImageData(240, 112, 1, 1).data),
      ),
    [255, 255, 255, 255],
  );
  await drag(288, 224, 336, 272, blue, "circle");
  assert.equal(art(await save()).length, 5);
  await drag(280, 216, 352, 288, red);
  assert.equal(art(await save()).length, 5);
  const outline = page.getByLabel("Outline · all layers");
  await outline.click();
  await outline.click();
  await click("test");
  const preview = page.frameLocator("iframe").locator("canvas");
  await preview.waitFor({ timeout: 20000 });
  assert.deepEqual(await pixel(preview), [255, 255, 255, 255]);
  await page.click("#movie [data-close]");
  await click("mergeDrawing");
  await page.locator('button[title="Scene · 2"]').click();
  await page.keyboard.press("j");
  await drag(16, 16, 80, 80, blue);
  assert.equal(art(await save()).length, 6);
  await click("mergeDrawing");
  await click("projects");
}
