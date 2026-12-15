import assert from "node:assert/strict";
export function wave() {
  const b = Buffer.alloc(8044);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(8000, 40);
  for (let i = 0; i < 8000; i++)
    b[44 + i] = 128 + Math.round(30 * Math.sin(i * 0.3));
  return b;
}
export async function soundEditor(page) {
  const upload = (buffer) =>
    page.setInputFiles("#soundFile", {
      name: "test.wav",
      mimeType: "audio/wav",
      buffer,
    });
  await page.click("#audio");
  await page.evaluate(() => {
    const input = document.getElementById("soundFile");
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(48 * 1024 * 1024)], "large.wav"));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
  });
  await page.getByText(/Audio exceeds/).waitFor();
  await upload(Buffer.alloc(8));
  await page.getByText(/Import failed. (?!Audio exceeds)/).waitFor();
  await upload(wave());
  await page.getByText(/test.wav.*1.00 s/).waitFor();
  await page.fill("#sound-start", "2");
  await page.click("#assignSound");
  await page.getByText(/Trim end must/).waitFor();
  await page.fill("#sound-start", "0.1");
  await page.fill("#sound-end", "0.6");
  await page.fill("#sound-volume", "0.3");
  await page.selectOption("#sound-mode", "stream");
  await page.fill("#sound-plays", "3");
  await page.click("#assignSound");
  assert.equal(await page.inputValue("#cue"), "custom");
  await page.click("#audio");
  await page.dispatchEvent("#sounds", "change");
  assert.equal(await page.inputValue("#sound-plays"), "3");
  assert.equal(await page.inputValue("#sound-mode"), "stream");
  await page.selectOption("#sound-mode", "event");
  await page.click("#assignSound");
  await page.fill("#frame", "26");
  await page.press("#frame", "Tab");
  await page.click("#audio");
  await page.selectOption("#sound-mode", "stop");
  await page.click("#assignSound");
}
export async function soundPlayer(page) {
  const stream = await page.evaluate(async (bytes) => {
    const { createPlayer } = await import("./player.js");
    const log = [];
    const proto = AudioBufferSourceNode.prototype;
    const start = proto.start,
      stop = proto.stop;
    proto.start = function (now, offset, duration) {
      log.push([+offset.toFixed(3), +duration.toFixed(3)]);
      start.call(this, now, offset, duration);
    };
    proto.stop = function () {
      log.push("stop");
      stop.call(this);
    };
    const cue = {
      id: "wav",
      mode: "stream",
      start: 0.1,
      end: 0.6,
      volume: 0.1,
      plays: 3,
    };
    const scene = {
      version: 1,
      width: 100,
      height: 100,
      fps: 10,
      root: "app",
      sounds: { wav: { bytes } },
      symbols: {
        app: {
          frames: 30,
          cues: { 2: cue, 12: { ...cue, mode: "stop" }, 14: cue },
        },
      },
    };
    const container = document.createElement("div");
    document.body.append(container);
    const p = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
      autoplay: true,
    });
    try {
      container.querySelector("canvas").click();
      p.redraw();
      const go = (f) => {
        p.root.gotoAndPlay(f);
        p.redraw();
      };
      go(2);
      p.redraw();
      go(8);
      p.root.stop();
      p.redraw();
      p.root.play();
      p.redraw();
      go(5);
      go(12);
      go(14);
      go(30);
      go(2);
      p.pause();
      p.resume();
      p.root.gotoAndStop(2);
      p.redraw();
      return log;
    } finally {
      p.destroy();
      container.remove();
      proto.start = start;
      proto.stop = stop;
    }
  }, wave().toString("base64"));
  assert.deepEqual(stream, [
    [0.1, 1],
    "stop",
    [0.2, 0.4],
    "stop",
    [0.2, 0.4],
    "stop",
    [0.4, 0.7],
    "stop",
    [0.1, 1.5],
    "stop",
    [0.1, 1],
    "stop",
  ]);
  const events = await page.evaluate(async (bytes) => {
    const { createPlayer } = await import("./player.js");
    const log = [];
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      log.push([this.loop, ...args]);
      return original.apply(this, args);
    };
    const cue = {
      id: "wav",
      start: 0.1,
      end: 0.6,
      volume: 0.25,
      plays: 3,
      mode: "start",
    };
    const scene = {
      version: 1,
      width: 100,
      height: 100,
      fps: 1,
      root: "app",
      sounds: { wav: { bytes } },
      symbols: { app: { frames: 2, cues: { 2: cue } } },
    };
    const container = document.createElement("section");
    document.body.append(container);
    const p = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
      autoplay: true,
    });
    const go = () => p.root.gotoAndStop(2);
    go();
    container.querySelector("canvas").click();
    go();
    go();
    cue.mode = "event";
    cue.plays = 1;
    go();
    cue.mode = "stop";
    go();
    cue.mode = "start";
    go();
    await new Promise((resolve) => setTimeout(resolve, 180));
    p.destroy();
    container.remove();
    AudioBufferSourceNode.prototype.start = original;
    return log;
  }, wave().toString("base64"));
  assert.deepEqual(events, [
    [true, 0, 0.1, 1.5],
    [false, 0, 0.1, 0.5],
    [false, 0, 0.1, 0.5],
  ]);
}
