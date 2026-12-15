import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkDrawingMore(page, upload, click, download) {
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
  const draw = async (name, x, y, u, v) => {
    await page.click('[data-tool="' + name + '"]');
    await page.locator("#paint").evaluate((el) => (el.value = "#ff0000"));
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    await page.mouse.up();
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
  const white = [255, 255, 255],
    red = [255, 0, 0],
    black = [0, 0, 0];
  const defs = ({ scene }) =>
    scene.symbols.app.children.map((p) => scene.symbols[p.symbol]);
  await draw("rect", 16, 16, 144, 112);
  await set("Corner radius", 32);
  await action("Unlock corners");
  await set("Top right", -32);
  await set("Bottom left", 0);
  await set("Bottom right", 16);
  await set("Outline", 2);
  const corners = [
    [29, 29],
    [131, 29],
    [20, 108],
    [141, 109],
  ];
  assert.deepEqual(await sample(corners), [red, white, red, white]);
  await action("Lock corners");
  assert.deepEqual(await sample(corners), [red, red, white, white]);
  await click("undo");
  await draw("ellipse", 192, 16, 352, 112);
  await set("Start angle", 0);
  await set("Inner radius %", 50);
  const ring = [
    [272, 64],
    [328, 64],
    [272, 28],
    [272, 100],
  ];
  assert.deepEqual(await sample(ring), [white, red, red, red]);
  await set("End angle", 180);
  await action("Open path");
  await set("Outline", 4);
  assert.deepEqual(
    await sample([
      [272, 111],
      [272, 88],
      [272, 100],
      [272, 16],
    ]),
    [black, black, white, white],
  );
  await page.keyboard.down("Alt");
  await page.keyboard.down("Shift");
  await draw("ellipse", 200, 208, 240, 232);
  await page.keyboard.up("Shift");
  await page.keyboard.up("Alt");
  const retained = await save();
  assert.deepEqual(defs(retained)[2].oval, { start: 0, end: 180, inner: 50 });
  assert.deepEqual([defs(retained)[2].w, defs(retained)[2].h], [80, 80]);
  assert.equal(defs(retained)[2].openPath, true);
  assert.deepEqual(
    [
      retained.scene.symbols.app.children[2].x,
      retained.scene.symbols.app.children[2].y,
    ],
    [160, 168],
  );
  await action("Close path");
  await set("Inner radius %", 0);
  assert.deepEqual(
    await sample([
      [200, 220],
      [200, 190],
    ]),
    [red, white],
  );
  await set("Width", 124);
  await set("Height", 104);
  await action("Reset primitive");
  const reset = defs(await save())[2];
  assert.deepEqual([reset.w, reset.h], [80, 80]);
  await action("Convert to path");
  assert.equal(defs(await save())[2].kind, "path");
  await set("Fill", "#00ff00");
  assert.deepEqual(await sample([[200, 190]]), [[0, 255, 0]]);
  await upload(retained);
  const select = async (x, y) => {
    await go(x, y);
    await page.mouse.down();
    await page.mouse.up();
  };
  await select(272, 100);
  assert.equal(await page.getByLabel("Instance", { exact: true }).count(), 0);
  await select(272, 112);
  await action("Close path");
  assert.deepEqual(
    await sample([
      [272, 100],
      [272, 28],
    ]),
    [red, white],
  );
  await action("Convert to path");
  await select(64, 64);
  await action("Reset primitive");
  await action("Convert to path");
  assert.deepEqual(await sample(corners), [red, red, red, red]);
  assert.deepEqual(
    defs(await save())
      .slice(0, 2)
      .map((d) => d.kind),
    ["path", "path"],
  );
  await page.keyboard.down("Shift");
  await draw("line", 8, 280, 240, 288);
  await page.keyboard.up("Shift");
  const line = defs(await save()).at(-1);
  assert.equal(line.art[0][3][1][1], 0);
  await set("Width", 220);
  await select(160, 300);
  await draw("line", 24, 256, 16, 272);
  await draw("pencil", 296, 304, 360, 304);
  await click("mergeDrawing");
  await draw("circle", 264, 200, 336, 272);
  await click("mergeDrawing");
  await action("Reset primitive");
  // Compound paths can be used as masks. An open arc has no fill and
  // must not reveal any of its target, even in the interior of the arc.
  const { symbols } = retained.scene;
  const [rect, oval] = symbols.app.children;
  symbols.panel = {
    frames: 1,
    w: 400,
    h: 320,
    art: [["rect", 0, 0, 400, 320, "#00ff00"]],
  };
  symbols.app.children.push(
    { name: "boxMask", symbol: "panel", mask: rect.name, x: 0, y: 0 },
    { name: "arcMask", symbol: "panel", mask: oval.name, x: 0, y: 0 },
  );
  await upload(retained);
  assert.deepEqual(
    await sample([
      [64, 64],
      [272, 100],
    ]),
    [[0, 255, 0], white],
  );
  const unsupported = await page.evaluate(async (data) => {
    const { writeXfl } = await import("/xfl.js");
    data.scene.symbols.app.labels = {};
    try {
      writeXfl(data, null, null, [{ start: 1 }]);
    } catch (e) {
      return e.message;
    }
  }, retained);
  assert.match(unsupported, /Unsupported XFL/);

  // A polygon and a star share a single radial drag tool. Verify the
  // preview against the saved path after restoring its local translation.
  await upload(project);
  const poly = () => page.click('[data-tool="polystar"]');
  const style = async (choice) =>
    (
      await reveal(page, page.getByLabel("PolyStar style", { exact: true }))
    ).selectOption(choice);
  const preview = async (x, y, u, v) => {
    await go(x, y);
    await page.mouse.down();
    await go(u, v);
    const points = await page
      .locator("#polyPreview")
      .evaluate((el) => Array.from(el.points, (p) => [p.x, p.y]));
    await page.mouse.up();
    assert.equal(await page.locator("#sketch").isHidden(), true);
    return points;
  };
  await poly();
  await set("Number of sides", 4);
  await set("Fill", "#ff0000");
  await set("Outline", 4);
  await set("Outline color", "#0000ff");
  const diamond = await preview(96, 128, 160, 128);
  assert.deepEqual(diamond, [
    [160, 128],
    [96, 192],
    [32, 128],
    [96, 64],
  ]);
  assert.deepEqual(
    await sample([
      [96, 128],
      [128, 96],
      [48, 80],
    ]),
    [red, [0, 0, 255], white],
  );
  await poly();
  await style("star");
  await set("Number of sides", 5);
  await set("Star point size", 0.4);
  const star = await preview(272, 128, 272, 48);
  assert.equal(star.length, 10);
  assert.deepEqual(star[0], [272, 48]);
  const stars = await save();
  const [box, spikes] = defs(stars);
  assert.deepEqual([box.w, box.h, spikes.phase], [128, 128, -90]);
  const placement = stars.scene.symbols.app.children[1];
  const coords = spikes.art[0][6].slice(1, -1).split("L");
  assert.equal(coords.length, star.length);
  for (const [i, point] of star.entries()) {
    const [x, y] = coords[i].split(",").map(Number);
    assert.ok(Math.abs(point[0] - placement.x - x) < 0.001);
    assert.ok(Math.abs(point[1] - placement.y - y) < 0.001);
  }
  await set("Rotation", 90);
  await set("Star point size", 0.7);
  await set("First point angle", 0);
  // A centered 32-point star is symmetric, so its center is the center of
  // its box. Compare with the original drag center after a 90° rotation.
  await set("Number of sides", 33);
  const rotated = await save();
  const changed = rotated.scene.symbols.app.children[1];
  assert.ok(
    Math.abs(
      changed.x - defs(rotated)[1].h / 2 - (placement.x - (128 - placement.y)),
    ) < 0.001,
  );
  assert.ok(
    Math.abs(
      changed.y + defs(rotated)[1].w / 2 - (placement.y + 272 - placement.x),
    ) < 0.001,
  );
  assert.equal(defs(rotated)[1].sides, 32);
  await style("polygon");
  await set("Number of sides", 2);
  assert.equal(defs(await save())[1].sides, 3);
  await click("undo");
  assert.equal(defs(await save())[1].sides, 32);
  await upload(stars);
  await select(320, 72);
  assert.equal(await page.getByLabel("Instance", { exact: true }).count(), 0);
  await select(272, 128);
  await set("Fill", "#00ff00");
  assert.deepEqual(await sample([[272, 128]]), [[0, 255, 0]]);
  await poly();
  await page.keyboard.press("v");
  assert.equal(await page.getByLabel("First point angle").count(), 1);
  await draw("output", 24, 232, 160, 280);
  await page
    .locator("#paint")
    .evaluate((el, c) => (el.value = c), originalPaint);
  await click("projects");
}
