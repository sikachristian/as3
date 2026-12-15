import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkShapeEnvelope(page, upload, click, download) {
  const panel = {
    kind: "rect",
    frames: 1,
    w: 90,
    h: 60,
    fill: "#ff0000",
    art: [["rect", 0, 0, 90, 60, "#ff0000", 0]],
  };
  const paint = {
    kind: "paint",
    frames: 1,
    w: 60,
    h: 60,
    fill: "#0000ff",
    polygons: [
      [
        [0, 0],
        [1, 0],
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
            [60, 0],
            [0, 60],
          ],
        ],
        0,
        "#0000ff",
      ],
    ],
  };
  const doc = {
    name: "Distortion test",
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
          frames: 1,
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
          children: [
            { name: "card", symbol: "panel", x: 100, y: 80 },
            { name: "copy", symbol: "panel", x: 250, y: 80 },
            { name: "unclosed", symbol: "open", x: 10, y: 10 },
            { name: "triangle", symbol: "paint", x: 160, y: 180, scaleX: 2 },
          ],
        },
        panel,
        paint,
        open: {
          kind: "path",
          frames: 1,
          w: 50,
          h: 50,
          fill: "#00ff00",
          art: [["vector", 0, 0, 50, 50, "#00ff00", "M0,0L50,0L50,50"]],
        },
      },
    },
  };
  const select = (name) =>
    page.locator(".layerHead").getByText(name, { exact: true }).click();
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const handle = (name) =>
    page.locator("#pathHandles").getByLabel(name, { exact: true });
  const drag = async (name, x, y, mode = "") => {
    const node = handle(name);
    const surface = await page.locator("#surface").boundingBox();
    await node.hover();
    await page.mouse.down();
    await page.mouse.move(
      surface.x + (surface.width * x) / 400,
      surface.y + (surface.height * y) / 300,
      { steps: 3 },
    );
    if (mode === "cancel")
      await page.dispatchEvent("#pathHandles", "pointercancel");
    await page.mouse.up();
  };

  const primary = (doc) =>
    doc.scene.symbols[doc.scene.symbols.app.children[0].symbol];
  await upload(doc);
  await select("unclosed");
  await action("Free transform");
  assert.equal(
    await page
      .locator("#properties")
      .getByText("Distort", { exact: true })
      .count(),
    0,
  );
  await select("card");
  await action("Free transform");
  await action("Distort");
  assert.equal(await page.locator("#pathHandles circle").count(), 4);
  await drag("Distort NE", 220, 60, "cancel");
  assert.deepEqual(Object.keys((await save()).scene.symbols).sort(), [
    "app",
    "open",
    "paint",
    "panel",
  ]);
  await drag("Distort NE", 220, 80);
  const straight = await save();
  assert.deepEqual(straight.scene.symbols.panel, panel);
  assert.equal(primary(straight).w, 120);
  assert.equal(primary(straight).h, 60);
  assert.deepEqual(primary(straight).warp.controls.slice(0, 4), [
    [0, 0],
    [40, 0],
    [80, 0],
    [120, 0],
  ]);
  await action("Envelope");
  assert.equal(await page.locator("#pathHandles circle").count(), 12);
  await drag("Envelope handle 1", 140, 20, "cancel");
  assert.deepEqual(primary(await save()), primary(straight));
  await drag("Envelope handle 1", 140, 20);
  const bent = await save();
  assert.deepEqual(primary(bent).warp.controls[1], [40, -60]);
  assert(primary(bent).top < -26 && primary(bent).top > -27);
  assert.equal(primary(bent).art[0][0], "vector");
  await click("undo");
  assert.deepEqual(primary(await save()), primary(straight));
  await click("redo");
  assert.deepEqual(primary(await save()), primary(bent));
  await click("projects");
  await upload(bent);
  await select("card");
  await action("Free transform");
  await action("Envelope");
  assert.equal(await handle("Envelope handle 1").getAttribute("cy"), "20");
  await drag("Envelope handle 2", 180, 20);
  await action("Envelope");
  await action("Finish transform");
  const sample = (target) =>
    target.evaluate((el) =>
      [
        [160, 40],
        [160, 25],
        [210, 90],
        [210, 135],
        [310, 40],
        [310, 90],
      ].map(
        ([x, y]) => el.getContext("2d").getImageData(x, y, 1, 1).data[1] === 0,
      ),
    );
  const stage = await sample(page.locator("#art canvas"));
  assert.deepEqual(stage, [true, false, true, false, false, true]);
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.setContent(html);
    assert.deepEqual(await sample(offline.locator("canvas")), stage);
  } finally {
    await offline.close();
  }
  await action("Free transform");
  await action("Reset envelope");
  assert.deepEqual(primary(await save()), panel);
  await select("triangle");
  await action("Free transform");
  await action("Distort");
  await drag("Distort NW", 180, 170);
  const warped = (await save()).scene.symbols.paint;
  assert.deepEqual(warped.warp.controls[0], [10, -10]);
  assert(warped.art[0][6].startsWith("M10,-10L"));
  await click("projects");
}
