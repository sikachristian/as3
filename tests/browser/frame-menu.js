import assert from "node:assert/strict";
export async function checkFrameMenu(page, upload, click) {
  const scene = {
    version: 1,
    width: 240,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 8,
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
  const cell = (n) => page.getByTitle("tile · " + n, { exact: true });
  const menu = (n) => cell(n).click({ button: "right" });
  const command = (name) =>
    page
      .locator("#frameMenu")
      .getByRole("button", { name, exact: true })
      .click();
  await menu(5);
  await command("Insert keyframe");
  assert.equal(await cell(5).textContent(), "◆");
  await menu(5);
  await command("Clear keyframe");
  assert.equal(await cell(5).textContent(), "");
  await menu(5);
  await page.check("#spanSelection");
  await command("Cancel");
  await cell(4).click();
  assert.equal(await page.locator(".keySelected").count(), 6);
  await menu(6);
  await command("Copy frames");
  assert.match(await page.locator("#note").textContent(), /Copied 6/);
  await menu(1);
  await page.uncheck("#spanSelection");
  await command("Remove frame");
  assert.equal(await cell(8).count(), 0);
  await click("undo");
  await cell(4).click();
  assert.equal(await page.locator(".keySelected").count(), 1);
  await click("projects");
}
