import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkLayerCopy(page, upload, click, download) {
  const layer = (name) =>
    page
      .locator(".layerHead button")
      .filter({ hasText: new RegExp("^" + name + "$") });
  const folder = page.locator(".folderRow button").first();
  const header = page.locator("#rows .layerHead button").first();
  const action = async (target, cmd) => {
    await target.click({ button: "right" });
    await page
      .locator("dialog[open]")
      .getByRole("button", { name: cmd, exact: true })
      .click();
  };
  const tile = {
    frames: 1,
    w: 20,
    h: 20,
    art: [["rect", 0, 0, 20, 20, "#11ff22"]],
  };
  const scene = {
    version: 1,
    width: 340,
    height: 240,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 5,
        art: [["rect", 0, 0, 340, 240, "#ffffff"]],
        layerFolders: [{ id: "A", name: "Arm", at: 0 }],
        children: [
          {
            name: "upper",
            symbol: "box",
            folder: "A",
            ik: { lower: "lower", target: "tip", a: 20, b: 20 },
          },
          { name: "lower", symbol: "box", folder: "A", mask: "tip" },
          { name: "tip", symbol: "box", folder: "A", x: 30, y: 20 },
          { name: "curve", symbol: "line", folder: "A", guide: true },
          { name: "runner", symbol: "box", folder: "A", motionGuide: "curve" },
          { name: "states", symbol: "btn" },
        ],
      },
      box: tile,
      line: {
        ...tile,
        points: [
          [0, 0],
          [1, 1],
        ],
      },
      btn: { ...tile, frames: 4, stateButton: true },
    },
  };
  await upload({
    name: "Layer copy",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const data = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols.app;
  await action(header, "Paste layers");
  assert.match(await page.locator("#note").textContent(), /first/);
  const selectedNames = () =>
    page.locator("#rows [aria-pressed=true]").allTextContents();
  const add = (name) => layer(name).click({ modifiers: ["ControlOrMeta"] });
  await layer("tip").click();
  await layer("upper").click({ modifiers: ["Shift"] });
  assert.deepEqual(await selectedNames(), ["upper", "lower", "tip"]);
  await add("lower");
  assert.deepEqual(await selectedNames(), ["upper", "tip"]);
  await layer("lower").click({ modifiers: ["Meta"] });
  await action(layer("lower"), "Duplicate layers");
  const batch = (await data()).children;
  assert.deepEqual(
    batch.slice(0, 6).map((p) => p.name),
    ["upper_copy1", "upper", "lower_copy1", "lower", "tip_copy1", "tip"],
  );
  assert.equal(batch[0].ik.lower, "lower_copy1");
  assert.equal(batch[2].mask, "tip_copy1");
  await click("undo");
  await folder.click();
  await add("tip");
  await add("states");
  await action(folder, "Copy layers");
  await action(header, "Paste layers");
  assert.equal((await data()).children.length, 12);
  await click("undo");
  await layer("upper").click();
  await add("tip");
  await layer("tip").dragTo(layer("runner"));
  assert.deepEqual(
    (await data()).children.map((p) => p.name),
    ["lower", "curve", "upper", "tip", "runner", "states"],
  );
  await click("undo");
  await layer("tip").click();
  await add("states");
  await action(layer("tip"), "Cut layers");
  assert.equal((await data()).children.length, 4);
  await click("undo");
  const lock = page.getByLabel("Lock · folder Arm");
  await lock.click({ modifiers: ["Alt"] });
  assert.deepEqual(
    (await data()).children.map((p) => p.locked),
    [false, false, false, false, false, true],
  );
  await lock.click({ modifiers: ["Alt"] });
  assert.ok((await data()).children.every((p) => !p.locked));
  await folder.locator(".disclosure").click();
  await lock.dragTo(page.getByLabel("Lock · states"));
  assert.ok((await data()).children.every((p) => p.locked));
  await click("undo");
  await folder.locator(".disclosure").click();
  await action(layer("upper"), "Duplicate layers");
  assert.deepEqual(
    (await data()).children[0].ik,
    scene.symbols.app.children[0].ik,
  );
  await click("undo");
  await action(folder, "Duplicate layers");
  const duplicate = await data();
  assert.equal(duplicate.layerFolders[0].name, "Arm copy");
  assert.notEqual(duplicate.layerFolders[0].id, "A");
  assert.equal(duplicate.children[0].ik.lower, "lower_copy1");
  assert.equal(duplicate.children[1].mask, "tip_copy1");
  assert.equal(duplicate.children[4].motionGuide, "curve_copy1");
  await action(folder, "Delete layers");
  assert.equal((await data()).children.length, 6);
  await action(layer("tip"), "Cut layers");
  const cut = await data();
  assert.equal(cut.children[0].ik, undefined);
  assert.equal(cut.children[1].mask, undefined);
  await action(folder, "Paste layers");
  assert.equal((await data()).children[4].name, "tip");
  await click("undo");
  await click("undo");
  await action(layer("tip"), "Copy layers");
  await action(layer("upper"), "Paste layers");
  assert.equal((await data()).children[0].name, "tip_copy1");
  await click("undo");
  await action(header, "New folder");
  await action(layer("tip"), "Copy layers");
  const open = async (name) => {
    await layer(name).click();
    await (
      await reveal(page, page.getByText("Edit symbol", { exact: true }))
    ).click();
  };
  await open("states");
  await action(header, "Paste layers");
  assert.match(await page.locator("#note").textContent(), /four states/);
  await page.locator("#crumbs button").first().click();
  await open("tip");
  await action(header, "Paste layers");
  assert.match(await page.locator("#note").textContent(), /recursive/);
  await click("projects");
}
