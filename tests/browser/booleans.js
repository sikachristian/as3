import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkBooleans(page, upload, click, download) {
  const rect = (w, h, fill) => ({
    kind: "rect",
    frames: 1,
    w,
    h,
    fill,
    art: [["rect", 0, 0, w, h, fill]],
  });
  const box = (x, y, w, h) => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  const red = [255, 0, 0],
    green = [0, 255, 0],
    blue = [0, 0, 255],
    white = [255, 255, 255];
  const loop = [box(0, 0, 140, 120), box(50, 40, 40, 40).reverse()];
  const shapes = {
    red: rect(140, 120, "#ff0000"),
    green: rect(90, 120, "#00ff00"),
    blue: {
      kind: "paint",
      frames: 1,
      traced: true,
      w: 140,
      h: 120,
      fill: "#0000ff",
      lineColor: "#ff00ff",
      outline: 4,
      polygons: loop.map((a) => a.map(([x, y]) => [x / 140, y / 120])),
      art: [["paint", 0, 0, loop, 0, "#0000ff"]],
    },
  };
  const layer = (name, x, y = 20, extra = {}) => ({
    name,
    symbol: name,
    x,
    y,
    ...extra,
  });
  const children = [
    layer("red", 20),
    layer("green", 160),
    layer("blue", 210, 20, { scaleX: -1 }),
  ];
  const project = (children, defs = shapes) => ({
    name: "Boolean artwork",
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    scene: {
      version: 1,
      width: 320,
      height: 200,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          children,
          art: [["rect", 0, 0, 320, 200, "#ffffff"]],
        },
        ...defs,
      },
    },
  });
  const head = (name) =>
    page.locator(".layerHead").getByText(name, { exact: true });
  const layerMenu = async (op, ...names) => {
    await head(names[0]).click();
    for (const n of names.slice(1))
      await head(n).click({ modifiers: ["Meta"] });
    await head(names[0]).click({ button: "right" });
    await page
      .locator("#layerMenu")
      .getByRole("button", { name: op, exact: true })
      .click();
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const inspect = async (n) =>
    await (
      await reveal(
        page,
        page.locator("#properties").getByText(n, { exact: true }),
      )
    ).click();
  const read = async () => {
    const s = (await save()).scene.symbols;
    return s.app.children.map((p) => ({ p, d: s[p.symbol] }));
  };
  const pixel = async (x, y) =>
    page
      .locator("#art canvas")
      .last()
      .evaluate(
        (canvas, [x, y]) =>
          Array.from(
            canvas
              .getContext("2d")
              .getImageData(
                (x * canvas.width) / 320,
                (y * canvas.height) / 200,
                1,
                1,
              ).data,
          ).slice(0, 3),
        [x, y],
      );
  const error = async (re) => assert.match(await page.textContent("#note"), re);
  await upload(project(children));
  await layerMenu("Union", "red");
  await error(/at least two/);
  await layerMenu("Union", "green", "red", "blue");
  const combined = await read();
  assert.equal(combined.length, 1);
  assert.equal(combined[0].p.name, "blue");
  assert.equal(combined[0].p.scaleX, undefined);
  assert.equal(combined[0].d.combined.length, 3);
  assert.deepEqual(await pixel(40, 70), red);
  assert.deepEqual(await pixel(140, 70), red);
  assert.deepEqual(await pixel(190, 70), blue);
  assert.deepEqual(await pixel(230, 70), green);
  await inspect("Edit outline");
  const vertex = page.getByLabel("Path point 1", { exact: true });
  const b = await vertex.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 15, b.y + 15, { steps: 3 });
  await page.mouse.up();
  assert.notDeepEqual((await read())[0].d.polygons, combined[0].d.polygons);
  const tint = async (name, value) =>
    page.getByLabel(name, { exact: true }).evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("change"));
    }, value);
  await tint("Contour fill", "#ffcc00");
  assert.equal((await read())[0].d.combined[0].fill, "#ffcc00");
  await inspect("Finish outline");
  await tint("Fill", "#abcdef");
  assert.ok((await read())[0].d.combined.every((f) => f.fill === "#abcdef"));
  for (let i = 0; i < 4; i++) await click("undo");
  assert.deepEqual((await save()).scene.symbols.app.children, children);
  await click("redo");
  assert.equal((await read()).length, 1);
  await click("undo");
  await layerMenu("Intersect", "red", "blue");
  const hit = (await read()).find(({ p }) => p.name === "blue");
  assert.deepEqual(hit.d.combined[0], {
    fill: "#0000ff",
    stroke: 4,
    ink: "#ff00ff",
    count: 1,
  });
  assert.deepEqual(await pixel(100, 70), blue);
  assert.deepEqual(await pixel(140, 70), white);
  assert.deepEqual(await pixel(70, 70), [255, 0, 255]);
  await click("undo");
  await layerMenu("Crop", "red", "blue", "green");
  assert.deepEqual(
    (await read()).map(({ p }) => p.name),
    ["red", "green"],
  );
  assert.deepEqual(await pixel(40, 70), white);
  assert.deepEqual(await pixel(110, 70), red);
  assert.deepEqual(await pixel(140, 70), white);
  assert.deepEqual(await pixel(190, 70), green);
  await click("undo");
  const cell = (name) => page.getByTitle(name + " · 1", { exact: true });
  await cell("red").click();
  await cell("blue").click({ modifiers: ["Shift"] });
  const stage = await page.locator("#surface").boundingBox();
  await page.mouse.click(
    stage.x + (100 * stage.width) / 320,
    stage.y + (70 * stage.height) / 200,
    { button: "right" },
  );
  await page
    .locator("#stageMenu")
    .getByRole("button", { name: "Punch", exact: true })
    .click();
  assert.deepEqual(
    (await read()).map(({ p }) => p.name),
    ["red", "green"],
  );
  assert.deepEqual(await pixel(40, 70), red);
  assert.deepEqual(await pixel(140, 70), red);
  assert.deepEqual(await pixel(190, 70), white);
  assert.deepEqual(await pixel(230, 70), green);
  const punched = await save();
  await click("projects");
  await upload(punched);
  assert.deepEqual(await pixel(140, 70), red);
  await layerMenu("Union", "red", "green");
  assert.equal((await read()).length, 1);
  await click("projects");
  const vector = (path) => ({
    ...rect(120, 120, "#ff0000"),
    kind: "path",
    art: [["vector", 0, 0, 120, 120, "#ff0000", path]],
  });
  const star = (n, step) =>
    vector(
      "M" +
        Array.from({ length: n }, (_, i) => {
          const angle = (2 * Math.PI * i * step) / n;
          return [60 + 56 * Math.cos(angle), 60 + 56 * Math.sin(angle)];
        }).join("L") +
        "Z",
    );
  const defs = {
    red: shapes.red,
    cutter: vector("M0 0L80 0L80 50L0 50L0 0Z"),
    touch: rect(30, 30, "#ff0000"),
    gap: rect(0.000003, 30, "#ff0000"),
    excess: star(3001, 1),
    dense: star(211, 105),
    open: vector("M0 0L80 0"),
    far: rect(20, 20, "#00ff00"),
    rounded: { ...rect(80, 70, "#00ff00"), radius: 8 },
    circle: {
      ...rect(60, 60, "#0000ff"),
      kind: "ellipse",
      art: [["ellipse", 0, 0, 60, 60, "#0000ff"]],
    },
    locked: rect(20, 20, "#000000"),
  };
  const edgeCases = project(
    [
      layer("red", 20, 20, { folder: "a" }),
      layer("cutter", 50, 55, { rotation: 24, pivotX: 40, pivotY: 25 }),
      layer("open", 200),
      layer("touch", 160, 140),
      layer("gap", 400),
      layer("excess", 500),
      layer("dense", 640),
      layer("far", 260),
      layer("rounded", 180, 60),
      layer("circle", 210, 90),
      layer("locked", 270, 90, { locked: true }),
    ],
    defs,
  );
  edgeCases.scene.symbols.app.layerFolders = [
    { name: "Artwork", id: "a", at: 0 },
  ];
  await upload(edgeCases);
  await head("rounded").click();
  const radius = await reveal(page, page.getByLabel("Corner radius", { exact: true }));
  await radius.fill("12");
  await radius.press("Tab");
  await click("undo");
  await layerMenu("Union", "red", "excess");
  await error(/3,000 edges/);
  await layerMenu("Union", "red", "dense");
  await error(/crossings/);
  await layerMenu("Union", "red", "gap");
  await error(/too close/);
  await layerMenu("Union", "red", "touch");
  assert.equal(
    (await read()).find(({ p }) => p.name === "touch").d.polygons.length,
    2,
  );
  await click("undo");
  await layerMenu("Intersect", "red", "far");
  await error(/No filled area/);
  await layerMenu("Union", "red", "locked");
  await error(/unlocked/);
  await layerMenu("Union", "red", "open");
  await error(/Close the vector/);
  await layerMenu("Intersect", "rounded", "circle");
  assert.deepEqual(await pixel(230, 110), blue);
  await click("undo");
  await layerMenu("Punch", "red", "cutter");
  const perforated = (await read())[0];
  assert.equal(perforated.d.polygons.length, 2);
  assert.deepEqual(await pixel(90, 80), white);
  await head("red").click();
  await inspect("Edit outline");
  const picker = await reveal(
    page,
    page.getByLabel("Trace contour", { exact: true }),
  );
  await picker.selectOption("1");
  assert.equal(await page.locator("#pathHandles circle").count(), 4);
  await click("projects");
}
