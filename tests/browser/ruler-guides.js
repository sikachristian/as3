import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkRulerGuides(page, upload, click, download) {
  const project = {
    name: "Guide test",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 300,
      height: 204,
      fps: 24,
      symbols: {
        app: {
          frames: 2,
          children: [
            {
              name: "clip",
              symbol: "nested",
              x: 180,
              y: 130,
              scaleX: 2,
              scaleY: 1.5,
            },
          ],
          art: [["rect", 0, 0, 300, 204, "#ffffff"]],
        },
        nested: {
          frames: 2,
          w: 40,
          h: 32,
          children: [],
          art: [["rect", 0, 0, 40, 32, "#336699"]],
        },
      },
    },
  };
  const box = (id) => page.locator("#" + id).boundingBox();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const read = async () => (await save()).scene.symbols.app;
  const guides = async () => (await read()).rulerGuides;
  const lines = page.locator("#rulerLines > div");
  const settings = async (prefs = {}) => {
    await click("rulerOptions");
    for (const [id, value] of Object.entries(prefs)) {
      const el = page.locator('#rulerForm [name="' + id + '"]');
      if (typeof value === "boolean") await el.setChecked(value);
      else if (id === "accuracy" || id === "units")
        await el.selectOption(value);
      else await el.fill(String(value));
    }
    await click("applyRulers");
  };
  const at = async (x, y) => {
    const stage = await box("surface");
    return [
      stage.x + (x * stage.width) / 300,
      stage.y + (y * stage.height) / 204,
    ];
  };
  const drag = async (start, finish, mode) => {
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...finish, { steps: 3 });
    if (mode === "escape") await page.keyboard.press("Escape");
    if (mode === "cancel")
      await page.dispatchEvent("#rulerOverlay", "pointercancel");
    await page.mouse.up();
  };
  const ruler = async (axis) => {
    const r = await box(axis === "x" ? "leftRuler" : "topRuler");
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const create = async (axis, x, y, mode) =>
    drag(await ruler(axis), await at(x, y), mode);
  const shape = async (x, y) => {
    await page.locator('[data-tool="rect"]').click();
    await drag(await at(x, y), await at(x + 42, y + 42));
    const p = (await read()).children.at(-1);
    await click("undo");
    return [p.x, p.y];
  };
  const clear = async () => {
    await click("rulerOptions");
    await click("clearRulers");
  };
  await upload(project);
  await click("zoomFit");
  const original = await box("surface");
  assert.ok(await page.locator("#topRuler").isHidden());
  assert.ok(await page.locator("#guide").isHidden());
  await settings({
    rulers: true,
    units: "in",
    gridX: 12,
    gridY: 16,
    color: "#13f687",
  });
  assert.deepEqual(await box("surface"), original);
  assert.equal(await page.innerText("#rulerUnit"), "in");
  assert.equal(await page.innerText("#snapSize"), "12×16");
  assert.equal((await box("topRuler")).height, 20);
  assert.equal((await box("leftRuler")).width, 20);
  await create("x", 76, 60, "cancel");
  await create("y", 76, 60, "escape");
  await drag(await ruler("x"), await ruler("y"));
  assert.equal(await lines.count(), 0);
  const overlay = await box("rulerOverlay");
  assert.deepEqual(overlay, await box("mat"));
  await drag(await ruler("x"), [overlay.x - 10, overlay.y + 50]);
  assert.equal(await lines.count(), 0);
  await create("x", 77, 60);
  await create("y", 87, 61);
  assert.deepEqual(await guides(), [
    { axis: "x", value: 77 },
    { axis: "y", value: 61 },
  ]);
  await drag(await at(77, 100), await at(89, 100));
  assert.equal((await guides())[0].value, 89);
  await click("undo");
  assert.equal((await guides())[0].value, 77);
  await click("redo");
  await drag(await at(89, 100), await ruler("x"));
  assert.deepEqual(await guides(), [{ axis: "y", value: 61 }]);
  await click("undo");
  await drag(await at(89, 100), await at(89, 100));
  await click("undo");
  assert.equal((await guides())[0].value, 77);
  await create("x", -12, 50);
  assert.equal((await guides())[2].value, -12);
  await drag(await at(-12, 100), await at(-20, 100));
  assert.equal((await guides())[2].value, -20);
  await page.keyboard.press("Control+'");
  assert.ok(await page.locator("#guide").isVisible());
  assert.equal(
    await page.locator("#guide").evaluate((el) => el.style.backgroundSize),
    "12px 16px",
  );
  await create("y", 150, 112 + 6);
  assert.equal((await guides())[3].value, 112);
  await click("grid");
  await settings({ lock: true });
  await create("x", 10, 70);
  assert.equal(await lines.count(), 4);
  assert.equal(
    await lines.first().evaluate((el) => getComputedStyle(el).pointerEvents),
    "none",
  );
  assert.deepEqual(await shape(81, 65), [77, 61]);
  await click("zoomIn");
  await click("zoomIn");
  await click("zoomIn");
  assert.deepEqual(await shape(81, 65), [84, 64]);
  assert.deepEqual(await shape(79, 63), [77, 61]);
  for (let i = 0; i < 4; i++) await click("zoomIn");
  await page.locator("#mat").evaluate((el) => el.scrollTo(60, 80));
  await page.waitForFunction(
    () => {
      const line = document
        .querySelector("#rulerLines > div")
        .getBoundingClientRect();
      const surface = document
        .querySelector("#surface")
        .getBoundingClientRect();
      return (
        Math.abs(
          line.x + line.width / 2 - (surface.x + (77 * surface.width) / 300),
        ) < 1
      );
    },
    null,
    { timeout: 5000 },
  );
  assert.deepEqual(await box("rulerOverlay"), overlay);
  await click("zoomFit");
  await settings({ accuracy: "2", visible: false, lock: false });
  assert.equal(await lines.count(), 0);
  await create("x", 22, 20);
  assert.equal((await guides()).length, 4);
  assert.deepEqual(await shape(81, 65), [84, 64]);
  await click("snap");
  assert.deepEqual(await shape(78, 62), [77, 61]);
  await settings({ visible: true, magnet: false });
  assert.deepEqual(await shape(78, 62), [78, 62]);
  const saved = await save();
  await click("projects");
  await upload(project);
  assert.ok(await page.isChecked("#snap"));
  assert.equal(await lines.count(), 0);
  assert.ok(await page.locator("#leftRuler").isHidden());
  await click("projects");
  await upload(saved);
  assert.equal(await lines.count(), 4);
  assert.equal(await page.isChecked("#snap"), false);
  await page.getByTitle("clip · 1", { exact: true }).click();
  const edit = page
    .locator("#properties")
    .getByText("Edit in place", { exact: true });
  await (await reveal(page, edit)).click();
  assert.equal(await lines.count(), 0);
  await create("x", 202, 180);
  assert.deepEqual((await save()).scene.symbols.nested.rulerGuides, [
    { axis: "x", value: 11 },
  ]);
  await clear();
  assert.equal(await lines.count(), 0);
  assert.equal((await guides()).length, 4);
  await click("undo");
  await page.locator("#crumbs button").first().click();
  assert.equal(await lines.count(), 4);
  await clear();
  assert.equal((await save()).scene.symbols.nested.rulerGuides, undefined);
  assert.equal(await guides(), undefined);
  await click("undo");
  assert.equal(await lines.count(), 4);
  await settings({ rulers: false });
  assert.ok(await page.locator("#topRuler").isHidden());
  assert.equal(await lines.count(), 4);
  await click("projects");
}
