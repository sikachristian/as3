import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkMotion(page, upload, click) {
  const scene = {
    version: 1,
    width: 360,
    height: 200,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 9,
        art: [["rect", 0, 0, 360, 200, "#ffffff"]],
        children: [
          {
            name: "flight",
            symbol: "tile",
            keys: {
              1: {
                x: 10,
                y: 20,
                tween: true,
                visible: true,
                ease: "in",
                bendY: -10,
                curves: { rotation: [0, 0, 1, 1] },
              },
              5: { x: 110, y: 20, rotation: 90, visible: true },
            },
          },
          { name: "target", symbol: "tile", x: 140, y: 80 },
          {
            name: "finish",
            symbol: "tile",
            x: 220,
            y: 100,
            keys: { 9: { x: 99, y: 12, visible: true } },
          },
        ],
      },
      tile: {
        frames: 1,
        art: [["rect", 0, 0, 20, 20, "#ff0000"]],
        w: 20,
        h: 20,
      },
    },
  };
  await upload({
    name: "Custom motion",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const jump = (name, n) =>
    page.getByTitle(name + " · " + n, { exact: true }).click();
  const read = (label) =>
    page.getByLabel(label, { exact: true }).inputValue().then(Number);
  const panel = page.locator('details[aria-label="Motion presets"]');
  const open = async () =>
    (await reveal(page, panel)).locator("summary").click();
  const command = (label) =>
    panel.getByRole("button", { name: label, exact: true });
  await jump("flight", 3);
  await open();
  await panel.getByLabel("Motion preset name").fill("Arc");
  await command("Save preset").click();
  const event = page.waitForEvent("download");
  await command("Export XML").click();
  const file = await (await event).path();
  await command("Delete preset").click();
  const pending = page.waitForEvent("filechooser");
  await command("Import XML").click();
  await (await pending).setFiles(file);
  await panel.locator("option").waitFor({ state: "attached" });
  await jump("target", 2);
  await open();
  await command("Apply preset").click();
  assert.equal(await read("X"), 140);
  await jump("target", 4);
  assert.equal(await read("X"), 165);
  assert.equal(await read("Y"), 72.5);
  assert.equal(await read("Rotation"), 45);
  await jump("target", 9);
  assert.equal(await read("X"), 240);
  await click("undo");
  assert.equal(await read("X"), 140);
  await click("redo");
  await jump("finish", 2);
  await open();
  await command("Apply preset").click({ modifiers: ["Shift"] });
  assert.equal(await read("X"), 120);
  await jump("finish", 6);
  assert.equal(await read("X"), 220);
  await jump("finish", 9);
  assert.equal(await read("X"), 99);
  await jump("target", 9);
  await open();
  await command("Apply preset").click();
  await jump("target", 13);
  assert.equal(await read("X"), 340);
  await open();
  const xml = (await readFile(file, "utf8"))
    .replace('name="Arc"', 'name="Too long"')
    .replace('"at":4', '"at":1999');
  const choose = page.waitForEvent("filechooser");
  await command("Import XML").click();
  await (
    await choose
  ).setFiles({
    name: "long.xml",
    mimeType: "text/xml",
    buffer: Buffer.from(xml),
  });
  await panel.locator("select").selectOption("Too long");
  await command("Apply preset").click();
  await page.getByText(/Motion exceeds/).waitFor();
  assert.equal(await read("X"), 340);
  await open();
  const typed = (await readFile(file, "utf8"))
    .replace('name="Arc"', 'name="Partial"')
    .replace('"at":4', '"channels":["x"],"at":4');
  const pick = page.waitForEvent("filechooser");
  await command("Import XML").click();
  await (
    await pick
  ).setFiles({
    name: "partial.xml",
    mimeType: "text/xml",
    buffer: Buffer.from(typed),
  });
  await panel.locator("select").selectOption("Partial");
  await click("projects");
}
