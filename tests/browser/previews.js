import assert from "node:assert/strict";
export async function checkPreviews(page, upload, click) {
  const scene = {
    version: 1,
    width: 240,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 50,
        art: [["rect", 0, 0, 240, 160, "#ffffff"]],
        children: [
          {
            name: "tile",
            symbol: "box",
            keys: {
              1: { x: 0, y: 0, visible: true },
              2: { visible: false },
              3: { x: 200, y: 0, visible: true },
            },
          },
          { name: "graphic", symbol: "box", sync: "loop" },
        ],
      },
      box: {
        frames: 1,
        w: 40,
        h: 40,
        art: [["rect", 0, 0, 40, 40, "#ff0000"]],
      },
    },
  };
  await upload({
    name: "Frames",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const select = (value) => page.selectOption("#framePreview", value);
  const ink = (title, x, y) =>
    page.waitForFunction(
      ([title, x, y]) =>
        document
          .querySelector('[title="' + title + '"] canvas')
          ?.getContext("2d")
          .getImageData(x, y, 1, 1).data[3] > 200,
      [title, x, y],
    );
  await select("fit");
  await ink("tile · 1", 32, 20);
  await ink("graphic · 1", 32, 20);
  assert.equal(await page.locator('[title="tile · 2"] canvas').count(), 0);
  await select("stage");
  await ink("tile · 1", 9, 5);
  await ink("tile · 3", 55, 5);
  await page
    .locator("#rows")
    .evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await ink("tile · 50", 55, 5);
  assert.equal(await page.locator('[title="tile · 1"] canvas').count(), 0);
  await page.getByTitle("tile · 50", { exact: true }).click();
  await ink("tile · 50", 55, 5);
  await select("");
  assert.equal(await page.locator("#rows canvas").count(), 0);
  await click("projects");
}
