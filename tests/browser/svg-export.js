import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { reveal } from "./inspector.js";

export async function checkSvgExport(page, upload, click, download) {
  const bitmap = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const g = c.getContext("2d");
    g.fillStyle = "#00ff00";
    g.fillRect(0, 0, 4, 4);
    return c.toDataURL().split(",")[1];
  });
  const text = "Live <type> & labels";
  const symbols = {
    app: {
      frames: 4,
      art: [["rect", 0, 0, 240, 144, "#ffffff"]],
      children: [
        {
          name: "nest",
          symbol: "group",
          keys: { 1: { x: 0 }, 2: { x: 20, y: 10, scaleX: 1.2 } },
          layerName: "Layer <1> & shapes",
        },
        { name: "photo", symbol: "pic", x: 160, y: 12 },
        { name: "caption", symbol: "caption", x: 20, y: 90 },
        { name: "invisible", symbol: "pic", show: [3, 4] },
        { name: "helper", guide: true, symbol: "pic" },
        { name: "hidden", hidden: true, symbol: "pic" },
      ],
    },
    pic: { frames: 1, w: 32, h: 32, bitmap, smoothing: false },
    group: {
      frames: 3,
      children: [
        { symbol: "mask", name: "cut", x: 10 },
        {
          symbol: "box",
          name: "gradientBox",
          mask: "cut",
          sync: "loop",
          keys: { 1: { x: 0 }, 2: { x: 2 } },
        },
      ],
    },
    mask: {
      frames: 1,
      children: [{ symbol: "windowShape", name: "cutout", x: 2 }],
    },
    windowShape: { frames: 1, art: [["rect", 0, 0, 42, 64, "#000000", 3]] },
    box: {
      frames: 1,
      w: 90,
      h: 64,
      gradient: "linear",
      fill: "#ff0000",
      endColor: "#0000ff",
      art: [["rect", 0, 0, 90, 64, "#ff0000"]],
    },
    caption: {
      frames: 1,
      canvasText: true,
      field: "output",
      font: "serif",
      size: 14,
      weight: 600,
      w: 180,
      h: 24,
      align: "center",
      ink: "#142332",
      text,
    },
  };
  const doc = {
    name: "Artwork",
    main: "package {public class Main {}}",
    actions: { 2: 'trace("ignored");' },
    scene: {
      version: 1,
      width: 240,
      height: 144,
      fps: 12,
      root: "app",
      includeHidden: false,
      symbols,
    },
  };
  const open = async () => reveal(page, page.locator("#svgExport"));
  await upload(doc);
  await page.fill("#frame", "2");
  await page.press("#frame", "Tab");
  await open();
  const file = await download("svgExport");
  assert.equal(file.suggestedFilename(), "Artwork-frame-2.svg");
  const source = await readFile(await file.path(), "utf8");
  assert(!source.includes("ignored"));
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await file.saveAs("coverage/current.svg");
    await offline.goto(pathToFileURL("coverage/current.svg").href);
    assert.equal(await offline.locator("parsererror").count(), 0);
    assert.equal(
      await offline.locator("svg").getAttribute("viewBox"),
      "0 0 240 144",
    );
    assert.equal(await offline.locator("text").textContent(), text);
    assert.equal(await offline.locator("linearGradient stop").count(), 2);
    assert.equal(await offline.locator("clipPath path").count(), 1);
    assert.equal(await offline.locator("image").count(), 1);
    assert.match(
      await offline.locator("image").getAttribute("href"),
      /^data:image\/png;base64,/,
    );
    assert.equal(await offline.locator("script,foreignObject").count(), 0);
    const layer = offline.locator('g[data-name="Layer <1> & shapes"]');
    assert.equal(
      await layer.getAttribute("transform"),
      "matrix(1.2 0 0 1 20 10)",
    );
    assert.equal(
      await layer
        .locator('g[data-name="gradientBox"]')
        .getAttribute("transform"),
      "matrix(1 0 0 1 2 0)",
    );
    assert.match(
      await layer.locator("path").getAttribute("fill"),
      /^url\(#art-/,
    );
  } finally {
    await offline.close();
  }
  const pixels = await page.evaluate(async (source) => {
    const img = new Image();
    img.src = URL.createObjectURL(
      new Blob([source], { type: "image/svg+xml" }),
    );
    await img.decode();
    URL.revokeObjectURL(img.src);
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return [20, 40, 120, 170].map((x) =>
      Array.from(ctx.getImageData(x, 24, 1, 1).data).slice(0, 3),
    );
  }, source);
  assert.deepEqual(pixels[0], [255, 255, 255]);
  assert(pixels[1][0] > 180 && pixels[1][2] < 75);
  assert.deepEqual(pixels[2], [255, 255, 255]);
  assert.deepEqual(pixels[3], [0, 255, 0]);
  await page.evaluate(() => {
    const old = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function () {
      HTMLCanvasElement.prototype.toDataURL = old;
      throw Error("Image conversion failed");
    };
  });
  await click("svgExport");
  await page
    .locator("#note")
    .filter({ hasText: "SVG export failed" })
    .waitFor();
  await click("projects");
  symbols.unavailable = {
    kind: "video",
    frames: 1,
    w: 4,
    h: 4,
    videoSource: "missing.webm",
  };
  await upload(doc);
  await open();
  await click("svgExport");
  assert.match(await page.textContent("#note"), /Missing linked video/);
  await click("projects");
  delete symbols.unavailable;

  const vector = (path, gradient, pen) => [
    "vector",
    0,
    0,
    0,
    0,
    "#333333",
    path,
    gradient,
    pen,
  ];
  const imported = {
    matrix: [0.02, 0, 0, 0.02, 20, 20],
    stops: [
      [0, "#000000"],
      [1, "#ffffff"],
    ],
    radial: true,
    focal: 0.5,
  };
  const pen = { weight: 3, cap: "round", join: "round", miter: 3, dash: [] };
  const stroke = [
    "stroke",
    0,
    0,
    [
      [0, 2],
      [8, 16],
      [20, 8],
    ],
    2,
    "#000000",
    0,
  ];
  const extra = {
    imported: {
      art: [
        vector("M0 0H30V20Z", imported),
        vector("M0 30H30V40Z", { ...imported, radial: false }),
        vector("M2 3Q7 9 15 6", null, pen),
        vector("M2 7L10 8", null, { ...pen, dash: [2, 4] }),
        ["text", 1, 22, 12, "A&B", "#000000"],
        ["ellipse", 0, 0, 14, 20, "blue"],
        ["circle", 22, 10, 7, "red"],
        [
          "paint",
          0,
          0,
          [
            [
              [1, 1],
              [4, 2],
              [8, 12],
            ],
          ],
          0,
          "green",
        ],
        stroke,
        [...stroke, "taper"],
      ],
      pattern: "dot",
      outline: 2,
    },
    curve: {
      openPath: true,
      art: [vector("M0 0Q40 60 70 70")],
      outline: 2,
      lineColor: "green",
      pattern: "dash",
      lineOpacity: 0.42,
    },
    radial: {
      gradient: "radial",
      gradientFocal: 0.4,
      gradientStops: [
        { offset: 0, color: "red", alpha: 0.5 },
        { offset: 0.5, color: "yellow" },
        { offset: 1, color: "blue" },
      ],
      fill: "#ff0000",
      art: [["circle", 8, 8, 8, "red"]],
    },
    styled: {
      gradient: "linear",
      fill: "blue",
      fillOpacity: 0.64,
      art: [["rect", 0, 0, 12, 18, "blue"]],
    },
    output: {
      field: "output",
      align: "right",
      text: "First\nSecond",
      direction: "rtl",
    },
    left: { field: "output", align: "left", text: "Left" },
    control: { button: "Start" },
    smooth: { bitmap },
    tween: {},
    tiles: {
      bitmapFill: {
        source: "pic",
        x: 0,
        y: 0,
        w: 12,
        h: 8,
        rotation: 20,
        skew: 2,
        locked: true,
      },
      art: [["ellipse", 0, 0, 24, 16, "blue"]],
    },
  };
  const children = [];
  for (const [name, def] of Object.entries(extra)) {
    symbols[name] = { frames: 1, w: 32, h: 24, ...def };
    children.push({ name: name + "Layer", symbol: name, x: 4, y: 12 });
  }
  delete symbols.left.w;
  delete symbols.left.h;
  symbols.left.fill = "#333333";
  symbols.left.radius = 1;
  symbols.output.fill = "#123456";
  symbols.importedMask = {
    frames: 1,
    art: [vector("M0 0H20V12Z"), vector("M1 2H30", null, pen)],
  };
  symbols.mask.children.push(
    { name: "extra", symbol: "importedMask" },
    { name: "blank", symbol: "windowShape", show: [2, 4] },
  );
  children.push({ name: "cut", symbol: "mask" });
  children[0].mask = "cut";
  children[0].blendMode = "multiply";
  const shape = {
    points: [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
    fill: "#27cc65",
    style: { gradient: "linear", endColor: "blue" },
  };
  children.find((c) => c.symbol === "tween").keys = {
    1: { visible: true, shape },
  };
  children[0].effect = { type: "blur", radius: 3 };
  symbols.secondTile = {
    ...symbols.tiles,
    bitmapFill: { ...symbols.tiles.bitmapFill, locked: false },
  };
  children.push({ name: "unlocked", symbol: "secondTile", start: 1 });
  symbols.app.children = children;
  await upload(doc);
  await open();
  const more = await readFile(
    await (await download("svgExport")).path(),
    "utf8",
  );
  assert.match(more, /Interactive controls are omitted/);
  assert.match(more, /Filters are omitted/);
  assert.match(more, /Blend modes are omitted/);
  assert.match(more, /Q8 16/);
  assert.match(more, /stop-opacity="0.5"/);
  assert.match(more, /opacity="0.42"/);
  assert.match(more, /opacity="0.64"/);
  assert.match(more, /gradientTransform="matrix/);
  assert.match(more, /patternTransform="matrix/);
  assert.match(more, /stroke-dasharray="2 4"/);
  assert.match(more, /stroke-dasharray="0.1 8"/);
  await click("projects");
}
