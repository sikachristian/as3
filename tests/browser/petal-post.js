// npm run test:petal-post. Set WEBKIT_BIN to a Playwright WebKit launcher
// to repeat the same workflow on WebKit, or CHROME_BIN for Chromium.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";
import { project } from "../../examples/petal-post/build.js";

const file = "examples/Petal Post.as3studio";
const doc = JSON.parse(readFileSync(file));
assert.ok(
  JSON.stringify(project()) === JSON.stringify(doc),
  "Rebuild the editable document with npm run demo:petal-post",
);
const output = process.env.PETAL_OUTPUT;
if (output) mkdirSync(output, { recursive: true });
const shot = async (page, name) => {
  if (output) await page.screenshot({ path: output + "/" + name + ".png" });
};
const errors = [];
const browser = process.env.WEBKIT_BIN
  ? await webkit.launch({ executablePath: process.env.WEBKIT_BIN })
  : await chromium.launch(
      process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: "chrome" },
    );
const server = studio().listen(0, "127.0.0.1");
await once(server, "listening");
async function testStudio() {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = "http://127.0.0.1:" + server.address().port;
  await page.goto(origin + "/#" + server.capability);
  await page.waitForFunction(() => !document.body.inert);
  await page.selectOption("#collection", "motion");
  await shot(page, "examples");
  await page.click("#petalpost");
  await page.waitForSelector("#art canvas");
  assert.equal(await page.inputValue("#name"), "Petal Post");
  const save = page.waitForEvent("download");
  await page.click("#saveOptions");
  await page.click("#downloadProject");
  const copy = readFileSync(await (await save).path());
  const reopened = JSON.parse(copy);
  assert.deepEqual(reopened.sources, doc.sources);
  assert.deepEqual(reopened.actions, doc.actions);
  // Library auto-sort adds folder paths when the editor opens the document.
  assert.deepEqual(
    Object.keys(reopened.scene.sounds),
    Object.keys(doc.scene.sounds),
  );
  for (const [id, original] of Object.entries(doc.scene.sounds)) {
    const saved = reopened.scene.sounds[id];
    assert.equal(saved.libraryPath, "Sounds");
    assert.equal(saved.name, original.name);
    assert.ok(
      saved.bytes === original.bytes,
      "Embedded audio changed in " + id,
    );
  }
  for (const [id, original] of Object.entries(doc.scene.symbols)) {
    if (original.bitmap)
      assert.ok(
        reopened.scene.symbols[id].bitmap === original.bitmap,
        "Embedded artwork changed in " + id,
      );
  }
  await page.click("#projects");
  await page.setInputFiles("#file", {
    name: "Petal Post.as3studio",
    mimeType: "application/json",
    buffer: copy,
  });
  await page.waitForSelector("#work:visible");
  const response = page.waitForResponse(origin + "/compile", {
    timeout: 65000,
  });
  await page.click("#test");
  const result = await response;
  if (!result.ok()) assert.fail((await result.text()).slice(-380));
  const frame = page.frameLocator("#movie iframe");
  const c = frame.locator("canvas");
  await c.waitFor();
  const r = await c.boundingBox();
  const click = (x, y) =>
    page.mouse.click(r.x + (x * r.width) / 480, r.y + (y * r.height) / 270);
  await click(240, 157);
  const info = frame.getByLabel("Game status");
  await info
    .filter({ hasText: "First Delivery" })
    .waitFor({ state: "attached" });
  await shot(page, "test-movie");
  await click(460, 15);
  await info.filter({ hasText: "pause" }).waitFor({ state: "attached" });
  await page.close();
}
async function testPointer(page) {
  const click = (x, y) => page.mouse.click(x * 2, y * 2);
  const move = (x) => page.mouse.move(x * 2, 320);
  const advance = async (ms) => {
    for (let n = ms; n > 0; n -= 100)
      await page.clock.fastForward(Math.min(n, 100));
  };
  const now = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(+now + 1000));
  await page.addInitScript(() => {
    window.cues = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.cues++;
      return start.apply(this, args);
    };
  });
  const read = () =>
    page.getByLabel("Game status").textContent({ timeout: 4000 });
  await page.goto(pathToFileURL("demos/Petal-Post.html").href);
  await page.locator("canvas").waitFor({ state: "attached" });
  await page.evaluate(async () => {
    // Reuse the module already running on the offline page.
    window.movie = (await import(document.querySelector("script").src)).player;
  });
  await advance(250);
  const state = () =>
    page.evaluate(() => {
      const { x, y, dx, clock, sprint, lives, powers } = window.movie.root.game;
      return { x, y, dx, clock, sprint, lives, powers };
    });
  await shot(page, "title");
  await click(240, 125);
  await advance(250);
  assert.equal(await read(), "Christian LOVES Sarah");
  await click(140, 180);
  await advance(100);
  await click(278, 190);
  await advance(270);
  assert.equal(await read(), "help");
  await shot(page, "guide");
  await click(240, 230);
  await advance(130);
  await click(240, 157);
  await advance(90);
  assert.match(await read(), /First Delivery/);
  await shot(page, "first");
  const left = await state();
  await move(410);
  await advance(250);
  const right = await state();
  assert.ok(right.x > left.x + 15 && right.dx > 0);
  await move(4);
  await advance(240);
  assert.ok((await state()).dx < 0);
  await click(32, 120);
  await advance(130);
  assert.ok((await state()).y < left.y - 22, "single click must jump");
  await advance(870);
  await page.mouse.dblclick(860, 330);
  await advance(130);
  const sprint = await state();
  assert.ok(sprint.sprint > 0 && sprint.dx > right.dx && sprint.y < left.y);
  await shot(page, "run");
  assert.ok(await page.evaluate(() => window.cues >= 3));
  await click(460, 16);
  await advance(100);
  const freeze = await state();
  await advance(340);
  assert.deepEqual(await state(), freeze, "pause must stop the simulation");
  await click(240, 156);
  await advance(80);
  assert.equal((await state()).x, 45);
  await click(460, 16);
  await advance(100);
  await click(240, 187);
  await advance(100);
  assert.equal(await read(), "map");
  await shot(page, "map");
  await click(310, 220);
  await advance(150);
  for (let i = 0; i < 4; i++) await click(319, 155);
  await advance(120);
  assert.equal(await read(), "code");
  for (const n of [2, 5, 1, 4]) await click(160 + 40 * (n - 1), 115);
  await advance(100);
  assert.match(await read(), /Last Letter/);
  await shot(page, "midnight");
}
async function testJourney(page, mouse) {
  // Drive ordinary AS3 input and ENTER_FRAME events between repaints.
  // Read the terrain to time jumps without writing any game state, skipping
  // courses or granting invincibility.
  await page.reload();
  await page.locator("canvas").waitFor({ state: "attached" });
  await page.evaluate(async (mouse) => {
    const movie = (await import(document.querySelector("script").src)).player;
    movie.pause();
    const root = movie.root;
    const event = (type, keyCode) =>
      root.dispatchEvent({ type, keyCode, preventDefault() {} });
    const key = (k, on) => event(on ? "keyDown" : "keyUp", k);
    const press = (k) => {
      key(k, true);
      key(k, false);
    };
    // Use frame time for the AS3 double-click interval during fast playback.
    let time = performance.now();
    Object.defineProperty(performance, "now", {
      value: () => time,
      configurable: true,
    });
    const step = () => {
      time += 1000 / 60;
      event("enterFrame");
    };
    const pointer = (type, x, y) =>
      root.dispatchEvent({ type, stageX: 2 * x, stageY: 2 * y });
    const click = (x, y) => {
      pointer("mouseDown", x, y);
      pointer("mouseUp", x, y);
    };
    if (mouse) {
      click(426, 15);
      click(240, 156);
    } else {
      press(77);
      press(13);
    }
    window.playCourse = () => {
      const g = root.game;
      let sprint = 0,
        retries = 0;
      const letter = g.items.find((item) => item.k === "letter");
      if (g.resting) {
        for (let i = 0; i < 14; i++) step();
        if (mouse) click(215, 181);
        else press(13);
      }
      for (let t = 0; t < 6400 && !g.won; t++) {
        const floor = g.ground,
          boss = g.boss;
        let direction = 1,
          jump = false;
        if (floor) {
          const gap = floor.x + floor.w - g.x;
          if (floor.k === "arena" && boss.hp > 0) {
            direction =
              Math.abs(g.x - boss.x) < 8 ? 0 : Math.sign(boss.x - g.x);
            jump =
              Math.abs(boss.x - g.x) < 64 ||
              g.shots.some(
                (s) =>
                  !s.good &&
                  Math.abs(s.x - g.x) < 38 &&
                  Math.abs(s.y - g.y) < 26,
              );
          } else {
            if (floor.x === 0 && g.x >= 117 && g.x < 140 && !g.powers)
              jump = true;
            if (gap <= 25) jump = true;
            if (floor.k === "k" && !g.gateKey && gap < 135) jump = true;
            if (floor.k === "r" && gap <= 128 && gap > 84) jump = true;
            if (floor.k === "l" && !letter.gone) jump = true;
            if (floor.k === "ledge" && g.x < letter.x - 59 && !letter.gone)
              jump = true;
            if (floor.k === "t" && gap < 108 && gap > 55) {
              jump = true;
              sprint = 44;
            }
          }
        }
        if (!letter.gone && g.x >= letter.x - 8 && g.x < letter.x + 22)
          direction =
            Math.abs(g.x - letter.x) < 4 ? 0 : Math.sign(letter.x - g.x);
        if (mouse) {
          const x =
            direction === 0 ? g.x - g.camera : direction === 1 ? 430 : 18;
          pointer("mouseMove", x, 145);
          if (jump) click(x, 145);
          if (sprint === 44) click(x, 145);
        } else {
          key(39, direction === 1);
          key(37, direction === -1);
          key(16, sprint > 0);
          if (jump) press(32);
        }
        if (sprint > 0) sprint--;
        const respawning = g.lost === 1;
        step();
        if (respawning) {
          retries++;
          if (g.lives !== 3 || g.x !== (g.stamped ? g.stampX : 45))
            throw Error("Bad checkpoint on " + g.level);
        }
        if (g.resting) break;
      }
      step();
      movie.redraw();
      return {
        level: g.level + 1,
        won: g.won,
        secret: g.secret,
        paused: g.resting,
        retries,
        checkpoint: g.stamped,
        boss: g.boss?.hp,
        unlocked: g.highest,
        status: root.readout.text,
      };
    };
    window.next = () => (mouse ? click(223, 177) : press(13));
    window.advance = (n) => {
      for (let j = 0; j < n; j++) step();
      movie.redraw();
      return [
        root.readout.text,
        root.briar.currentFrame,
        root.poppy.currentFrame,
        root.game.letters.filter(Boolean).length,
      ];
    };
  }, mouse);
  let retries = 0;
  for (let n = 1; n <= 25; n++) {
    const secret = await page.evaluate(() => window.playCourse());
    assert.equal(secret.level, n);
    assert.equal(secret.paused, true, "Secret route " + n);
    assert.equal(secret.status, "Christian LOVES Sarah");
    if (n === 1) await shot(page, "letter");
    const done = await page.evaluate(() => window.playCourse());
    assert.ok(done.won && done.secret && done.checkpoint, "Complete " + n);
    assert.equal(done.unlocked, Math.min(n, 24));
    if (n % 5 === 0) assert.equal(done.boss, 0);
    if (n === 1) await shot(page, "cleared");
    retries += secret.retries + done.retries;
    if (n !== 25) await page.evaluate(() => window.next());
  }
  assert.ok(retries > 0);
  const advance = (n) => page.evaluate((t) => window.advance(t), n);
  assert.deepEqual(await advance(247), ["Fireworks for Sarah", 6, 6, 25]);
  await shot(page, "kiss");
  await advance(790);
  await shot(page, "credits");
  assert.equal((await advance(1400))[0], "thanks");
  await shot(page, "thanks");
}
try {
  await testStudio();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().setOffline(true);
  await testPointer(page);
  await testJourney(page, true);
  await testJourney(page, false);
  assert.deepEqual(errors, []);
  console.log(
    "Petal Post passed Test Movie, offline mouse controls, 25 levels, 25 letters, checkpoint retries, 5 bosses and the finale",
  );
} finally {
  await browser.close();
  server.close();
}
