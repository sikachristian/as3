import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkEraser(page, upload, click, download) {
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
  const eraser = () => page.click('[data-tool="eraser"]');
  const draw = async (x, y, u = x, v = y) => {
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    assert.equal(await page.locator("#brushGhost").isVisible(), true);
    await page.mouse.up();
  };
  const red = [255, 0, 0],
    blue = [0, 0, 255],
    white = [255, 255, 255],
    black = [0, 0, 0];
  const { symbols } = project.scene;
  symbols.base = {
    kind: "rect",
    frames: 1,
    w: 140,
    h: 140,
    fill: "#ff0000",
    art: [["rect", 0, 0, 140, 140, "#ff0000"]],
  };
  symbols.inner = {
    kind: "rect",
    frames: 1,
    w: 80,
    h: 80,
    fill: "#0000ff",
    outline: 6,
    lineColor: "#000000",
    art: [["rect", 0, 0, 80, 80, "#0000ff"]],
  };
  symbols.ink = {
    kind: "line",
    frames: 1,
    w: 1,
    h: 140,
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
          [0, 140],
        ],
        6,
        "#000000",
      ],
    ],
  };
  symbols.app.children = [
    { name: "other", symbol: "inner", x: 260, y: 60 },
    { name: "outer", symbol: "base", x: 20, y: 20 },
    { name: "nested", symbol: "inner", x: 60, y: 60 },
    { name: "ink", symbol: "ink", x: 96, y: 20 },
    { name: "flat", symbol: "base", x: 180, y: 20, scaleX: 0 },
    { name: "locked", symbol: "base", x: 36, y: 190, locked: true },
  ];
  const points = [
    [40, 80],
    [60, 80],
    [80, 80],
    [96, 80],
    [150, 80],
    [185, 80],
    [290, 80],
    [80, 120],
  ];
  const original = [red, black, blue, black, red, white, blue, blue];
  for (const [mode, start, expected] of [
    ["normal", 15, [white, white, white, white, white, white, blue, blue]],
    ["fills", 15, [white, black, white, black, white, white, blue, blue]],
    ["lines", 15, [red, blue, blue, blue, red, white, blue, blue]],
    ["inside", 15, original],
    ["inside", 70, [red, black, red, black, red, white, blue, blue]],
    ["selected", 15, [red, black, red, black, red, white, blue, blue]],
    ["faucet", 80, [red, black, red, black, red, white, blue, red]],
    ["faucet", 96, [red, black, blue, blue, red, white, blue, blue]],
  ]) {
    await upload(project);
    if (mode === "selected")
      await page.getByTitle("nested · 1", { exact: true }).click();
    if (mode === "normal") {
      await page.click('[data-tool="select"]');
      await page.keyboard.press("Control+e");
      assert.equal(
        await page.locator('[data-tool="eraser"].active').count(),
        0,
      );
      await page.keyboard.press("e");
      await pick("Eraser shape", "square");
      await set("Eraser size", 20);
    } else await eraser();
    await pick("Eraser mode", mode);
    await draw(start, 80, 190, 80);
    if (expected === original)
      assert.match(
        await page.locator("#note").textContent(),
        /No editable artwork/,
      );
    const saved = await save();
    assert.deepEqual(await sample(points), expected, mode);
    assert.ok(!saved.scene.symbols.app.children[0].erasures);
    await upload(saved);
    assert.deepEqual(await sample(points), expected, mode + " reopened");
  }
  await upload(project);
  await eraser();
  await draw(15, 80, 190, 80);
  await click("undo");
  assert.deepEqual(await sample(points), original);
  await click("redo");
  await page.click('[data-tool="select"]');
  await go(80, 80);
  await page.mouse.down();
  await page.mouse.up();
  assert.equal(
    await page.getByText("Restore erased areas", { exact: true }).count(),
    0,
  );
  await go(80, 120);
  await page.mouse.down();
  await page.mouse.up();
  await action("Restore erased areas");
  assert.deepEqual(
    await sample([
      [80, 80],
      [40, 80],
    ]),
    [blue, white],
  );
  await click("undo");
  assert.deepEqual(await sample([[80, 80]]), [white]);
  await click("projects");
}
