import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkPenJoin(page, upload, click, download) {
  const line = {
    kind: "path",
    frames: 1,
    w: 80,
    h: 24,
    left: 0,
    top: -12,
    fill: "#000000",
    lineColor: "#000000",
    outline: 4,
    openPath: true,
    penClosed: false,
    anchors: [
      { at: [0, 0], left: [-16, 0], right: [16, 0], smooth: true },
      { at: [80, 0], left: [64, 16], right: [96, -16], smooth: true },
    ],
    art: [["vector", 0, 0, 80, 24, "#000000", "M0,0C16,0 64,16 80,0"]],
  };
  const layer = (name, x, y, extras = {}) => ({
    name,
    symbol: "line",
    x,
    y,
    ...extras,
  });
  const symbols = {
    app: {
      frames: 3,
      art: [["rect", 0, 0, 400, 300, "#ffffff"]],
      children: [
        layer("vertical", 240, 64, { rotation: 90 }),
        layer("base", 80, 80),
        layer("copy", 80, 176),
        layer("locked", 8, 256, { locked: true }),
        layer("hidden", 8, 264, { hidden: true }),
        layer("keyed", 8, 240, { keys: { 1: { x: 8, y: 240 } } }),
        layer("split", 256, 240, { show: [2, 3] }),
        layer("later", 240, 260, { show: [1, 2] }),
        layer("pink", 240, 216, { symbol: "pink" }),
        layer("faint", 80, 240, { alpha: 0.5 }),
        layer("masker", 180, 264),
        layer("clipped", 180, 272, { mask: "masker" }),
      ],
    },
    line,
    pink: { ...line, lineColor: "#ff0088" },
  };
  const doc = {
    name: "Join",
    actions: {},
    scene: {
      version: 1,
      width: 400,
      height: 300,
      fps: 24,
      root: "app",
      symbols,
    },
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
  };
  const pen = () => page.click('[data-tool="pen"]');
  const target = (label) => page.getByLabel(label, { exact: true });
  const action = async (label) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(label, { exact: true }),
      )
    ).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const get = (data, name = "base") => {
    const { symbols } = data.scene;
    return symbols[symbols.app.children.find((p) => p.name === name).symbol];
  };
  const point = async (x, y) => {
    const b = await page.locator("#surface").boundingBox();
    await page.mouse.move(
      b.x + (x * b.width) / 400,
      b.y + (y * b.height) / 300,
    );
  };
  const nodes = async () => get(await save()).anchors;
  const press = async (label) => {
    const b = await target(label).boundingBox();
    assert(b, label);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.up();
  };
  await upload(doc);
  await pen();
  assert.equal(
    await page.locator('[aria-label^="Continue locked"]').count(),
    0,
  );
  await press("Continue base · end");
  assert.deepEqual(
    await page
      .locator('#pathHandles [aria-label^="Join "]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))),
    [
      "Join vertical · start",
      "Join vertical · end",
      "Join copy · start",
      "Join copy · end",
    ],
  );
  await press("Join vertical · end");
  const joined = await save();
  const curve = get(joined).anchors;
  assert.equal(
    joined.scene.symbols.app.children.length,
    symbols.app.children.length - 1,
  );
  assert.deepEqual(curve.slice(0, 2), line.anchors);
  assert.deepEqual(curve.slice(2), [
    { at: [160, 64], right: [144, 48], left: [176, 80], smooth: true },
    { at: [160, -16], right: [160, -32], left: [160, 0], smooth: true },
  ]);
  assert.deepEqual(get(joined, "copy"), line);
  await click("undo");
  assert.deepEqual(get(await save(), "vertical"), line);
  await click("redo");
  assert.deepEqual(await nodes(), curve);
  await upload(joined);
  assert.deepEqual(await nodes(), curve);
  await upload(doc);
  await page.getByTitle("base · 1", { exact: true }).click();
  await action("Edit anchors");
  await action("Continue from start");
  await page.keyboard.down("Shift");
  await point(32, 83);
  await page.mouse.down();
  await page.keyboard.up("Shift");
  await point(32, 104);
  await page.mouse.up();
  const extended = await nodes();
  assert.deepEqual(extended.slice(1), line.anchors);
  assert.deepEqual(extended[0], {
    at: [-48, 0],
    left: [-48, 24],
    right: [-48, -24],
    smooth: true,
  });
  await press("Pen anchor 1");
  assert.equal(await target("Pen anchor 1").count(), 0);
  await pen();
  await press("Continue base · start");
  await press("Pen anchor 3");
  assert.equal(get(await save()).penClosed, true);
  const same = structuredClone(doc);
  same.scene.symbols.app.children = [
    layer("left", 0, 80),
    layer("base", 80, 80),
  ];
  same.scene.symbols.app.layerFolders = [
    { id: "begin", name: "Before", at: 0 },
    { id: "fold", name: "Folder", at: 2 },
  ];
  same.scene.symbols.app.cues = {
    1: { id: "tick", mode: "stop", layer: "left" },
  };
  await upload(same);
  await pen();
  await press("Continue base · end");
  await action("Continue from start");
  await target("Join left · end").hover();
  const preview = await page.locator("#pathHandles path").getAttribute("d");
  await press("Join left · end");
  const reduced = await save();
  assert.equal(get(reduced).anchors.length, 3);
  assert.equal(get(reduced).art[0][6], preview);
  assert.deepEqual(get(reduced).anchors[1], {
    at: [0, 0],
    left: [-16, 16],
    right: [16, 0],
    smooth: false,
  });
  assert.deepEqual(
    reduced.scene.symbols.app.layerFolders.map((f) => f.at),
    [0, 1],
  );
  assert.equal(reduced.scene.symbols.app.cues[1].layer, "left · audio");
  await click("undo");
  assert.equal((await save()).scene.symbols.app.children.length, 2);
  // Shift constrains the extension on the Stage even when local axes are
  // rotated and scaled differently. Anchors stay usable at either scale.
  const stretched = structuredClone(doc);
  stretched.scene.symbols.app.children = [
    layer("base", 240, 64, { rotation: 90, scaleX: 2, scaleY: 0.1 }),
  ];
  await upload(stretched);
  await pen();
  await press("Continue base · end");
  const dot = await target("Pen anchor 2").boundingBox();
  await page.keyboard.down("Shift");
  await point(200, 264);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Shift");
  const [u, v] = (await nodes())[2].at;
  assert.ok(Math.abs(240 - 0.1 * v - 200) <= 2);
  assert.ok(Math.abs(64 + 2 * u - 264) <= 2, JSON.stringify({ u, v, dot }));
  assert.ok(
    Math.abs(dot.width - dot.height) < 0.1 &&
      dot.width >= 9.9 &&
      dot.width < 12,
  );
  await click("projects");
}
