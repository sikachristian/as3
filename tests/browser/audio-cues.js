import assert from "node:assert/strict";
import { wave } from "../audio.js";

export async function checkCueButtons(page) {
  await page.evaluate(async (bytes) => {
    const { createPlayer } = await import("./player.js");
    const names = [
      "Event",
      "Start",
      "Stop",
      "Stream",
      "Seek",
      "Late",
      "Pause",
      "Resume",
    ];
    const symbols = {
      app: {
        frames: 8,
        children: names.map((symbol, i) => ({
          name: "cue" + i,
          symbol,
          x: (i % 4) * 100,
          y: Math.floor(i / 4) * 40,
        })),
        cues: {},
      },
    };
    for (const name of names)
      symbols[name] = { frames: 1, w: 96, h: 36, button: name };
    for (const [frame, mode] of Object.entries({
      1: "event",
      2: "start",
      3: "stop",
      4: "stream",
      8: "stop",
    }))
      symbols.app.cues[frame] = {
        id: "sample",
        mode,
        plays: 24,
        start: 0.125,
        end: 0.625,
        volume: 0,
      };
    const container = document.createElement("div");
    container.id = "sound-test";
    container.style.cssText =
      "position:fixed;left:0;top:0;z-index:9999;width:400px";
    document.body.append(container);
    const scene = {
      version: 1,
      width: 400,
      height: 80,
      fps: 4,
      root: "app",
      symbols,
      sounds: { sample: { bytes } },
    };
    const player = await createPlayer({
      container,
      autoplay: true,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    player.setMuted(true);
    const root = player.root;
    root.stop();
    const controls = [
      () => root.gotoAndStop(1),
      () => root.gotoAndStop(2),
      () => root.gotoAndStop(3),
      () => root.gotoAndPlay(4),
      () => root.gotoAndPlay(5),
      () => root.gotoAndPlay(7),
      () => root.stop(),
      () => root.play(),
    ];
    controls.forEach((action, i) =>
      root["cue" + i].addEventListener("click", action),
    );
    const proto = AudioBufferSourceNode.prototype;
    const start = proto.start,
      stop = proto.stop;
    const log = [];
    const tracked = new Map();
    proto.start = function (now, offset, duration) {
      const id = tracked.size + 1;
      tracked.set(this, id);
      log.push([id, offset, duration]);
      return start.call(this, now, offset, duration);
    };
    proto.stop = function () {
      log.push(-tracked.get(this));
      return stop.call(this);
    };
    window.audioFixture = {
      player,
      log,
      cleanup() {
        player.destroy();
        proto.start = start;
        proto.stop = stop;
        container.remove();
      },
    };
  }, wave().toString("base64"));
  try {
    const button = (name) =>
      page.locator("#sound-test").getByRole("button", { name, exact: true });
    for (const action of [
      "Event",
      "Event",
      "Start",
      "Stop",
      "Stop",
      "Start",
      "Start",
    ])
      await button(action).click();
    await button("Stop").press("Enter");
    assert.deepEqual(await page.evaluate(() => window.audioFixture.log), [
      [1, 0.125, 12],
      [2, 0.125, 12],
      -1,
      -2,
      [3, 0.125, 12],
      -3,
    ]);
    // Keep seeks within a single task so a scheduled animation frame cannot
    // advance the stream between adjacent button clicks.
    const timeline = await page.evaluate(() => {
      const { player, log } = window.audioFixture;
      const buttons = Array.from(
        document.querySelectorAll("#sound-test button"),
      );
      const click = (name) =>
        buttons.find((el) => el.textContent === name).click();
      log.length = 0;
      click("Stream");
      click("Seek");
      player.step(); // Ordinary advance to frame 6 keeps the current voice.
      click("Late");
      click("Pause");
      click("Pause");
      click("Resume");
      click("Resume");
      player.step(); // Stop cue on frame 8.
      player.step(); // Wrap to frame 1, which fires Event again.
      player.root.stop();
      click("Start");
      click("Stop");
      return [player.root.currentFrame, log];
    });
    assert.deepEqual(timeline, [
      3,
      [
        [4, 0.125, 1],
        -4,
        [5, 0.375, 0.75],
        -5,
        [6, 0.375, 0.25],
        -6,
        [7, 0.375, 0.25],
        -7,
        [8, 0.125, 12],
        -8,
      ],
    ]);
  } finally {
    await page.evaluate(() => {
      window.audioFixture.cleanup();
      delete window.audioFixture;
    });
  }
}
