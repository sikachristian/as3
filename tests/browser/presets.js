import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkPresets(page, upload, click, download) {
  const children = [
    {
      name: "lead",
      symbol: "tile",
      x: 24,
      y: 90,
      pivotX: 3,
      pivotY: 5,
      rotation: 10,
      scaleX: 2,
      alpha: 0.8,
    },
    { name: "hidden", symbol: "tile", x: 40, y: 70, hidden: true },
    { name: "locked", symbol: "tile", x: 16, y: 130, locked: true },
    { name: "tail", symbol: "tile", x: 84, y: 145 },
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 220,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 9, art: [["rect", 0, 0, 320, 220, "#ffffff"]], children },
      tile: {
        frames: 1,
        w: 16,
        h: 16,
        art: [["rect", 0, 0, 16, 16, "#3f86db"]],
      },
    },
  };
  const project = {
    name: "Motion library",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  const cell = (name, n) => page.getByTitle(name + " · " + n, { exact: true });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const app = async () => (await save()).scene.symbols.app;
  const built = page.locator('details[aria-label="Built-in motion"]');
  const panel = page.locator('details[aria-label="Motion presets"]');
  const open = async (el) => {
    await reveal(page, el);
    if (!(await el.evaluate((e) => e.open)))
      await el.locator("summary").click();
  };
  const apply = built.getByRole("button", {
    name: "Apply motion",
    exact: true,
  });
  const pick = built.getByLabel("Built-in preset");
  const command = (name) => panel.getByRole("button", { name, exact: true });
  const selected = panel.getByLabel("Motion preset", { exact: true });
  await upload(project);
  await cell("lead", 2).click();
  await cell("tail", 2).click({ modifiers: ["Shift"] });
  await open(built);
  const running = async (state) =>
    page.waitForFunction(
      (state) =>
        document
          .querySelector('details[aria-label="Built-in motion"]')
          .getAnimations({ subtree: true })
          .some((a) => a.playState === state),
      state,
    );
  await running("running");
  await pick.focus();
  await pick.selectOption("Arc jump");
  await page.locator("#frame").focus();
  await running("paused");
  await built.getByText("Preview motion", { exact: true }).click();
  await running("running");
  await built.locator("summary").click();
  assert.deepEqual((await app()).children, children);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(built);
  await pick.selectOption("Full turn");
  assert.equal(
    await built.evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await pick.selectOption("Slide right");
  await apply.click();
  const moved = await app();
  assert.equal(moved.frames, 25);
  assert.deepEqual(moved.children.slice(1, 3), children.slice(1, 3));
  for (const i of [0, 3]) {
    const { keys, ...rest } = moved.children[i];
    assert.deepEqual(rest, children[i]);
    assert.equal(keys[2].x, children[i].x);
    assert.equal(keys[25].x, children[i].x + 120);
  }
  await click("undo");
  assert.deepEqual((await app()).children, children);
  await click("redo");
  assert.deepEqual((await app()).children, moved.children);
  await click("undo");
  await cell("hidden", 1).click();
  await open(built);
  await apply.click();
  assert.match(await page.textContent("#note"), /visible, unlocked/);
  const lead = page.locator(".layerHead").getByText("lead", { exact: true });
  await lead.click();
  // Clearing the layer selection leaves the stage instance as the target.
  await lead.click({ modifiers: ["Meta"] });
  await open(built);
  await pick.focus();
  await pick.selectOption("Arc jump");
  await apply.click({ modifiers: ["Shift"] });
  const arc = (await app()).children[0];
  assert.equal(pose(arc, 1).x, -72);
  assert.equal(pose(arc, 18).x, 24);
  assert.ok(pose(arc, 9).y < 45);
  await click("projects");
  const source = structuredClone(project);
  source.scene.symbols.app.children[0].keys = {
    1: {
      x: 7,
      y: 10,
      rotation: 5,
      tween: true,
      split: true,
      visible: true,
      curves: { x: [0.3, 0, 0.7, 1], y: "" },
    },
    5: { x: 87, y: 40, rotation: 25, visible: true },
  };
  await upload(source);
  await cell("lead", 1).click();
  await open(panel);
  await panel.getByLabel("Motion preset name").fill("My curve");
  await command("Save preset").click();
  assert.equal(await selected.inputValue(), "My curve");
  const archive = page.waitForEvent("download");
  await command("Export XML").click();
  const xml = await readFile(await (await archive).path(), "utf8");
  const choose = page.waitForEvent("filechooser");
  await command("Import XML").click();
  await (
    await choose
  ).setFiles({
    name: "invalid.xml",
    mimeType: "text/xml",
    buffer: Buffer.from(
      xml
        .replace("My curve", "Invalid")
        .replace("[0.3,0,0.7,1]", "[2,0,0.7,1]"),
    ),
  });
  await page.getByText("Invalid Motion preset XML.").waitFor();
  assert.equal(await selected.locator("option").count(), 1);
  await click("projects");
  await upload({ ...project, name: "Another document" });
  await cell("tail", 3).click();
  await open(panel);
  assert.equal(await selected.inputValue(), "My curve");
  await command("Apply preset").click();
  const pasted = (await app()).children[3];
  assert.deepEqual([pasted.name, pasted.symbol], ["tail", "tile"]);
  assert.deepEqual([pasted.keys[3].x, pasted.keys[3].y], [84, 145]);
  assert.deepEqual(
    [pasted.keys[7].x, pasted.keys[7].y, pasted.keys[7].rotation],
    [164, 175, 20],
  );
  assert.deepEqual(
    pasted.keys[3].curves,
    source.scene.symbols.app.children[0].keys[1].curves,
  );
  await open(panel);
  await command("Delete preset").click();
  assert.deepEqual((await app()).children[3], pasted);
  await click("undo");
  assert.deepEqual((await app()).children, children);
  await click("redo");
  assert.deepEqual((await app()).children[3], pasted);
  await click("projects");
  // Corrupt local preset data must not consume an undo checkpoint.
  await page.evaluate(() =>
    localStorage.setItem(
      "studio.presets.Motion",
      JSON.stringify([["Broken", []]]),
    ),
  );
  await upload(project);
  await cell("lead", 2).click();
  await open(panel);
  await command("Apply preset").click();
  assert.match(await page.textContent("#note"), /Invalid Motion/);
  assert.equal(await page.isDisabled("#undo"), true);
  await page.evaluate(() => localStorage.removeItem("studio.presets.Motion"));
  await click("projects");
  const states = structuredClone(project);
  Object.assign(states.scene.symbols.app, { frames: 4, stateButton: true });
  await upload(states);
  await cell("lead", 1).click();
  await open(built);
  await apply.click();
  assert.match(await page.textContent("#note"), /four states/);
  assert.equal((await app()).frames, 4);
  await click("projects");
}
