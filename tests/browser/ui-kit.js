// Run with node tests/browser/ui-kit.js against an isolated editor.
import { studio } from "../../apps/desktop/server.js";
import { once } from "node:events";
// Reference — AS3 Figma, Workspaces 9:1186 and component pages 17–42.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const targets = {
  Projects: [896, 540],
  Edit: [1512, 960],
  Header: [1512, 56],
  Tools: [56, 648],
  Canvas: [1128, 648],
  Inspector: [328, 648],
  Timeline: [1512, 256],
  Selection: [362, 86],
  Library: [328, 648],
  "Library symbol": [252, 194],
  "Convert to symbol": [440, 408],
  Transport: [1512, 52],
  Rail: [48, 648],
  "Actions · AS3": [1050, 540],
  "Frame audio": [600, 486],
  Assistant: [440, 904],
  Composer: [400, 110],
  "Import Figma": [440, 276],
  Publish: [440, 276],
  "Test Movie": [896, 506],
  "New project": [440, 276],
  "Pair binary FLAs": [440, 276],
};
const browser = await chromium.launch(
  process.env.CHROME_BIN
    ? { executablePath: process.env.CHROME_BIN }
    : { channel: "chrome" },
);
const page = await browser.newPage({ viewport: { width: 1512, height: 960 } });
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (id) => page.click("#" + id);
const esc = async () => {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(170);
};
async function shot(name, selector) {
  const item = page.locator(selector).first();
  await item.waitFor();
  await page.waitForFunction(
    ({ selector, size }) => {
      const e = document.querySelector(selector);
      return e.offsetWidth === size[0] && e.offsetHeight === size[1];
    },
    { selector, size: targets[name] },
  );
  const framed = await item.evaluate((e) =>
    [...e.querySelectorAll("button,input,select,textarea,summary")]
      .filter(
        (c) =>
          c.offsetWidth &&
          !c.closest("#art") &&
          [
            getComputedStyle(c).outlineWidth,
            getComputedStyle(c).borderWidth,
          ].some((w) => parseFloat(w) > 0),
      )
      .map((c) => c.id || c.className),
  );
  assert.deepEqual(framed, [], name);
}

const server = studio().listen(0, "127.0.0.1");
await once(server, "listening");
try {
  await page.goto(
    "http://127.0.0.1:" +
      server.address().port +
      "/#" +
      server.capability,
  );
  await page.waitForFunction(() => !document.body.inert);
  await page.evaluate(() => document.fonts.ready);
  await shot("Projects", ".chooser");
  assert.deepEqual(await page.locator("#examplesPane button:visible").evaluateAll(
    buttons => buttons.map(button => button.id)
  ), ["orbit", "pulse", "ink", "airtime"]);
  await page.locator("#airtime img").evaluate(image => image.decode());
  await click("pairFla");
  await shot("Pair binary FLAs", "#pairDialog");
  await esc();
  await click("station");
  await page.locator(".layerHead button").filter({ hasText: "train" }).click();
  for (let [n, s] of Object.entries({
    Edit: "#work",
    Header: "header",
    Tools: "nav",
    Canvas: ".desk",
    Inspector: "aside",
    Timeline: ".timeline",
    Selection: "#selection",
  }))
    await shot(n, s);
  await click("libraryTab");
  await shot("Library", "aside");
  await page.locator("#library button").first().click({ button: "right" });
  await shot("Library symbol", "#libraryMenu");
  const popup = page.getByRole("dialog", { name: "Library symbol" });
  assert.equal(await popup.locator("#libraryTitle").innerText(), "light");
  assert.deepEqual(await popup.locator("button:visible").allInnerTexts(),
    ["Duplicate symbol", "Copy symbol", "Cancel", "Edit"]);
  assert.ok(await popup.evaluate(menu => menu.scrollHeight <= menu.clientHeight));
  await esc();
  await click("convert");
  await shot("Convert to symbol", "#symbolDialog");
  await esc();
  await click("propertiesTab");
  await click("timeToggle");
  await shot("Transport", ".timeline");
  await click("timeToggle");
  await click("dockToggle");
  await shot("Rail", "aside");
  await click("dockToggle");
  for (let [id, n, s] of [
    ["actions", "Actions · AS3", "#code"],
    ["audio", "Frame audio", "#soundDialog"],
    ["ask", "Assistant", "#assistant"],
  ]) {
    await click(id);
    await shot(n, s);
    if (id == "ask") await shot("Composer", ".composer");
    await esc();
  }
  {
    for (let [id, n, s] of [
      ["kit", "Import Figma", "#kitDialog"],
      ["publish", "Publish", "#publishDialog"],
      ["test", "Test Movie", "#movie"],
    ]) {
      await click(id);
      if (id == "test")
        await page.waitForSelector("#movie iframe:visible", { timeout: 25000 });
      await shot(n, s);
      await esc();
    }
    await click("projects");
    await click("blank");
    await shot("New project", "#newDialog");
  }

  await esc();
  await click("station");
  for (let width of [900, 1024, 1280, 1340, 1341, 1366, 1400, 1440, 1479, 1480, 1512, 1920]) {
    await page.setViewportSize({
      width,
      height: Math.max(720, Math.round(width * 0.58)),
    });
    await page.waitForTimeout(250);
    let overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "header,.timeline>.bar,.desk>.bar,aside>.dockHead",
        ),
      ].map((b) => b.scrollWidth - b.clientWidth),
    );
    assert.deepEqual(overflow, [0, 0, 0, 0], "Overflow at " + width);
    if (width === 900) {
      await click("timeToggle");
      await page.waitForTimeout(250);
      const visible = await page.locator(".transport button").evaluateAll((buttons) =>
        buttons.every((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(
            box.x + box.width / 2, box.y + box.height / 2,
          ));
        }),
      );
      assert.ok(visible, "Collapsed timeline keeps playback controls reachable");
      await click("timeToggle");
    }
  }

  await page.setViewportSize({ width: 1512, height: 960 });
  for (const [selector, duration] of [
    ["#work", "0.2s"],
    ["#save", "0.15s"],
    ["#assistant", "0.14s"],
    ["#code", "0.14s"],
  ]) {
    const first = await page
      .locator(selector)
      .evaluate((e) => getComputedStyle(e).transitionDuration.split(",")[0]);
    assert.equal(first, duration, selector);
  }
  await click("ask");
  assert.equal(
    await page
      .locator("#assistant")
      .evaluate((el) => getComputedStyle(el).transitionDuration),
    "0.36s",
  );
  await esc();
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const id of ["ask", "actions", "dockToggle"]) {
    await click(id);
    assert.equal(
      await page.evaluate(() => document.getAnimations().length),
      0,
      id,
    );
    if (id !== "dockToggle") await esc();
  }
  assert.deepEqual(errors, []);
  console.log(
    Object.keys(targets).length +
      " surfaces, 12 viewport widths, border and motion checks passed.",
  );
} finally {
  server.close();
  await browser.close();
}
