import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { reveal } from "./inspector.js";

export async function checkNineSlice(page, upload, click, download) {
  const art = [
    ["rect", 0, 0, 40, 32, "#0000ff"],
    ["rect", 0, 0, 40, 8, "#ffff00"],
    ["rect", 0, 8, 8, 16, "#00ff00"],
    ["rect", 0, 0, 8, 8, "#ff0000"],
    ["rect", 32, 0, 8, 8, "#00ffff"],
    ["rect", 32, 24, 8, 8, "#ff00ff"],
  ];
  const bitmap = await page.evaluate((art) => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 32;
    const g = canvas.getContext("2d");
    for (const [, x, y, w, h, color] of art) {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    }
    return canvas.toDataURL().split(",")[1];
  }, art);
  const fixture = {
    name: "Panel",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 320,
      height: 180,
      root: "app",
      fps: 8,
      symbols: {
        app: {
          frames: 2,
          art: [["rect", 0, 0, 320, 180, "#ffffff"]],
          children: [{ name: "panel", symbol: "pic", x: 24, y: 20 }],
        },
        pic: { frames: 1, w: 40, h: 32, bitmap, smoothing: false },
        movie: {
          frames: 2,
          w: 40,
          h: 32,
          children: [{ symbol: "paint", name: "artwork", sync: "loop" }],
        },
        paint: { frames: 1, w: 40, h: 32, art },
        tiny: { frames: 1, w: 2, h: 2, art: [["rect", 0, 0, 2, 2, "#ff0000"]] },
      },
    },
  };
  const field = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const set = async (label, value) => {
    const box = await field(label);
    await box.fill(String(value));
    await box.press("Tab");
  };
  const action = async (name) =>
    (await reveal(page, page.getByText(name, { exact: true }))).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const select = () =>
    page.locator(".layerHead").getByText("panel", { exact: true }).click();
  const samples = [
    [5, 5],
    [11, 5],
    [5, 11],
    [11, 11],
    [115, 5],
    [115, 59],
  ];
  const expected = ["f00", "ff0", "0f0", "00f", "0ff", "f0f"];
  const colors = (target, points = samples) =>
    target.evaluate((c, points) => {
      const ctx = c.getContext("2d");
      return points.map(([x, y]) =>
        Array.from(ctx.getImageData(24 + x, 20 + y, 1, 1).data)
          .slice(0, 3)
          .map((v) => (v > 130 ? "f" : "0"))
          .join(""),
      );
    }, points);
  await upload(fixture);
  await select();
  await action("Enable nine-slice");
  assert.equal(await page.locator(".sliceGuide").count(), 4);
  await set("Right slice", 8);
  await set("Bottom slice", 8);
  await set("Top slice", 8);
  await set("Left slice", 999);
  assert.equal(await (await field("Left slice")).inputValue(), "31");
  await set("Left slice", 8);
  await set("Scale X %", 300);
  await set("Scale Y %", 200);
  const stage = page.locator("#art canvas");
  assert.deepEqual(await colors(stage), expected);
  const moveGuide = async (name, tx, ty, cancel = false) => {
    const guide = page.getByTitle("Drag " + name + " slice", { exact: true });
    const b = await guide.boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    const surface = await page.locator("#surface").boundingBox();
    const scale = surface.width / 320;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(
      surface.x + (24 + tx) * scale,
      surface.y + (20 + ty) * scale,
      { steps: 3 },
    );
    if (cancel) await guide.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  await moveGuide("left", 14, 32);
  assert.equal(await (await field("Left slice")).inputValue(), "14");
  await click("undo");
  await select();
  await moveGuide("bottom", 60, 51);
  assert.equal(await (await field("Bottom slice")).inputValue(), "13");
  await click("undo");
  await select();
  await moveGuide("top", 60, 12, true);
  assert.equal(await (await field("Top slice")).inputValue(), "8");
  await set("Scale X %", 100);
  await set("Scale Y %", 300);
  assert.deepEqual(
    await colors(stage, [
      [5, 5],
      [12, 5],
      [5, 12],
      [12, 12],
      [35, 5],
      [35, 91],
    ]),
    expected,
  );
  await set("Scale X %", 20);
  assert.deepEqual(
    await colors(stage, [
      [1, 5],
      [6, 5],
    ]),
    ["f00", "0ff"],
  );
  await set("Scale X %", 0);
  assert.equal(await page.locator(".sliceGuide").count(), 0);
  await set("Scale X %", 300);
  await set("Scale Y %", 200);
  await action("Disable nine-slice");
  assert.deepEqual(await colors(stage, [[11, 11]]), ["f00"]);
  await click("undo");
  await select();
  await (await field("Swap symbol")).selectOption("movie");
  assert.deepEqual(await colors(stage), expected);
  const saved = await save();
  assert.deepEqual(saved.scene.symbols.app.children[0].scale9, [8, 8, 8, 8]);
  await (await field("Swap symbol")).selectOption("tiny");
  assert.equal((await save()).scene.symbols.app.children[0].scale9, undefined);
  await click("projects");
  await upload(saved);
  assert.deepEqual(await colors(stage), expected);
  const report = await page.evaluate(async (scene) => {
    const { createPlayer, sliceRegions } = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const panel = player.root.panel;
      const inside = panel.hitTestPoint(36, 36, true);
      const outside = panel.hitTestPoint(250, 130, true);
      panel.scaleX = -3;
      const flip = sliceRegions(panel);
      const tiny = sliceRegions({ ...panel, def: { w: 2, h: 2 } });
      return { inside, outside, flip: flip[0].width, tiny };
    } finally {
      player.destroy();
    }
  }, saved.scene);
  assert.deepEqual(report, {
    inside: true,
    outside: false,
    flip: 8 / 3,
    tiny: null,
  });
  await reveal(page, page.locator("#svgExport"));
  const svg = await readFile(
    await (await download("svgExport")).path(),
    "utf8",
  );
  assert.equal((svg.match(/<use /g) ?? []).length, 9);
  const pixels = await page.evaluate(async (source) => {
    const img = new Image();
    img.src = URL.createObjectURL(
      new Blob([source], { type: "image/svg+xml" }),
    );
    await img.decode();
    URL.revokeObjectURL(img.src);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(35, 31, 1, 1).data);
  }, svg);
  assert.deepEqual(pixels, [0, 0, 255, 255]);
  const mp4 = await (await download("exportMp4")).path();
  const rgb = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    mp4,
    "-frames:v",
    "1",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-",
  ]);
  assert.deepEqual(
    samples.map(([x, y]) => {
      const at = ((y + 20) * 320 + x + 24) * 3;
      return [...rgb.subarray(at, at + 3)]
        .map((v) => (v > 130 ? "f" : "0"))
        .join("");
    }),
    expected,
  );
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.setContent(html);
    assert.deepEqual(await colors(offline.locator("canvas")), expected);
  } finally {
    await offline.close();
  }
  await click("projects");

  // The ordinary SVG path must preserve the stroke's scaling preference
  // independently of a panel's nine region transforms.
  const lines = await page.evaluate(async (scene) => {
    const { svgFrame } = await import("/svg-export.js");
    const modes = ["horizontal", "vertical", "none", "normal"];
    scene.symbols.app.children = modes.map((mode) => {
      scene.symbols[mode] = {
        frames: 1,
        w: 20,
        h: 20,
        lineCap: "square",
        lineJoin: "miter",
        miterLimit: 7,
        lineScaleMode: mode,
        art: [
          [
            "stroke",
            0,
            0,
            [
              [0, 2],
              [12, 8],
              [20, 2],
            ],
            2,
            "#000000",
          ],
        ],
      };
      return { name: "stroke" + mode, symbol: mode, scaleX: 3, scaleY: 2 };
    });
    const { source } = await svgFrame(scene, 1);
    const xml = new DOMParser().parseFromString(source, "image/svg+xml");
    return Array.from(
      xml.querySelectorAll(
        'path[stroke-linecap="square"][stroke-linejoin="miter"][stroke-miterlimit="7"]',
      ),
      (p) => [p.getAttribute("stroke-width"), p.getAttribute("vector-effect")],
    );
  }, saved.scene);
  assert.deepEqual(lines, [
    ["6", "non-scaling-stroke"],
    ["4", "non-scaling-stroke"],
    ["2", "non-scaling-stroke"],
    ["2", null],
  ]);
}
