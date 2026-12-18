// Run from the repository root after setup with node tests/browser/interactive.js.
import assert from "node:assert/strict";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";

const temp = mkdtempSync(join(tmpdir(), "eras-interactive-"));
const server = studio({}).listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch(
  process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" },
);
try {
  const page = await browser.newPage({ viewport: { width: 1512, height: 990 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(
    "http://127.0.0.1:" +
      server.address().port +
      "/#" +
      server.capability,
  );
  await page.waitForFunction(() => !document.body.inert);
  await page.selectOption("#collection", "motion");
  for (const name of ["Pip", "Peek", "Relay", "Switchboard"]) {
    const project = JSON.parse(readFileSync("examples/" + name + ".as3studio"));
    const source = readFileSync("examples/interactive/" + name + ".as", "utf8");
    assert.equal(source.trim(), project.actions[1].trim());
    await page.click("#" + name.toLowerCase());
    await page.waitForSelector("#work:visible");
    assert.equal(await page.inputValue("#name"), name);
    await page.click("#publish");
    const download = page.waitForEvent("download");
    await page.click("#confirmpublish");
    const movie = await browser.newPage({ viewport: { width: 1000, height: 620 } });
    movie.on("pageerror", error => errors.push(error.message));
    await movie.context().setOffline(true);
    await movie.addInitScript(() => {
      window.starts = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.starts.push(args[1]);
        return start.apply(this, args);
      };
    });
    const html = join(temp, name + ".html");
    await (await download).saveAs(html);
    await movie.goto(pathToFileURL(html).href);
    const canvas = movie.locator("canvas").first();
    await canvas.waitFor();
    const pixel = (x, y) => canvas.evaluate(
      (el, [x, y]) => Array.from(el.getContext("2d").getImageData(x, y, 1, 1).data).slice(0, 3),
      [x, y],
    );
    const drag = async (x, y, endX, endY) => {
      await movie.mouse.move(x, y);
      await movie.mouse.down();
      await movie.mouse.move(endX, endY, { steps: 12 });
      await movie.mouse.up();
    };
    const click = (x, y) => movie.mouse.click(x, y);
    const starts = () => movie.evaluate(() => window.starts);
    const settle = () => movie.evaluate(async () => {
      for (let i = 0; i < 26; i++) await new Promise(requestAnimationFrame);
    });
    await settle();
    if (name === "Pip") {
      await drag(805, 149, 771, 115);
      await drag(910, 149, 944, 183);
      await settle();
      assert.deepEqual(await pixel(775, 119), [186, 255, 112]);
      assert.deepEqual(await pixel(940, 179), [186, 255, 112]);
      await click(850, 545);
      await settle();
      assert.deepEqual(await pixel(805, 149), [186, 255, 112]);
    } else if (name === "Peek") {
      const entry = movie.getByRole("textbox");
      await entry.click();
      await entry.pressSequentially("guest@example.org");
      await click(400, 450);
      await settle();
      assert.deepEqual(await pixel(458, 145), [255, 113, 159]);
      await click(645, 450);
      await settle();
      assert.notDeepEqual(await pixel(458, 145), [255, 113, 159]);
      assert.deepEqual(await starts(), []);
      await entry.fill("info@sikahaus.com");
      await settle();
      assert.deepEqual(await starts(), [0]);
      assert.deepEqual(await pixel(807, 90), [106, 241, 185]);
      await entry.press("Enter");
      await click(510, 520);
      assert.equal(await entry.inputValue(), "");
    } else if (name === "Relay") {
      await click(209, 403);
      await drag(320, 245, 500, 245);
      await click(260, 403);
      await click(209, 403);
      await click(371, 403);
      await click(315, 403);
      const offsets = await starts();
      assert.equal(offsets.length, 4);
      assert.equal(offsets[1], 4);
      assert(offsets[2] >= 4);
      assert.equal(offsets[3], 0);
    } else {
      await drag(566, 231, 434, 231);
      await click(178, 166);
      await click(822, 161);
      await click(178, 463);
      await click(500, 530);
      await drag(730, 530, 878, 530);
      await settle();
      assert.deepEqual(await pixel(445, 231), [20, 188, 136]);
      assert.deepEqual(await pixel(196, 166), [68, 91, 250]);
      assert.deepEqual(await pixel(878, 530), [30, 32, 48]);
      assert.deepEqual(await starts(), [0]);
    }
    assert.deepEqual(errors, []);
    await movie.close();
    await page.click("#projects");
    console.log(name, "source, export and offline controls passed");
  }
} finally {
  await browser.close();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
