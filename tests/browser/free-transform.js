import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkFreeTransform(page, upload, click, download) {
  const layer = {
    name: "card",
    symbol: "panel",
    x: 100,
    y: 80,
    pivotX: 5,
    pivotY: 7,
  };
  const doc = {
    name: "Free transform",
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      fps: 12,
      width: 400,
      height: 300,
      symbols: {
        app: {
          frames: 6,
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
          children: [
            layer,
            { name: "simple", symbol: "empty", x: 250, y: 200 },
            {
              name: "tracked",
              symbol: "empty",
              track: ["x", 1, 6, 0, 40, "linear"],
            },
          ],
        },
        panel: {
          frames: 1,
          w: 80,
          h: 60,
          art: [["rect", 0, 0, 80, 60, "#ff0000"]],
        },
        empty: { frames: 1, art: [["rect", 0, 0, 12, 12, "#112233"]] },
      },
    },
  };
  const select = (name) =>
    page.locator(".layerHead").getByText(name, { exact: true }).click();
  const field = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const read = async (label) => +(await (await field(label)).inputValue());
  const set = async (label, value) => {
    const box = await field(label);
    await box.fill(String(value));
    await box.press("Tab");
  };
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app.children[0];
  const handle = (name) =>
    page.locator("#pathHandles").getByLabel(name, { exact: true });
  const drag = async (name, x, y, mode = "") => {
    const node = handle(name);
    const surface = await page.locator("#surface").boundingBox();
    await node.hover();
    if (mode === "shift") await page.keyboard.down("Shift");
    await page.mouse.down();
    await page.mouse.move(
      surface.x + (surface.width * x) / 400,
      surface.y + (surface.height * y) / 300,
      { steps: 3 },
    );
    if (mode === "cancel")
      await page.dispatchEvent("#pathHandles", "pointercancel");
    await page.mouse.up();
    if (mode === "shift") await page.keyboard.up("Shift");
  };
  await upload(doc);
  await select("tracked");
  assert.equal(await page.locator("#freeTransform").count(), 0);
  await select("simple");
  await action("Free transform");
  assert.equal(await read("Transform point X"), 44);
  await action("Finish transform");
  await select("card");
  await page.keyboard.press("q");
  await drag("Scale E", 220, 110);
  assert.equal(await read("Scale X %"), 200);
  assert.equal(await read("Scale Y %"), 100);
  assert.equal(await read("X"), 65);
  await action("Reset transform");
  await drag("Scale SE", 200, 170);
  assert.equal(await read("Scale X %"), 150);
  assert.equal(await read("Scale Y %"), 200);
  await action("Reset transform");
  await drag("Scale S", 140, 155, "shift");
  assert.equal(await read("Scale X %"), 150);
  await action("Reset transform");
  await drag("Rotate selection", 194, 110, "shift");
  assert.equal(await read("Rotation"), 90);
  await action("Reset transform");
  await drag("Rotate selection", 86, 110);
  assert.equal(await read("Rotation"), -90);
  await action("Reset transform");
  await drag("Skew horizontally", 130, 80);
  assert.equal(await read("Skew X °"), 45);
  await action("Reset transform");
  await drag("Skew vertically", 180, 145);
  assert.equal(await read("Skew Y °"), 26.56505);
  await action("Reset transform");
  await drag("Transform point", 120, 90);
  assert.equal(await read("Transform point X"), 20);
  assert.equal(await read("Transform point Y"), 10);
  const fixed = await save();
  assert.deepEqual(
    [fixed.x, fixed.y, fixed.pivotX, fixed.pivotY],
    [100, 80, 5, 7],
  );
  await set("Transform point Y", 0);
  await drag("Skew horizontally", 180, 80);
  assert.equal(await read("Skew X °"), 0);
  await set("Transform point X", 40);
  await set("Transform point Y", 30);
  await action("Flip horizontal");
  await action("Flip vertical");
  assert.equal(await read("Scale X %"), -100);
  assert.equal(await read("Scale Y %"), -100);
  await action("Reset transform");
  await drag("Scale NW", 65, 20, "cancel");
  assert.equal(await read("Scale X %"), 100);
  await set("Scale X %", 0);
  assert.equal(await handle("Scale NW").count(), 0);
  await set("Scale X %", 100);
  await set("Opacity %", 70);
  assert.equal(await read("Opacity %"), 70);
  await set("Opacity %", 100);
  await set("Skew Y °", 45);
  await set("Skew X °", -45);
  const skewed = await save();
  assert(
    Math.abs(skewed.shearX + 1) < 1e-6 && Math.abs(skewed.shearY - 1) < 1e-6,
  );
  const sample = (target) =>
    target.evaluate((el) => {
      const ctx = el.getContext("2d");
      return [
        [140, 110],
        [140, 60],
        [175, 100],
        [104, 120],
      ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[1] === 0);
    });
  const stage = await sample(page.locator("#art canvas"));
  assert.deepEqual(stage, [true, false, false, false]);
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.setContent(html);
    assert.deepEqual(await sample(offline.locator("canvas")), stage);
  } finally {
    await offline.close();
  }
  await click("projects");
  layer.keys = {
    1: {
      x: 100,
      y: 80,
      visible: true,
      tween: true,
      channels: ["x"],
      ease: "linear",
    },
    5: { x: 140, y: 80, visible: true },
  };
  await upload(doc);
  await select("card");
  await action("Free transform");
  await set("Skew X °", 45);
  const keyed = await save();
  assert.deepEqual(keyed.keys[5], layer.keys[5]);
  assert.deepEqual(keyed.keys[1].channels, ["x", "shearX", "y"]);
  const [mid, withTranslation] = await page.evaluate(async (p) => {
    const { pose } = await import("/player.js");
    return [
      pose(p, 3).shearX,
      pose({ ...p, ik: { translation: { x: [0, 100] } } }, 3).shearX,
    ];
  }, keyed);
  assert.equal(withTranslation, mid);
  assert(Math.abs(mid - 0.5) < 1e-6);
  await page.fill("#frame", "3");
  await page.press("#frame", "Tab");
  await set("Rotation", 30);
  const inserted = await save();
  assert.equal(inserted.keys[3].rotation, 30);
  assert.deepEqual(inserted.keys[1], keyed.keys[1]);
  assert.deepEqual(inserted.keys[5], layer.keys[5]);
  await click("undo");
  assert.deepEqual(await save(), keyed);
  await click("projects");
}
