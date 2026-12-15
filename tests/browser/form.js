import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { instrument } from "../collect.js";
import { serve } from "../../packages/preview/server.js";
import { once } from "node:events";
export async function form(map) {
  const server = serve().listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4500);
    await page.route("**/player.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: instrument("dist/player.js", "packages/runtime/index.js"),
      }),
    );
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByRole("textbox").fill("Ada");
    await page.getByText("Continue").click();
    await page.getByText("Welcome, Ada").waitFor();
    await page.getByText("Edit name").click();
    assert.equal(await page.getByRole("textbox").inputValue(), "Ada");
    await page.getByRole("textbox").fill("Mae");
    await page.getByText("Continue").click();
    await page.getByText("Welcome, Mae").waitFor();
    map.merge(await page.evaluate(() => window.__coverage__));
  } finally {
    await browser.close();
    server.close();
  }
}
