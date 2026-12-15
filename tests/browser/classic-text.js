import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkClassicText(page, upload, click, download) {
  const text = "Place these words on two lines";
  const scene = {
    version: 1,
    width: 480,
    height: 280,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 1,
        art: [["rect", 0, 0, 480, 280, "#ffffff"]],
        children: [
          { name: "title", symbol: "label", x: 8, y: 8 },
          { name: "userName", symbol: "entry", x: 8, y: 128 },
        ],
      },
      label: {
        kind: "output",
        field: "output",
        text,
        w: 160,
        h: 96,
        frames: 1,
        size: 16,
        font: "monospace",
        weight: "400",
        spacing: 0,
      },
      entry: { kind: "input", field: "input", text, w: 180, h: 96, frames: 1 },
    },
  };
  const doc = {
    name: "Classic text",
    scene,
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
  };
  const select = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const control = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const set = async (label, value) => {
    const item = await control(label);
    await item.fill(String(value));
    await item.press("Tab");
  };
  const mode = async (label, v) => (await control(label)).selectOption(v);
  const grip = page.locator("#textGrip");
  const width = async () =>
    Number(await page.getByLabel("Width", { exact: true }).inputValue());
  const lines = (target) =>
    target.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
  const output = page.locator("#art output");
  await upload(doc);
  await select("title");
  assert.ok((await lines(output)) > 1);
  await set("Scale X %", 0);
  await grip.dispatchEvent("pointerdown", { pointerId: 21 });
  await click("undo");
  await grip.dblclick();
  assert.equal(await lines(output), 1);
  const initial = await width();
  assert.ok(initial > 200);
  await set("Tracking", 2);
  assert.ok((await width()) > initial + 45);
  const resize = async (dx, dy, cancel = false) => {
    const box = await grip.boundingBox(),
      x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    if (cancel) await grip.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const tracked = await width();
  await resize(-100, 16, true);
  assert.equal(await width(), tracked);
  await resize(-150, 16);
  assert.ok((await width()) < tracked - 110);
  assert.ok((await lines(output)) > 1);
  await click("undo");
  assert.equal(await lines(output), 1);
  await mode("Field sizing", "fixed");
  await set("Width", 142);
  assert.ok((await lines(output)) > 1);
  await mode("Text selection", "off");
  assert.equal(
    await output.evaluate((el) => getComputedStyle(el).userSelect),
    "none",
  );
  await mode("Text selection", "on");
  await select("userName");
  await mode("Field sizing", "extend");
  assert.ok((await width()) > 180);
  await mode("Entry mode", "password");
  await mode("Entry mode", "nowrap");
  await set("Width", 140);
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  await click("projects");
  await upload(saved);
  await select("title");
  assert.equal(await width(), 142);
  assert.ok((await lines(output)) > 1);
  assert.equal(
    await page.getByLabel("Tracking", { exact: true }).inputValue(),
    "2",
  );
  await click("test");
  const preview = page.frameLocator("iframe");
  const area = preview.locator("textarea");
  await area.waitFor({ timeout: 20000 });
  assert.ok((await lines(preview.locator("output"))) > 1);
  assert.equal(
    await preview
      .locator("output")
      .evaluate((el) => getComputedStyle(el).userSelect),
    "text",
  );
  assert.equal(await area.evaluate((el) => el.wrap), "off");
  await area.focus();
  await page.keyboard.press("ControlOrMeta+a");
  assert.equal(
    await area.evaluate((el) => el.selectionEnd - el.selectionStart),
    text.length,
  );
  await page.click("#movie [data-close]");
  await page.click('[data-tool="output"]');
  await page.locator("#surface").click({ position: { x: 300, y: 100 } });
  assert.equal(
    await page.getByLabel("Field sizing", { exact: true }).inputValue(),
    "extend",
  );
  await click("projects");
}
