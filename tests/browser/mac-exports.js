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

import { renderInChrome } from "../../apps/desktop/headless.js";
export let browserCoverage;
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
    executablePath: process.env.CHROME_BIN,
    viewport: { width: 1440, height: 920 },
  });
  const page = await context.newPage();
  if (globalThis.__coverage__) {
    const { instrument } = await import("../collect.js");
    for (const name of ["pwa.js", "editor.js", "publishing.js", "project-open.js", "project-state.js", "actions.js", "zip.js", "webm.js"]) {
      const id = "apps/desktop/" + name;
      const body = instrument(id, id);
      await page.route("**/" + name, (route) =>
        route.fulfill({ contentType: "text/javascript", body }),
      );
    }
  }
  page.setDefaultTimeout(10000);
  await page.goto(origin + "/#" + editor.capability);
  await page.waitForFunction(() => !document.body.inert);

  for (const [id, format, codec] of [
    ["orbit", "mp4", "h264"],
    ["pulse", "webm", "vp8"],
  ]) {
    await page.click("#" + id);
    await page.click("#publish");
    await page.selectOption("#webTarget", "pwa");
    // Publishing can spend up to 45 seconds in the compiler before ZIP creation.
    const zip = page.waitForEvent("download", { timeout: 50000 });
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
    // Allow the renderer its own three-minute deadline. Surface server errors
    // immediately instead of waiting for a download that will never start.
    const timeout = 190000;
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout }),
      page.waitForResponse(origin + "/chrome-render", { timeout }).then(async (res) => {
        if (!res.ok()) assert.fail(await res.text());
      }),
      page.click("#movieRender"),
    ]);
    const movie = await download.path();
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
  const project = await (await fetch(origin + "/orbit")).json();
  const job = { project, first: 1, count: 1, format: "mp4", ms: 33 };
  const binary = process.env.CHROME_BIN;
  try {
    process.env.CHROME_BIN = join(temp, "missing-browser");
    const pending = renderInChrome(origin, job, editor.capability);
    await assert.rejects(
      renderInChrome(origin, job, editor.capability),
      /in progress/,
    );
    await assert.rejects(pending, /Chrome could not start/);
  } finally {
    if (binary) process.env.CHROME_BIN = binary;
    else delete process.env.CHROME_BIN;
  }
  const render = (options) =>
    page.evaluate(async (data) => {
      await (await import("/editor.js")).renderJob(data);
    }, options);
  await page.click("#orbit");
  await page.locator("#work").waitFor();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("flashERAS-export")),
  );
  await page.locator("#movieOptions").waitFor();
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const { pwaFiles } = await import("/pwa.js");
    const files = await pwaFiles(" ", "", null);
    if (
      JSON.parse(
        new TextDecoder().decode(
          files.find((f) => f[0] === "manifest.webmanifest")[1],
        ),
      ).name !== "flashERAS"
    )
      throw Error("Expected fallback app name");
  });
  await page.route("**/chrome-render", (route) =>
    route.fulfill({ status: 400, body: "Renderer unavailable" }),
  );
  await page.click("#exportMp4", { button: "right" });
  await page.check("#chromeRender");
  await page.click("#movieRender");
  await page.getByText(/Chrome export failed.*Renderer unavailable/).waitFor();
  await page.route("**/compile", (route) =>
    route.fulfill({ body: "<html></html>" }),
  );
  await page.evaluate(() => {
    window.encodeBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = () => {
      throw Error("Cannot encode icon");
    };
  });
  await page.click("#publish");
  await page.selectOption("#webTarget", "pwa");
  await page.click("#confirmpublish");
  await page.getByText(/PWA export failed.*Cannot encode icon/).waitFor();
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.encodeBlob;
  });
  const [, form] = await (await fetch(origin + "/examples")).json();
  await assert.rejects(
    render({ ...job, project: form, format: "webm" }),
    /WebM needs canvas layers/,
  );
  await assert.rejects(
    render({ ...job, count: 2001, format: "gif" }),
    /Reduce the GIF/,
  );
  await assert.rejects(
    render({ ...job, count: 2001, format: "mov" }),
    /Reduce the MOV/,
  );
  const gif = await fetch(origin + "/chrome-render", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "X-AS3-Studio-Capability": editor.capability,
    },
    body: JSON.stringify({ ...job, format: "gif", count: 2, ms: 70 }),
  });
  assert.equal(gif.status, 200);
  assert.equal(
    Buffer.from(await gif.arrayBuffer())
      .subarray(0, 3)
      .toString(),
    "GIF",
  );
  const linked = structuredClone(project);
  linked.scene.symbols.film = {
    frames: 1,
    kind: "video",
    videoSource: "missing.webm",
    w: 10,
    h: 10,
  };
  await assert.rejects(
    render({ ...job, project: linked }),
    /Relink missing video/,
  );
  await page.click("#exportMp4", { button: "right" });
  await page.check("#chromeRender");
  await page.click("#movieRender");
  await page.getByText(/Missing linked video missing.webm/).waitFor();
  if (globalThis.__coverage__) {
    browserCoverage = JSON.parse(
      await page.evaluate(() => JSON.stringify(window.__coverage__)),
    );
  }
} finally {
  await context?.close();
  web.close();
  editor.close();
  rmSync(temp, { recursive: true, force: true });
}
