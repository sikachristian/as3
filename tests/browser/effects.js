import { reveal } from "./inspector.js";
import assert from "node:assert/strict";
export async function checkEffects(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 160,
    height: 100,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 2,
        art: [["rect", 0, 0, 160, 100, "#ffffff"]],
        children: [
          { name: "artwork", symbol: "tile", x: 10, y: 10 },
          { name: "widget", symbol: "control", x: 80, y: 50 },
        ],
      },
      tile: {
        frames: 1,
        kind: "rect",
        w: 32,
        h: 32,
        fill: "#ff0000",
        art: [["rect", 0, 0, 32, 32, "#ff0000"]],
      },
      control: { frames: 1, w: 64, h: 32, button: "Test" },
    },
  };
  const main =
    "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }";
  // Exercise the non-native renderer even in Chromium CI.
  const sampled = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("./player.js");
    const proto = CanvasRenderingContext2D.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "filter");
    delete proto.filter;
    scene.symbols.app.art = [];
    const layer = scene.symbols.app.children[0];
    scene.symbols.app.children = [layer];
    const container = document.createElement("div");
    const read = async (effect) => {
      layer.effect = effect;
      const player = await createPlayer({
        container,
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      const ctx = container.querySelector("canvas").getContext("2d");
      const sample = (x) => Array.from(ctx.getImageData(x, 25, 1, 1).data);
      const pixels = [sample(25), sample(43), sample(60)];
      player.destroy();
      return pixels;
    };
    try {
      return [
        await read([
          {
            type: "color",
            brightness: 100,
            saturation: 0,
            contrast: 100,
            hue: 0,
          },
          { type: "blur", radius: 2 },
        ]),
        await read([
          { type: "blur", radius: 5, disabled: true },
          { type: "glow", color: "#0000ff", radius: 3 },
          { type: "shadow", x: 35, y: 0, color: "#00ff00", radius: 1 },
        ]),
        await read({
          type: "color",
          brightness: 100,
          saturation: 100,
          contrast: 100,
          hue: 180,
        }),
        await read({ type: "glow", color: "#0000ff", radius: 3, opacity: 60 }),
      ];
    } finally {
      if (descriptor) Object.defineProperty(proto, "filter", descriptor);
    }
  }, scene);
  assert.deepEqual(sampled[0][0], [54, 54, 54, 255]);
  assert.ok(sampled[0][1][3] > 0 && sampled[0][1][3] < 128);
  assert.deepEqual(sampled[1][0], [255, 0, 0, 255]);
  assert.ok(sampled[1][1][2] > 0);
  assert.deepEqual(sampled[1][2], [0, 255, 0, 255]);
  assert.deepEqual(sampled[2][0], [0, 109, 109, 255]);
  assert.deepEqual(sampled[3][0], [255, 0, 0, 255]);
  assert.equal(sampled[3][1][2], 255);
  assert.ok(sampled[3][1][3] > 0 && sampled[3][1][3] < 153);
  await upload({ name: "Filters", scene, main, actions: {} });
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const button = async (name, modifiers = []) =>
    (await reveal(page, page.getByText(name, { exact: true }))).click({
      modifiers,
    });
  const option = async (name, value) =>
    (await reveal(page, page.getByLabel(name, { exact: true }))).selectOption(
      value,
    );
  const px = () =>
    page
      .locator("#art canvas")
      .evaluate((el) =>
        Array.from(el.getContext("2d").getImageData(25, 25, 1, 1).data),
      );
  const style = () =>
    page.locator("#art button").evaluate((el) => el.style.filter);
  await layer("artwork");
  await option("Effect", "color");
  const brightness = page.getByLabel("Brightness %", { exact: true });
  await reveal(page, brightness);
  await brightness.fill("0");
  await brightness.press("Tab");
  await option("Add effect", "blur");
  const softness = page.getByLabel("Softness", { exact: true });
  await reveal(page, softness);
  await softness.fill("1");
  await softness.press("Tab");
  assert.deepEqual(await px(), [0, 0, 0, 255]);
  await button("Disable effect 1");
  assert.deepEqual(await px(), [255, 0, 0, 255]);
  await button("Enable effect 1", ["Alt"]);
  assert.deepEqual(await px(), [0, 0, 0, 255]);
  await button("Disable effect 1", ["Alt"]);
  const switchAll = page.getByRole("button", {
    name: "Disable effect 2",
    exact: true,
  });
  await switchAll.dispatchEvent("contextmenu", { ctrlKey: false });
  await switchAll.evaluate((el) =>
    el.dispatchEvent(
      new MouseEvent("contextmenu", { ctrlKey: true, cancelable: true }),
    ),
  );
  assert.equal(
    await page.getByRole("button", { name: /^Enable effect [12]$/ }).count(),
    2,
  );
  await page
    .getByRole("button", { name: "Enable effect 1" })
    .dispatchEvent("click", { ctrlKey: true });
  assert.equal(
    await page.getByRole("button", { name: /^Disable effect [12]$/ }).count(),
    2,
  );
  await button("Enable all effects");
  await button("Disable all effects");
  await button("Enable all effects");
  await button("Effect earlier");
  await button("Effect later");
  await button("1 · Adjust color");
  await button("Copy all effects");
  await layer("widget");
  await button("Paste effects");
  assert.match(await style(), /^brightness.*blur/);
  await button("Effect later");
  assert.match(await style(), /^blur.*brightness/);
  await button("Copy effect");
  await button("Paste effects");
  assert.equal((await style()).match(/brightness/g).length, 2);
  await option("Effect", "");
  await button("Disable all effects");
  assert.equal(await style(), "none");
  await click("undo");
  assert.match(await style(), /^blur.*brightness/);
  const panel = page.locator('details[aria-label="Filter presets"]');
  const preset = (label) =>
    panel.getByRole("button", { name: label, exact: true });
  const title = panel.getByLabel("Filter preset name");
  await (await reveal(page, panel)).locator("summary").click();
  await preset("Save preset").click();
  await page.getByText("Choose a unique preset name.").waitFor();
  await title.fill("Ink <1>");
  await preset("Save preset").click();
  await title.fill("Ink & shadow");
  await preset("Rename preset").click();
  const pending = page.waitForEvent("download");
  await preset("Export XML").click();
  const archive = await pending;
  await preset("Delete preset").click();
  assert.ok(await preset("Apply preset").isDisabled());
  const importPreset = async (data) => {
    const pending = page.waitForEvent("filechooser");
    await preset("Import XML").click();
    await (await pending).setFiles(data);
  };
  for (const text of [
    "a".repeat(262145),
    "<wrong/>",
    '<StudioPreset type="Filter" name="x">[{"type":"blur","color":"#111111"}]</StudioPreset>',
  ]) {
    await importPreset({
      name: "broken.xml",
      mimeType: "text/xml",
      buffer: Buffer.from(text),
    });
    await page.getByText("Invalid Filter preset XML.").waitFor();
  }
  await importPreset(await archive.path());
  await panel
    .getByRole("option", { name: "Ink & shadow" })
    .waitFor({ state: "attached" });
  await title.fill("Second");
  await preset("Save preset").click();
  await panel.locator("select").selectOption("Ink & shadow");
  assert.equal(await title.inputValue(), "Ink & shadow");
  await button("Disable all effects");
  await (await reveal(page, panel)).locator("summary").click();
  await preset("Apply preset").click();
  assert.match(await style(), /^blur.*brightness/);
  await click("undo");
  assert.equal(await style(), "none");
  await click("redo");
  const saved = await download("save");
  await click("projects");
  await page.setInputFiles("#file", await saved.path());
  await page.waitForSelector("#work:visible");
  assert.match(await style(), /^blur.*brightness/);
  await click("test");
  const preview = page.frameLocator("iframe");
  await preview.locator("canvas").waitFor({ timeout: 15000 });
  assert.match(
    await preview.locator("button").evaluate((el) => el.style.filter),
    /^blur.*brightness/,
  );
  assert.deepEqual(
    await preview
      .locator("canvas")
      .evaluate((el) =>
        Array.from(el.getContext("2d").getImageData(25, 25, 1, 1).data),
      ),
    [0, 0, 0, 255],
  );
  await page.click("#movie [data-close]");
  await click("projects");
}
