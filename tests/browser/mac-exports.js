// Run from the project root after setup. Requires Chrome, FFmpeg, ffprobe and unzip.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";

const temp = mkdtempSync(join(tmpdir(), "flashERAS-exports-"));
const editor = studio({});
const web = createServer((req, res) => {
  if (
    !/^\/(orbit|pulse)\/(index\.html|player\.html|sw\.js|manifest\.webmanifest|icon-(192|512)\.png)$/.test(
      req.url,
    )
  )
    return res.writeHead(404).end();
  try {
    const data = readFileSync(join(temp, req.url));
    const mime = {
      js: "application/javascript",
      png: "image/png",
      html: "text/html",
      webmanifest: "application/manifest+json",
    };
    res
      .writeHead(200, { "Content-Type": mime[req.url.split(".").pop()] })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
let context;
try {
  const origin = await listen(editor);
  const site = await listen(web);
  context = await chromium.launchPersistentContext(join(temp, "profile"), {
    channel: "chrome",
    viewport: { width: 1440, height: 920 },
  });
  const page = await context.newPage();
  await page.goto(origin);
  for (const [id, format, codec] of [
    ["orbit", "mp4", "h264"],
    ["pulse", "webm", "vp8"],
  ]) {
    await page.click("#" + id);
    await page.click("#publish");
    await page.selectOption("#webTarget", "pwa");
    const zip = page.waitForEvent("download");
    await page.click("#confirmpublish");
    const path = await (await zip).path();
    execFileSync("unzip", ["-q", path, "-d", join(temp, id)]);
    const app = await context.newPage();
    await app.goto(site + "/" + id + "/index.html");
    await app.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    const canvas = app.frameLocator("iframe").locator("canvas").first();
    await canvas.waitFor();
    const client = await context.newCDPSession(app);
    const { installabilityErrors } = await client.send(
      "Page.getInstallabilityErrors",
    );
    assert.deepEqual(installabilityErrors, []);
    await context.setOffline(true);
    await app.reload();
    await canvas.waitFor();
    const bounds = await canvas.boundingBox();
    const trace = app.waitForEvent("console", (msg) =>
      msg.text().startsWith(id === "orbit" ? "Orbit 1" : "Pulse true"),
    );
    await app.mouse.click(
      bounds.x + bounds.width * 0.845,
      bounds.y + bounds.height * (id === "orbit" ? 0.28 : 0.09),
    );
    await trace;
    await context.setOffline(false);
    await app.close();
    await page.click("#exportMp4", { button: "right" });
    await page.fill("#movieCount", "6");
    await page.check("#chromeRender");
    await page.selectOption("#movieFormat", format);
    const download = page.waitForEvent("download");
    await page.click("#movieRender");
    const movie = await (await download).path();
    const info = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-count_frames",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name,width,height,nb_read_frames",
        "-of",
        "json",
        movie,
      ]),
    );
    assert.deepEqual(info.streams[0], {
      codec_name: codec,
      width: 1000,
      height: 620,
      nb_read_frames: "6",
    });
    await page.click("#projects");
    console.log(id, "offline controls and", format, "passed");
  }
} finally {
  await context?.close();
  web.close();
  editor.close();
  rmSync(temp, { recursive: true, force: true });
}
