import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export async function checkVideo(page, upload, click, download) {
  const doc = {
    name: "Video",
    scene: {
      version: 1,
      width: 80,
      height: 40,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["circle", 40, 20, 18, "#0000ff"]],
          children: [],
        },
      },
    },
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  await upload(doc);
  if (await page.locator("#assets").isHidden()) await click("libraryTab");
  const movie = await readFile("coverage/animation.webm");
  const select = (name, buffer = movie) =>
    page.setInputFiles("#videoFile", { name, mimeType: "video/webm", buffer });
  await click("importVideo");
  await select("invalid.webm", Buffer.alloc(2));
  await page.getByText(/Unreadable or unsupported video/).waitFor();
  await page.evaluate(() => {
    window.sizeDescriptor = Object.getOwnPropertyDescriptor(
      HTMLVideoElement.prototype,
      "videoWidth",
    );
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
      get: () => 100000,
      configurable: true,
    });
  });
  await select("huge.webm");
  await page.getByText(/Use a shorter clip/).waitFor();
  await page.evaluate(() => {
    Object.defineProperty(
      HTMLVideoElement.prototype,
      "videoWidth",
      window.sizeDescriptor,
    );
    window.realEncode = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = () =>
      "data:," + "x".repeat(3500001);
  });
  await select("dense.webm");
  await page.getByText(/Video exceeds local/).waitFor();
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toDataURL = function () {
      const label = document.getElementById("label");
      label.value = "opening";
      label.dispatchEvent(new Event("change"));
      HTMLCanvasElement.prototype.toDataURL = window.realEncode;
      return this.toDataURL();
    };
  });
  await select("changed.webm");
  await page.getByText(/timeline changed during import/).waitFor();
  await select("animation.webm");
  await page.getByText(/Embedded 12 silent/).waitFor();
  assert.equal(await page.locator('#library [data-kind="Video"]').count(), 1);
  const color = (target = page.locator("#art canvas")) =>
    target.evaluate((el) =>
      [10, 50].map(
        (x) => el.getContext("2d").getImageData(x, 10, 1, 1).data[0] > 180,
      ),
    );
  assert.deepEqual(await color(), [true, false]);
  await page.fill("#frame", "8");
  await page.press("#frame", "Tab");
  assert.deepEqual(await color(), [false, true]);
  const first = await reveal(
    page,
    page.getByLabel("First frame", { exact: true }),
  );
  await first.fill("10");
  await first.press("Tab");
  await (
    await reveal(page, page.getByText("Replace video…", { exact: true }))
  ).click();
  await page.evaluate(() => {
    window.durationDescriptor = Object.getOwnPropertyDescriptor(
      HTMLMediaElement.prototype,
      "duration",
    );
    Object.defineProperty(HTMLMediaElement.prototype, "duration", {
      get: () => 0.5,
      configurable: true,
    });
  });
  await select("replacement.webm");
  await page
    .locator('#library [data-kind="Video"]')
    .filter({ hasText: "replacement.webm" })
    .waitFor({ state: "attached" });
  await page.evaluate(() => {
    Object.defineProperty(
      HTMLMediaElement.prototype,
      "duration",
      window.durationDescriptor,
    );
  });
  assert.equal(await first.inputValue(), "6");
  await click("undo");
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const symbol =
    saved.scene.symbols[saved.scene.symbols.app.children[0].symbol];
  assert.equal(symbol.title, "animation.webm");
  assert.equal(symbol.video.length, 12);
  await click("projects");
  const bytes = symbol.video;
  for (const invalid of [null, [], Array(12).fill("")]) {
    symbol.video = invalid;
    const alert = page.waitForEvent("dialog");
    const input = upload(saved);
    const dialog = await alert;
    assert.match(dialog.message(), /Missing video frames for animation.webm/);
    await dialog.accept();
    await input;
  }
  symbol.video = bytes;
  saved.scene.symbols.app.children[0].start = 1;
  saved.actions = { 1: "gotoAndStop(8);" };
  const sampled = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("./player.js");
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const ctx = container.querySelector("canvas").getContext("2d");
    const isRed = () => ctx.getImageData(50, 10, 1, 1).data[0] > 180;
    const start = isRed();
    for (let n = 1; n < 8; n++) player.step();
    const later = isRed();
    player.root.gotoAndStop(1);
    player.redraw();
    const reset = isRed();
    player.destroy();
    return [start, later, reset];
  }, saved.scene);
  assert.deepEqual(sampled, [false, true, false]);
  await upload(saved);
  await page.waitForFunction(
    () =>
      document.getElementById("frame").value === "1" &&
      !document.getElementById("work").hidden,
  );
  await page.locator("#art canvas").waitFor();
  assert.deepEqual(await color(), [true, false]);
  // Exercise expiry without keeping the page open for five minutes.
  await page.evaluate(() => {
    const schedule = window.setTimeout;
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 300000) return schedule(callback, delay, ...args);
      window.setTimeout = schedule;
      window.expirePreview = callback;
      return 0;
    };
  });
  const exported = await download("publish");
  await page.locator("#note a").waitFor();
  await page.evaluate(() => window.expirePreview());
  assert.equal(await page.locator("#note a").count(), 0);
  await exported.saveAs("coverage/video.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/video.html").href);
    assert.deepEqual(await color(offline.locator("canvas")), [false, true]);
  } finally {
    await offline.close();
  }
  await click("projects");
  doc.scene.symbols.app.art = [];
  await upload(doc);
  const library = async () => {
    if (await page.locator("#assets").isHidden()) await click("libraryTab");
  };
  await library();
  await page.check("#linkVideo");
  await click("importVideo");
  await select("linked.webm");
  await page.getByText(/Linked linked.webm/).waitFor();
  assert.deepEqual(await color(), [true, false]);
  // Check both ends of a linked clip and scrub back before saving.
  for (const n of [12, 1]) {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
    assert.deepEqual(await color(), [n === 1, n === 12]);
  }
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const videoOf = (data) =>
    data.scene.symbols[data.scene.symbols.app.children[0].symbol];
  // Render jobs need decoded frames even when the saved file references external media.
  await page.route("**/chrome-render", route=>route.fulfill({status:400,body:"Probe complete"}), {times:1});
  const sent=page.waitForRequest("**/chrome-render");
  await page.click("#exportMp4",{button:"right"});
  await page.check("#chromeRender");
  await page.click("#movieRender");
  const videoJob = videoOf((await sent).postDataJSON().project);
  assert.equal(videoJob.videoSource,undefined);
  assert.equal(videoJob.video.length,12);
  await page.getByText(/Chrome export failed.*Probe complete/).waitFor();
  const external = await save();
  assert.deepEqual(external.scene.symbols.app.art, [
    ["rect", 0, 0, 80, 40, "#ffffff"],
  ]);
  assert.equal(videoOf(external).videoSource, "linked.webm");
  assert.equal(videoOf(external).video, undefined);
  await click("projects");
  await upload(external);
  await page.getByText(/Missing linked video linked.webm/).waitFor();
  for (const id of ["sheet", "videoExport", "mp4Export"]) {
    await (await reveal(page, page.locator("#" + id))).click();
    await page.getByText(/Missing linked video linked.webm/).waitFor();
  }
  await click("test");
  assert.equal(await page.locator("#movie").isVisible(), false);
  await library();
  await page
    .locator('#library [data-kind="Missing"]')
    .click({ button: "right" });
  await click("libraryEdit");
  await select("relocated.webm");
  await page.getByText(/Linked relocated.webm/).waitFor();
  assert.deepEqual(await color(), [true, false]);
  assert.equal(videoOf(await save()).videoSource, "relocated.webm");
  const linkedMovie = await download("publish");
  await linkedMovie.saveAs("coverage/linked.html");
  const local = await page.context().browser().newPage();
  try {
    await local.context().setOffline(true);
    await local.goto(pathToFileURL("coverage/linked.html").href);
    await local.waitForFunction(
      () =>
        document
          .querySelector("canvas")
          ?.getContext("2d")
          .getImageData(50, 10, 1, 1).data[0] > 180,
    );
    assert.deepEqual(await color(local.locator("canvas")), [false, true]);
  } finally {
    await local.close();
  }
  await page.locator('#library [data-kind="Linked"]').click();
  await (
    await reveal(
      page,
      page
        .getByText("Relink video…", { exact: true })
        .and(page.locator("#properties button")),
    )
  ).click();
  await select("updated.webm");
  await page.getByText(/Linked updated.webm/).waitFor();
  await (
    await reveal(page, page.getByText("Embed video", { exact: true }))
  ).click();
  const converted = videoOf(await save());
  assert.equal(converted.video.length, 12);
  assert.equal(converted.videoSource, undefined);
  await click("projects");
}
