import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkBrush(page, upload, click, download) {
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
  const sample = async (points) =>
    page
      .locator("#art canvas")
      .last()
      .evaluate((el, pts) => {
        const ctx = el.getContext("2d");
        return pts.map(([x, y]) =>
          Array.from(
            ctx.getImageData((x * el.width) / 400, (y * el.height) / 320, 1, 1)
              .data,
          ).slice(0, 3),
        );
      }, points);
  const pick = async (name, key) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByLabel(name, { exact: true }),
      )
    ).selectOption(key);
  const brush = () => page.click('[data-tool="brush"]');
  const draw = async (x, y, u = x, v = y) => {
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    assert.equal(await page.locator("#brushGhost").isVisible(), true);
    await page.mouse.up();
  };
  const last = async () => {
    const { scene } = await save();
    return scene.symbols[scene.symbols.app.children.at(-1).symbol];
  };
  await page.click('[data-tool="select"]');
  await page.keyboard.press("Control+b");
  assert.equal(await page.locator('[data-tool="brush"].active').count(), 0);
  await page.keyboard.press("b");
  await go(40, 40);
  await page.mouse.down();
  await page.dispatchEvent("#surface", "pointercancel");
  await page.mouse.up();
  assert.equal((await save()).scene.symbols.app.children.length, 0);
  await set("Brush color", "#0000ff");
  await set("Brush size", 40);
  await click("zoomIn");
  await page.keyboard.down("Shift");
  await draw(60, 80, 140, 100);
  await page.keyboard.up("Shift");
  const bounds = await page.locator("#surface").boundingBox();
  assert.ok(Math.abs(((await last()).h * bounds.width) / 400 - 40) < 0.1);
  await click("undo");
  assert.equal((await save()).scene.symbols.app.children.length, 0);
  await click("redo");
  await pick("Brush sizing", "stage");
  await page.keyboard.down("Shift");
  await draw(172, 80, 200, 140);
  await page.keyboard.up("Shift");
  assert.equal((await last()).w, 40);
  await click("zoomFit");
  // Set exact viewport dimensions for the reference magnifications. The
  // toolbar steps in ratios of 1.25 and skips 50% on this document.
  for (const scale of [0.5, 1, 4]) {
    for (const sizing of ["stage", "screen"]) {
      await pick("Brush sizing", sizing);
      const style = await page.addStyleTag({
        content:
          "#surface { width:" +
          400 * scale +
          "px!important; height:" +
          320 * scale +
          "px!important }",
      });
      await go(40, 40);
      await page.mouse.down();
      await go(80, 40);
      const cursor = await page
        .locator("#brushCursor")
        .evaluate((el) => el.getBBox().height);
      await page.mouse.up();
      const expected = sizing === "screen" ? 40 / scale : 40;
      await style.evaluate((el) => el.remove());
      assert.ok(Math.abs(cursor - expected) < 0.1);
      assert.ok(Math.abs((await last()).h - expected) < 0.1);
      await click("zoomFit");
    }
  }
  await pick("Brush sizing", "stage");
  await pick("Tip shape", "angled");
  await set("Tip angle", 0);
  await set("Tip thickness", 25);
  await pick("Pen pressure", "on");
  await pick("Pen tilt", "on");
  await set("Brush name", "Fine");
  await action("Save brush");
  await set("Brush name", "Nib");
  await action("Rename brush");
  const configured = await save();
  assert.equal(configured.brushes[0].name, "Nib");
  delete configured.brushPreset;
  await upload(configured);
  await brush();
  await pick("Brush preset", "");
  await pick("Brush preset", "0");
  await action("Remove brush");
  assert.deepEqual((await save()).brushes, []);
  await page.keyboard.press("End");
  const cdp = await page.context().newCDPSession(page);
  const stage = await page.locator("#surface").boundingBox();
  for (const [type, force] of [
    ["mousePressed", 0.5],
    ["mouseReleased", 0],
  ]) {
    await cdp.send("Input.dispatchMouseEvent", {
      type,
      pointerType: "pen",
      button: "left",
      buttons: force ? 1 : 0,
      x: stage.x + 130,
      y: stage.y + 160,
      force,
      tiltX: 0,
      tiltY: 45,
    });
  }
  await pick("Pen pressure", "off");
  await pick("Pen tilt", "off");
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    pointerType: "pen",
    x: stage.x + 140,
    y: stage.y + 160,
  });
  await cdp.detach();
  const nib = await last();
  assert.ok(Math.abs(nib.h - 20) < 0.01 && Math.abs(nib.w - 5) < 0.01);
  assert.deepEqual(
    (await save()).scene.symbols.app.children.at(-1).show,
    [2, 2],
  );
  const red = [255, 0, 0],
    blue = [0, 0, 255],
    white = [255, 255, 255],
    black = [0, 0, 0];
  const { symbols } = project.scene;
  symbols.base = {
    kind: "rect",
    frames: 1,
    w: 100,
    h: 100,
    fill: "#ff0000",
    art: [["rect", 0, 0, 100, 100, "#ff0000"]],
  };
  symbols.ink = {
    kind: "line",
    frames: 1,
    w: 1,
    h: 100,
    stroke: 6,
    fill: "#000000",
    points: [
      [0, 0],
      [0, 1],
    ],
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 0],
          [0, 100],
        ],
        6,
        "#000000",
      ],
    ],
  };
  symbols.app.children = [
    { name: "base", symbol: "base", x: 40, y: 40 },
    { name: "ink", symbol: "ink", x: 96, y: 40 },
  ];
  const points = [
    [80, 80],
    [96, 80],
    [156, 80],
  ];
  for (const [mode, start, pixels] of [
    ["behind", 20, [red, black, blue]],
    ["fills", 20, [blue, black, blue]],
    ["normal", 20, [blue, blue, blue]],
    ["selection", 20, [blue, black, white]],
    ["inside", 20, [red, black, blue]],
    ["inside", 60, [blue, black, white]],
  ]) {
    await upload(project);
    if (mode === "selection")
      await page.getByTitle("base · 1", { exact: true }).click();
    await brush();
    await set("Brush color", "#0000ff");
    await pick("Paint mode", mode);
    await draw(start, 80, 200, 80);
    const painted = await save();
    assert.deepEqual(await sample(points), pixels, mode);
    await upload(painted);
    assert.deepEqual(await sample(points), pixels, mode + " reopened");
  }
  await page.click('[data-tool="select"]');
  await go(156, 80);
  await page.mouse.down();
  await page.mouse.up();
  await brush();
  await pick("Paint mode", "selection");
  await draw(80, 80);
  assert.match(await page.locator("#note").textContent(), /Select a visible/);
  await page.click('[data-tool="select"]');
  await go(80, 80);
  await page.mouse.down();
  await page.mouse.up();
  await brush();
  await draw(80, 80);
  assert.equal((await save()).scene.symbols.app.children.length, 4);
  // A rotated, stretched instance exposes a different boundary from its
  // Library rectangle. Paint Inside should see the current shape and cuts.
  const tile = {
    name: "tile",
    symbol: "base",
    x: 220,
    y: 60,
    rotation: 90,
    scaleX: 1.5,
    keys: {
      1: {
        visible: true,
        shape: {
          kind: "rect",
          points: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          fill: "#ff0000",
          hole: 0.4,
        },
      },
    },
  };
  const row = [110, 138, 170, 195, 206, 230].map((x) => [x, 135]);
  symbols.app.children = [tile];
  await upload(project);
  assert.deepEqual(await sample(row), [white, red, white, red, red, white]);
  await brush();
  await set("Brush color", "#0000ff");
  await pick("Paint mode", "inside");
  await draw(138, 135, 250, 135);
  assert.deepEqual(
    await sample(row),
    [white, blue, white, blue, blue, white],
    "shape key",
  );

  // The new stroke must inherit the first one's mask as well as its ink.
  await set("Brush color", "#000000");
  await draw(138, 135, 250, 135);
  await upload(await save());
  assert.deepEqual(
    await sample(row),
    [white, black, white, black, black, white],
    "second clipped stroke",
  );

  // Select a second-generation stroke and paint once more. Hitting the
  // transparent center should still reach the background.
  await page.click('[data-tool="select"]');
  await go(138, 135);
  await page.mouse.down();
  await page.mouse.up();
  await brush();
  await set("Brush color", "#0000ff");
  await pick("Paint mode", "selection");
  await draw(105, 135, 250, 135);
  assert.deepEqual(await sample(row), [white, blue, white, blue, blue, white]);
  await page.click('[data-tool="select"]');
  await go(170, 135);
  await page.mouse.down();
  await page.mouse.up();
  await brush();
  await draw(170, 135);
  assert.match(await page.locator("#note").textContent(), /Select a visible/);

  delete tile.keys;
  tile.erasures = [
    {
      part: "normal",
      polygons: [
        [
          [0.4, 0.07],
          [0.6, 0.07],
          [0.6, 0.2],
          [0.4, 0.2],
        ],
      ],
    },
    { part: "lines", polygons: [] },
  ];
  await upload(project);
  assert.deepEqual(await sample(row), [white, red, red, red, white, white]);
  await page.getByTitle("tile · 1", { exact: true }).click();
  await brush();
  await set("Brush color", "#0000ff");
  await pick("Paint mode", "selection");
  await draw(90, 135, 250, 135);
  await upload(await save());
  assert.deepEqual(
    await sample(row),
    [white, blue, blue, blue, white, white],
    "transformed erasure",
  );
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
