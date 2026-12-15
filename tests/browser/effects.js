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
  await upload({ name: "Filters", scene, main, actions: {} });
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const button = (name, modifiers = []) =>
    page.getByRole("button", { name, exact: true }).click({ modifiers });
  const option = (name, value) =>
    page.getByLabel(name, { exact: true }).selectOption(value);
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
  await brightness.fill("0");
  await brightness.press("Tab");
  await option("Add effect", "blur");
  const softness = page.getByLabel("Softness", { exact: true });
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
