import assert from "node:assert/strict";
import { wave } from "../audio.js";

export async function checkScrubSound(page, upload, click) {
  const stream = {
    id: "beat",
    mode: "stream",
    start: 0.1,
    end: 0.5,
    plays: 2,
    volume: 0.6,
    pan: 0.25,
    envelope: [
      [0, 0, 1],
      [1, 1, 0],
    ],
  };
  await upload({
    name: "Stream scrubbing",
    actions: {},
    main: "package { public class Main {} }",
    scene: {
      version: 1,
      width: 120,
      height: 80,
      fps: 10,
      root: "app",
      sounds: {
        beat: {
          name: "beat.wav",
          bytes: wave().toString("base64"),
          duration: 1,
          peaks: [],
        },
      },
      symbols: {
        app: {
          frames: 10,
          children: [{ name: "child", symbol: "nested", start: 2 }],
          cues: {
            2: { ...stream, segment: [0.13, 0.38] },
            5: { ...stream, mode: "event" },
          },
        },
        nested: {
          frames: 11,
          children: [],
          art: [],
          cues: { 7: { ...stream, end: 0.35, loop: true } },
        },
      },
    },
  });
  const command = async (name) => {
    await page.click("#play", { button: "right" });
    await page
      .getByRole("dialog", { name: "Playback controls" })
      .getByRole("button", { name, exact: true })
      .click();
  };
  const move = async (f) => {
    const b = await page
      .locator("#rows > :first-child > button")
      .nth(f - 1)
      .boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  };
  const begin = async () => {
    await command("Rewind · Home");
    await move(1);
    await page.mouse.down();
    await move(1);
  };
  // Spy on native Web Audio scheduling without replacing the audio graph.
  await page.evaluate(() => {
    const state = (window.scrubProbe = {
      voices: [],
      gains: [],
      contexts: [],
      decodes: 0,
    });
    const p = AudioBufferSourceNode.prototype;
    const start = p.start,
      stop = p.stop;
    const d = BaseAudioContext.prototype;
    const decode = d.decodeAudioData;
    const a = AudioParam.prototype;
    const gain = a.setValueAtTime;
    p.start = function (time, offset) {
      if (this.context instanceof AudioContext && this.loopEnd > 0) {
        state.voices.push({
          time,
          offset,
          loop: this.loop,
          end: this.loopEnd,
          source: this,
        });
      }
      return start.apply(this, arguments);
    };
    p.stop = function (time) {
      const entry = state.voices.find((v) => v.source === this);
      if (entry && time !== undefined) entry.duration = time - entry.time;
      return stop.apply(this, arguments);
    };
    a.setValueAtTime = function (level) {
      state.gains.push(level);
      return gain.apply(this, arguments);
    };
    d.decodeAudioData = async function (...args) {
      if (!(this instanceof AudioContext)) return decode.apply(this, args);
      state.contexts.push(this);
      state.decodes++;
      if (state.fail) {
        await state.wait.promise;
        throw Error("Failed sample");
      }
      const decoded = await decode.apply(this, args);
      if (state.wait) await state.wait.promise;
      return decoded;
    };
    state.restore = () => {
      p.start = start;
      p.stop = stop;
      a.setValueAtTime = gain;
      d.decodeAudioData = decode;
      delete window.scrubProbe;
    };
  });
  const wait = (n) =>
    page.waitForFunction((n) => scrubProbe.voices.length === n, n);
  const closed = () =>
    page.waitForFunction(() =>
      scrubProbe.contexts.every((c) => c.state === "closed"),
    );
  try {
    await begin();
    await move(4);
    await page.mouse.up();
    await command("Enable sound scrubbing");
    await command("Mute preview");
    await begin();
    await move(3);
    await page.mouse.up();
    await command("Unmute preview");
    await command("Step backward · ,");
    await begin();
    await move(5);
    assert.equal(await page.evaluate(() => scrubProbe.decodes), 0);
    await move(4);
    await wait(1);
    await move(2);
    await wait(2);
    await move(9);
    await wait(3);
    await move(6);
    await wait(4);
    await page.mouse.up();
    await closed();
    const data = await page.evaluate(() => ({
      decodes: scrubProbe.decodes,
      voices: scrubProbe.voices.map(({ offset, duration, loop, end }) =>
        [offset, duration, end].map((x) => Math.round(x * 1000)).concat(loop),
      ),
      levels: scrubProbe.gains.map((x) => Math.round(x * 10000)),
    }));
    assert.equal(data.decodes, 1);
    assert.deepEqual(data.voices, [
      [430, 50, 500, true],
      [230, 80, 500, true],
      [150, 80, 350, true],
      [100, 80, 350, true],
    ]);
    assert(Math.abs(data.levels[0] - 6188) <= 1);
    assert.equal(data.levels[2], 1750);
    // A slow decode must not play a skipped frame or outlive the gesture.
    for (const release of [false, true]) {
      await page.evaluate(() => {
        scrubProbe.wait = Promise.withResolvers();
      });
      await begin();
      await move(2);
      if (release) await page.mouse.up();
      else await move(4);
      await page.evaluate(() => scrubProbe.wait.resolve());
      if (!release) {
        await wait(5);
        await page.mouse.up();
      }
      await closed();
    }
    await page.evaluate(() => {
      scrubProbe.fail = true;
      scrubProbe.wait = Promise.withResolvers();
    });
    await begin();
    await move(2);
    await page.mouse.up();
    await page.evaluate(() => scrubProbe.wait.resolve());
    await begin();
    await move(3);
    await page.getByText("Sound scrubbing failed. Failed sample").waitFor();
    await page.mouse.up();
    await closed();
    assert.equal(await page.evaluate(() => scrubProbe.voices.length), 5);
    await command("Disable sound scrubbing");
  } finally {
    await page.evaluate(() => scrubProbe.restore());
  }
  await click("projects");
}
