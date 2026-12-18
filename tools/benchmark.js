// Run against npm start, in an isolated browser profile. Seek timings exclude paint.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const port = Number(process.argv[2] ?? 4174);
const browser = await chromium.launch(
  process.env.CHROME_BIN
    ? { executablePath: process.env.CHROME_BIN }
    : { channel: "chrome" },
);
try {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:" + port, { waitUntil: "networkidle" });
  const bytes = await page.evaluate(() =>
    performance
      .getEntries()
      .reduce((total, entry) => total + (entry.transferSize || 0), 0),
  );
  // Measure the work deferred from the chooser to the first project open.
  const firstOpen = await page.evaluate(async () => {
    const start = performance.now();
    document.querySelector("#station").click();
    while (!document.querySelector("#art canvas")) {
      if (performance.now() - start > 30000)
        throw Error("Station did not mount a canvas");
      await new Promise(requestAnimationFrame);
    }
    return performance.now() - start;
  });
  await page.waitForSelector(".track > button");
  const project = await page.evaluate(async () => {
    const [doc] = await (await fetch("/examples")).json();
    const root = doc.scene.symbols[doc.scene.root];
    root.frames = 500;
    const keys = Object.fromEntries(
      Array.from({ length: 250 }, (_, x) => [
        2 * x + 1,
        {
          x,
          y: 10,
          visible: true,
          tween: true,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          alpha: 1,
        },
      ]),
    );
    root.children = Array.from({ length: 30 }, (_, i) => ({
      ...root.children[0],
      name: "item" + i,
      keys,
    }));
    return doc;
  });
  await page.setInputFiles("#file", {
    name: "benchmark.as3studio",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.waitForSelector('[title="item29 · 500"]', { state: "attached" });
  const results = await page.evaluate(() => {
    const input = document.querySelector("#frame");
    const times = [];
    for (let n = 2; n <= 12; n++) {
      input.value = n;
      const start = performance.now();
      input.dispatchEvent(new Event("change"));
      times.push(performance.now() - start);
    }
    return {
      cells: document.querySelectorAll(".track > button").length,
      active: document.querySelectorAll(".track > button.active:nth-child(13)")
        .length,
      median: times.sort((a, b) => a - b)[5],
    };
  });
  assert.deepEqual(errors, []);
  assert.equal(results.cells, 15500);
  assert.equal(results.active, 31);
  console.log(
    "Chrome",
    browser.version(),
    "startup",
    Math.round(bytes / 1024),
    "KiB",
  );
  console.log("First Station open to canvas", firstOpen.toFixed(1), "ms");
  console.log(
    "Median synchronous seek over 11 changes on 15,500 cells",
    results.median.toFixed(1),
    "ms",
  );
} finally {
  await browser.close();
}
