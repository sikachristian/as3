import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkWidthTool(page, upload, click, download) {
  const d = {
    frames: 1,
    kind: "line",
    w: 240,
    h: 120,
    points: [
      [0, 1],
      [0.5, 0],
      [1, 1],
    ],
    fill: "#ff0000",
    stroke: 20,
    quadratic: true,
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 120],
          [120, 0],
          [240, 120],
        ],
        20,
        "#ff0000",
        0,
        null,
        null,
        true,
        false,
      ],
    ],
  };
  const project = {
    name: "Width",
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
    scene: {
      version: 1,
      width: 400,
      height: 300,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
          children: [{ name: "arc", symbol: "arc", x: 80, y: 40 }],
        },
        arc: d,
      },
    },
  };
  const ctl = async (label) =>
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
  const set = async (name, value) => {
    const e = await ctl(name);
    await e.fill(String(value));
    await e.press("Tab");
  };
  const pick = async (name, value) => (await ctl(name)).selectOption(value);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const shape = async () => (await save()).scene.symbols.arc;
  const select = async () =>
    page.getByTitle("arc · 1", { exact: true }).click();
  const drag = async (name, x, y, cancel = false) => {
    const el = page.getByLabel(name, { exact: true });
    const b = await page.locator("#surface").boundingBox();
    await el.hover();
    await page.mouse.down();
    await page.mouse.move(
      b.x + (x * b.width) / 400,
      b.y + (y * b.height) / 300,
    );
    if (cancel)
      await page.locator("#pathHandles").dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const pixels = async (locator = page.locator("#art canvas").last()) =>
    locator.evaluate((c) => {
      const g = c.getContext("2d");
      return [
        [200, 100],
        [200, 79],
        [200, 71],
        [75, 165],
        [325, 165],
        [200, 160],
      ].map(
        ([x, y]) =>
          g.getImageData(
            ((x + 0.5) * c.width) / 400,
            ((y + 0.5) * c.height) / 300,
            1,
            1,
          ).data[1] < 120,
      );
    });
  await upload(project);
  await select();
  await action("Width tool");
  assert.equal(await page.locator("#pathHandles circle").count(), 9);
  await set("Point width", 50);
  await pick("Start cap", "butt");
  await pick("End cap", "square");
  assert.deepEqual(await pixels(), [true, true, false, false, true, false]);
  await drag("Width center 1", 123, 146);
  await drag("Width edge B 2", 200, 135, true);
  assert.equal((await shape()).widthPoints[1][1], 2.5);
  await drag("Width edge B 2", 200, 135);
  assert.ok(Math.abs((await shape()).widthPoints[1][1] - 3.5) < 0.05);
  await drag("Width center 2", 142, 115);
  assert.ok((await shape()).widthPoints[1][0] < 0.4);
  await set("Width position %", 30);
  await action("Duplicate width point");
  const copied = await shape();
  assert.equal(copied.widthPoints.length, 4);
  assert.equal(copied.widthPoints[1][1], copied.widthPoints[2][1]);
  await action("Delete width point");
  await action("Add width point");
  assert.equal((await shape()).widthPoints.length, 4);
  await action("Delete width point");
  await pick("Width point", "1");
  await set("Width position %", 50);
  await action("Add width point");
  await action("Delete width point");
  const before = await pixels();
  await action("Reverse stroke");
  const reversed = await shape();
  assert.deepEqual(reversed.points, d.points.slice().reverse());
  assert.equal(reversed.startCap, "square");
  assert.equal(reversed.endCap, "butt");
  assert.deepEqual(await pixels(), before);
  await click("undo");
  assert.equal((await shape()).startCap, "butt");
  await click("redo");
  assert.deepEqual((await shape()).widthPoints, reversed.widthPoints);
  await action("Width tool");
  await action("Finish widths");
  await pick("Width profile", "");
  assert.equal((await shape()).art[0][0], "stroke");
  await pick("Width profile", "custom");
  const saved = await save();
  await upload(saved);
  assert.deepEqual(await pixels(), before);
  const b = await page.locator("#surface").boundingBox();
  await page.mouse.click(b.x + b.width * 0.5, b.y + (b.height * 90) / 300);
  assert.equal(await (await ctl("Width profile")).inputValue(), "custom");
  await page.click('[data-tool="select"]');
  await page.mouse.click(b.x + b.width * 0.5, b.y + (b.height * 260) / 300);
  await reveal(page, page.locator("#svgExport"));
  const source = await readFile(
    await (await download("svgExport")).path(),
    "utf8",
  );
  assert.match(source, /M[^"]+L[^"]+Z/);
  assert.ok(!source.includes("<image"));
  const html = await download("publish");
  await html.saveAs("coverage/Width.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/Width.html").href);
    assert.deepEqual(await pixels(offline.locator("canvas")), before);
  } finally {
    await offline.close();
  }
  await select();
  await action("Edit path");
  await pick("Paint style", "linear");
  await action("Transform gradient");
  await page.click('[data-tool="brush"]');
  const flat = structuredClone(project);
  flat.scene.symbols.app.children[0].scaleX = 0;
  flat.scene.symbols.arc.lineCap = "square";
  flat.scene.symbols.arc.points = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  await upload(flat);
  await select();
  await action("Width tool");
  assert.equal(await page.locator("#pathHandles circle").count(), 0);
  await click("projects");
}
