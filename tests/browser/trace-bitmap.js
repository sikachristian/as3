import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkTraceBitmap(page, upload, click, download) {
  const originalPaint = await page.locator("#paint").inputValue();
  const image = async (type, w = 80, h = 64) =>
    page.evaluate(
      ([type, w, h]) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d");
        g.fillStyle = "#ff0000";
        g.fillRect(0, 0, w, h);
        if (type === "ring") {
          g.clearRect(16, 16, 24, 24);
          g.fillStyle = "#ef0000";
          g.fillRect(48, 0, 16, 64);
          g.fillStyle = "#0000ff";
          g.fillRect(64, 0, 16, 64);
          g.fillStyle = "#00ff00";
          g.fillRect(8, 8, 1, 1);
          g.fillStyle = "#ff0000";
          g.clearRect(79, 63, 1, 1);
        } else if (type === "dots") {
          for (let x = 0; x < w; x += 2)
            for (let y = 0; y < h; y += 2) g.clearRect(x, y, 1, 1);
        } else if (type === "bars") {
          for (let x = 0; x < w; x += 2) g.clearRect(x, 1, 1, h - 1);
        } else if (type === "split") {
          for (let x = 0; x < w; x += 2) g.clearRect(x, 0, 1, h);
        }
        return c.toDataURL().split(",")[1];
      },
      [type, w, h],
    );
  const bitmap = await image("ring");
  const project = {
    name: "Contours",
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
    scene: {
      version: 1,
      width: 280,
      height: 160,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["rect", 0, 0, 280, 160, "#ffffff"]],
          children: [
            { name: "original", symbol: "ring", x: 24, y: 32 },
            { name: "other", symbol: "ring", x: 160, y: 32 },
          ],
        },
        ring: { frames: 1, kind: "bitmap", w: 80, h: 64, bitmap },
      },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const control = (label) =>
    reveal(
      page,
      page.locator("#properties").getByLabel(label, { exact: true }),
    );
  const action = async (label) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(label, { exact: true }),
      )
    ).click();
  const sample = () =>
    page
      .locator("#art canvas")
      .last()
      .evaluate((c) => {
        const ctx = c.getContext("2d");
        return [
          [4, 5],
          [24, 24],
          [52, 24],
          [74, 24],
          [8, 8],
        ].map(([x, y]) =>
          Array.from(
            ctx.getImageData(
              ((24 + x + 0.5) * c.width) / 280,
              ((32 + y + 0.5) * c.height) / 160,
              1,
              1,
            ).data,
          ).slice(0, 3),
        );
      });
  await upload(project);
  await layer("original");
  const original = await sample();
  await action("Trace Bitmap");
  await page.locator("#traceForm button[type=reset]").click();
  await action("Trace Bitmap");
  await click("traceSubmit");
  const traced = await save();
  const regions = (doc) =>
    doc.scene.symbols.app.children.map(
      ({ symbol }) => doc.scene.symbols[symbol],
    );
  const [ring, ...rest] = regions(traced);
  assert.equal(rest.length, 4);
  assert.ok(ring.traced);
  assert.equal(ring.polygons.length, 3);
  assert.equal(ring.polygons[0].length, 4);
  assert.equal(rest.at(-1).bitmap, bitmap);
  assert.deepEqual(await sample(), original);
  await upload(traced);
  await layer("original");
  await action("Edit outline");
  await (await control("Trace contour")).selectOption("2");
  const handle = page.locator("#pathHandles circle").first();
  const pt = await handle.boundingBox();
  await page.mouse.move(pt.x + pt.width / 2, pt.y + pt.height / 2);
  await page.mouse.down();
  await page.mouse.move(pt.x + 16, pt.y + 12);
  await page.mouse.up();
  const moved = regions(await save())[0];
  assert.deepEqual(moved.polygons[0], ring.polygons[0]);
  assert.notDeepEqual(moved.polygons[2], ring.polygons[2]);
  await action("Finish outline");
  const color = await control("Fill");
  await color.fill("#ff00ff");
  await color.dispatchEvent("change");
  assert.deepEqual((await sample())[0], [255, 0, 255]);
  await upload(project);
  await layer("original");
  await action("Trace Bitmap");
  await page.fill("#traceThreshold", "20");
  await page.fill("#traceMinimum", "3");
  await page.selectOption("#traceFit", "1");
  await page.selectOption("#traceCorners", "100000");
  await click("traceSubmit");
  const coarse = regions(await save());
  assert.equal(coarse.length, 3);
  assert.equal(coarse[0].polygons.length, 2);
  assert.equal(coarse[0].polygons[0].length, 8);
  assert.deepEqual((await sample())[1], [255, 255, 255]);
  await click("undo");
  assert.equal(regions(await save())[0].bitmap, bitmap);
  await action("Break apart");
  const pick = async (x, y) => {
    const box = await page.locator("#traceImage").boundingBox();
    await page.mouse.click(
      box.x + (box.width * x) / 80,
      box.y + (box.height * y) / 64,
    );
  };
  await action("Magic Wand");
  await page.selectOption("#traceFit", "0");
  await pick(4, 5);
  await click("traceReset");
  await click("traceSubmit");
  assert.match(
    await page.locator("#traceHelp").textContent(),
    /No visible regions/,
  );
  await pick(4, 5);
  await pick(12, 14);
  await click("traceSubmit");
  const split = regions(await save());
  assert.equal(split.length, 3);
  assert.equal(split[1].bitmapFill.source, "ring");
  assert.deepEqual(await sample(), original);
  await page.click('[data-tool="bucket"]');
  const bucket = await control("Bucket color");
  await bucket.fill("#ff00ff");
  await bucket.dispatchEvent("change");
  const surface = await page.locator("#surface").boundingBox();
  await page.mouse.click(
    surface.x + (surface.width * 30) / 280,
    surface.y + (surface.height * 38) / 160,
  );
  assert.deepEqual(await sample(), [
    [255, 0, 255],
    [255, 255, 255],
    [255, 0, 255],
    [0, 0, 255],
    [0, 255, 0],
  ]);
  await upload(project);
  await layer("original");
  await action("Break apart");
  await action("Lock fill");
  await action("Magic Wand");
  await page.keyboard.press("Escape");
  for (const [kind, w, h] of [
    ["split", 600, 8],
    ["dots", 208, 208],
    ["bars", 512, 240],
  ]) {
    const large = structuredClone(project);
    large.scene.symbols.ring.bitmap = await image(kind, w, h);
    await upload(large);
    await layer("original");
    await action("Trace Bitmap");
    await page.fill("#traceMinimum", "1");
    await click("traceSubmit");
    assert.match(await page.locator("#traceHelp").textContent(), /Too many/);
    await page.keyboard.press("Escape");
  }
  const huge = structuredClone(project);
  huge.scene.symbols.ring.w = 100000;
  await upload(huge);
  await layer("original");
  await action("Break apart");
  await action("Magic Wand");
  assert.match(await page.locator("#note").textContent(), /megapixels/);
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
