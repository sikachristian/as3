import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkPen(page, upload, click, download) {
  const project = {
    name: "Pen",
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
  const originalPaint = await page.locator("#paint").inputValue();
  await upload(project);
  const rail = page.locator("#work > nav");
  await rail.locator('[data-tool="pen"]').hover();
  await rail.dispatchEvent("scroll");
  const tip = page.locator("#stageTip-pen:popover-open");
  await tip.waitFor();
  await rail.dispatchEvent("scroll");
  await tip.waitFor({state: "hidden"});
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const set = async (name, n) => {
    const el = await reveal(
      page,
      page.locator("#properties").getByLabel(name, { exact: true }),
    );
    await el.fill(String(n));
    if (typeof n === "number") await el.press("Tab");
    else await el.dispatchEvent("change");
  };
  const go = async (x, y) => {
    const b = await page.locator("#surface").boundingBox();
    await page.mouse.move(
      b.x + (b.width * x) / 400,
      b.y + (b.height * y) / 320,
    );
  };
  const tool = () => page.click('[data-tool="pen"]');
  const add = async (x, y, a, b) => {
    await go(x, y);
    await page.mouse.down();
    if (a != null) await go(a, b);
    await page.mouse.up();
  };
  const handle = async (label, x, y, cancel = false) => {
    const b = await page.getByLabel(label, { exact: true }).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    if (x != null) await go(x, y);
    if (cancel) await page.locator("#surface").dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const read = async () => {
    const { scene } = await save();
    return scene.symbols[scene.symbols.app.children[0].symbol];
  };
  await page.locator("#paint").evaluate((el) => (el.value = "#ff0000"));
  await page.keyboard.press("p");
  await page.locator("#surface").dispatchEvent("pointercancel");
  await add(48, 80);
  await page.keyboard.down("Shift");
  await add(144, 88);
  await page.keyboard.up("Shift");
  await add(240, 80, 240, 144);
  await page.keyboard.press("Enter");
  const initial = await save(),
    first = initial.scene.symbols.app.children[0];
  const original = initial.scene.symbols[first.symbol];
  assert.deepEqual(
    original.anchors.map((n) => n.at),
    [
      [0, 0],
      [96, 0],
      [192, 0],
    ],
  );
  assert.deepEqual(original.anchors[2].left, [192, -64]);
  assert.ok(original.openPath);
  assert.equal(original.penClosed, false);
  assert.ok(original.top < 0);
  await upload(initial);
  await add(96, 80);
  await action("Edit anchors");
  await add(72, 80);
  const inserted = await read();
  assert.equal(inserted.anchors.length, 4);
  assert.ok(Math.abs(inserted.anchors[1].at[0] - 24) < 0.1);
  await click("undo");
  assert.deepEqual(await read(), original);
  await action("Edit anchors");
  await action("Continue path");
  await handle("Pen anchor 2");
  await add(240, 240);
  await add(48, 240);
  await handle("Pen anchor 1");
  assert.equal((await read()).penClosed, true);
  await action("Fill path");
  const pixel = (target) =>
    target.evaluate((el) =>
      Array.from(el.getContext("2d").getImageData(144, 144, 1, 1).data),
    );
  const sample = () => pixel(page.locator("#art canvas").last());
  assert.deepEqual(await sample(), [255, 0, 0, 255]);
  await action("Remove path fill");
  assert.deepEqual(await sample(), [255, 255, 255, 255]);
  await action("Fill path");
  await handle("Pen anchor 3");
  await handle("Incoming handle 3", 208, 40);
  await handle("Outgoing handle 3", 272, 128);
  let n = (await read()).anchors[2];
  assert.deepEqual(n.left, [160, -48]);
  await action("Split handles");
  await handle("Incoming handle 3", 240, 32);
  n = (await read()).anchors[2];
  assert.deepEqual(n.right, [224, 48]);
  assert.deepEqual(n.left, [192, -48]);
  await action("Convert to corner");
  n = (await read()).anchors[2];
  assert.deepEqual(n.left, n.at);
  assert.deepEqual(n.right, n.at);
  await action("Convert to smooth");
  const before = await read();
  await action("Add anchor");
  const after = await read();
  assert.equal(after.anchors.length, 6);
  assert.ok(Math.abs(before.w - after.w) < 0.001);
  await action("Delete anchor");
  assert.equal((await read()).anchors.length, 5);
  await click("undo");
  assert.deepEqual(await read(), after);
  await click("undo");
  assert.deepEqual(await read(), before);
  await action("Edit anchors");
  await handle("Pen anchor 5", 32, 232, true);
  assert.deepEqual(await read(), before);
  await handle("Pen anchor 5", 32, 232);
  assert.deepEqual((await read()).anchors[4].at, [-16, 152]);
  await action("Reopen path");
  await action("Add anchor");
  await action("Delete anchor");
  await action("Close Pen path");
  await action("Fill path");
  await action("Finish Pen");
  const roundtrip = await save();
  await upload(roundtrip);
  assert.deepEqual(await sample(), [255, 0, 0, 255]);
  await click("test");
  const movie = page.frameLocator("iframe").locator("canvas");
  await movie.waitFor({ timeout: 45000 });
  assert.deepEqual(await pixel(movie), [255, 0, 0, 255]);
  await page.click("#movie [data-close]");
  await add(144, 144);
  await action("Edit anchors");
  await add(360, 280);
  await set("Scale X %", 0);
  await action("Edit anchors");
  await action("Reopen path");
  await action("Continue path");
  await add(304, 280);
  assert.match(await page.locator("#note").textContent(), /scale/);
  await page.keyboard.press("Escape");
  await set("Scale X %", 100);
  await page.getByTitle("Scene · 2", { exact: true }).click();
  await tool();
  await page.keyboard.down("Shift");
  await add(296, 152, 336, 160);
  await page.keyboard.up("Shift");
  await add(344, 232);
  await handle("Pen anchor 2");
  const second = (await save()).scene.symbols.app.children[1];
  assert.deepEqual(second.show, [2, 2]);
  await page.getByTitle(second.name + " · 2", { exact: true }).click();
  await action("Edit anchors");
  await page.getByTitle("Scene · 1", { exact: true }).click();
  await tool();
  await tool();
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
