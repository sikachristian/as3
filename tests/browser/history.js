import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkHistory(page, upload, click, download) {
  const project = {
    name: "Initial",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 440,
      height: 280,
      fps: 24,
      symbols: {
        app: {
          frames: 4,
          children: [],
          art: [["rect", 0, 0, 440, 280, "#ffffff"]],
        },
      },
    },
  };
  const steps = page.locator("#historySteps button");
  const count = () => page.innerText("#historyCount");
  const selected = () =>
    page.locator('#historySteps [aria-current="step"]').getAttribute("title");
  const slider = page.locator("#historySlider");
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const read = async () => (await save()).scene.symbols.app;
  const set = async (el, value) => {
    await el.fill(value);
    await el.press("Tab");
  };
  const name = page.locator("#name");
  const drag = async (x, y, dx, dy) => {
    const r = await page.locator("#surface").boundingBox();
    const move = (x, y) =>
      page.mouse.move(r.x + (x * r.width) / 440, r.y + (y * r.height) / 280);
    await move(x, y);
    await page.mouse.down();
    await move(x + dx, y + dy);
    await page.mouse.up();
  };
  await upload(project);
  await click("historyToggle");
  assert.equal(await count(), "0 / 0");
  assert.ok(await slider.isDisabled());
  assert.equal(await steps.count(), 1);
  await steps.first().click();
  await set(name, "Alpha");
  await page.locator('[data-tool="rect"]').click();
  await drag(16, 24, 56, 32);
  assert.equal(await count(), "2 / 2");
  assert.match(await selected(), /Draw rect/);
  await page.locator('[data-tool="select"]').click();
  await drag(32, 40, 24, 32);
  assert.match(await selected(), /Move artwork/);
  const x = await reveal(page, page.getByLabel("X", { exact: true }));
  await set(x, "96");
  assert.match(await selected(), /Set X/);
  await click("extend");
  await set(page.locator("#label"), "middle");
  assert.equal(await count(), "6 / 6");
  assert.match(await selected(), /Set frame label · Frame 2/);
  const final = await read();
  assert.equal(final.children[0].x, 96);
  assert.equal(final.labels.middle, 2);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 960, height: 560 });
  await page.waitForFunction(() => {
    const row = document
      .querySelector('#historySteps [aria-current="step"]')
      .getBoundingClientRect();
    const list = document
      .getElementById("historySteps")
      .getBoundingClientRect();
    return row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
  });
  await page.setViewportSize(viewport);
  await steps.nth(1).click();
  assert.equal(await count(), "1 / 6");
  assert.equal((await read()).children.length, 0);
  assert.equal(await name.inputValue(), "Alpha");
  assert.ok(
    await steps.last().evaluate((el) => +getComputedStyle(el).opacity < 1),
  );
  await slider.press("Home");
  assert.equal(await name.inputValue(), "Initial");
  await slider.press("End");
  assert.deepEqual(await read(), final);
  await click("undo");
  assert.match(await selected(), /Insert frame/);
  assert.equal((await read()).labels.middle, undefined);
  await click("redo");
  assert.deepEqual(await read(), final);
  await steps.nth(2).click();
  assert.equal((await read()).children[0].x, 16);
  await set(name, "Alternative");
  assert.equal(await count(), "3 / 3");
  assert.equal(await steps.count(), 4);
  assert.equal(await page.isDisabled("#redo"), true);
  await click("historyClose");
  assert.ok(await page.locator("#historyPanel").isHidden());
  await set(name, "Latest");
  await click("historyToggle");
  assert.equal(await count(), "4 / 4");
  const limit = page.locator("#historyLimit");
  await set(limit, "1");
  assert.equal(await limit.inputValue(), "100");
  await set(limit, "2");
  assert.equal(await count(), "2 / 2");
  await set(name, "Fresh");
  assert.equal(await count(), "2 / 2");
  await steps.first().click();
  assert.equal(await name.inputValue(), "Alternative");
  await steps.last().click();
  await click("historyClear");
  await click("historyCancel");
  assert.equal(await count(), "2 / 2");
  await click("undo");
  await click("historyClear");
  await click("historyRemove");
  assert.equal(await name.inputValue(), "Latest");
  assert.ok(await page.isDisabled("#undo"));
  assert.ok(await page.isDisabled("#redo"));
  assert.equal(await count(), "0 / 0");
  await set(limit, "100");
  await set(name, "Reopened");
  const saved = await save();
  await click("projects");
  await upload(saved);
  assert.ok(await page.locator("#historyPanel").isHidden());
  await click("historyToggle");
  assert.equal(await count(), "0 / 0");
  assert.equal(await name.inputValue(), "Reopened");
  await click("historyToggle");
  await click("projects");
}
