// Run from the repository root with node tests/browser/clockbloom.js.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";
import { validateScene } from "../../packages/scene/validate.js";
import { buildProof } from "../../tools/clockbloom/build.js";

const project = JSON.parse(readFileSync("examples/Clockbloom.as3studio"));
validateScene(project.scene);
assert.equal(project.actions[1], readFileSync("examples/interactive/Clockbloom.as", "utf8"));
assert.equal(project.sources.StrokeReader, readFileSync("examples/interactive/StrokeReader.as", "utf8"));
const dir = mkdtempSync(join(tmpdir(), "clockbloom-"));
const server = studio().listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch(
  process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" },
);
const errors = [];
function watch(page) {
  page.on("pageerror", e => errors.push(e.message));
}
const viewport = { width: 1152, height: 720 };
const root = process.env.CLOCKBLOOM_OUTPUT;
async function proof(page, name) {
  if (root) await page.screenshot({ path: join(root, name + ".png") });
}
try {
  const origin = "http://127.0.0.1:" + server.address().port;
  const studioPage = await browser.newPage({ viewport: { width: 1512, height: 980 } });
  watch(studioPage);
  await studioPage.goto(origin + "/#" + server.capability);
  await studioPage.waitForFunction(() => !document.body.inert);
  await studioPage.locator(".brand img").evaluate(image => image.decode());
  await studioPage.selectOption("#collection", "motion");
  await proof(studioPage, "chooser");
  await studioPage.click("#clockbloom");
  await studioPage.waitForSelector("#art canvas");
  assert.equal(await studioPage.inputValue("#name"), "Clockbloom");
  await proof(studioPage, "editor");

  // Save the portable project and exercise the editor's real file loader.
  const saved = studioPage.waitForEvent("download");
  await studioPage.click("#saveOptions");
  await studioPage.click("#downloadProject");
  const file = join(dir, "reopen.as3studio");
  await (await saved).saveAs(file);
  assert.deepEqual(JSON.parse(readFileSync(file)).sources, project.sources);
  await studioPage.click("#projects");
  await studioPage.setInputFiles("#file", file);
  await studioPage.waitForSelector("#work:visible");
  async function compile(button) {
    const result = studioPage.waitForResponse(origin + "/compile", { timeout: 50000 });
    await studioPage.click(button);
    const response = await result;
    if (!response.ok()) assert.fail((await response.text()).slice(-1600));
  }
  await compile("#test");
  const movie = studioPage.frameLocator("#movie iframe");
  const stage = movie.locator("canvas");
  await stage.waitFor({ timeout: 10000 });
  const box = await stage.boundingBox();
  await studioPage.mouse.click(box.x + box.width * 0.17, box.y + box.height * 0.72);
  await movie.getByText("Wave 1 / 4", { exact: true }).waitFor();
  await studioPage.keyboard.press("1");
  assert.equal(await movie.getByLabel("score Readout").textContent(), "100");
  await proof(studioPage, "test-movie");
  await studioPage.click("#movie .closeWindow");
  await studioPage.click("#publish");
  const download = studioPage.waitForEvent("download", { timeout: 50000 });
  await compile("#confirmpublish");
  const html = join(root || dir, "Clockbloom.html");
  await (await download).saveAs(html);
  await studioPage.close();
  console.log("Project reopen, Test Movie and standalone export passed");

  const preview = await browser.newPage({ viewport: { width: 1366, height: 864 } });
  watch(preview);
  await preview.context().setOffline(true);
  await preview.goto(pathToFileURL(await buildProof(root || dir)).href);
  const frame = label => preview.locator('#frames [aria-current="step"]').filter({ hasText: label }).waitFor({ timeout: 5000 });
  await frame("title");
  await proof(preview, "proof");
  await preview.keyboard.press("Enter");
  await frame("defend");
  await preview.keyboard.press("1");
  assert.equal(await preview.getByLabel("score Readout").textContent(), "100");
  await preview.click("#inspect");
  assert.equal(await preview.textContent("#code"), project.actions[1]);
  await preview.getByText("StrokeReader.as", { exact: true }).click();
  assert.equal(await preview.textContent("#code"), project.sources.StrokeReader);
  await proof(preview, "sources");
  await preview.getByText("Main.as", { exact: true }).click();
  assert.equal(await preview.textContent("#code"), project.main);
  await preview.keyboard.press("Escape");
  await preview.locator("#inspector").waitFor({ state: "hidden" });
  // Closing a dialog queues its close event for the next animation frame.
  await preview.locator("main canvas:focus").waitFor({ timeout: 2500 });
  await preview.keyboard.press("p");
  await frame("paused");
  const original = preview.waitForEvent("download");
  await preview.click("#project");
  assert.deepEqual(readFileSync(await (await original).path()), readFileSync("examples/Clockbloom.as3studio"));
  for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await preview.setViewportSize(size);
    const box = await preview.locator("canvas").boundingBox();
    assert(box.width > 350 && box.x >= 0 && box.x + box.width <= size.width);
    assert(box.y >= 0 && box.y + box.height <= size.height + 1);
    await proof(preview, "proof-" + size.width);
  }
  await preview.close();
  console.log("Offline proof, live frame labels, ActionScript and exact project download passed");

  const play = await browser.newPage({ viewport, hasTouch: true });
  watch(play);
  await play.context().setOffline(true);
  // Use the browser's virtual clock so the actual runtime advances in fixed
  // increments even on a slow machine. No private game state is injected.
  const time = new Date("2026-01-01T00:00:00Z");
  await play.clock.install({ time });
  await play.clock.pauseAt(new Date(time.getTime() + 1000));
  await play.addInitScript(() => {
    window.chimes = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.chimes++;
      return start.apply(this, args);
    };
  });
  await play.goto(pathToFileURL(html).href);
  await play.locator("canvas").waitFor({ state: "attached" });
  const advance = async ms => {
    for (let left = ms; left > 0; left -= 200)
      await play.clock.fastForward(Math.min(left, 200));
  };
  const read = label => play.getByLabel(label, { exact: true }).textContent({ timeout: 3000 });
  const score = async () => Number(await read("score Readout"));
  const tap = (x, y) => play.touchscreen.tap(x, y);
  const key = code => play.keyboard.press(code);
  const chimes = () => play.evaluate(() => window.chimes);
  const marks = () => play.locator('[aria-label*=" mark: "]:not([hidden])').evaluateAll(
    nodes => nodes.map(el => el.ariaLabel),
  );
  const visible = label => play.getByLabel(label, { exact: true }).isVisible();
  const paths = [
    [[520, 350], [480, 351], [394, 346], [308, 348]],
    [[400, 247], [342, 316], [294, 360]],
    [[312, 295], [386, 399], [472, 291]],
    Array.from({ length: 20 }, (_, i) => [
      400 + 71 * Math.cos(i * 0.32), 371 + 65 * Math.sin(i * 0.32),
    ]),
  ];
  const drag = async path => {
    await play.mouse.move(...path[0]);
    await play.mouse.down();
    for (const point of path.slice(1)) await play.mouse.move(...point);
    await play.mouse.up();
  };
  const cdp = await play.context().newCDPSession(play);
  const finger = async (path, cancel = false) => {
    for (const [i, [x, y]] of path.entries()) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart", touchPoints: [{ x, y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd", touchPoints: [],
    });
  };
  await proof(play, "title");
  await tap(432, 512);
  assert.equal(await read("guide Title"), "How to play");
  await tap(104, 92);
  await tap(1030, 50);
  await tap(180, 513);
  assert.equal(await chimes(), 0);
  await key("m");
  assert.equal(await chimes(), 1);
  assert.deepEqual(await marks(), ["Insect mark: Dash"]);
  await finger(paths[0], true);
  await drag([[400, 170], [397, 270]]);
  assert.equal(await score(), 0);
  await advance(300);
  await drag(paths[0]);
  assert.equal(await score(), 100);
  await advance(55);
  await proof(play, "hit");
  await key("p");
  assert.equal(await read("paused Title"), "Paused");
  await advance(2500);
  await tap(413, 442);
  assert.deepEqual(await marks(), []);
  await advance(1850);
  await finger(paths[1]);
  assert.equal(await score(), 210);
  await advance(2200);
  await drag(paths[2]);
  assert.equal(await score(), 330);
  await advance(2200);
  await finger(paths[3]);
  assert.equal(await score(), 460);
  await advance(2120);
  const index = name => ["Dash", "Slash", "Vee", "Loop"].indexOf(name.split(": ")[1]);
  const hit = async name => key(String(1 + index(name)));
  await hit((await marks())[0]);
  assert.equal(await read("power Label"), "Ready!");
  await key("Space");
  await advance(3100);
  assert.equal(await read("power Label"), "Frozen");
  assert.deepEqual(await marks(), []);
  await advance(2700);
  await tap(130 + 177 * index((await marks())[0]), 654);
  await advance(550);
  assert.equal(await read("bench Title"), "Choose an upgrade");
  await proof(play, "upgrades");
  await tap(216, 500);
  assert.equal(await read("life Readout"), "7 / 7");
  console.log("Touch cancellation, all four strokes, pause, sound, time stop and repair passed");

  for (let turn = 0; turn < 2; turn++) {
    await advance(2600);
    await proof(play, "wave-" + (turn + 2));
    for (let n = 0; n < 85 && !(await visible("bench Title")); n++) {
      const labels = await marks();
      if (labels.length) await hit(labels[0]);
      await advance(380);
    }
    assert(await visible("bench Title"));
    await key(turn ? "2" : "1");
  }
  assert.equal(await read("wave Readout"), "Wave 4 / 4");
  await advance(2450);
  await proof(play, "queen");
  for (let n = 0; n < 12; n++) {
    if (n === 4 || n === 8) {
      assert.equal(await read("goal Readout"), "SHIELD ACTIVE");
      assert.equal((await marks()).length, n === 4 ? 2 : 3);
      await proof(play, "guards-" + n);
      for (let k = 0; k < 3 && (await read("goal Readout")) === "SHIELD ACTIVE"; k++) {
        const guards = await marks();
        assert(guards.every(name => name.startsWith("Insect")));
        await hit(guards[0]);
        await advance(450);
      }
    }
    const queen = (await marks()).find(name => name.startsWith("Queen"));
    assert(queen, "Queen missing at strike " + n);
    await hit(queen);
    await advance(400);
  }
  assert.equal(await read("result Title"), "Garden saved!");
  await proof(play, "victory");
  const best = await read("result Best");
  await key("Enter");
  assert.equal(await score(), 0);
  assert.equal(await read("life Readout"), "5 / 5");
  await advance(21000);
  assert.equal(await read("result Title"), "Time ran out");
  assert.equal(await read("result Best"), best);
  await proof(play, "defeat");
  await tap(433, 522);
  await tap(190, 515);
  await tap(1099, 48);
  await tap(676, 435);
  await key("1");
  assert.equal(await score(), 100);
  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
    await play.setViewportSize(size);
    const canvas = await play.locator("canvas").boundingBox();
    const scale = ([x, y]) => [
      canvas.x + canvas.width * x / 1152, canvas.y + canvas.height * y / 720,
    ];
    await tap(...scale([1100, 50]));
    await tap(...scale([677, 445]));
    await finger(paths[0].map(scale));
    assert.equal(await score(), 100);
    await advance(2250);
    await proof(play, "touch-" + size.width);
    await tap(...scale([300, 652]));
    assert.equal(await score(), 210);
    assert.equal(await play.evaluate(() => window.scrollY), 0);
  }
  assert.deepEqual(errors, []);
  console.log("Offline waves, upgrades, Queen, win, loss, best score and restart passed");
} finally {
  await browser.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
