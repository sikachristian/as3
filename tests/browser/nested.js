import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { instrument } from "../collect.js";
import { serve } from "../../packages/preview/server.js";
import { once } from "node:events";

export async function nested(map) {
  const server = serve().listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/player.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: instrument("dist/player.js", "packages/runtime/index.js"),
      }),
    );
    await page.goto("http://127.0.0.1:" + server.address().port);
    assert.deepEqual(errors, []);
    const state = await page.evaluate(async () => {
      const { player } = await import("./app.js");
      player.pause();
      const { east, west } = player.root;
      east.gotoAndStop("hold");
      west.gotoAndStop(7);
      const result = [
        east.currentFrame,
        east.hand.x,
        east.hand.tip.alpha,
        east.hand.currentFrame,
        west.currentFrame,
        west.hand.x,
        west.hand.currentFrame,
        east.hand.parent === east,
        east.hand.root === player.root,
      ];
      player.destroy();
      return result;
    });
    assert.deepEqual(state, [1, 36, 0.75, 3, 7, 52, 4, true, true]);
    map.merge(await page.evaluate(() => window.__coverage__));
  } finally {
    await browser.close();
    server.close();
  }
}
