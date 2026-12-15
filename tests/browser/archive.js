import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import {
  database,
  issueKey,
  archiveServer,
} from "../../apps/archive/server.js";
import { studio } from "../../apps/desktop/server.js";

const directory = mkdtempSync(join(tmpdir(), "as3-archive-"));
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
let db = database(directory),
  backend = archiveServer(db);
const archive = { url: await listen(backend), key: issueKey(db) };
const other = issueKey(db);
const desktop = studio({ archive }),
  origin = await listen(desktop);
const call = (body, key = archive.key) =>
  fetch(archive.url + "/projects", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify(body),
  });
let browser;
try {
  assert.equal((await call({ action: "list" }, "bad")).status, 401);
  browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  async function mergeBrowserCoverage() {
    if (globalThis.__coverage__) {
      const { default: coverage } = await import("istanbul-lib-coverage");
      const map = coverage.createCoverageMap(globalThis.__coverage__);
      map.merge(await page.evaluate(() => globalThis.__coverage__));
      for (const file of [
        "apps/desktop/editor.js",
        "apps/desktop/gallery.js",
        "apps/desktop/help.js",
        "apps/desktop/workspace.js",
      ]) {
        globalThis.__coverage__[file] = map.fileCoverageFor(file).toJSON();
      }
    }
  }
  if (globalThis.__coverage__) {
    const { instrument } = await import("../collect.js");
    for (const name of ["editor", "gallery", "help", "workspace"]) {
      const path = "apps/desktop/" + name + ".js";
      await page.route("**/" + name + ".js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: instrument(path, path),
        }),
      );
    }
  }
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.setDefaultTimeout(5000);
  const click = (id) => page.click("#" + id);
  async function save(action = () => click("save"), status = 200) {
    const response = page.waitForResponse(
      (r) =>
        r.url() === origin + "/archive" &&
        r.request().postDataJSON().action === "save",
    );
    await action();
    const r = await response;
    assert.equal(r.status(), status, await r.text());
    await page.waitForSelector("#save:enabled");
    return r.json();
  }
  await page.goto(origin);
  assert.equal(
    await page
      .locator("#projectTip, #archiveToggle[title], #save[title]")
      .count(),
    0,
  );
  await click("archiveToggle");
  await page.getByText(/first project/).waitFor();
  await click("examplesToggle");
  await click("station");
  await (await import("./help.js")).checkHelp(page);
  const tip = page.locator(".stageTip:popover-open");
  for (const control of await page
    .locator("#work > nav :is(button,input)")
    .all()) {
    await control.hover();
    await tip.waitFor();
    assert.equal(
      await tip.getAttribute("id"),
      await control.getAttribute("aria-describedby"),
    );
    assert.ok((await tip.boundingBox()).x >= 56);
    assert.ok((await tip.innerText()).length > 25);
  }
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });
  await page.focus('[data-tool="select"]');
  await page.keyboard.press("Tab");
  await tip.waitFor();
  assert.match(await tip.innerText(), /freehand/);
  await page.keyboard.press("Escape");
  await page.fill("#frame", "28");
  await page.press("#frame", "Tab");
  await page.waitForSelector("#art canvas");
  const first = await save();
  const request = { action: "open", id: first.id };
  const { project } = await (await call(request)).json();
  assert.equal(project.initialFrame, 28);
  assert.deepEqual(
    (await (await call({ action: "list" }, other)).json()).entries,
    [],
  );
  assert.equal((await call(request, other)).status, 404);
  const stale = { action: "save", ...first, frame: 1, project };
  assert.equal((await call(stale, other)).status, 409);
  await page.fill("#name", "Night train");
  const update = await save(() => page.keyboard.press("Control+s"));
  assert.equal(first.id, update.id);
  assert.notEqual(first.revision, update.revision);
  assert.equal((await call(stale)).status, 409);
  await page.fill("#frame", "165");
  await page.press("#frame", "Tab");
  await click("saveOptions");
  await click("saveAs");
  await page.fill("#copyName", "Second train");
  const copy = await save(() => click("confirmCopy"));
  assert.notEqual(copy.id, first.id);
  await click("saveOptions");
  const file = page.waitForEvent("download");
  await click("downloadProject");
  assert.equal(
    JSON.parse(readFileSync(await (await file).path())).name,
    "Second train",
  );
  await click("projects");
  await page.waitForSelector("#archiveGrid img");
  assert.equal(await page.locator("#archiveGrid button").count(), 2);
  await page.waitForFunction(() =>
    [...document.querySelectorAll("#archiveGrid img")].every(
      (img) => img.naturalWidth > 0,
    ),
  );
  if (process.env.ARCHIVE_SHOT)
    await page
      .locator(".chooser")
      .screenshot({ path: process.env.ARCHIVE_SHOT });
  backend.close();
  db.close();
  db = database(directory);
  backend = archiveServer(db);
  archive.url = await listen(backend);
  await mergeBrowserCoverage();
  await page.reload();
  await page.getByText("Night train", { exact: true }).click();
  await page.waitForSelector("#work");
  assert.equal(await page.inputValue("#frame"), "28");
  assert.equal((await save()).id, first.id);
  await click("projects");
  await click("restore");
  const resumed = await save();
  assert.equal(resumed.id, first.id);
  assert.equal((await call({ ...stale, ...resumed })).status, 200);
  await save(undefined, 409);
  await page.getByText(/Save failed.*Save As/).waitFor({ state: "attached" });
  await click("projects");
  await click("examplesToggle");
  await click("form");
  await save();
  await click("projects");
  await page.waitForSelector("#archiveGrid img");
  assert.equal(await page.locator("#archiveGrid button").count(), 3);
  assert.equal(
    await page.locator("#archiveGrid button").first().locator("img").count(),
    1,
  );
  assert.equal(await page.locator("#archiveGrid .noPreview").count(), 1);
  for (let i = 0; i < 23; i++)
    assert.equal(
      (await call({ action: "save", project, frame: 1 })).status,
      200,
    );
  await click("archiveToggle");
  await click("moreProjects");
  await page.waitForFunction(
    () => document.querySelectorAll("#archiveGrid button").length === 26,
  );
  assert.equal((await call({ action: "list", offset: -1 })).status, 400);
  assert.equal((await call({ action: "open", id: 42 })).status, 400);
  assert.equal((await call({ ...stale, preview: "bad" })).status, 400);
  assert.equal((await call({ ...stale, frame: 0 })).status, 400);
  assert.equal((await fetch(archive.url)).status, 404);
  const validKey = archive.key;
  archive.key = other;
  await page.locator("#archiveGrid button").first().click();
  await page.getByText(/Open failed/).waitFor();
  archive.key = "";
  await click("archiveToggle");
  await page.getByText(/Couldn’t load/).waitFor();
  archive.key = validKey;
  const url = archive.url;
  archive.url = "http://example.invalid";
  await click("archiveToggle");
  await page.getByText(/Use HTTPS/).waitFor();
  archive.url = url;
  await click("examplesToggle");
  await click("station");
  await click("libraryTab");
  await page.locator("#library button").first().click({ button: "right" });
  await click("libraryEdit");
  assert.equal(await page.locator("#crumbs button").count(), 2);
  const nested = await save();
  const latest = (await (await call({ action: "list" })).json()).entries[0];
  assert.equal(latest.id, nested.id);
  assert.equal(latest.frame, 1);
  assert.match(latest.preview, /^data:image\/webp/);
  const raw = (body) =>
    fetch(url + "/projects", {
      method: "POST",
      body,
      headers: {
        Authorization: "Bearer " + validKey,
        "Content-Type": "application/json",
      },
    });
  assert.equal((await raw("invalid")).status, 400);
  assert.equal((await raw("null")).status, 400);
  assert.equal(
    (
      await fetch(url + "/projects", {
        method: "POST",
        body: "",
        headers: { Authorization: "Bearer " + validKey },
      })
    ).status,
    400,
  );
  assert.equal(
    await page.evaluate(async () => {
      const { thumbnail } = await import("/gallery.js");
      const canvas = document.createElement("canvas");
      const normal = thumbnail(canvas);
      canvas.height = 0;
      return (
        normal?.startsWith("data:image/webp") &&
        thumbnail(canvas) === null &&
        thumbnail({ width: 5, height: 5 }) === null
      );
    }),
    true,
  );
  await mergeBrowserCoverage();
  assert.deepEqual(errors, []);
  console.log("Archive service and Chrome workflow passed");
} finally {
  await browser?.close();
  desktop.close();
  backend.close();
  db.close();
  rmSync(directory, { recursive: true, force: true });
}
