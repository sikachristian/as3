import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkPaintTools(page, upload, click, download) {
  await checkPaintPathEdits(page);
  await checkSharedPaths(page);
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
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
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
  const { symbols } = project.scene;
  const add = (id, x, y, d) => {
    if (d) symbols[id] = { frames: 1, ...d };
    symbols.app.children.push({ symbol: id, name: d ? id : id + "Copy", x, y });
  };
  const rect = {
    kind: "rect",
    w: 64,
    h: 64,
    fill: "#ff0000",
    art: [["rect", 0, 0, 64, 64, "#ff0000"]],
  };
  add("source", 16, 16, { ...rect, outline: 6, lineColor: "#0000ff" });
  add("target", 104, 16, {
    ...rect,
    fill: "#00ff00",
    art: [["rect", 0, 0, 64, 64, "#00ff00"]],
  });
  add("target", 192, 16);
  add("road", 300, 16, {
    kind: "line",
    w: 1,
    h: 72,
    stroke: 4,
    fill: "#ff0000",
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
          [0, 72],
        ],
        4,
        "#ff0000",
      ],
    ],
  });
  const bitmap = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const g = c.getContext("2d");
    g.fillStyle = "#00ff00";
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#0000ff";
    g.fillRect(0, 0, 8, 16);
    return c.toDataURL().split(",")[1];
  });
  symbols.tile = { kind: "bitmap", frames: 1, w: 16, h: 16, bitmap };
  add("pattern", 16, 116, {
    ...rect,
    bitmapFill: {
      source: "tile",
      w: 16,
      h: 16,
      rotation: 0,
      skew: 0,
      x: 0,
      y: 0,
      locked: false,
    },
  });
  add("shade", 116, 116, { ...rect, gradient: "linear", endColor: "#0000ff" });
  add("fallback", 308, 116, { ...rect, gradient: "linear", outline: 6 });
  add("flat", 346, 116, rect);
  symbols.app.children.at(-1).scaleX = 0;
  add("locked", 344, 16, rect);
  symbols.app.children.at(-1).locked = true;
  const tap = async (x, y) => {
    await go(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  const tool = async (id) => page.click('[data-tool="' + id + '"]');
  const key = async (k) => {
    await tool("select");
    await page.keyboard.press(k);
  };
  const def = async (name) => {
    const {
      scene: { symbols },
    } = await save();
    return symbols[symbols.app.children.find((p) => p.name === name).symbol];
  };
  const red = [255, 0, 0],
    blue = [0, 0, 255],
    green = [0, 255, 0],
    white = [255, 255, 255];
  await upload(project);
  await tool("select");
  await page.keyboard.press("Control+k");
  assert.equal(await page.locator('[data-tool="bucket"].active').count(), 0);
  await tap(330,132);
  await key("i");
  await tap(308, 132);
  assert.equal(await page.locator("#paint").inputValue(), "#000000");
  await tool("eyedropper");
  await tap(330, 132);
  assert.equal(
    await page.getByLabel("Bucket end color", { exact: true }).inputValue(),
    "#ffffff",
  );
  await key("i");
  await tap(16, 48);
  assert.equal(await page.locator('[data-tool="inkBottle"].active').count(), 1);
  await tap(136, 48);
  assert.deepEqual(
    await sample([
      [104, 48],
      [120, 48],
      [192, 48],
    ]),
    [blue, green, green],
  );
  assert.equal((await def("target")).outline, 6);
  await click("undo");
  assert.equal((await def("target")).outline, undefined);
  await click("redo");
  await key("s");
  await set("Ink Bottle color", "#00ff00");
  await set("Ink Bottle width", 8);
  await pick("Ink Bottle style", "dash");
  await tap(300, 20);
  const line = await def("road");
  assert.equal(line.stroke, 8);
  assert.equal(line.pattern, "dash");
  assert.equal(line.fill, "#00ff00");
  await tool("eyedropper");
  await tap(300, 20);
  await tap(214, 42);
  const outlined = await def("targetCopy");
  assert.equal(outlined.outline, 8);
  assert.equal(outlined.pattern, "dash");
  await tool("eyedropper");
  await tap(48, 48);
  assert.equal(await page.locator('[data-tool="bucket"].active').count(), 1);
  await tap(136, 48);
  assert.deepEqual(
    await sample([
      [104, 48],
      [136, 48],
    ]),
    [blue, red],
  );
  await tool("eyedropper");
  await tap(128, 128);
  await tap(136, 48);
  const applied = await def("target");
  assert.equal(applied.gradient, "linear");
  assert.deepEqual(applied.gradientAxis, [
    [12, 132],
    [76, 132],
  ]);
  assert.deepEqual(
    ...(await sample([
      [132, 48],
      [132, 128],
    ])),
  );
  await tool("select");
  await tap(136, 48);
  await set("Angle", 45);
  const [a, b] = (await def("target")).gradientAxis;
  assert.equal((a[0] + b[0]) / 2, 44);
  assert.equal((a[1] + b[1]) / 2, 132);
  assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 64) < 0.001);
  assert.ok(Math.abs((b[0] - a[0]) - (b[1] - a[1])) < 0.001);
  await pick("Paint style", "");
  await tool("bucket");
  await pick("Lock sampled fill", "off");
  await tap(214, 42);
  assert.equal((await def("targetCopy")).gradientAxis, undefined);
  await pick("Lock sampled fill", "on");
  await set("Bucket angle", 90);
  await set("Bucket end color", "#ff00ff");
  await tap(214, 42);
  assert.equal((await def("targetCopy")).angle, 90);
  await pick("Bucket style", "radial");
  await tap(214, 42);
  assert.equal((await def("targetCopy")).gradient, "radial");
  await tool("eyedropper");
  await tap(32, 130);
  await tap(136, 48);
  assert.deepEqual(
    await sample([
      [116, 48],
      [124, 48],
    ]),
    [blue, green],
  );
  await tool("eyedropper");
  await tap(136, 48);
  await tap(214, 42);
  assert.equal((await def("targetCopy")).bitmapFill.locked, true);
  await upload(await save());
  assert.deepEqual(
    await sample([
      [116, 48],
      [124, 48],
    ]),
    [blue, green],
  );
  await key("k");
  await tap(220, 260);
  assert.match(await page.locator("#note").textContent(), /editable fill/);
  for (const [i, gap] of [1, 3, 6, 12].entries()) {
    const points = [
      [0, 0],
      [60, 0],
      [60, 60],
      [0, 60],
      [0, gap],
    ];
    const shape = "M" + points.join("L");
    const anchors = points.map((at) => ({
      at,
      left: at,
      right: at,
      smooth: false,
    }));
    add("gap" + i, 16 + i * 90, 220, {
      kind: "path",
      w: 60,
      h: 60,
      fill: "#000000",
      openPath: true,
      outline: 2,
      anchors,
      penClosed: false,
      art: [["vector", 0, 0, 60, 60, "#000000", shape]],
    });
  }
  const pts = [
    [0, 0],
    [72, 0],
    [72, 64],
    [0, 64],
    [0, 0],
  ];
  add("pencil", 214, 116, {
    kind: "pencil",
    pencilMode: "ink",
    w: 72,
    h: 64,
    stroke: 4,
    fill: "#000000",
    points: pts.map(([x, y]) => [x / 72, y / 64]),
    art: [["stroke", 0, 0, pts, 4, "#000000", 0, null, null, null, true]],
  });
  await upload(project);
  await key("k");
  await set("Bucket color", "#0000ff");
  await tap(230, 144);
  assert.deepEqual(
    await sample([
      [240, 144],
      [214, 144],
    ]),
    [blue, [0, 0, 0]],
  );
  for (const [i, gap] of ["0", "2", "4", "8"].entries()) {
    await pick("Gap size", gap);
    await tap(42 + i * 90, 244);
    assert.match(await page.locator("#note").textContent(), /Opening exceeds/);
    if (i > 0) await tap(42 + (i - 1) * 90, 244);
  }
  await upload(await save());
  assert.deepEqual(
    await sample([
      [42, 244],
      [132, 244],
      [222, 244],
      [312, 244],
    ]),
    [blue, blue, blue, white],
  );
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}

// Edits can keep the same nested arrays. Compare every redraw with a freshly
// constructed path, including a second polygon added and removed in place.
async function checkPaintPathEdits(page) {
  const results = await page.evaluate(async () => {
    const { draw, paintPath } = await import("/player.js");
    const context = () =>
      new OffscreenCanvas(40, 40).getContext("2d", {
        willReadFrequently: true,
      });
    const actual = context(),
      reference = context();
    const polys = [
      [
        [2, 2],
        [18, 2],
        [18, 18],
        [2, 18],
      ],
    ];
    const op = ["paint", 0, 0, polys, 0, "#1e73ab"];
    const matches = [];
    function compare() {
      actual.reset();
      reference.reset();
      draw(actual, op);
      reference.fillStyle = op[5];
      reference.fill(paintPath(polys));
      const expected = reference.getImageData(0, 0, 40, 40).data;
      matches.push(
        actual
          .getImageData(0, 0, 40, 40)
          .data.every((value, i) => value === expected[i]),
      );
    }
    compare();
    paintPath(polys).rect(20, 20, 10, 10);
    compare();
    polys[0][1][0] = 32;
    compare();
    polys[0][2][1] = 30;
    compare();
    polys[0].pop();
    compare();
    polys.push([
      [2, 22],
      [8, 22],
      [8, 32],
    ]);
    compare();
    polys.pop();
    compare();
    return matches;
  });
  assert.deepEqual(results, Array(7).fill(true));
}

// Compare instanced geometry against the public immediate-mode renderer.
// A shared definition can be edited in place between redraws.
async function checkSharedPaths(page) {
  const matches = await page.evaluate(async () => {
    const { createPlayer, draw } = await import("/player.js");
    const dot = ["circle", 6, 6, 4, "#f49142"];
    const box = ["rect", 12, 3, 10, 8, "#d73d77", 2];
    const points = [
      [2, 14],
      [20, 14],
      [8, 25],
    ];
    const art = [dot, box, ["paint", 0, 0, [points], 0, "#36a792"]];
    const children = [0, 32].map((x, i) => ({
      name: "copy" + i,
      symbol: "badge",
      x,
    }));
    const scene = {
      version: 1,
      width: 64,
      height: 32,
      fps: 24,
      root: "app",
      symbols: { app: { frames: 1, children }, badge: { frames: 1, art } },
    };
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const canvas = container.querySelector("canvas");
      const expected = document.createElement("canvas");
      expected.width = canvas.width;
      expected.height = canvas.height;
      const ctx = expected.getContext("2d");
      function compare() {
        ctx.reset();
        ctx.scale(devicePixelRatio, devicePixelRatio);
        for (const { x } of children) {
          ctx.save();
          ctx.translate(x, 0);
          for (const op of art) draw(ctx, op);
          ctx.restore();
        }
        return canvas.toDataURL() === expected.toDataURL();
      }
      const before = compare();
      dot[3] = 2;
      box[6] = 0;
      points[2][0] = 17;
      player.redraw();
      const checks = [before, compare()];
      box[6] = [1, 2, 3, 4];
      player.redraw();
      checks.push(compare());
      box[6][0] = 4;
      dot[1] = 7;
      dot[4] = "#ffaa00";
      player.redraw();
      checks.push(compare());
      box[6] = 3;
      box[4] = 10;
      player.redraw();
      checks.push(compare());
      player.redraw();
      checks.push(compare());
      return checks;
    } finally {
      player.destroy();
    }
  });
  assert.deepEqual(matches, Array(6).fill(true));

  // The editor owns a deep copy for the life of each preview. Redrawing
  // that copy should not walk the brush vertices again.
  const reads = await page.evaluate(async () => {
    const { createPlayer } = await import("/player.js");
    let count = 0;
    const point = [1, 1];
    Object.defineProperty(point, "0", { get() { count++; return 1; } });
    const art = [["paint", 0, 0, [[point, [8, 1], [1, 8]]], 0, "#ff0000"]];
    const scene = {
      version: 1, width: 16, height: 16, fps: 24, root: "app",
      symbols: { app: { frames: 1, art } },
    };
    const player = await createPlayer({
      container: document.createElement("div"), staticArtwork: true,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const before = count;
      player.redraw();
      player.resize();
      return [before, count];
    } finally {
      player.destroy();
    }
  });
  assert.ok(reads[0] > 0);
  assert.equal(reads[1], reads[0]);
}
