import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

export async function timing(post) {
  const response = await post(
    JSON.parse(readFileSync("examples/Timing Lab.as3studio", "utf8")),
  );
  const html = await response.text();
  assert(response.ok, html.slice(0, 600));
  writeFileSync("coverage/Timing Lab.html", html);
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 960, height: 490 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.context().setOffline(true);
    await page.clock.install({ time: new Date("2026-01-02T01:00:00Z") });
    await page.clock.pauseAt(new Date("2026-01-02T01:00:10Z"));
    await page.goto(pathToFileURL("coverage/Timing Lab.html").href);
    await page.locator("canvas").waitFor();
    const snapshot = () =>
      page.evaluate(() =>
        Array.from({ length: 4 }, (_, i) => {
          const ctx = document.querySelector("canvas").getContext("2d");
          const a = ctx.getImageData(
            135 + 230 * i - 59,
            246 - 59,
            118,
            118,
          ).data;
          let x = 0,
            y = 0,
            n = 0;
          for (let j = 0; j < a.length; j += 4)
            if (a[j] === 255 && a[j + 1] === 168) {
              x += (j / 4) % 118;
              y += Math.floor(j / 4 / 118);
              n++;
            }
          if (!n) throw Error("Dial indicator missing");
          return [Math.round(x / n), Math.round(y / n)];
        }),
      );
    const pause = () => page.clock.runFor(350);
    const a = await snapshot();
    await pause();
    const b = await snapshot();
    assert.notDeepEqual(a[0], b[0]);
    assert.deepEqual(a.slice(1), b.slice(1));
    await page.getByText("Play / pause parent").evaluate((b) => b.click());
    await pause();
    await page.getByText("Play / pause clip").evaluate((b) => b.click());
    const c = await snapshot();
    await pause();
    const d = await snapshot();
    assert.deepEqual(c[0], d[0]);
    assert.notDeepEqual(c[1], d[1]);
    assert.deepEqual(c[3], d[3]);
    await page.clock.runFor(1600);
    const e = await snapshot();
    await pause();
    const f = await snapshot();
    assert.deepEqual(e[2], f[2]);
    assert.notDeepEqual(e[1], f[1]);
    await page.getByText("Step parent").evaluate((b) => b.click());
    const g = await snapshot();
    await pause();
    assert.deepEqual(g, await snapshot());
    assert.notDeepEqual(g[1], f[1]);
    await page.screenshot({ path: "coverage/Timing Lab.png" });
    assert.deepEqual(errors, []);
    console.log(
      "All four modes and three controls verified with offline pixel checks",
    );
    const rig = await post(
      JSON.parse(readFileSync("examples/Reach.as3studio", "utf8")),
    );
    const built = await rig.text();
    assert(rig.ok, built.slice(0, 600));
    writeFileSync("coverage/Reach.html", built);
    await page.goto(pathToFileURL("coverage/Reach.html").href);
    const hand = () =>
      page.evaluate(() => {
        const ctx = document.querySelector("canvas").getContext("2d");
        return [
          [192, 190],
          [502, 200],
        ].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0] === 255);
      });
    await page.locator("canvas").waitFor();
    assert.deepEqual(await hand(), [true, false]);
    const stage = await page.locator("canvas").boundingBox();
    const move = async (x, y) =>
      page.mouse.move(
        stage.x + (x * stage.width) / 640,
        stage.y + (y * stage.height) / 400,
      );
    const gold = () =>
      page.evaluate(
        () =>
          document
            .querySelector("canvas")
            .getContext("2d")
            .getImageData(332, 160, 1, 1).data[0],
      );
    await move(180, 190);
    await page.mouse.down();
    await move(320, 160);
    await page.clock.runFor(100);
    assert.equal(await gold(), 255);
    await page.mouse.up();
    await move(420, 200);
    await page.clock.runFor(100);
    assert.equal(await gold(), 255);
    await page.getByText("Return to A").evaluate((b) => b.click());
    await page.clock.runFor(100);
    assert.deepEqual(await hand(), [true, false]);
    await page.getByText("Play / pause").evaluate((b) => b.click());
    await page.clock.runFor(1030);
    assert.deepEqual(await hand(), [false, true]);
    await page.getByText("Return to A").evaluate((b) => b.click());
    await page.clock.runFor(150);
    assert.deepEqual(await hand(), [true, false]);
    await page.screenshot({ path: "coverage/Reach.png" });
    assert.deepEqual(errors, []);
    console.log("Reach IK, timeline and AS3 reset verified offline");
    const workshop = await post(
      JSON.parse(readFileSync("examples/Symbol workshop.as3studio", "utf8")),
    );
    const workshopHtml = await workshop.text();
    assert(workshop.ok, workshopHtml.slice(0, 600));
    writeFileSync("coverage/Symbol workshop.html", workshopHtml);
    await page.setViewportSize({ width: 640, height: 420 });
    await page.goto(pathToFileURL("coverage/Symbol workshop.html").href);
    const red = (x, y) =>
      page
        .locator("canvas")
        .evaluate(
          (el, [x, y]) => el.getContext("2d").getImageData(x, y, 1, 1).data[0],
          [x, y],
        );
    for (let i = 0; i < 3; i++)
      await page.getByText("Add token").evaluate((el) => el.click());
    assert((await red(100, 155)) > 170);
    await page.mouse.move(100, 155);
    await page.mouse.down();
    await page.mouse.move(500, 248, { steps: 8 });
    await page.mouse.up();
    assert((await red(100, 155)) < 65);
    assert((await red(500, 248)) > 170);
    await page.screenshot({ path: "coverage/Symbol workshop.png" });
    await page.getByText("Clear").evaluate((el) => el.click());
    assert((await red(500, 248)) < 65);
    assert.deepEqual(errors, []);
    console.log("Typed library instances created, dragged and cleared offline");
  } finally {
    await browser.close();
  }
}
