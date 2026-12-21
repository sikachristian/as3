// npm run test:languages. Set WEBKIT_BIN for the Mac WebKit launcher.
// CANDY_FLA optionally exercises a user's original binary adventure in place.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright-core";
import { studio, compile } from "../../apps/desktop/server.js";
import { recoverActions } from "../../apps/desktop/legacy-actions.js";
import { binaryAS1, zippedAS2, classicXml } from "../language-fixtures.js";
import { pack } from "../xfl.js";
import { checkCompiledClassic } from "./compiled-classic.js";
import { checkClassicRender } from "./classic-render.js";
import { checkLocalFiles } from "./local-files.js";
import { checkSwf } from "./swf-preview.js";

async function loadPlayer() {
  window.player = (await import(document.querySelector("script").src)).player;
}

async function checkAdventure(movie, mouse) {
  const stopAt = (frame) =>
    movie.waitForFunction(
      (n) => player.root.currentFrame === n && !player.root.isPlaying,
      frame,
      { timeout: 35000 },
    );
  await stopAt(46);
  // Test Movie centers the 550 × 400 Stage inside a resizable iframe.
  const stage = await movie.locator("canvas").first().boundingBox();
  for (const [x, y, frame] of [
    [282, 328, 148],
    [427, 243, 392],
    [471, 31, 212],
    [436, 248, 392],
    [471, 95, 455],
  ]) {
    await mouse.click(
      stage.x + (x * stage.width) / 550,
      stage.y + (y * stage.height) / 400,
    );
    await stopAt(frame);
  }
}

// Exercise the Mac preview path even when the original game is unavailable.
// Keep compilation pending so the test also covers the busy dialog.
async function checkLongPreview({ p, open, click, run, output, close }) {
  const xml = classicXml();
  xml[0][1] = xml[0][1].replace(
    'name="target"',
    'name="target" duration="1039"',
  );
  await open("Long.fla", pack(xml));
  assert.equal(await p.getAttribute("#frame", "max"), "1040");
  await click("fitTimeline");
  await p.fill("#frame", "130");
  await p.press("#frame", "Tab");
  const rows = p.locator("#rows");
  assert(await rows.isVisible());
  for (const id of ["actions", "publish"]) {
    await click(id);
    assert(await rows.isHidden());
    await p.keyboard.press("Escape");
    await rows.waitFor();
  }
  const pending = Promise.withResolvers();
  await p.route(
    "**/compile",
    (route) =>
      pending.promise.then(() =>
        route.fulfill({ status: 400, body: "Preview error" }),
      ),
    { times: 1 },
  );
  const sent = p.waitForRequest("**/compile");
  await click("test");
  await sent;
  assert.match(await p.innerText("#result"), /Compiling/);
  assert(
    await rows.isHidden(),
    "The inactive timeline must leave the render tree",
  );
  pending.resolve();
  await p.locator("#error").filter({ hasText: "Preview error" }).waitFor();
  await p.keyboard.press("Escape");
  await rows.waitFor();
  await run();
  await output("frame ready");
  assert(await rows.isHidden());
  await close();
  await rows.waitFor();
  assert.equal(await p.inputValue("#frame"), "130");
  assert.equal(await p.inputValue("#frameWidth"), "fit");
  await click("fitTimeline");
  await click("projects");
  console.log(
    "Long AS2 timeline, failed compile, Escape, retry and close passed",
  );
}

function verifyArchive() {
  const empty = { scene: {}, legacy: { scripts: [] } };
  assert.equal(recoverActions(empty, 2, []), empty);
  assert.equal(empty.actionScriptVersion, 2);
  const source = {
    scene: {
      root: "scene",
      symbols: { scene: { frames: 3 }, clip: { frames: 2 } },
    },
    actions: {},
    legacy: {
      warnings: [],
      importReport: {},
      scripts: [
        { frame: 1, source: 'trace("first");' },
        { frame: 1, source: 'trace("next");' },
        { frame: 2, source: "play();" },
        { frame: 3, source: "stop();" },
        { frame: 2, source: 'trace("missing");' },
        { kind: "instance", frame: 1, source: "on (press) { play(); }" },
      ],
    },
  };
  recoverActions(source, 1, [
    "scene",
    "scene",
    "clip",
    "clip",
    "missing",
    "scene",
  ]);
  assert.equal(source.actions[1], 'trace("first");\ntrace("next");');
  assert.equal(source.scene.symbols.clip.actions[2], "play();");
  assert.equal(source.legacy.importReport.boundActions, 3);
  assert.equal(source.legacy.scripts.length, 6);
}

// A second scene has its own local frame indices. Names and variable bindings
// must survive flattening into the editor's continuous timeline.
async function verifyXml(p) {
  const info = await p.evaluate(async (records) => {
    const { readFolder, writeXfl } = await import("./xfl.js");
    const { pose, placementMatrix, sceneList } = await import("./player.js");
    const folder = (entries) =>
      readFolder(
        entries.map(([name, xml]) =>
          Object.assign(new Blob([xml]), {
            webkitRelativePath: "Demo/" + name,
          }),
        ),
        "empty",
      );
    const [doc, pad, settings] = records;
    const next =
      '<DOMTimeline name="Finish"><layers><DOMLayer><frames><DOMFrame index="0"><Actionscript><script>stop();</script></Actionscript><elements><DOMDynamicText name="badge" variableName="points" width="120" height="16"/></elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline>';
    const main = doc[1].replace("</timelines>", next + "</timelines>");
    const symbol = pad[1].replace(
      'name="Pad"',
      'name="Pad" linkageIdentifier="tile" linkageClassName="Card"',
    );
    const game = await folder([[doc[0], main], [pad[0], symbol], settings]);
    const tagged = await folder([
      [
        doc[0],
        doc[1].replace(
          "<DOMDocument ",
          '<DOMDocument actionScriptVersion="1" ',
        ),
      ],
      pad,
      [settings[0], "<!DOCTYPE x><bad/>"],
    ]);
    const stage = {
      frames: 2,
      art: [["rect", 0, 0, 80, 50, "#ffffff"]],
      labels: { end: 2 },
      children: [
        {
          name: "toggle",
          symbol: "chip",
          x: 5,
          y: 3,
          instanceActions: "on (press) { trace(1 < 2 && true); }",
        },
      ],
    };
    const chip = {
      frames: 1,
      kind: "rect",
      w: 6,
      h: 5,
      fill: "#112233",
      actions: { 1: 'trace("nested");' },
    };
    const exported = writeXfl(
      {
        actionScriptVersion: 2,
        scene: {
          root: "root",
          width: 80,
          height: 50,
          fps: 12,
          symbols: { root: stage, chip },
        },
        actions: { 1: "stop();" },
        classicSources: { Card: "class Card {}" },
        classicFiles: { "inc/start.as": "trace(123);" },
      },
      pose,
      placementMatrix,
      sceneList(stage),
    );
    const back = await folder(exported);
    const duplicate = await folder([
      ...exported,
      ["Card.as", "class Another {}"],
    ]);
    // A vector-only archive can pair normal edges with cubic editing data.
    // Repeated pen moves exercise the larger path budget without creating
    // hundreds of thousands of vertices or requiring an external asset.
    const strip = (xml) =>
      xml.replace(/<Actionscript>[\s\S]*?<\/Actionscript>/g, "");
    const detailed = await folder([
      [doc[0], strip(doc[1])],
      [
        pad[0],
        strip(pad[1])
          .replace("<edges>", '<edges><Edge cubics="control points"/>')
          .replace('edges="!0 0', 'edges="' + "!0 0".repeat(800001)),
      ],
    ]);
    return [
      detailed.scene.symbols.clip1.children.length,
      game.scene.symbols.scene.sceneStarts,
      game.actions[3],
      game.scene.symbols.scene.children.at(-1).asVariable,
      game.scene.symbols.clip1.classicClass,
      game.scene.symbols.clip1.classicLinkage,
      tagged.actionScriptVersion,
      duplicate.legacy.warnings.some((w) =>
        w.includes("Duplicate source file"),
      ),
      back.classicFiles,
      back.actions[1],
      back.scene.symbols.clip1.actions[1],
      back.scene.symbols.scene.children[0].instanceActions,
    ];
  }, classicXml());
  assert.deepEqual(info, [
    1,
    { 1: "Scene 1", 3: "Finish" },
    "stop();",
    "points",
    "Card",
    "tile",
    1,
    true,
    { "Card.as": "class Card {}", "inc/start.as": "trace(123);" },
    "stop();",
    'trace("nested");',
    "on (press) { trace(1 < 2 && true); }",
  ]);
}
export async function checkLanguages(map, instrument, remote) {
  verifyArchive();
  const server = remote ? null : studio().listen(0, "127.0.0.1");
  if (server) await once(server, "listening");
  const url =
    remote ||
    "http://127.0.0.1:" + server.address().port + "/#" + server.capability;
  const dir = mkdtempSync(join(tmpdir(), "flash languages "));
  const browser = process.env.WEBKIT_BIN
    ? await webkit.launch({ executablePath: process.env.WEBKIT_BIN })
    : await chromium.launch(
        process.env.CHROME_BIN
          ? { executablePath: process.env.CHROME_BIN }
          : { channel: "chrome" },
      );
  const errors = [];
  const watch = (page) => {
    page.setDefaultTimeout(16000);
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 200));
    });
    page.on("dialog", async (d) => {
      errors.push(d.message());
      console.error(d.message().slice(0, 200));
      await d.dismiss();
    });
  };
  const p = await browser.newPage({ viewport: { width: 1366, height: 864 } });
  watch(p);
  const click = (id) => p.locator("#" + id).click();
  const ready = () => p.locator("#art canvas").first().waitFor();
  const select = (id, value) => p.selectOption("#" + id, String(value));
  const input = (id) => p.inputValue("#" + id);
  const output = (msg) =>
    p
      .locator("#outputLog")
      .filter({ hasText: msg })
      .waitFor({ state: "attached" });
  const close = () => p.click("#movie [data-close]");
  const open = async (name, buffer) => {
    await p.setInputFiles(
      "#file",
      buffer ? { name, buffer, mimeType: "application/octet-stream" } : name,
    );
    await ready();
  };
  const save = async () => {
    const transfer = p.waitForEvent("download");
    await click("saveOptions");
    await click("downloadProject");
    return readFileSync(await (await transfer).path());
  };
  async function run(publish = false) {
    if (publish) await click("publish");
    const response = p.waitForResponse((r) => r.url().endsWith("/compile"), {
      timeout: 60000,
    });
    await click(publish ? "confirmpublish" : "test");
    const result = await response;
    if (!result.ok()) assert.fail((await result.text()).slice(-900));
    if (!publish)
      await p.frameLocator("#movie iframe").locator("canvas").first().waitFor();
  }
  const published = async () => {
    const download = p.waitForEvent("download", { timeout: 60000 });
    await run(true);
    const file = join(dir, "movie.html");
    await (await download).saveAs(file);
    const q = await browser.newPage({ viewport: { width: 550, height: 400 } });
    watch(q);
    await q.context().setOffline(true);
    await q.goto(pathToFileURL(file).href);
    await q.locator("canvas").first().waitFor();
    await q.evaluate(loadPlayer);
    return q;
  };
  try {
    if (map) {
      for (const name of [
        "actions",
        "binary-fla",
        "binary-records",
        "editor",
        "inspector-instance",
        "legacy-actions",
        "project-chooser",
        "project-files",
        "swf-preview",
        "xfl",
        "xfl-archive",
        "xfl-timeline",
        "xfl-text",
        "xfl-write",
      ]) {
        const path = "apps/desktop/" + name + ".js";
        const body = instrument(path, path);
        await p.route("**/" + name + ".js", (route) =>
          route.fulfill({ contentType: "text/javascript", body }),
        );
      }
      for (const name of [
        "player",
        "player-input",
        "native-controls",
        "text",
      ]) {
        const path =
          "packages/runtime/" + (name === "player" ? "index" : name) + ".js";
        const body = instrument(path, path);
        await p.route("**/" + name + ".js", (route) =>
          route.fulfill({ contentType: "text/javascript", body }),
        );
      }
    }
    await p.goto(url);
    await p.waitForFunction(() => !document.body.inert);
    await checkLongPreview({ p, open, click, run, output, close });
    await checkSwf(p);
    await verifyXml(p);
    await checkClassicRender(p);
    await checkCompiledClassic(browser, dir);
    await checkLocalFiles({
      p,
      open,
      click,
      save,
      run,
      output,
      close,
      published,
    });
    await open("Caption.fla", binaryAS1());
    assert.match(await p.innerText("#note"), /AS1 · 1 of 1/);
    assert.match(
      await p.getAttribute("#note", "title"),
      /1 of 1 actions linked/,
    );
    await click("actions");
    assert.equal(await input("actionVersion"), "1");
    assert.match(await p.innerText("#classicHint"), /Imported 1 of 1 actions/);
    assert.match(await input("script"), /msg eq/);
    await click("manageLocal");
    await p.locator("#localFiles[open]").waitFor();
    assert(await p.isDisabled("#removeLocal"));
    await p.click("#localFiles [data-close]");
    await p.fill("#script", "stop();");
    await click("restoreFrame");
    assert.match(await input("script"), /msg eq/);
    assert(await p.isHidden("#mainSource"));
    assert(await p.isHidden("#manageSources"));
    await click("apply");
    await run();
    await output("AS1 binary");
    await close();
    const archived = await save();
    assert.equal(JSON.parse(archived).actionScriptVersion, 1);
    await assert.rejects(
      compile({ ...JSON.parse(archived), actionScriptVersion: 4 }),
      /Unknown ActionScript/,
    );
    await click("projects");
    await open("Caption.as3studio", archived);
    await run();
    await output("AS1 binary");
    await close();
    await click("projects");
    console.log(
      "AS1 binary FLA, case folding, word operators, save/reopen and Test Movie passed",
    );

    await open("Buttons.fla", zippedAS2());
    const data = JSON.parse(await save());
    assert.equal(data.actionScriptVersion, 2);
    assert.equal(data.legacy.importReport.boundActions, 5);
    assert.match(data.scene.symbols.clip1.actions[1], /nested pad/);
    assert.equal(data.scene.symbols.scene.children[1].asName, "pad");
    await run();
    await output("frame ready");
    await output("nested pad");
    const canvas = p.frameLocator("#movie iframe").locator("canvas").first();
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width / 4, y: box.height * 0.3 } });
    await output("target reached");
    await close();
    const q = await published();
    const stage = await q.locator("canvas").first().boundingBox();
    assert.deepEqual(
      await q.evaluate(() => [player.root.currentFrame, player.root.isPlaying]),
      [1, false],
    );
    await q.mouse.click(
      stage.x + stage.width / 4,
      stage.y + stage.height * 0.3,
    );
    await q.waitForFunction(() => player.root.currentFrame === 2);
    await q.close();
    console.log(
      "AS2 ZIP FLA, nested timeline, button, label navigation and offline publish passed",
    );

    await click("actions");
    assert.equal(await input("actionVersion"), "2");
    assert.match(await p.innerText("#classicHint"), /Imported 5 of 5 actions/);
    await click("manageSources");
    await p.fill("#sourceName", "Counter");
    await click("addClass");
    assert.match(await input("sourceBody"), /^class Counter/);
    await p.fill(
      "#sourceBody",
      "class Counter implements Countable { function value():Number { return 42; } }",
    );
    await p.fill("#sourceName", "Countable");
    await click("addInterface");
    assert.match(await input("sourceBody"), /^interface Countable/);
    await p.fill(
      "#sourceBody",
      "interface Countable { function value():Number; }",
    );
    await click("saveSources");
    await p.fill(
      "#script",
      "var c:Counter = new Counter(); trace(c.value()); stop();",
    );
    await click("apply");
    await run();
    await output("42");
    await close();
    const pad = await p.locator("#art canvas").first().boundingBox();
    await p.mouse.click(pad.x + pad.width / 4, pad.y + pad.height * 0.3);
    const prop = async (label, value) => {
      const field = p.getByLabel(label, { exact: true });
      if (await p.isHidden("#properties")) await click("propertiesTab");
      const folded = p
        .locator("#properties > details:not([open])")
        .filter({ has: field });
      if (await folded.count())
        await folded.locator(":scope > summary").click();
      await field.fill(value);
      await field.press("Tab");
    };
    await prop("AS2 class", "Counter");
    await prop("Linkage ID", "tile");
    await prop("Linkage ID", "");
    await prop("Linkage ID", "tile");
    await click("actions");
    await p.fill("#script", 'trace("edited frame"); stop();');
    await click("instanceSource");
    assert.match(await input("script"), /on \(release\)/);
    await p.fill("#script", 'on (press) { trace("button down"); }');
    await click("frameSource");
    assert.match(await input("script"), /edited frame/);
    await click("apply");
    const revised = JSON.parse(await save());
    assert.match(revised.actions[1], /edited frame/);
    assert.equal(revised.scene.symbols.clip1.classicClass, "Counter");
    assert.equal(revised.scene.symbols.clip1.classicLinkage, "tile");
    assert.match(revised.classicSources.Counter, /42/);
    assert.match(
      revised.scene.symbols.scene.children[0].instanceActions,
      /button down/,
    );
    await run();
    await output("edited frame");
    await close();
    revised.scene.symbols.scene.classicLinkage = "taken";
    await click("projects");
    await open("Edited.as3studio", Buffer.from(JSON.stringify(revised)));
    await p.mouse.click(pad.x + pad.width / 4, pad.y + pad.height * 0.3);
    await prop("Linkage ID", "taken");
    assert.match(await p.innerText("#note"), /unique Library linkage ID/);
    assert.equal(
      JSON.parse(await save()).scene.symbols.clip1.classicLinkage,
      "tile",
    );
    await click("projects");
    await open("Old.xfl", pack(classicXml().slice(0, 2)));
    assert.equal(JSON.parse(await save()).actionScriptVersion, 2);
    await click("projects");
    await open("Tagged.fla", pack(classicXml(3)));
    const passive = JSON.parse(await save());
    assert.deepEqual(passive.actions, {});
    await p.mouse.click(pad.x + pad.width / 4, pad.y + pad.height * 0.3);
    await click("actions");
    await click("restoreFrame");
    assert.match(await input("script"), /frame ready/);
    await select("actionVersion", 2);
    await click("instanceSource");
    assert.equal(await input("script"), "");
    assert.equal(await p.innerText("#restoreFrame"), "Recovered instance");
    await click("restoreFrame");
    assert.match(await input("script"), /on \(release\)/);
    await p.keyboard.press("Escape");
    assert.deepEqual(JSON.parse(await save()).actions, {});
    await click("projects");
    await click("blank");
    await select("newLanguage", 1);
    await click("confirmnew");
    await ready();
    await click("actions");
    assert.equal(await input("actionVersion"), "1");
    await select("actionVersion", 2);
    await p.fill("#script", 'trace("AS2 switch");stop();');
    await click("apply");
    await run();
    await output("AS2 switch");
    await close();
    await click("actions");
    await select("actionVersion", 3);
    await p.fill("#script", 'trace("AS3 switch");stop();');
    await click("apply");
    await run();
    await output("AS3 switch");
    await close();
    console.log(
      "AS2 class editing, instance editing, auto-detection and AS1 → AS2 → AS3 passed",
    );
    if (process.env.CANDY_FLA) {
      await click("projects");
      await open(process.env.CANDY_FLA);
      assert.match(await p.innerText("#note"), /AS2 · 18 of 18 actions linked/);
      await click("fitTimeline");
      assert.equal(await input("frameWidth"), "fit");
      await p.fill("#frame", "46");
      await p.press("#frame", "Tab");
      await click("actions");
      assert.match(await input("script"), /stop\(\)/);
      assert(await p.isHidden("#rows"));
      await p.keyboard.press("Escape");
      await run();
      assert(await p.isHidden("#rows"));
      const preview = await (
        await p.waitForSelector("#movie iframe")
      ).contentFrame();
      await preview.evaluate(loadPlayer);
      await checkAdventure(preview, p.mouse);
      await close();
      await p.locator("#rows").waitFor();
      assert.equal(await input("frame"), "46");
      assert.equal(await input("frameWidth"), "fit");
      console.log("Original AS2 adventure passed five clicks in Test Movie");
      const movie = await published();
      await checkAdventure(movie, movie.mouse);
      await movie.close();
      console.log("Original AS2 adventure passed five clicks in offline HTML");
    }
    assert.deepEqual(errors, []);
  } finally {
    if (map) map.merge(await p.evaluate(() => window.__coverage__));
    await browser.close();
    server?.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
if (import.meta.main)
  await checkLanguages(undefined, undefined, process.env.AS_STUDIO_URL);
