import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkInk(browser, file) {
  const ink = await browser.newPage({ viewport: { width: 1000, height: 620 } });
  const errors = [];
  ink.on("pageerror", (error) => errors.push(error.message));
  await ink.context().setOffline(true);
  await ink.goto(pathToFileURL(file).href);
  const canvas = ink.locator("canvas");
  await canvas.waitFor({ timeout: 4000 });
  const pixel = async (x, y, color) => {
    const result = await canvas.evaluate(
      async (el, [x, y]) => {
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data);
      },
      [x, y],
    );
    assert.deepEqual(
      result,
      [...color, 255],
      "Ink pixel at " + x + ", " + y + " was " + result,
    );
  };
  const tap = (x, y) => ink.mouse.click(x, y);
  const drag = async (x, y, a, b) => {
    await ink.mouse.move(x, y);
    await ink.mouse.down();
    await ink.mouse.move(a, b, { steps: 6 });
    await ink.mouse.up();
  };
  const cyan = [90, 250, 250],
    red = [255, 105, 94],
    paper = [9, 11, 18];
  const undo = () => tap(735, 40),
    redo = () => tap(830, 40),
    clear = () => tap(935, 40);
  await drag(100, 125, 500, 125);
  await pixel(300, 125, cyan);
  await tap(737, 550);
  await drag(100, 180, 500, 180);
  await pixel(300, 180, red);
  await undo();
  await pixel(300, 180, paper);
  await pixel(300, 125, cyan);
  await redo();
  await pixel(300, 180, red);
  await tap(895, 150); // partial eraser
  await tap(925, 395); // 24 px
  await drag(300, 100, 300, 200);
  await pixel(309, 125, paper);
  await pixel(325, 125, cyan);
  await undo();
  await pixel(300, 125, cyan);
  await clear();
  await pixel(300, 125, paper);
  await pixel(300, 180, paper);
  await undo();
  await pixel(300, 180, red);
  await clear();
  await tap(770, 250); // rectangle
  await tap(800, 395); // 6 px
  await drag(100, 150, 400, 400);
  await tap(740, 490);
  await tap(760, 300); // bucket
  await tap(250, 300);
  await pixel(250, 300, cyan);
  await pixel(100, 300, red);
  await pixel(80, 300, paper);
  await undo();
  await pixel(250, 300, paper);
  await redo();
  await tap(900, 300); // picker
  await tap(100, 300);
  await tap(540, 120);
  await pixel(540, 120, red);
  await tap(900, 250); // circle
  await drag(525, 300, 585, 300);
  await pixel(525, 240, red);
  await pixel(525, 300, paper);
  await clear();
  await tap(760, 195); // line
  await drag(100, 300, 550, 300);
  await pixel(325, 300, red);
  await tap(900, 195); // Bézier
  await drag(250, 300, 250, 140);
  await tap(765, 149); // hide handles
  await pixel(325, 240, red);
  await pixel(325, 300, paper);
  await undo();
  await pixel(325, 300, red);
  await tap(300, 200);
  await redo(); // new edits discard the previous redo branch
  await pixel(325, 300, red);
  await pixel(300, 200, red);
  assert.deepEqual(errors, []);
  await ink.close();
}
