import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkStrokes(page, upload, click, download) {
  const project = {
    name: "Strokes",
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
          frames: 1,
          art: [["rect", 0, 0, 400, 320, "#ffffff"]],
          children: [],
        },
      },
    },
  };
  const { symbols } = project.scene;
  const add = (name, x, y, d, placement = {}) => {
    symbols[name] = { frames: 1, ...d };
    symbols.app.children.push({ name, symbol: name, x, y, ...placement });
  };
  const red = "#ff0000",
    blue = "#0000ff";
  const line = {
    kind: "line",
    w: 80,
    h: 1,
    stroke: 10,
    fill: red,
    points: [
      [0, 0],
      [1, 0],
    ],
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 0],
          [80, 0],
        ],
        10,
        red,
      ],
    ],
  };
  add("bar", 80, 60, line, { scaleX: 2, scaleY: 0.5 });
  add("elbow", 60, 160, {
    kind: "pencil",
    w: 60,
    h: 60,
    stroke: 20,
    pencilMode: "ink",
    fill: red,
    points: [
      [0, 1],
      [0.5, 0],
      [1, 1],
    ],
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 60],
          [30, 0],
          [60, 60],
        ],
        20,
        red,
        0,
        null,
        null,
        false,
        true,
      ],
    ],
  });
  add("box", 210, 144, {
    kind: "rect",
    w: 100,
    h: 70,
    fill: red,
    outline: 10,
    lineColor: blue,
    lineOpacity: 0.5,
    art: [["rect", 0, 0, 100, 70, red]],
  });
  add(
    "openPen",
    40,
    260,
    {
      kind: "path",
      w: 80,
      h: 1,
      openPath: true,
      outline: 8,
      fill: red,
      lineScaleMode: "vertical",
      art: [["vector", 0, 0, 80, 1, red, "M0 0L80 0"]],
    },
    { scaleX: 1.5, scaleY: 2 },
  );
  add("invisible", 244, 258, { ...line, lineScaleMode: "none" }, { scaleX: 0 });
  add("cut", 244, 280, line, { erasures: [{ part: "lines", polygons: [] }] });
  const ctl = async (name) =>
    reveal(page, page.locator("#properties").getByLabel(name, { exact: true }));
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const set = async (name, v) => {
    const input = await ctl(name);
    await input.fill(String(v));
    await input.press("Tab");
  };
  const pick = async (name, v) => (await ctl(name)).selectOption(v);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const convert = () => action("Convert stroke to fill");
  const shapes = async () => {
    const {
      scene: { symbols },
    } = await save();
    return symbols.app.children.map((p) => symbols[p.symbol]);
  };
  const samples = async (points) =>
    page
      .locator("#art canvas")
      .last()
      .evaluate(
        (c, pts) =>
          pts.map(([x, y]) =>
            Array.from(
              c
                .getContext("2d")
                .getImageData(
                  ((x + 0.5) * c.width) / 400,
                  ((y + 0.5) * c.height) / 320,
                  1,
                  1,
                ).data,
            ).slice(0, 3),
          ),
        points,
      );
  const foreground = async (x, y) => (await samples([[x, y]]))[0][1] < 120;
  const thickness = async (x, y) =>
    (
      await samples(Array.from({ length: 64 }, (_, i) => [x, y - 32 + i]))
    ).filter((p) => p[1] < 120).length;
  const originalPaint = await page.locator("#paint").inputValue();
  await upload(project);
  await layer("bar");
  await set("Stroke width", 20);
  for (const [mode, expected] of [
    ["normal", 10],
    ["horizontal", 40],
    ["vertical", 10],
    ["none", 20],
  ]) {
    await pick("Stroke scaling", mode);
    assert.equal(await thickness(160, 60), expected, mode);
  }
  await pick("Stroke cap", "butt");
  assert.equal(await foreground(74, 60), false);
  await pick("Stroke cap", "round");
  assert.equal(await foreground(74, 60), true);
  assert.equal(await foreground(71, 51), false);
  await pick("Stroke cap", "square");
  assert.equal(await foreground(71, 51), true);
  const tap = async (x, y) => {
    const b = await page.locator("#surface").boundingBox();
    await page.mouse.click(
      b.x + (x * b.width) / 400,
      b.y + (y * b.height) / 320,
    );
  };
  await page.click('[data-tool="eyedropper"]');
  await tap(73, 58);
  await tap(255, 177);
  assert.equal((await shapes())[2].lineCap, "square");
  await click("undo");
  await page.click('[data-tool="select"]');
  await tap(73, 58);
  await pick("Paint style", "linear");
  await convert();
  const filled = (await shapes())[0];
  assert.equal(filled.kind, "paint");
  assert.equal(filled.gradient, "linear");
  assert.equal(filled.polygons[0].length, 4);
  assert.equal(filled.w, 90);
  assert.equal(filled.h, 40);
  await click("undo");
  assert.equal((await shapes())[0].stroke, 20);
  await layer("elbow");
  await pick("Stroke join", "bevel");
  assert.equal(await foreground(90, 152), false);
  await pick("Stroke join", "round");
  assert.equal(await foreground(90, 152), true);
  await pick("Stroke join", "miter");
  assert.equal(await foreground(90, 144), true);
  await set("Miter limit", 1);
  assert.equal(await foreground(90, 144), false);
  await set("Miter limit", 4);
  assert.equal(await foreground(90, 144), true);
  await convert();
  assert.equal(await foreground(90, 144), true);
  await layer("openPen");
  assert.equal(await thickness(88, 260), 16);
  await convert();
  assert.equal(await thickness(88, 260), 16);
  await layer("box");
  await pick("Stroke scaling", "horizontal");
  await pick("Stroke join", "miter");
  const points = [
    [210, 164],
    [230, 177],
    [310, 164],
    [202, 164],
  ];
  const before = await samples(points);
  await convert();
  const parts = await shapes();
  assert.equal(parts[2].outline, undefined);
  assert.equal(parts[3].fill, blue);
  assert.equal(parts[3].fillOpacity, 0.5);
  assert.equal(parts[3].polygons.length, 2);
  assert.deepEqual(await samples(points), before);
  await action("Edit outline");
  await pick("Trace contour", "1");
  assert.equal(await page.locator("#pathHandles circle").count(), 4);
  await action("Finish outline");
  await upload(await save());
  assert.deepEqual(await samples(points), before);
  await layer("box");
  assert.equal(
    await page.getByText("Convert stroke to fill", { exact: true }).count(),
    0,
  );
  await layer("invisible");
  await convert();
  assert.match(await page.locator("#note").textContent(), /both scale axes/);
  await layer("cut");
  await convert();
  assert.match(await page.locator("#note").textContent(), /No visible stroke/);
  await layer("bar");
  await pick("Width profile", "taper");
  await convert();
  assert.equal((await shapes())[0].kind, "paint");
  assert.equal(
    await page.evaluate(async () => {
      const { draw, probeArtwork } = await import("/player.js");
      const ctx = new OffscreenCanvas(20, 20).getContext("2d");
      draw(ctx, [
        "stroke",
        0,
        0,
        [
          [2, 4],
          [16, 4],
        ],
        4,
        "#ff0000",
      ]);
      probeArtwork(
        ctx,
        {
          lineScaleMode: "none",
          points: [
            [2, 10],
            [16, 10],
          ],
          art: [
            [
              "stroke",
              0,
              0,
              [
                [2, 10],
                [16, 10],
              ],
              4,
              "#0000ff",
            ],
          ],
        },
        {},
        "lines",
      );
      return (
        ctx.getImageData(8, 4, 1, 1).data[0] +
        ctx.getImageData(8, 10, 1, 1).data[2]
      );
    }),
    510,
  );
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
