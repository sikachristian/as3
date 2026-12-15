import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkPencil(page, upload, click, download) {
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
  const choose = async (mode) => {
    await page.click('[data-tool="pencil"]');
    const el = await reveal(
      page,
      page.getByLabel("Pencil mode", { exact: true }),
    );
    if (mode) await el.selectOption(mode);
    return el.inputValue();
  };
  const draw = async (points, shift = false) => {
    if (shift) await page.keyboard.down("Shift");
    await go(...points[0]);
    await page.mouse.down();
    for (const point of points.slice(1)) await go(...point);
    const preview = await page
      .locator("#sketch polyline")
      .evaluate((el) => Array.from(el.points, (p) => [p.x, p.y]));
    await page.mouse.up();
    if (shift) await page.keyboard.up("Shift");
    assert.ok(await page.locator("#sketch").isHidden());
    const { scene } = await save();
    const p = scene.symbols.app.children.at(-1);
    const d = scene.symbols[p.symbol];
    assert.equal(d.points.length, preview.length);
    for (const [i, [a, b]] of d.art[0][3].entries()) {
      assert.ok(Math.abs(preview[i][0] - (p.x + a)) < 0.001);
      assert.ok(Math.abs(preview[i][1] - (p.y + b)) < 0.001);
    }
    return preview;
  };
  const raw = [
    [24, 32],
    [48, 32],
    [64, 40],
    [80, 32],
    [104, 32],
    [128, 64],
    [144, 56],
    [168, 64],
    [208, 64],
  ];
  const offset = (n) => raw.map(([x, y]) => [x, y + n]);
  assert.equal(await choose(), "smooth");
  await set("Smoothing", 100);
  await set("Stroke color", "#ff0000");
  await set("Stroke width", 6);
  const smooth = await draw(raw);
  assert.deepEqual(smooth[0], raw[0]);
  assert.deepEqual(smooth.at(-1), raw.at(-1));
  assert.notDeepEqual(smooth, raw);
  await choose("ink");
  assert.deepEqual(await draw(offset(88)), offset(88));
  await choose("straighten");
  await set("Straightening", 100);
  const simplified = await draw(offset(176));
  assert.ok(simplified.length < raw.length);
  const saved = await save();
  const defs = saved.scene.symbols;
  assert.deepEqual(
    defs.app.children.map((p) => defs[p.symbol].pencilMode),
    ["smooth", "ink", "straighten"],
  );
  await upload(saved);
  assert.equal(await choose(), "straighten");
  assert.equal(
    await page.getByLabel("Stroke width", { exact: true }).inputValue(),
    "6",
  );
  const loop = [
    [240, 32],
    [272, 32],
    [312, 32],
    [312, 80],
    [240, 80],
    [240, 32],
  ];
  assert.deepEqual(await draw(loop), [loop[0], ...loop.slice(2)]);
  await choose("ink");
  assert.deepEqual(
    await draw(
      [
        [24, 280],
        [144, 296],
      ],
      true,
    ),
    [
      [24, 280],
      [144, 280],
    ],
  );
  await choose();
  assert.deepEqual(
    await draw(
      [
        [352, 112],
        [360, 208],
      ],
      true,
    ),
    [
      [352, 112],
      [352, 208],
    ],
  );
  await choose("smooth");
  await set("Smoothing", 0);
  assert.deepEqual(
    await draw([
      [248, 200],
      [288, 232],
      [320, 184],
    ]),
    [
      [248, 200],
      [288, 232],
      [320, 184],
    ],
  );
  await click("undo");
  await go(104, 120);
  await page.mouse.down();
  await page.mouse.up();
  assert.equal(
    await page.getByLabel("Instance", { exact: true }).inputValue(),
    defs.app.children[1].name,
  );
  await action("Make guide");
  const withGuide = await save();
  withGuide.scene.symbols.app.children[0].motionGuide =
    defs.app.children[1].name;
  await upload(withGuide);
  assert.equal(
    (await save()).scene.symbols.app.children[0].motionPath.length,
    raw.length,
  );
  await choose("smooth");
  await set("Smoothing", 50);
  const cdp = await page.context().newCDPSession(page);
  const bounds = await page.locator("#surface").boundingBox();
  for (const [type, x, y, force] of [
    ["mousePressed", 40, 160, 0.2],
    ["mouseMoved", 80, 160, 1],
    ["mouseMoved", 112, 160, 0.4],
    ["mouseReleased", 112, 160, 0],
  ]) {
    await cdp.send("Input.dispatchMouseEvent", {
      type,
      pointerType: "pen",
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      x: bounds.x + x,
      y: bounds.y + y,
      force,
      tiltX: 15,
      tiltY: 20,
    });
  }
  await cdp.detach();
  const { scene } = await save();
  const pen = scene.symbols[scene.symbols.app.children.at(-1).symbol];
  assert.equal(pen.profile, "pressure");
  assert.equal(pen.samples.length, pen.points.length);
  assert.ok(pen.samples.some(([pressure]) => pressure > 0.6));
  assert.ok(pen.samples[0][0] < pen.samples.at(-1)[0]);
  await action("Edit path");
  await action("Optimize");
  const optimized = await save();
  const penKey = scene.symbols.app.children.at(-1).symbol;
  const optimizedPen = optimized.scene.symbols[penKey];
  assert.equal(optimizedPen.samples.length, optimizedPen.points.length);
  assert.ok(optimizedPen.samples.some(([pressure]) => pressure > 0.6));
  await click("undo");
  assert.deepEqual((await save()).scene.symbols[penKey], pen);

  // Reapply each command to the same detailed closed path, checking
  // endpoint continuity and the complete undo and redo snapshots.
  const closed = [
    [0, 0],
    [20, 1],
    [40, 1],
    [60, 0],
    [80, 0],
    [100, 0],
    [101, 24],
    [100, 48],
    [101, 72],
    [100, 96],
    [60, 97],
    [20, 96],
    [0, 96],
    [0, 56],
    [1, 32],
    [0, 0],
  ];
  const path = {
    kind: "pencil",
    pencilMode: "ink",
    w: 101,
    h: 97,
    frames: 1,
    stroke: 5,
    fill: "#ff0000",
    points: closed.map(([x, y]) => [x / 101, y / 97]),
    art: [["stroke", 0, 0, closed, 5, "#ff0000", 0, null, null, null, true]],
  };
  const loadPath = async (def) => {
    const drawing = structuredClone(project);
    drawing.scene.symbols.road = def;
    drawing.scene.symbols.app.children.push({
      name: "road",
      symbol: "road",
      x: 32,
      y: 32,
    });
    await upload(drawing);
    await page.getByTitle("road · 1", { exact: true }).click();
    await action("Edit path");
  };
  const road = async () => (await save()).scene.symbols.road;
  for (const mode of ["Smooth", "Straighten", "Optimize"]) {
    await loadPath(path);
    await set("Path strength", 90);
    const original = await road();
    await action(mode);
    assert.match(await page.locator("#note").textContent(), /segments/);
    const changed = await road();
    assert.deepEqual(changed.points[0], changed.points.at(-1));
    assert.notDeepEqual(changed.points, original.points);
    if (mode !== "Smooth")
      assert.ok(changed.points.length < original.points.length);
    await click("undo");
    assert.deepEqual(await road(), original);
    await click("redo");
    assert.deepEqual(await road(), changed);
  }
  const old = structuredClone(path);
  delete old.pencilMode;
  old.art[0].pop();
  await loadPath(old);
  await action("Straighten");
  assert.equal((await road()).pencilMode, "ink");
  await loadPath({ ...path, w: 1, h: 1 });
  await action("Optimize");
  assert.deepEqual((await road()).points, path.points);
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
