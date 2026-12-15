import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkRecognition(page, upload, click, download) {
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
  const originalPaint = await page.locator("#paint").inputValue();
  await upload(project);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const go = async (x, y) => {
    const b = await page.locator("#surface").boundingBox();
    await page.mouse.move(
      b.x + (b.width * x) / 400,
      b.y + (b.height * y) / 320,
    );
  };
  const ctl = async (name) =>
    reveal(page, page.locator("#properties").getByLabel(name, { exact: true }));
  const pick = async (name, v) => (await ctl(name)).selectOption(v);
  const pencil = () => page.click('[data-tool="pencil"]');
  const select = () => page.click('[data-tool="select"]');
  const tap = async (x, y) => {
    await go(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  const draw = async (points) => {
    await pencil();
    await go(...points[0]);
    await page.mouse.down();
    for (const pt of points.slice(1)) await go(...pt);
    const preview = await page
      .locator("#sketch polyline")
      .evaluate((el) => el.points.length);
    await page.mouse.up();
    const {
      scene: { symbols },
    } = await save();
    const p = symbols.app.children.at(-1),
      d = symbols[p.symbol];
    return { d, p, preview };
  };
  const snap = await page.isChecked("#snap");
  if (snap) await page.click("#snap");
  await pencil();
  for (const label of ["Recognize lines", "Recognize shapes", "Connect lines"])
    assert.equal(await (await ctl(label)).inputValue(), "off");
  await pick("Pencil mode", "ink");
  const rough = [
    [32, 40],
    [60, 44],
    [96, 37],
    [120, 45],
    [160, 42],
  ];
  assert.equal((await draw(rough)).d.points.length, 5);
  await click("undo");
  await pencil();
  await pick("Recognize lines", "strict");
  assert.equal((await draw(rough)).d.kind, "pencil");
  await click("undo");
  await pencil();
  await pick("Recognize lines", "tolerant");
  const straight = await draw(rough);
  assert.equal(straight.d.kind, "line");
  assert.equal(straight.preview, 2);
  assert.equal(straight.d.points[1][1], 0);
  const corners = await draw([
    [40, 80],
    [80, 81],
    [110, 79],
    [112, 101],
    [110, 150],
  ]);
  assert.equal(corners.d.points.length, 3);
  assert.deepEqual(corners.d.points[1], [1, 0]);
  await pencil();
  await pick("Recognize lines", "off");
  await pick("Connect lines", "normal");
  const joined = await draw([
    [163, 43],
    [177, 66],
    [185, 115],
    [114, 110],
  ]);
  assert.deepEqual(
    [
      joined.p.x + joined.d.art[0][3][0][0],
      joined.p.y + joined.d.art[0][3][0][1],
    ],
    [160, 40],
  );
  assert.equal(joined.p.x, 110);
  const vertical = await draw([
    [224, 50],
    [227, 100],
  ]);
  assert.equal(vertical.d.points.at(-1)[0], 0);
  const horizontal = await draw([
    [240, 50],
    [300, 54],
  ]);
  assert.equal(horizontal.d.points.at(-1)[1], 0);
  const closed = await draw([
    [245, 100],
    [310, 118],
    [254, 150],
    [247, 103],
  ]);
  assert.deepEqual(closed.d.points[0], closed.d.points.at(-1));
  await pencil();
  await pick("Click accuracy", "strict");
  await select();
  await tap(100, 48);
  assert.equal(await page.locator("#selection").isVisible(), false);
  await pencil();
  await pick("Click accuracy", "tolerant");
  await select();
  await tap(100, 48);
  assert.equal(await page.locator("#selection").isVisible(), true);
  await click("zoomIn");
  await click("zoomIn");
  await click("zoomIn");
  await tap(100, 48);
  assert.equal(await page.locator("#selection").isVisible(), false);
  await click("zoomFit");
  const saved = await save();
  await upload(saved);
  await pencil();
  assert.equal(await (await ctl("Connect lines")).inputValue(), "normal");
  assert.equal(await (await ctl("Click accuracy")).inputValue(), "tolerant");
  await pick("Click accuracy", "off");
  await pick("Connect lines", "off");
  await pick("Recognize shapes", "strict");
  const square = [
    [40, 185],
    [82, 189],
    [134, 184],
    [132, 266],
    [41, 264],
    [40, 187],
  ];
  assert.equal((await draw(square)).d.kind, "pencil");
  await click("undo");
  await pencil();
  await pick("Recognize shapes", "tolerant");
  const rect = await draw(square);
  assert.equal(rect.d.kind, "rect");
  assert.equal(rect.d.fillOpacity, 0);
  assert.equal(rect.preview, 5);
  await tap(80, 220);
  assert.equal(await page.locator("#selection").isVisible(), false);
  await page.click('[data-tool="bucket"]');
  await tap(80, 220);
  assert.equal((await save()).scene.symbols[rect.p.symbol].fillOpacity, 1);
  await tap(82, 219);
  const oval = (x, rx, ry) =>
    Array.from({ length: 25 }, (_, i) => [
      x + Math.round(rx * Math.cos((i * Math.PI) / 12)),
      224 + Math.round(ry * Math.sin((i * Math.PI) / 12)),
    ]);
  const ring = await draw(oval(208, 42, 42));
  assert.equal(ring.d.kind, "circle");
  assert.equal(ring.preview, 65);
  const ellipse = await draw(oval(314, 52, 25));
  assert.equal(ellipse.d.kind, "ellipse");
  assert.equal(ellipse.d.w, 104);
  const tiny = await draw([
    [16, 16],
    [20, 16],
    [20, 20],
    [16, 20],
    [16, 16],
  ]);
  assert.equal(tiny.d.kind, "pencil");
  const odd = await draw([
    [240, 24],
    [256, 40],
    [280, 24],
    [300, 60],
    [267, 48],
    [273, 96],
    [240, 78],
    [230, 60],
    [240, 24],
  ]);
  assert.equal(odd.d.kind, "pencil");
  await pencil();
  await pick("Connect lines", "strict");
  await draw([
    [34, 98],
    [48, 126],
    [74, 130],
  ]);
  await upload(project);
  await page.click('[data-tool="line"]');
  await go(40, 40);
  await page.mouse.down();
  await go(120, 40);
  await page.mouse.up();
  await tap(88, 40);
  assert.equal(await page.locator("#selection").isVisible(), true);
  await page.click('[data-tool="rect"]');
  await go(40, 120);
  await page.mouse.down();
  await go(144, 184);
  await page.mouse.up();
  await page.click('[data-tool="bucket"]');
  await tap(80, 144);
  if ((await page.isChecked("#snap")) !== snap) await page.click("#snap");
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
