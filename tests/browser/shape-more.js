import { reveal } from "./inspector.js";
import { pose, contour } from "../../packages/runtime/index.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkShapeMore(page, upload, click, download) {
  const rect = {
    kind: "rect",
    frames: 1,
    w: 160,
    h: 160,
    fill: "#ff0000",
    art: [["rect", 0, 0, 160, 160, "#ff0000"]],
  };
  const vector = (d) => ({
    ...rect,
    kind: "path",
    art: [["vector", 0, 0, 160, 160, rect.fill, d]],
  });
  const shape = { kind: "rect", points: contour("rect"), fill: rect.fill };
  const children = [
    {
      name: "morph",
      symbol: "tile",
      x: 80,
      y: 40,
      keys: {
        1: { visible: true, tween: true, shape },
        5: {
          visible: true,
          shape: {
            kind: "diamond",
            points: contour("diamond"),
            fill: "#0000ff",
          },
        },
      },
    },
    { name: "group", symbol: "group", x: 400 },
    { name: "sail", symbol: "sail", x: 420 },
    { name: "open", symbol: "open", x: 460 },
    { name: "ring", symbol: "ring", x: 500 },
    { name: "square", symbol: "tile", x: 540 },
    {
      name: "marked",
      symbol: "tile",
      x: 580,
      keys: {
        1: {
          visible: true,
          tween: true,
          shape: { ...shape, hole: 0.4 },
          hints: [
            [12, 24],
            [null, null],
          ],
        },
        5: { visible: true, shape },
      },
    },
    { name: "compound", symbol: "compound", x: 620 },
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 240,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 5, children, art: [["rect", 0, 0, 320, 240, "#ffffff"]] },
      tile: rect,
      group: {
        frames: 1,
        children: [{ symbol: "tile", name: "piece" }],
        art: [],
      },
      compound: vector("M0 0 L100 0 L50 100 Z M20 20 L80 20 L50 60 Z"),
      sail: vector("M0 0 L150 24 L65 135 L4 154 Z"),
      open: { ...vector("M0 0 L160 20"), openPath: true, outline: 2 },
      ring: {
        ...rect,
        kind: "circle",
        oval: { inner: 30, start: 0, end: 360 },
      },
    },
  };
  await upload({
    name: "Shape interpolation",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const jump = (name, n = 1) =>
    page.getByTitle(name + " · " + n, { exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const command = async (name) =>
    (
      await reveal(
        page,
        page.getByRole("button", { name, exact: true, includeHidden: true }),
      )
    ).click();
  const select = async (name, value) =>
    (await reveal(page, field(name))).selectOption(value);
  const set = async (name, n) => {
    const input = await reveal(page, field(name));
    await input.fill(String(n));
    await input.press("Tab");
  };
  const color = async (name, value) => {
    const input = await reveal(page, field(name));
    await input.evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("change"));
    }, value);
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const get = async (i = 0) => (await save()).scene.symbols.app.children[i];
  const pixel = (x, y) =>
    page
      .locator("#art canvas")
      .evaluate(
        (c, [x, y]) =>
          Array.from(c.getContext("2d").getImageData(x, y, 1, 1).data),
        [x, y],
      );
  await jump("morph");
  await select("Contour blend", "angular");
  const angular = await get();
  assert.equal(angular.keys[1].shapeBlend, "angular");
  assert.notDeepEqual(
    pose(angular, 3).shape.points,
    pose(children[0], 3).shape.points,
  );
  await jump("morph", 5);
  await command("Reverse contour winding");
  assert.deepEqual(
    pose(await get(), 3).shape.points,
    pose(angular, 3).shape.points,
  );
  await select("Contour source", "1");
  assert.match(await page.textContent("#note"), /Break apart/);
  await select("Contour source", "7");
  assert.match(await page.textContent("#note"), /one closed vector/);
  await select("Contour source", "2");
  const custom = (await get()).keys[5].shape;
  assert.equal(custom.kind, "custom");
  assert.equal(custom.points.length, 96);
  await jump("morph", 3);
  await jump("morph", 5);
  await select("Key shape", "ellipse");
  await jump("morph", 3);
  await jump("morph", 5);
  await select("Key shape", "rect");
  await command("Key fill and stroke");
  await select("Key fill type", "radial");
  assert.equal(await field("Key fill angle").count(), 0);
  await select("Key fill type", "linear");
  await color("Key fill end", "#ffff00");
  await set("Key fill angle", 90);
  await set("Contour stroke", 10);
  await color("Contour stroke color", "#0000ff");
  await set("Contour hole %", 60);
  await jump("morph", 3);
  assert.deepEqual(await pixel(160, 120), [255, 255, 255, 255]);
  const stage = await page.locator("#surface").boundingBox();
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
  assert.equal(await field("Instance").count(), 0);
  await jump("morph");
  await select("Key fill type", "linear");
  await color("Key fill end", "#00ffff");
  await color("Contour stroke color", "#ff0000");
  await set("Contour stroke", 2);
  await set("Contour hole %", 20);
  const painted = await get();
  const middle = pose(painted, 3).shape;
  assert.equal(middle.fill, "#800080");
  assert.equal(middle.hole, 0.4);
  assert.deepEqual(middle.style, {
    gradient: "linear",
    endColor: "#80ff80",
    angle: 45,
    outline: 6,
    lineColor: "#800080",
  });
  await jump("morph", 3);
  assert.deepEqual((await pixel(80, 120)).slice(0, 3), [128, 0, 128]);
  assert.ok((await pixel(220, 180))[1] > (await pixel(100, 60))[1]);
  await command("Shape key");
  assert.equal(await field("Contour stroke").inputValue(), "6");
  await click("undo");
  await jump("morph");
  await page.selectOption("#frameOps", "all");
  await page.selectOption("#frameOps", "reverse");
  const reversed = await get();
  assert.equal(reversed.keys[1].shapeBlend, "angular");
  assert.deepEqual(pose(reversed, 3).shape.style, middle.style);
  await click("undo");
  await jump("marked", 5);
  await command("Reverse contour winding");
  const flipped = await get(6);
  assert.deepEqual(flipped.keys[1].hints, [
    [12, 72],
    [null, null],
  ]);
  assert.deepEqual(
    pose(flipped, 3).shape.points,
    pose(children[6], 3).shape.points,
  );
  await jump("marked", 3);
  assert.equal(pose(flipped, 3).shape.hole, 0.2);
  await jump("open");
  await command("Shape key");
  assert.match(await page.textContent("#note"), /closed vector/);
  await jump("sail");
  await command("Shape key");
  assert.deepEqual((await get(2)).keys[1].shape.points, custom.points);
  await jump("ring");
  await command("Shape key");
  assert.equal((await get(4)).keys[1].shape.hole, 0.3);
  await jump("square", 3);
  await command("Shape key");
  await command("Key fill and stroke");
  assert.deepEqual((await save()).scene.symbols.tile, rect);
  await click("projects");
}
