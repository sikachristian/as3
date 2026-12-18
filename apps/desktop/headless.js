import { readFile } from "node:fs/promises";

let busy = false;
export async function renderInChrome(origin, payload, capability) {
  if (busy) throw Error("Another Chrome export is in progress.");
  busy = true;
  let browser;
  try {
    const { chromium } = await import("playwright-core");
    try {
      browser = await chromium.launch({
        channel: "chrome",
        executablePath: process.env.CHROME_BIN,
        headless: true,
        chromiumSandbox: true,
        timeout: 20000,
      });
    } catch {
      throw Error(
        "Chrome could not start. Install Google Chrome or choose the built-in renderer.",
      );
    }
    // Use an isolated profile and the editor's timeline renderer. Never execute project scripts.
    const page = await browser.newPage({
      acceptDownloads: true,
      serviceWorkers: "block",
    });
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed =
        url.origin === origin &&
        (request.method() === "GET" ||
          (request.method() === "POST" && url.pathname === "/export-mp4"));
      return allowed ? route.continue() : route.abort();
    });
    await page.goto(origin + "/#" + capability, {
      waitUntil: "domcontentloaded",
    });
    // Start the listener before rendering. A render failure rejects immediately,
    // and a download timeout also tears down a stalled page in finally.
    await page.exposeFunction("takeRenderJob", () => payload);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 180000 }),
      page.evaluate(
        'import("/editor.js").then(async editor => editor.renderJob(await window.takeRenderJob()))',
      ),
    ]);
    return await readFile(await download.path());
  } finally {
    try {
      await browser?.close();
    } finally {
      busy = false;
    }
  }
}
