import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkButtonSounds(page, upload, click, download) {
  const source = wave().toString("base64");
  const asset = { duration: 1, peaks: Array(128).fill(0.2), bytes: source };
  const cue = {
    id: "fx",
    mode: "stream",
    volume: 1,
    start: 0.1,
    end: 1,
    plays: 1,
  };
  const fixture = {
    name: "Button state audio",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 240,
      height: 160,
      fps: 5,
      root: "app",
      sounds: {
        fx: { ...asset, name: "Effects.wav" },
        music: { ...asset, name: "Music.wav" },
      },
      symbols: {
        app: {
          frames: 100,
          children: [{ name: "trigger", symbol: "button", x: 120, y: 80 }],
          cues: { 1: { ...cue, id: "music", start: 0, loop: true } },
        },
        button: {
          frames: 4,
          title: "Trigger",
          stateButton: true,
          children: [{ name: "face", symbol: "art" }],
          cues: { 1: cue, 4: { ...cue, start: 0.4, mode: "event" } },
        },
        art: { frames: 1, art: [["rect", 0, 0, 48, 32, "#ff5500"]] },
      },
    },
  };
  const openPreview = async () => {
    await page.click("#play", { button: "right" });
    await page.getByRole("button", { name: "Preview buttons…" }).click();
  };
  const check = async (canvas, music) => {
    await canvas.waitFor({ timeout: 20000 });
    const report = await canvas.evaluate((node) => {
      const proto = AudioBufferSourceNode.prototype;
      const start = proto.start,
        stop = proto.stop;
      const log = [];
      proto.start = function (...args) {
        log.push(this.loop ? "music" : Math.round(args[1] * 10));
        return start.apply(this, args);
      };
      proto.stop = function (...args) {
        log.push("stop");
        return stop.apply(this, args);
      };
      try {
        const rect = node.getBoundingClientRect();
        const send = (type, buttons = 0, inside = true) => {
          const ratio = inside ? 0.6 : 0.2;
          node.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              buttons,
              detail: 1,
              clientX: rect.left + rect.width * ratio,
              clientY: rect.top + rect.height * ratio,
            }),
          );
        };
        send("mousemove");
        send("mousemove");
        send("mousedown", 1);
        send("mousemove", 1);
        send("mousemove", 1, false);
        send("mouseup", 0, false);
        send("click", 0, false);
        send("mousemove");
        send("mousedown", 1);
        send("mousemove", 1, false);
        send("mousemove", 1);
        send("mouseup");
        send("click");
        send("mousemove");
        send("mousemove", 0, false);
        const peer = node.parentElement.querySelector("button");
        for (const [type, repeat] of [
          ["keydown", false],
          ["keydown", true],
          ["keyup", false],
        ]) {
          peer.dispatchEvent(
            new KeyboardEvent(type, {
              key: " ",
              bubbles: true,
              cancelable: true,
              repeat,
            }),
          );
        }
        return log;
      } finally {
        proto.start = start;
        proto.stop = stop;
      }
    });
    assert.deepEqual(
      report.filter((n) => n !== "music"),
      [2, 3, 1, 2, 3, 1, 3, 2, 1, 3, 1],
    );
    assert.equal(report.filter((n) => n === "music").length, music ? 1 : 0);
  };
  await upload(fixture);
  if (await page.isHidden("#assets")) await click("libraryTab");
  await page
    .locator("#library button")
    .filter({ hasText: "Trigger" })
    .click({ button: "right" });
  await click("libraryEdit");
  const at = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  for (const [i, state] of ["Up", "Over", "Down"].entries()) {
    await at(i + 1);
    await click("audio");
    assert.equal(
      await page.textContent("#soundHeading"),
      "Button sound · " + state,
    );
    assert.equal(await page.inputValue("#sound-mode"), "event");
    assert(await page.locator('#sound-mode [value="stream"]').isDisabled());
    await page.fill("#sound-start", String((i + 1) / 10));
    await click("assignSound");
  }
  await click("audio");
  await page.fill("#moveSoundFrame", "4");
  await click("moveSound");
  assert.match(await page.textContent("#soundStatus"), /1 to 3/);
  await page.click("#soundDialog [data-close]");
  await at(4);
  assert(await page.isDisabled("#cue"));
  await click("audio");
  assert(await page.isDisabled("#assignSound"));
  await page.click("#soundDialog [data-close]");
  await page
    .locator("#library button")
    .filter({ hasText: "Effects.wav" })
    .dragTo(page.locator("#surface"));
  await page.locator("#note").filter({ hasText: "Hit defines" }).waitFor();
  await openPreview();
  await check(page.locator("#buttonStage canvas"), false);
  await page.click("#buttonPreview [data-close]");
  await page.click("#crumbs button:first-child");
  await openPreview();
  await check(page.locator("#buttonStage canvas"), true);
  await page.click("#buttonPreview [data-close]");
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const states = saved.scene.symbols.button;
  // A script-driven seek can put the visual playhead back on Up while
  // the pointer remains over the button. Only the original entry sounds.
  assert.deepEqual(
    await page.evaluate(async (scene) => {
      const { createPlayer } = await import("/player.js");
      const container = document.createElement("div");
      container.style.width = "240px";
      document.body.append(container);
      delete scene.symbols.app.cues;
      const player = await createPlayer({
        container,
        autoplay: true,
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      const canvas = container.querySelector("canvas");
      const rect = canvas.getBoundingClientRect();
      const proto = AudioBufferSourceNode.prototype,
        start = proto.start;
      const starts = [];
      proto.start = function (...args) {
        starts.push(args[1]);
        return start.apply(this, args);
      };
      try {
        player.setMuted(true);
        canvas.dispatchEvent(
          new MouseEvent("mousemove", {
            clientX: rect.left + 144,
            clientY: rect.top + 96,
          }),
        );
        player.root.trigger.gotoAndStop(1);
        player.redraw();
        player.root.trigger.enabled = false;
        player.redraw();
        return starts;
      } finally {
        proto.start = start;
        player.destroy();
        container.remove();
      }
    }, saved.scene),
    [0.2],
  );
  assert.deepEqual(
    [1, 2, 3].map((n) => states.cues[n].mode),
    ["event", "event", "event"],
  );
  assert.equal(
    await page.evaluate(async (scene) => {
      delete scene.symbols.app.cues;
      const { movieAudio } = await import("/movie-audio.js");
      return (await movieAudio(scene)).length;
    }, saved.scene),
    0,
  );
  await click("projects");
  await upload(saved);
  await click("test");
  await check(page.frameLocator("#movie iframe").locator("canvas"), true);
  await page.click("#movie [data-close]");
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const offline = await page.context().browser().newPage();
  try {
    await offline.setContent(html);
    await check(offline.locator("canvas"), true);
  } finally {
    await offline.close();
  }
  await click("projects");
  saved.scene.sounds.fx.bytes = "invalid";
  await upload(saved);
  await openPreview();
  await page
    .locator("#note")
    .filter({ hasText: "Button preview failed" })
    .waitFor();
  await click("projects");
}
