import {readFile} from "node:fs/promises";

let busy = false;
export async function renderInChrome(origin, payload) {
  if (busy) throw Error("Another Chrome export is in progress.");
  busy = true;
  let browser;
  try {
    const {chromium} = await import("playwright-core");
    try {
      browser = await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,timeout:20000});
    } catch {
      throw Error("Chrome could not start. Install Google Chrome or choose the built-in renderer.");
    }
    // Use an isolated profile and the editor's timeline renderer. Never execute project scripts.
    const page = await browser.newPage({acceptDownloads:true,serviceWorkers:"block"});
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = url.origin === origin && (request.method() === "GET" ||
        (request.method() === "POST" && url.pathname === "/export-mp4"));
      return allowed ? route.continue() : route.abort();
    });
    await page.goto(origin + "/", {waitUntil:"domcontentloaded"});
    const file = page.waitForEvent("download",{timeout:180000});
    file.catch(()=>{});
    const timer = setTimeout(()=>browser.close().catch(()=>{}),180000);
    try {
      await page.evaluate(async data => (await import("/editor.js")).renderJob(data),payload);
      const download = await file;
      const path = await download.path();
      if (!path) throw Error("Chrome export failed.");
      return await readFile(path);
    } finally {
      clearTimeout(timer);
    }
  } finally {
    await browser?.close().catch(()=>{});
    busy = false;
  }
}
