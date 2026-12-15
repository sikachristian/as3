import assert from "node:assert/strict";
import { wave } from "../audio.js";

export async function checkNestedPreview(page, upload, click) {
  const video = await page.evaluate(() =>
    Array.from({ length: 4 }, (_, i) => {
      const c = document.createElement("canvas");
      c.width = c.height = 16;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "rgb(" + 48 * (i + 1) + ",0,0)";
      ctx.fillRect(0, 0, 16, 16);
      return c.toDataURL().split(",")[1];
    }),
  );
  const project = {
    name: "Independent preview",
    main: "package { public class Main {} }",
    actions: {},
    legacy: {
      warnings: [],
      importReport: {
        frames: 10,
        layers: 3,
        symbols: 6,
        bitmaps: 0,
        omitted: 0,
      },
    },
    scene: {
      version: 1,
      width: 96,
      height: 32,
      root: "app",
      fps: 10,
      sounds: {
        tone: {
          name: "tone.wav",
          bytes: wave().toString("base64"),
          duration: 1,
          peaks: [],
        },
      },
      symbols: {
        app: {
          frames: 10,
          children: [
            { name: "outer", symbol: "parent", start: 2 },
            { name: "graphic", symbol: "parent", sync: "single", x: 32 },
            { name: "trigger", symbol: "button", x: 64 },
          ],
        },
        button: {
          frames: 4,
          stateButton: true,
          children: [{ name: "face", symbol: "video", sync: "loop" }],
        },
        mark: { frames: 1, art: [["rect", 0, 0, 16, 16, "#900000"]] },
        parent: {
          frames: 3,
          children: [{ name: "inner", symbol: "nested", start: 2 }],
        },
        nested: {
          frames: 4,
          children: [
            { name: "film", symbol: "video", sync: "loop" },
            { name: "solo", symbol: "video", x: 16 },
            { name: "spot", symbol: "mark", y: 16, show: [4, 4] },
          ],
          cues: {
            1: {
              mode: "stream",
              id: "tone",
              start: 0,
              end: 0.4,
              plays: 1,
              volume: 1,
            },
          },
        },
        video: { kind: "video", title: "Clip", frames: 4, w: 16, h: 16, video },
      },
    },
  };
  await upload(project);
  const frames = () =>
    page
      .locator("#art canvas")
      .evaluate((c) =>
        [8, 24, 40, 56, 72].map((x) =>
          Math.round(c.getContext("2d").getImageData(x, 8, 1, 1).data[0] / 48),
        ),
      );
  const move = async (n) => {
    const b = await page
      .locator("#rows > :first-child > button")
      .nth(n - 1)
      .boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  };
  await page.click("#play", { button: "right" });
  await page.getByRole("button", { name: "Enable sound scrubbing" }).click();
  await page.evaluate(() => {
    const p = AudioBufferSourceNode.prototype;
    const start = p.start;
    window.previewSpy = {
      offsets: [],
      restore() {
        p.start = start;
        delete window.previewSpy;
      },
    };
    p.start = function (time, offset) {
      if (this.context instanceof AudioContext)
        previewSpy.offsets.push(Math.round(offset * 1000));
      return start.apply(this, arguments);
    };
  });
  try {
    assert.deepEqual(await frames(), [2, 1, 2, 1, 1]);
    await move(1);
    await page.mouse.down();
    await move(3);
    await page.waitForFunction(() => previewSpy.offsets.length === 2);
    assert.deepEqual(await page.evaluate(() => previewSpy.offsets), [300, 300]);
    assert.deepEqual(await frames(), [4, 3, 4, 3, 1]);
    // The legacy preview exposure filter must keep the fourth-frame mark.
    assert.equal(
      await page
        .locator("#art canvas")
        .evaluate((c) => c.getContext("2d").getImageData(8, 24, 1, 1).data[0]),
      144,
    );
    await move(8);
    await page.waitForFunction(() => previewSpy.offsets.length === 4);
    assert.deepEqual(
      await page.evaluate(() => previewSpy.offsets.slice(2)),
      [0, 0],
    );
    assert.deepEqual(await frames(), [1, 4, 1, 4, 1]);
    await page.mouse.up();
    // Drive the editor's timer deterministically while Web Audio prepares
    // a real mix and starts it at the current playhead on each resume.
    await page.evaluate(() => {
      const original = window.setInterval;
      previewSpy.timerRestore = () => (window.setInterval = original);
      window.setInterval = (fn, period, ...args) => {
        if (period !== 100) return original(fn, period, ...args);
        previewSpy.tick = fn;
        return -1;
      };
    });
    const playAt = async (expected) => {
      await page.evaluate(() => (previewSpy.offsets.length = 0));
      await click("play");
      await page.waitForFunction(() => previewSpy.offsets.length === 1);
      assert.equal(await page.evaluate(() => previewSpy.offsets[0]), expected);
    };
    const advance = () => page.evaluate(() => previewSpy.tick());
    await playAt(700);
    await advance();
    assert.deepEqual(await frames(), [2, 1, 2, 1, 1]);
    await click("play");
    await playAt(800);
    await advance();
    assert.deepEqual(await frames(), [3, 2, 3, 2, 1]);
    await advance();
    assert.deepEqual(await frames(), [2, 1, 2, 1, 1]);
    assert.equal(await page.evaluate(() => previewSpy.offsets.at(-1)), 0);
    await click("play");
  } finally {
    await page.mouse.up();
    await page.evaluate(() => {
      previewSpy.timerRestore?.();
      previewSpy.restore();
    });
    await page.click("#play", { button: "right" });
    await page.getByRole("button", { name: "Disable sound scrubbing" }).click();
  }
  await click("projects");
}
