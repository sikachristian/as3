import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkPullPath(page, upload, click, download) {
  const tile = (fill, kind = "rect") => ({
    frames: 1,
    kind,
    w: 80,
    h: 80,
    fill,
    art: [[kind, 0, 0, 80, 80, fill]],
  });
  const layer = (name, x, y, extra = {}) => ({
    name,
    symbol: name,
    x,
    y,
    ...extra,
  });
  const scene = {
    version: 1,
    width: 400,
    height: 300,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 2,
        art: [["rect", 0, 0, 400, 300, "#ffffff"]],
        children: [
          layer("red", 40, 40, { mergeDrawing: true }),
          layer("blue", 120, 40, { mergeDrawing: true }),
          layer("duplicate", 320, 40, {
            symbol: "red",
            rotation: 90,
            scaleX: 1.5,
          }),
          layer("round", 40, 160),
          layer("green", 160, 160, { mergeDrawing: true }),
          layer("fixed", 260, 180, { mergeDrawing: true, locked: true }),
          layer("blank", 350, 200, { mergeDrawing: true, show: [2, 2] }),
          layer("poly", 300, 180),
          layer("label", 140, 260),
        ],
      },
      red: tile("#ff0000"),
      blue: tile("#0000ff"),
      round: tile("#aa00aa", "ellipse"),
      green: {
        frames: 1,
        w: 80,
        h: 80,
        kind: "paint",
        fill: "#00ff00",
        polygons: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        ],
        art: [
          [
            "paint",
            0,
            0,
            [
              [
                [0, 0],
                [80, 0],
                [80, 80],
                [0, 80],
              ],
            ],
            0,
            "#00ff00",
          ],
        ],
      },
      fixed: tile("#ddddee"),
      blank: tile("#000000"),
      poly: {
        kind: "polystar",
        style: "polygon",
        sides: 4,
        pointSize: 0.5,
        phase: 0,
        frames: 1,
        w: 80,
        h: 80,
        fill: "#112233",
        art: [["vector", 0, 0, 80, 80, "#112233", "M80 40L40 80L0 40L40 0Z"]],
      },
      label: {
        frames: 1,
        w: 100,
        h: 24,
        art: [["rect", 0, 0, 100, 24, "#f0f0f0"]],
      },
    },
  };
  const doc = {
    name: "Pull",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene,
  };
  await upload(doc);
  const stage = page.locator("#surface");
  const go = async (x, y) => {
    const b = await stage.boundingBox();
    await page.mouse.move(
      b.x + (b.width * x) / 400,
      b.y + (b.height * y) / 300,
    );
  };
  const drag = async (x, y, u, v) => {
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    await page.mouse.up();
  };
  const clear = () => drag(8, 8, 8, 8);
  const cursor = () => stage.evaluate((el) => el.style.cursor);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const at = ({ scene }, i) =>
    scene.symbols[scene.symbols.app.children[i].symbol];
  const pixel = async (x, y) =>
    page
      .locator("#art canvas")
      .last()
      .evaluate(
        (el, [x, y]) =>
          Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data),
        [x, y],
      );
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  await clear();
  await go(80, 80);
  assert.equal(await cursor(), "default");
  await page.keyboard.down("Shift");
  await go(80, 40);
  assert.equal(await cursor(), "default");
  await page.keyboard.up("Shift");
  await go(120, 80);
  assert.equal(await cursor(), "grab");
  await page.mouse.down();
  await go(144, 80);
  assert.equal(await cursor(), "grabbing");
  assert.equal(
    (await page.locator("#selectionOverlay path").getAttribute("d")).split("M")
      .length,
    3,
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.equal(at(await save(), 0).kind, "rect");
  await drag(120, 80, 144, 80);
  const pulled = await save();
  const a = at(pulled, 0),
    b = at(pulled, 1);
  assert.deepEqual([a.kind, b.kind], ["path", "path"]);
  assert.equal(at(pulled, 2).kind, "rect");
  assert.deepEqual(a.anchors[1].right, [112, 0]);
  assert.deepEqual(b.anchors[3].right, [32, 80]);
  assert.deepEqual(await pixel(136, 80), [255, 0, 0, 255]);
  assert.deepEqual(await pixel(148, 80), [0, 0, 255, 255]);
  await click("undo");
  assert.deepEqual(await pixel(136, 80), [0, 0, 255, 255]);
  await click("redo");
  await clear();
  await go(120, 40);
  assert.equal(await cursor(), "move");
  await drag(120, 40, 112, 24);
  const joined = await save();
  assert.deepEqual(at(joined, 0).anchors[1].right, [104, -16]);
  assert.deepEqual(at(joined, 1).anchors[0].left, [24, -16]);
  await click("undo");
  await clear();
  await drag(144, 80, 128, 80);
  assert.deepEqual(await pixel(136, 80), [0, 0, 255, 255]);
  await clear();
  await drag(320, 100, 336, 100);
  const rotated = at(await save(), 2);
  assert.equal(rotated.kind, "path");
  assert(Math.abs(rotated.anchors[0].right[1] + 64 / 3) < 0.01);
  await action("Edit anchors");
  await action("Add anchor");
  assert.equal(at(await save(), 2).anchors.length, 5);
  await action("Finish Pen");
  await clear();
  await drag(108, 172, 124, 156);
  assert.equal(at(await save(), 3).anchors.length, 4);
  await clear();
  await drag(200, 160, 200, 144);
  assert.equal(at(await save(), 4).kind, "path");
  await clear();
  await drag(360, 200, 368, 192);
  assert.equal(at(await save(), 7).anchors.length, 4);
  await clear();
  await go(140, 270);
  assert.equal(await cursor(), "default");
  await upload(doc);
  await drag(80, 40, 80, 41);
  assert.equal(at(await save(), 0).kind, "rect");
  await go(80, 41);
  assert.equal(await cursor(), "default");
  await drag(80, 40, 96, 56);
  const moved = await save();
  assert.equal(at(moved, 0).kind, "rect");
  assert.equal(moved.scene.symbols.app.children[0].x, 56);
  await upload(doc);
  await go(80, 40);
  await page.mouse.down();
  await go(80, 10);
  await page.locator("#frame").dispatchEvent("change");
  await page.locator("#surface").dispatchEvent("pointercancel");
  await page.mouse.up();
  assert.equal(at(await save(), 0).kind, "rect");
  const overlap = structuredClone(doc);
  overlap.scene.symbols.blue.gradient = "linear";
  overlap.scene.symbols.app.children[1].x = 40;
  overlap.scene.symbols.app.children[1].y = 40;
  overlap.scene.symbols.green.openPath = true;
  overlap.scene.symbols.green.kind = "path";
  overlap.scene.symbols.green.art = [
    ["vector", 0, 0, 80, 80, "#00ff00", "M0,0L80,80"],
  ];
  await upload(overlap);
  await drag(80, 40, 80, 24);
  const paired = await save();
  assert.deepEqual(at(paired, 0).anchors, at(paired, 1).anchors);
  assert.equal(at(paired, 1).gradientAxis.length, 2);
  const plain = structuredClone(doc);
  plain.scene.symbols.app.children = [layer("label", 40, 80)];
  await upload(plain);
  await go(40, 80);
  assert.equal(await cursor(), "default");
  await upload(pulled);
  assert.deepEqual(await pixel(136, 80), [255, 0, 0, 255]);
  await click("projects");
}
