import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkVideoCues(page, upload, click, download) {
  const video = await page.evaluate(() =>
    Array.from({ length: 3 }, (_, index) => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d");
      g.fillStyle = ["red", "green", "blue"][index];
      g.fillRect(0, 0, 32, 32);
      return c.toDataURL().split(",")[1];
    }),
  );
  await upload({
    name: "Video markers",
    scene: {
      version: 1, width: 96, height: 64, fps: 10, root: "app",
      symbols: {
        app: { frames: 4, art: [["rect", 0, 0, 96, 64, "#111111"]],
          children: [{ name: "footage", symbol: "clip", sync: "once" }] },
        clip: { embeddedCues: [{ frame: 3, time: 0.21, name: "Source event", type: "event", parameters: {} }], title: "Footage", kind: "video", frames: 3, video, w: 32, h: 32 },
      },
    },
    main: 'package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){ addEventListener("cuePoint", report); } private function report(e:Object):void {trace(e["info"]["name"]);} } }',
    actions: {},
  });
  const open = async () => {
    await page.locator(".layerHead").getByText("footage", { exact: true }).click();
    await (await reveal(page, page.getByText("Video cue points…", {exact:true}))).click();
  };
  await open();
  assert.match(await page.textContent("#embeddedMarkers"), /3 · Source event · event/);
  await click("addMarker");
  const rows = page.locator("#markerRows > div");
  const field = (name) => rows.last().getByLabel(name);
  await field("Source frame").fill("");
  await click("saveMarkers");
  await field("Source frame").fill("4");
  await click("saveMarkers");
  assert.match(await page.textContent("#markerStatus"), /Check/);
  await field("Source frame").fill("3");
  await field("Marker name").fill("A & B");
  await field("Parameters").fill('{"caption":"<done>"}');
  await click("addMarker");
  await field("Source frame").fill("2");
  for (const invalid of ["", "[]", "false", "null"]) {
    await field("Parameters").fill(invalid);
    await click("saveMarkers");
    assert(await page.isVisible("#videoMarkers"));
  }
  await field("Parameters").fill("{}");
  await field("Marker name").fill("");
  await click("saveMarkers");
  await field("Marker name").fill("Middle");
  const xml = await readFile(await (await download("exportMarkers")).path());
  await rows.first().getByText("Remove").click();
  const load = (buffer) => page.setInputFiles("#loadMarkers", {
    name: "markers.xml", mimeType: "application/xml", buffer,
  });
  await load(Buffer.from("<invalid/>"));
  await page.getByText("Invalid Studio cue point XML.").waitFor();
  assert.equal(await rows.count(), 1);
  await load(xml);
  await page.getByText("Loaded 2 cue points.").waitFor();
  await click("saveMarkers");
  await click("undo");
  await click("redo");
  const saved = JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  assert.deepEqual(saved.scene.symbols.app.children[0].videoCues, [
    { frame: 2, name: "Middle", parameters: {} },
    { frame: 3, name: "A & B", parameters: {caption:"<done>"} },
  ]);
  await click("projects");
  await upload(saved);
  await open();
  assert.equal(await rows.count(), 2);
  await page.keyboard.press("Escape");
  const results = await page.evaluate(async (scene) => {
    const {createPlayer} = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: {scene, link: ({flash}) => flash.display.MovieClip},
    });
    const log = [];
    const clip = player.root.footage;
    player.root.addEventListener("cuePoint", (e) => {
      log.push([e["info"]["name"], e.info.time, e.info.parameters.caption]);
      if (log.length === 4) clip.gotoAndStop(3);
    });
    try {
      for (let i = 0; i < 5; i++) player.step();
    } finally {
      player.destroy();
    }
    return log;
  },saved.scene);
  assert.deepEqual(results, [
    ["Middle", 0.1, undefined], ["Source event", 0.21, undefined], ["A & B", 0.2, "<done>"],
    ["Middle", 0.1, undefined], ["Source event", 0.21, undefined], ["A & B", 0.2, "<done>"],
  ]);
  const movie = await download("publish");
  const offline = await page.context().browser().newPage();
  try {
    const names = [];
    const done = offline.waitForEvent("console", {
      predicate: (message) => {
        names.push(message.text());
        return message.text() === "A & B";
      },
      timeout: 8000,
    });
    await movie.saveAs("coverage/cue-points.html");
    await offline.goto(pathToFileURL("coverage/cue-points.html").href);
    await done;
    assert.deepEqual(names.slice(-3), ["Middle", "Source event", "A & B"]);
  } finally {
    await offline.close();
  }
  await click("projects");
  delete saved.scene.symbols.clip.embeddedCues;
  await upload(saved);
  await open();
  assert(await page.isHidden("#embeddedMarkers"));
  assert.equal(await rows.count(), 2);
  await page.keyboard.press("Escape");
  await click("projects");
}
