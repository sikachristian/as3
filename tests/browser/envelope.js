import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkEnvelope(page, upload, click, download) {
  await click("blank");
  await click("audio");
  await page.setInputFiles("#soundFile", {
    name: "Envelope.wav",
    mimeType: "audio/wav",
    buffer: wave(),
  });
  await page.getByText(/Envelope.wav.*1.00 s/).waitFor();
  const canvas = page.locator("#wave");
  const ready = () =>
    page.locator("#soundDialog").evaluate(async (el) => {
      await Promise.all(
        el.getAnimations().map((animation) => animation.finished),
      );
    });
  await ready();
  const drag = async (x, y, toX, toY, cancel = false) => {
    const box = await canvas.boundingBox();
    const at = (u, v) =>
      page.mouse.move(box.x + box.width * u, box.y + box.height * v);
    await at(x, y);
    await page.mouse.down();
    await at(toX, toY);
    if (cancel) await canvas.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const point = async (x, y) => {
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  };
  const near = (n, target, tol = 0.005) =>
    assert.ok(Math.abs(n - target) < tol, n + " expected near " + target);
  const read = async (id) => Number(await page.inputValue("#sound-" + id));
  const gain = async (key, n) =>
    Number(
      await page
        .getByLabel(key + " percent " + n, { exact: true })
        .inputValue(),
    );
  const count = () => page.locator("#soundPoints button").count();
  // Click the center away from an edge, or issue a secondary pointer event.
  await point(0.5, 0.5);
  await canvas.dispatchEvent("pointerdown", { button: 2, isPrimary: true });
  await page.fill("#sound-end", "0");
  await point(0.5, 0.25);
  assert.equal(await page.inputValue("#sound-effect"), "none");
  await page.fill("#sound-end", "1");
  await drag(0.007, 0.5, 0.2, 0.5);
  near(await read("start"), 0.2);
  await click("soundFrames");
  await drag(0.993, 0.5, 0.8, 0.5);
  near(await read("end"), 19.2, 0.1);
  await click("soundSeconds");
  await drag(0.2, 0.5, 0.4, 0.5, true);
  near(await read("start"), 0.2);
  near(await read("end"), 0.8);
  await point(0.1, 0.2);
  await point(0.9, 0.8);
  assert.equal(await count(), 2);
  await page.selectOption("#sound-effect", "ltr");
  await point(0.5, 0.29);
  assert.equal(await page.inputValue("#sound-effect"), "custom");
  assert.equal(await count(), 3);
  near(await gain("Left", 2), 29, 3);
  near(await gain("Right", 2), 50, 1);
  await drag(0.2, 0.07, 0.25, 0.225);
  assert.equal(await gain("Time", 1), 0);
  near(await gain("Left", 1), 50, 3);
  // The zoomed viewport is centered on 0.5 seconds. Drag the lower point
  // to a new time while leaving the upper level unchanged.
  await click("soundZoomIn");
  await drag(0.5, 0.77, 0.65, 0.85);
  near(await gain("Time", 2), 75, 1);
  near(await gain("Right", 2), 74, 3);
  near(await gain("Left", 2), 29, 3);
  await drag(0.65, 0.85, 0.58, 0.72, true);
  near(await gain("Time", 2), 75, 1);
  await click("soundZoomOut");
  await point(0.34, 0.2);
  assert.equal(await count(), 4);
  await drag(0.34, 0.2, 0.35, -0.12);
  assert.equal(await count(), 3);
  for (const x of [0.27, 0.34, 0.41, 0.48, 0.55, 0.6]) await point(x, 0.8);
  assert.equal(await count(), 8);
  assert(await page.isDisabled("#soundAdd"));
  for (const x of [0.27, 0.34, 0.41, 0.48, 0.55]) await drag(x, 0.8, x, 1.15);
  assert.equal(await count(), 3);
  await click("assignSound");
  const project = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const cue = project.scene.symbols[project.scene.root].cues[1];
  near(cue.start, 0.2);
  near(cue.end, 0.8);
  near(cue.envelope[1][0], 0.75, 0.01);
  near(cue.envelope[1][1], 0.29, 0.03);
  near(cue.envelope[1][2], 0.74, 0.03);
  await click("projects");
  await upload(project);
  await click("audio");
  await ready();
  assert.equal(await count(), 3);
  near(await gain("Right", 2), 74, 3);
  await drag(0.65, 0.85, 0.6, 0.71);
  near(await gain("Right", 2), 29, 3);
  await page.check("#sound-guide");
  await click("assignSound");
  await click("audio");
  assert(await page.isChecked("#sound-guide"));
  near(await gain("Right", 2), 29, 3);
  await page.keyboard.press("Escape");
  await click("projects");
}
