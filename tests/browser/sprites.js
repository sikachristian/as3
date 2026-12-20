import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import { crc32 } from "node:zlib";
import assert from "node:assert/strict";

export async function checkSprites(page, upload, click, download) {
  // Seven frames leave one empty cell in a two-column sheet.
  const labels = { start: 1, middle: 4, end: 7 };
  const keys = Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [
      i + 1,
      {
        x: 5 + 8 * i,
        y: 4 + 2 * i,
        alpha: i === 3 ? 0.5 : 1,
        visible: i !== 5,
        scaleX: 2,
      },
    ]),
  );
  const scene = {
    version: 1,
    width: 80,
    height: 40,
    fps: 25,
    root: "app",
    symbols: {
      app: {
        frames: 7,
        labels,
        art: [["rect", 0, 0, 80, 40, "#0000ff"]],
        children: [
          { name: "stamp", symbol: "tile", pivotX: 3, keys },
          { name: "action", symbol: "button", x: 66, y: 28 },
        ],
      },
      tile: { frames: 1, w: 6, h: 4, art: [["rect", 0, 0, 6, 4, "#ff0000"]] },
      button: {
        frames: 4,
        stateButton: true,
        w: 6,
        h: 4,
        children: [{ name: "face", symbol: "tile" }],
      },
    },
  };
  const doc = {
    name: "Sprite registration",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  await upload(doc);
  async function extract(archive) {
    const bytes = await readFile(await archive.path());
    const files = {};
    let offset = 0;
    while (bytes.readUInt32LE(offset) === 0x04034b50) {
      const size = bytes.readUInt32LE(offset + 18),
        start = offset + 30 + bytes.readUInt16LE(offset + 26);
      const entry = bytes.toString("utf8", offset + 30, start);
      const file = bytes.subarray(start, start + size);
      assert.equal(crc32(file), bytes.readUInt32LE(offset + 14));
      files[entry] = file;
      offset = start + size;
    }
    return files;
  }
  const files = await extract(await download("sheet"));
  const metadata = JSON.parse(files["sheet.json"]);
  assert.deepEqual(metadata, {
    width: 160,
    height: 160,
    fps: 25,
    labels,
    frames: Array.from({ length: 7 }, (_, i) => ({
      file: "frames/000" + (i + 1) + ".png",
      x: (i % 2) * 80,
      y: Math.floor(i / 2) * 40,
      w: 80,
      h: 40,
      time: i / 25,
    })),
  });
  delete files["sheet.json"];
  const images = Object.fromEntries(
    Object.entries(files).map(([name, b]) => [name, b.toString("base64")]),
  );
  await page.evaluate(
    async ({ images, metadata }) => {
      const decode = async (name) =>
        createImageBitmap(
          new Blob([
            Uint8Array.from(atob(images[name]), (c) => c.charCodeAt(0)),
          ]),
        );
      const sheet = await decode("sheet.png");
      if (sheet.width !== metadata.width || sheet.height !== metadata.height)
        throw Error("Atlas dimensions");
      const ctx = new OffscreenCanvas(80, 40).getContext("2d", {
        willReadFrequently: true,
      });
      for (const [i, { file, x, y, w, h }] of metadata.frames.entries()) {
        const frame = await decode(file);
        if (frame.width !== w || frame.height !== h)
          throw Error("Tile dimensions");
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(sheet, x, y, w, h, 0, 0, w, h);
        const tile = ctx.getImageData(0, 0, w, h).data;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(frame, 0, 0);
        const source = ctx.getImageData(0, 0, w, h).data;
        frame.close();
        if (tile.some((v, n) => source[n] !== v))
          throw Error("Sheet differs from " + file);
        for (let row = 0; row < h; row++)
          for (let col = 0; col < w; col++) {
            const dx = col - (2 + 8 * i),
              dy = row - (4 + 2 * i);
            const face = col >= 66 && col < 72 && row >= 28 && row < 32;
            const stamp = i !== 5 && dx >= 0 && dx < 12 && dy >= 0 && dy < 4;
            const alpha = face ? 255 : stamp ? (i === 3 ? 128 : 255) : 0;
            const at = 4 * (row * w + col);
            if (
              tile[at] !== (alpha ? 255 : 0) ||
              tile[at + 1] ||
              tile[at + 2] ||
              tile[at + 3] !== alpha
            )
              throw Error(
                "Unexpected registration or RGBA in " +
                  file +
                  " at " +
                  col +
                  "," +
                  row +
                  " = " +
                  tile.slice(at, at + 4),
              );
          }
      }
      ctx.clearRect(0, 0, 80, 40);
      ctx.drawImage(sheet, 80, 120, 80, 40, 0, 0, 80, 40);
      if (ctx.getImageData(0, 0, 80, 40).data.some(Boolean))
        throw Error("Padding cell is occupied");
      sheet.close();
    },
    { images, metadata },
  );
  const configure = async () => {
    const options = await reveal(page, page.locator("#atlas"));
    await options.click();
  };
  const packed = async () => {
    const out = await extract(await download("atlasExport"));
    const metadata = JSON.parse(out["sheet.json"]);
    delete out["sheet.json"];
    const images = Object.fromEntries(
      Object.entries(out).map(([name, b]) => [name, b.toString("base64")]),
    );
    await page.evaluate(
      async ({ metadata, images }) => {
        const decode = async (name) =>
          createImageBitmap(
            new Blob([
              Uint8Array.from(atob(images[name]), (c) => c.charCodeAt(0)),
            ]),
          );
        const sheet = await decode("sheet.png");
        const { extrude, border, padding } = metadata.settings;
        const ctx = new OffscreenCanvas(sheet.width, sheet.height).getContext(
          "2d",
          { willReadFrequently: true },
        );
        ctx.drawImage(sheet, 0, 0);
        const pixel = (x, y) => ctx.getImageData(x, y, 1, 1).data.join(",");
        for (const [i, f] of metadata.frames.entries()) {
          const { x, y, w, h, offsetX, offsetY, sourceW, sourceH } = f;
          if (
            Math.min(x, y, sheet.width - x - w, sheet.height - y - h) <
            border + extrude
          )
            throw Error("Border padding");
          for (const g of metadata.frames.slice(0, i)) {
            if (metadata.settings.stack && g.x === x && g.y === y) continue;
            if (
              Math.max(x - g.x - g.w, g.x - x - w, y - g.y - g.h, g.y - y - h) <
              2 * extrude + padding
            )
              throw Error("Sprite overlap");
          }
          for (let a = -extrude; a < w + extrude; a++)
            for (let b = -extrude; b < h + extrude; b++) {
              if (a >= 0 && a < w && b >= 0 && b < h) continue;
              if (
                pixel(x + a, y + b) !==
                pixel(
                  x + Math.min(w - 1, Math.max(a, 0)),
                  y + Math.min(h - 1, Math.max(b, 0)),
                )
              )
                throw Error("Extrusion mismatch");
            }
          const source = await decode(f.file);
          if (source.width !== sourceW || source.height !== sourceH)
            throw Error("Source metadata");
          const canvas = new OffscreenCanvas(sourceW, sourceH).getContext("2d");
          canvas.drawImage(sheet, x, y, w, h, offsetX, offsetY, w, h);
          const restored = canvas.getImageData(0, 0, sourceW, sourceH).data;
          canvas.clearRect(0, 0, sourceW, sourceH);
          canvas.drawImage(source, 0, 0);
          const expected = canvas.getImageData(0, 0, sourceW, sourceH).data;
          if (restored.some((v, n) => v !== expected[n]))
            throw Error("Failed to rebuild " + f.file);
          source.close();
        }
        sheet.close();
      },
      { metadata, images },
    );
    return metadata;
  };
  await configure();
  await page.selectOption("#atlasPacking", "maxrects");
  await page.fill("#atlasBorder", "3");
  await page.fill("#atlasExtrude", "2");
  const trimmed = await packed();
  assert.deepEqual(
    trimmed.frames.map((f) => [f.offsetX, f.offsetY]),
    [
      [2, 4],
      [10, 6],
      [18, 8],
      [26, 10],
      [34, 12],
      [66, 28],
      [50, 16],
    ],
  );
  await configure();
  await page.selectOption("#atlasPacking", "basic");
  await page.uncheck("#atlasTrim");
  await page.uncheck("#atlasStack");
  await page.fill("#atlasExtrude", "0");
  const plain = await packed();
  assert.ok(plain.frames.every((f) => f.w === 80 && f.h === 40));
  await click("projects");
  scene.symbols.app.children.pop();
  keys[7] = keys[1];
  await upload(doc);
  await configure();
  await page.check("#atlasTrim");
  await page.check("#atlasStack");
  const stacked = await packed();
  assert.equal(stacked.frames[0].x, stacked.frames[6].x);
  assert.equal(stacked.frames[0].y, stacked.frames[6].y);
  assert.equal(stacked.frames[5].w, 1);
  await click("projects");
  // Exercise resampling as well as the untrimmed bounds of a full-size sprite.
  // The outermost semitransparent pixels must survive both steps.
  scene.symbols.app.frames = 1;
  scene.symbols.app.labels = {};
  scene.symbols.app.children = [
    { name: "full", symbol: "tile", scaleX: 14, scaleY: 10, alpha: 0.5 },
  ];
  await upload(doc);
  await configure();
  await page.check("#atlasTrim");
  const scale = await page.evaluateHandle(() => {
    const descriptor = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    return descriptor;
  });
  try {
    const full = await packed();
    const { offsetX, offsetY, w, h } = full.frames[0];
    assert.deepEqual([offsetX, offsetY, w, h], [0, 0, 80, 40]);
  } finally {
    await page.evaluate((descriptor) => {
      if (descriptor) Object.defineProperty(window, "devicePixelRatio", descriptor);
      else delete window.devicePixelRatio;
    }, scale);
    await scale.dispose();
  }
  await click("projects");
  // Force adjacent narrow and wide placements with common edges and
  // differently sized gaps so MaxRects must subdivide existing regions.
  scene.width = 120;
  scene.height = 64;
  const shapes = [
    [14, 2],
    [5, 6],
    [4, 5],
    [8, 2],
    [6, 11],
    [8, 7],
  ];
  scene.symbols.app.frames = shapes.length;
  scene.symbols.app.labels = {};
  scene.symbols.app.children = [
    {
      name: "shape",
      symbol: "tile",
      keys: Object.fromEntries(
        shapes.map(([scaleX, scaleY], i) => [
          i + 1,
          { x: 2, y: 3, visible: true, scaleX, scaleY },
        ]),
      ),
    },
  ];
  await upload(doc);
  await configure();
  await page.selectOption("#atlasPacking", "maxrects");
  const varied = await packed();
  assert.deepEqual(
    varied.frames.map((f) => [f.w, f.h]),
    shapes.map(([w, h]) => [6 * w, 4 * h]),
  );
  await click("projects");
  scene.width = 2;
  scene.height = 8192;
  scene.symbols.app.frames = 30;
  await upload(doc);
  await configure();
  await page.uncheck("#atlasTrim");
  await page.uncheck("#atlasStack");
  await page.selectOption("#atlasPacking", "basic");
  await page.fill("#atlasPadding", "128");
  await page.fill("#atlasExtrude", "16");
  await click("atlasExport");
  await page.getByText(/Reduce padding or stage size/).waitFor();
  await click("projects");
}
