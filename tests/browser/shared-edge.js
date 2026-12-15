import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkSharedEdge(page, upload, click, download) {
  const tile = (fill) => ({
    kind: "rect",
    w: 80,
    h: 80,
    frames: 1,
    fill,
    art: [["rect", 0, 0, 80, 80, fill]],
  });
  const project = {
    name: "Corners",
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    scene: {
      version: 1,
      width: 400,
      height: 300,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          children: [
            { name: "red", symbol: "red", x: 40, y: 40, mergeDrawing: true },
            { name: "blue", symbol: "blue", x: 120, y: 40, mergeDrawing: true },
            { name: "solo", symbol: "blue", x: 240, y: 40 },
          ],
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
        },
        red: tile("#ff0000"),
        blue: tile("#0000ff"),
      },
    },
  };
  const surface = page.locator("#surface");
  const go = async (x, y) => {
    const b = await surface.boundingBox();
    await page.mouse.move(
      b.x + (x * b.width) / 400,
      b.y + (y * b.height) / 300,
    );
  };
  const drag = async (x, y, u, v) => {
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    await page.mouse.up();
  };
  const handle = async (name, x, y) => {
    const box = await page.getByLabel(name, { exact: true }).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    if (x !== undefined) await go(x, y);
    await page.mouse.up();
  };
  const clickAction = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const at = ({ scene }, i) =>
    scene.symbols[scene.symbols.app.children[i].symbol];
  const snapshot = async () =>
    page
      .locator("#art canvas")
      .last()
      .evaluate((c) => {
        const g = c.getContext("2d");
        return [124, 132, 148].map((x) =>
          Array.from(
            g.getImageData((x * c.width) / 400, (80 * c.height) / 300, 1, 1)
              .data,
          ),
        );
      });
  await upload(project);
  await drag(120, 80, 144, 80);
  const original = await save();
  assert.deepEqual(at(original, 0).anchors[1].right, [112, 0]);
  await clickAction("Edit anchors");
  await handle("Pen anchor 1");
  await handle("Incoming handle 1", 104, 40);
  const moved = await save();
  assert.deepEqual(at(moved, 1).anchors[0].left, [-16, 0]);
  assert.deepEqual(at(moved, 0).anchors[1].right, [64, 0]);
  assert.equal(at(moved, 2).kind, "rect");
  const red = [255, 0, 0, 255],
    blue = [0, 0, 255, 255];
  assert.deepEqual(await snapshot(), [red, blue, blue]);
  await handle("Pen anchor 4");
  await handle("Outgoing handle 4", 168, 120);
  assert.deepEqual(at(await save(), 0).anchors[2].left, [128, 80]);
  await handle("Pen anchor 4", 128, 136);
  const vertex = await save();
  assert.deepEqual(at(vertex, 0).anchors[2].at, [88, 96]);
  assert.deepEqual(at(vertex, 0).anchors[2].left, [136, 96]);
  assert.deepEqual(at(vertex, 1).anchors[3].right, [56, 96]);
  await clickAction("Add anchor");
  const split = await save();
  const a = at(split, 0).anchors,
    b = at(split, 1).anchors;
  assert.deepEqual([a.length, b.length], [5, 5]);
  for (const [key, other] of [
    ["at", "at"],
    ["left", "right"],
    ["right", "left"],
  ])
    assert.deepEqual(a[2][key], [80 + b[4][other][0], b[4][other][1]]);
  await clickAction("Delete anchor");
  assert.deepEqual(
    [at(await save(), 0).anchors.length, at(await save(), 1).anchors.length],
    [4, 4],
  );
  await clickAction("Finish Pen");
  await click("undo");
  assert.deepEqual(at(await save(), 0), at(split, 0));
  await click("redo");
  assert.equal(at(await save(), 0).anchors.length, 4);
  await upload(moved);
  assert.deepEqual(await snapshot(), [red, blue, blue]);
  // A reflected neighbor has matching path direction and a different
  // local coordinate system. Splitting must leave the same curve on both sides.
  const reflected = structuredClone(project);
  Object.assign(reflected.scene.symbols.app.children[1], {
    x: 160,
    scaleX: -0.5,
  });
  await upload(reflected);
  await drag(120, 80, 136, 80);
  await clickAction("Edit anchors");
  await handle("Pen anchor 2");
  await clickAction("Add anchor");
  const mirror = await save();
  const r = at(mirror, 0).anchors[2],
    s = at(mirror, 1).anchors[2];
  for (const key of ["at", "left", "right"])
    assert.deepEqual(
      [40 + r[key][0], r[key][1]],
      [160 - s[key][0] / 2, s[key][1]],
    );
  await clickAction("Delete anchor");
  assert.equal(at(await save(), 0).anchors.length, 4);
  await handle("Pen anchor 2");
  await clickAction("Delete anchor");
  assert.equal(at(await save(), 0).anchors.length, 4);
  await clickAction("Finish Pen");
  // A flattened instance can be edited via the inspector, but has no
  // invertible stage transform to propagate into another drawing.
  const flat = structuredClone(moved);
  flat.scene.symbols.app.children[1].scaleX = 0;
  await upload(flat);
  await page.getByTitle("blue · 1", { exact: true }).click();
  await clickAction("Edit anchors");
  await clickAction("Convert to corner");
  assert.deepEqual(at(await save(), 0), at(moved, 0));
  await clickAction("Finish Pen");
  await click("projects");
}
