import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkGradientStops(page, upload, click, download) {
  const original = await page.locator("#paint").inputValue();
  const box = {
    kind: "rect",
    frames: 1,
    w: 160,
    h: 120,
    fill: "#ff0000",
    art: [["rect", 0, 0, 160, 120, "#ff0000"]],
  };
  const project = {
    name: "Gradient",
    scene: {
      version: 1,
      width: 400,
      height: 300,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
          children: [
            { name: "tile", symbol: "tile", x: 48, y: 48 },
            { name: "other", symbol: "other", x: 224, y: 48 },
          ],
        },
        tile: box,
        other: box,
      },
    },
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
  };
  const control = (label) =>
    reveal(
      page,
      page.locator("#properties").getByLabel(label, { exact: true }),
    );
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const set = async (label, v) => {
    const el = await control(label);
    await el.fill(String(v));
    await el.dispatchEvent("change");
  };
  const style = async (v) => (await control("Paint style")).selectOption(v);
  const select = () => page.getByTitle("tile · 1", { exact: true }).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const tile = async () => (await save()).scene.symbols.tile;
  const pixels = async (target = page.locator("#art canvas").last()) =>
    target.evaluate((c) => {
      const g = c.getContext("2d");
      return [
        [48, 108],
        [128, 108],
        [207, 108],
        [162, 90],
        [137, 146],
      ].map(([x, y]) =>
        Array.from(
          g.getImageData((x * c.width) / 400, (y * c.height) / 300, 1, 1).data,
        ).slice(0, 3),
      );
    });
  const ramp = page.locator(".gradientRamp");
  const dragStop = async (position, extra = 0, cancel = false) => {
    const pin = ramp.locator("button.active");
    await pin.scrollIntoViewIfNeeded();
    const b = await pin.boundingBox(),
      r = await ramp.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * position, r.y + r.height + extra);
    if (cancel) await pin.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const stage = async (x, y) => {
    const r = await page.locator("#surface").boundingBox();
    await page.mouse.move(
      r.x + (x * r.width) / 400,
      r.y + (y * r.height) / 300,
    );
  };
  const move = async (label, x, y, cancel = false) => {
    const el = page.getByLabel("Gradient " + label, { exact: true });
    await el.hover();
    await page.mouse.down();
    await stage(x, y);
    if (cancel)
      await page.locator("#pathHandles").dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  await upload(project);
  await click("gradientTool");
  await click("gradientTool");
  await page.click('[data-tool="ellipse"]');
  await page.locator("#paint").evaluate(el => el.value = "#ffffff");
  await click("gradientTool");
  await stage(72, 200);
  await page.mouse.down();
  await stage(232, 272);
  await page.mouse.up();
  await page.getByLabel("Gradient center", { exact: true }).waitFor();
  assert.equal(await (await control("End color")).inputValue(), "#172630");
  await action("Finish gradient");
  await click("undo");
  await select();
  await click("gradientTool");
  await action("Finish gradient");
  await click("gradientTool");
  await action("Finish gradient");
  await set("Angle", 45);
  assert.equal((await tile()).angle, 45);
  await set("Angle", 0);
  await set("End color", "#0000ff");
  await set("Fill", "#ff0000");
  await action("Add stop");
  await set("Stop color", "#00ff00");
  await set("Stop alpha %", 50);
  const [red, green, blue] = await pixels();
  assert.ok(red[0] > 250 && blue[2] > 250);
  assert.ok(
    green[1] > 249 &&
      Math.abs(green[0] - 127) < 6 &&
      Math.abs(green[2] - 127) < 6,
  );
  await set("Stop position %", 30);
  assert.equal((await tile()).gradientStops[1].offset, 0.3);
  await dragStop(0.65);
  assert.ok(Math.abs((await tile()).gradientStops[1].offset - 0.65) < 0.01);
  await dragStop(0.2, 0, true);
  assert.ok(Math.abs((await tile()).gradientStops[1].offset - 0.65) < 0.01);
  await ramp.click({ position: { x: 42, y: 6 } });
  assert.equal((await tile()).gradientStops.length, 4);
  await dragStop(0.25, 38);
  assert.equal((await tile()).gradientStops.length, 3);
  await action("Add stop");
  await action("Remove stop");
  await ramp.locator("button").nth(1).click();
  await set("Stop position %", 50);
  await set("End color", "#000044");
  await set("Fill", "#770000");
  const stops = (await tile()).gradientStops;
  assert.deepEqual(
    stops.map((s) => s.color),
    ["#770000", "#00ff00", "#000044"],
  );
  await action("Transform gradient");
  await move("center", 140, 110, true);
  assert.equal((await tile()).gradientAxis, undefined);
  await move("center", 140, 110);
  await move("size handle", 200, 110);
  assert.deepEqual((await tile()).gradientAxis, [
    [32, 62],
    [152, 62],
  ]);
  await page.keyboard.down("Shift");
  await move("rotate handle", 120, 170);
  await page.keyboard.up("Shift");
  const axis = (await tile()).gradientAxis;
  assert.ok(
    Math.abs(axis[0][0] - axis[1][0]) < 0.01 && axis[0][1] < axis[1][1],
  );
  await action("Finish gradient");
  await action("Reset gradient transform");
  assert.equal((await tile()).gradientAxis, undefined);
  await click("undo");
  assert.deepEqual((await tile()).gradientAxis, axis);
  await style("radial");
  const radial = (await tile()).gradientAxis;
  assert.deepEqual(radial[0], [92, 62]);
  assert.ok(Math.abs(radial[1][1] - 122) < 0.01);
  await style("linear");
  assert.deepEqual((await tile()).gradientAxis, axis);
  await style("radial");
  await set("Gradient X", 82);
  await set("Gradient Y", 55);
  await set("Gradient size", 56);
  await set("Angle", 0);
  await action("Transform gradient");
  await page.locator(".gradientBoundary").waitFor();
  await set("Focal point %", 45);
  await move("focus", 155, 87);
  await move("size handle", 190, 103);
  await move("rotate handle", 170, 152);
  const updated = await tile();
  assert.ok(Math.abs(updated.gradientFocal - 25 / 56) < 0.02);
  assert.deepEqual(updated.gradientStops, stops);
  assert.deepEqual(updated.art[0].slice(1, 5), box.art[0].slice(1, 5));
  await action("Finish gradient");
  const wanted = await pixels();
  await page.click('[data-tool="eyedropper"]');
  for (const x of [143, 280]) {
    await stage(x, 106);
    await page.mouse.down();
    await page.mouse.up();
  }
  const saved = await save();
  assert.deepEqual(saved.scene.symbols.other.gradientStops, stops);
  assert.equal(saved.scene.symbols.other.gradientFocal, updated.gradientFocal);
  await upload(saved);
  assert.deepEqual(await pixels(), wanted);
  const html = await download("publish");
  await html.saveAs("coverage/Gradient.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/Gradient.html").href);
    assert.deepEqual(await pixels(offline.locator("canvas")), wanted);
  } finally {
    await offline.close();
  }
  await select();
  await style("");
  assert.equal((await tile()).gradientStops, undefined);
  const full = structuredClone(project);
  full.scene.symbols.tile = {
    ...box,
    gradient: "linear",
    gradientStops: Array.from({ length: 15 }, (_, i) => ({
      offset: i / 14,
      color: "#ff0000",
      alpha: 1,
    })),
  };
  full.scene.symbols.app.children[0].scaleX = 0;
  const locked = structuredClone(project);
  locked.scene.symbols.app.children[0].locked = true;
  await upload(locked);
  await select();
  await click("gradientTool");
  assert.equal((await tile()).gradient, undefined);
  await upload(full);
  await select();
  await action("Transform gradient");
  assert.equal(
    await page.getByLabel("Gradient center", { exact: true }).count(),
    0,
  );
  await ramp.click({ position: { x: 54, y: 6 } });
  assert.equal((await tile()).gradientStops.length, 15);
  await page.locator("#paint").evaluate((el, c) => (el.value = c), original);
  await click("projects");
}
