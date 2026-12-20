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
  const forged = (capability) =>
    fetch(origin + "/archive", {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(capability && {
          "X-AS3-Studio-Capability": capability,
        }),
      },
      body: JSON.stringify({ action: "list", offset: 0 }),
    });
  assert.equal((await forged()).status, 400);
  assert.equal((await forged("A".repeat(43))).status, 400);
  browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  const modules = ["editor", "editor-commands", "project-chooser", "project-open", "project-save", "stage-preview", "project-state", "project-history", "library", "gallery", "help", "workspace"];
  async function mergeBrowserCoverage() {
    if (globalThis.__coverage__) {
      const { default: coverage } = await import("istanbul-lib-coverage");
      const map = coverage.createCoverageMap(globalThis.__coverage__);
      map.merge(await page.evaluate(() => globalThis.__coverage__));
      for (const name of modules) {
        const file = "apps/desktop/" + name + ".js";
        if (!map.files().includes(file)) continue;
        globalThis.__coverage__[file] = map.fileCoverageFor(file).toJSON();
      }
    }
  }
  if (globalThis.__coverage__) {
    const { instrument } = await import("../collect.js");
    for (const name of modules) {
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
  await page.addInitScript(() => {
    if (window !== window.top || location.protocol !== "http:") return;
    Object.defineProperty(navigator, "platform", {
      value: sessionStorage.length ? "MacIntel" : "Linux x86_64",
    });
    sessionStorage.setItem("platformCheck", "1");
  });
  const locked = await browser.newPage();
  await locked.goto(origin);
  await locked.getByText(/Relaunch Studio/).waitFor();
  await locked.close();
  await page.goto(origin + "/#" + desktop.capability);
  await page.waitForFunction(() => !document.body.inert);
  assert.equal(page.url(), origin + "/");
  // Neither reads nor POSTs to a different local service may carry the key.
  const probe = archive.url + "/probe";
  await page.route(probe, (route) =>
    route.fulfill({ headers: { "Access-Control-Allow-Origin": origin }, body: "ok" }),
  );
  const [read, foreign] = await Promise.all([
    page.waitForRequest(origin + "/examples"),
    page.waitForRequest(probe),
    page.evaluate(async (url) => {
      await fetch("/examples");
      await fetch(new Request(url, { method: "POST", body: "probe" }));
    }, probe),
  ]);
  for (const request of [read, foreign])
    assert.equal(await request.headerValue("x-as3-studio-capability"), null);
  await page.unroute(probe);

  await page.locator("#shortcutGroups section").first().waitFor({ state: "attached" });
  assert.match(await page.locator("#shortcutGroups").textContent(), /Ctrl/);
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
  // Capture the draft only after the first editor load and its initial autosave.
  await page.waitForSelector("#art canvas");
  await (await import("./help.js")).checkHelp(page);
  await click("allStageTools");
  await page.mouse.move(80, 50);
  // A pending hover must not display a tip after the control disappears.
  const pencil = page.locator('[data-tool="pencil"]');
  await pencil.evaluate((el) => {
    el.dispatchEvent(
      new PointerEvent("pointerenter", { pointerType: "mouse" }),
    );
    el.hidden = true;
  });
  await page.waitForTimeout(400);
  await pencil.evaluate((el) => {
    el.hidden = false;
    el.dispatchEvent(
      new PointerEvent("pointerenter", { pointerType: "touch" }),
    );
  });
  await page.waitForTimeout(400);
  assert.equal(await page.locator(".stageTip:popover-open").count(), 0);
  const tip = page.locator(".stageTip:popover-open");
  for (const control of await page
    .locator("#work > nav > [aria-describedby]")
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
  await page.mouse.move(80, 50);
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
  await page.waitForFunction(() => !document.body.inert);
  assert.equal(page.url(), origin + "/");
  await page.locator("#shortcutGroups section").first().waitFor({ state: "attached" });
  assert.match(await page.locator("#shortcutGroups").textContent(), /⌘/);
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
  // Exercise the copy-name fallback with a synchronized Graphic and a
  // temporarily unavailable canvas in the isolated preview renderer.
  const load = async (name) => {
    const data = structuredClone(project);
    data.name = name;
    data.scene.symbols[data.scene.root].children[1].sync = "loop";
    await page.setInputFiles("#file", {
      name: "sample.as3studio",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.waitForFunction(() => !document.getElementById("file").disabled);
    assert.equal(await page.inputValue("#name"), name);
  };
  await load("Synchronized");
  if (await page.locator("#assets").isHidden()) await click("libraryTab");
  await page.locator("#library button").first().click({ button: "right" });
  await click("libraryEdit");
  await page.keyboard.press("Control+Shift+s");
  await page.fill("#copyName", "  ");
  await page.evaluate(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      HTMLCanvasElement.prototype.getContext = context;
      throw Error("Canvas unavailable");
    };
  });
  const fallback = await save(() => click("confirmCopy"));
  assert.equal(await page.inputValue("#name"), "Untitled");
  await page
    .getByText("Saved to projects without a preview", { exact: true })
    .waitFor({ state: "attached" });
  // Hold a save while another file opens. A late reply must not attach
  // the old project's revision to the new session.
  let finish;
  const gate = new Promise((resolve) => {
    finish = resolve;
  });
  const archivePath = origin + "/archive";
  await page.route(
    archivePath,
    async (route) => {
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const posted = page.waitForRequest(archivePath);
  await click("save");
  await posted;
  assert.equal(await page.isDisabled("#save"), true);
  await page.keyboard.press("Control+s");
  await page.locator("#save").evaluate((button) => button.onclick());
  await load("New session");
  finish();
  await page.waitForSelector("#save:enabled");
  assert.notEqual((await save()).id, fallback.id);
  await checkGallery(page);
  await (await import("../archive.js")).checkArchiveLimits(url, validKey, db);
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

async function checkGallery(page) {
  await page.click("#projects");
  await page.waitForSelector("#archiveGrid button");
  // A late list/open response after switching away from Projects must
  // not replace the active pane or surface stale error messages.
  const state = await page.evaluate(async () => {
    const original = window.fetch;
    const el = (id) => document.getElementById(id);
    const list = el("archiveToggle"),
      examples = el("examplesToggle"),
      grid = el("archiveGrid");
    const entry = { name: "", frame: 1, saved: 1234, id: "sample" };
    const success = () => Promise.resolve(Response.json({ entries: [entry] }));
    try {
      window.fetch = success;
      await list.onclick();
      const title = grid.querySelector("b").textContent;
      window.fetch = () => Promise.resolve(Response.json({ project: null }));
      const pending = grid.querySelector("button").onclick();
      examples.click();
      await pending;
      const staleOpen = el("archiveStatus").textContent;
      window.fetch = success;
      const reload = list.onclick();
      examples.click();
      await reload;
      const count = grid.childElementCount;
      window.fetch = () =>
        Promise.resolve(new Response("expired", { status: 500 }));
      const failed = list.onclick();
      examples.click();
      await failed;
      return {
        title,
        staleOpen,
        count,
        status: el("archiveStatus").textContent,
      };
    } finally {
      window.fetch = original;
    }
  });
  assert.deepEqual(state, {
    title: "Untitled",
    staleOpen: "",
    count: 0,
    status: "Loading projects…",
  });
  const thumb = await page.evaluate(async () => {
    const { thumbnail } = await import("/gallery.js");
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;width:300px;height:150px;top:0;left:0";
    host.innerHTML =
      '<canvas style="position:absolute"></canvas><input type="password" style="border-radius:0;text-align:right" value="secret">';
    document.body.append(host);
    const canvas = host.querySelector("canvas");
    const encode = HTMLCanvasElement.prototype.toDataURL;
    try {
      const before = thumbnail(canvas);
      host.querySelector("input").value = "other";
      const after = thumbnail(canvas);
      HTMLCanvasElement.prototype.toDataURL = function () {
        return encode.call(this, "image/png");
      };
      const png = thumbnail(canvas);
      HTMLCanvasElement.prototype.toDataURL = function (format) {
        return format === "image/webp"
          ? "data:image/png;base64,iVBORw0KGgo" + "A".repeat(240000)
          : encode.call(this, format);
      };
      const reduced = thumbnail(canvas);
      const decoded = new Image();
      decoded.src = reduced;
      await decoded.decode();
      HTMLCanvasElement.prototype.toDataURL = () =>
        "data:image/png;base64,AA==";
      return [
        before?.startsWith("data:image/webp"),
        before === after,
        png?.startsWith("data:image/png;base64,iVBORw0KGgo"),
        reduced.length <= 240000,
        [decoded.naturalWidth, decoded.naturalHeight],
        thumbnail(canvas),
      ];
    } finally {
      HTMLCanvasElement.prototype.toDataURL = encode;
      host.remove();
    }
  });
  assert.deepEqual(thumb, [true, true, true, true, [150, 75], null]);
}
