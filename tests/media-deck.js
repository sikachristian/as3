// Deterministic device failures and cancellation complement the real files in
// tests/browser/cutroom.js. Keep the host fakes scoped to this module.
import assert from "node:assert/strict";
import { deckClass } from "../packages/runtime/media-deck.js";

const saved = new Map();
function host(name, value) {
  saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  globalThis[name] = value;
}
const resources = new Set();
let kind,
  status,
  preview,
  output,
  picked,
  present,
  posterDraws = 0,
  valid = true,
  now = 0;
const track = { stop() {} };
const stream = {
  addTrack() {},
  getTracks: () => [track],
  getAudioTracks: () => [track],
};
const canvas = {
  ...new EventTarget(),
  events: {},
  after(picker) {
    assert.equal(picker.type, "file");
    assert.ok(picker.hidden && picker.multiple);
    picker.remove = () => { picker.removed = true; };
  },
  addEventListener(key, listener) {
    this.events[key] = listener;
  },
  focus() {},
  captureStream() {
    if (kind === "noCapture") throw Error("Capture unavailable");
    return stream;
  },
  getContext() {
    return {
      canvas: this,
      drawImage() {
        if (kind === "lateFrame") posterDraws++;
      },
      save() {},
      restore() {},
      beginPath() {},
      rect() {},
      fillRect() {},
      clip() {},
    };
  },
};
const node = () => ({
  connect(target) {
    return target;
  },
  disconnect() {},
  start() {},
  stop() {},
  pan: {},
  gain: { linearRampToValueAtTime() {}, setValueAtTime() {} },
  getFloatTimeDomainData(samples) {
    samples[0] = -0.5;
  },
});
const file = (name) => new File(["sample"], name);
const wav = file("music.wav"),
  video = file("A.mp4");
const event = { preventDefault() {}, dataTransfer: { files: [wav] } };
function project(header) {
  const text = JSON.stringify({
    type: "flashERAS Cutroom 1",
    state: {},
    files: [],
    ...header,
  });
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(text.length);
  return new File([prefix, text], "invalid.cutroom");
}
try {
  host("window", new EventTarget());
  host("parent", {
    postMessage(data) {
      output = data;
    },
  });
  host("document", {
    querySelector: () => preview,
    createElement(name) {
      if (name === "canvas") return Object.create(canvas);
      if (name === "input")
        return {
          files: [wav],
          click() {
            picked = this.onchange();
          },
        };
      if (name === "a")
        return {
          click() {
            output = this.download;
          },
        };
      const v = {
        muted: false,
        paused: true,
        videoWidth: kind === "bad dimensions" ? 0 : 40,
        videoHeight: 40,
        duration: kind === "live" ? Infinity : kind === "truncated" ? 0.01 : 4,
        readyState: 0,
        play() {
          return Promise.reject(new Error("Playback blocked"));
        },
        pause() {},
        requestVideoFrameCallback(callback) {
          if (kind === "lateFrame") present = callback;
          else if (kind !== "tailTimeout")
            callback(0, { mediaTime: kind === "stalled" ? 0.1 : 1 });
        },
        removeAttribute() {},
        load() {},
        set currentTime(time) {
          this.time = time;
          if (this.onseeked) {
            this.duration = 8;
            this.onseeked();
          }
        },
        get currentTime() {
          return this.time || 0;
        },
        set onloadeddata(callback) {
          if (kind === "error") this.onerror();
          else if (kind !== "timeout") callback();
        },
      };
      if (kind === "noFrameCallback") delete v.requestVideoFrameCallback;
      return v;
    },
  });
  host(
    "AudioContext",
    class {
      currentTime = 0;
      async decodeAudioData() {
        if (kind === "silent") throw Error("Silent");
        return {
          duration: kind === "shortSound" ? 0.01 : 5,
          length: kind === "long" ? 2 ** 29 : 128,
          numberOfChannels: 2,
          getChannelData: () => new Float32Array(128).fill(0.25),
        };
      }
      createBufferSource = node;
      createAnalyser = node;
      createGain = node;
      createStereoPanner = node;
      createMediaStreamDestination() {
        return { stream };
      }
      resume() {}
      close() {}
    },
  );
  host(
    "MediaRecorder",
    class {
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = "recording";
        if (kind === "cancel") deck.cancel();
        if (kind === "broken") {
          this.state = "inactive";
          this.onerror({ error: "Codec unavailable" });
        }
      }
      stop() {
        this.ondataavailable({
          data: new Blob(kind === "empty" ? [] : ["frame"]),
        });
        this.onstop();
      }
    },
  );
  host("setTimeout", (fn, delay) => {
    if ((delay === 15000 && kind !== "timeout") || delay === 3000) return;
    if (delay === 250 && kind === "lateFrame") return;
    if (delay === 1500 || (delay === 2500 && kind !== "tailTimeout")) return;
    if (delay < 250) deck.audio.currentTime = ++now / 100;
    fn();
  });
  const Deck = deckClass(canvas, resources);
  const deck = new Deck(
    (data) => {
      assert.ok(Array.isArray(data));
    },
    (message) => {
      status = message;
    },
    () => valid,
  );
  canvas.events.dragover(event);
  canvas.events.drop(event);
  deck.browse();
  assert.equal(picked, undefined);
  await deck.importFiles([]);
  while (deck.busy) await Promise.resolve();
  deck.picker.oncancel();
  deck.browse();
  await picked;
  assert.equal(deck.picker.value, "");
  assert.equal(deck.items.length, 2);
  const posters = new Deck(deck.change, deck.status, deck.validate);
  kind = "lateFrame";
  const loading = posters.importFiles([video]);
  await Promise.resolve();
  assert.equal(posterDraws, 0);
  present();
  await loading;
  assert.equal(posterDraws, 1);
  assert.equal(posters.items[0].poster.width, 160);
  // A hidden window may stop frame callbacks. Older players have none.
  for (kind of ["tailTimeout", "noFrameCallback"]) {
    await posters.importFiles([video]);
    assert.equal(status, "Media imported");
  }
  posters.close();
  kind = undefined;
  const failure = async (files, pattern) => {
    const before = deck.items;
    await deck.importFiles(files);
    assert.match(status, pattern);
    assert.equal(deck.items, before);
  };
  await failure(
    [new File([Buffer.from([1, 0, 0, 0])], "bad.cutroom")],
    /header/,
  );
  for (const change of [
    { type: "bad" },
    { files: 0 },
    { files: Array(49) },
    { state: null },
  ])
    await failure([project(change)], /Invalid Cutroom/);
  for (const size of [1.5, -1, 4])
    await failure([project({ files: [{ size }] })], /Missing project/);
  await failure(Array(48).fill(wav), /48 files/);
  await failure([{ name: "big", size: 2 ** 30 }], /512 MiB/);
  for (const [mode, message] of [
    ["timeout", /timed out/],
    ["error", /Unsupported video/],
    ["bad dimensions", /No playable/],
    ["long", /shorter/],
  ]) {
    kind = mode;
    await failure([video], message);
  }
  kind = "silent";
  await failure([wav], /Unsupported audio/);
  await deck.importFiles([video]);
  kind = "live";
  await deck.importFiles([file("B.webm")]);
  assert.equal(deck.items[3].info.duration, 8);
  const slot = { def: { w: 16, h: 9 } };
  deck.thumbnail(slot, 2);
  assert.equal(slot.bitmap.width, 160);
  deck.show(
    slot,
    [
      [0, 0, 0, 1, 1],
      [1, 2, 1, 1, 0.5],
    ],
    true,
  );
  const monitor = deck.monitors.get(slot);
  assert.equal(monitor.slots.size, 1);
  monitor.slots.get(1).readyState = 3;
  deck.show(slot, [[1, 2, 0, 1, 1]], false);
  deck.show(slot, [[1, 3, 1, 1, 1]], true);
  deck.show(slot, [], false);
  assert.equal(monitor.slots.size, 0);
  const cues = [
    [0, 0, 0, 0, 3, 0.5, 0.25, 0.5],
    [0, 0, 0, 0, 3, 1, 0, 0],
    [0, 1, 0, 0, 1, 1, 0, 0],
    [0, 1, 0, 4, 3, 1, 0, 0],
    [2, 2, 0, 0, 1, 1, 0, 0],
  ];
  deck.listen(cues, 1);
  assert.equal(deck.voices.length, 2);
  assert.equal(deck.level(0), 0.5);
  assert.equal(deck.level(1), 0);
  deck.listen(cues, 2.9);
  deck.listen(cues, 0);
  preview = true;
  deck.save({ marks: [1] });
  assert.equal(output.name, "Sequence.cutroom");
  const original = new File([output.as3Export], output.name);
  const sample = new Deck(deck.change, deck.status, deck.validate);
  assert.equal(output.as3SampleReady, true);
  const send = (source, data) => window.dispatchEvent(
    Object.assign(new Event("message"), { source, data }),
  );
  send(window, { as3Sample: original });
  send(parent, { as3Sample: "path" });
  assert.equal(sample.busy, undefined);
  send(parent, { as3Sample: original });
  while (sample.busy) await Promise.resolve();
  assert.equal(output.as3SampleReady, false);
  assert.equal(sample.items.length, 4);
  send(parent, { as3Sample: original });
  assert.equal(sample.busy, false);
  sample.close();
  valid = false;
  await failure([original], /Invalid sequence/);
  valid = true;
  await deck.importFiles([original]);
  assert.equal(status, "Project opened");
  assert.equal(deck.items.length, 4);
  preview = false;
  for (const [mode, pattern] of [
    ["noCapture", /Capture unavailable/],
    ["empty", /Empty recording/],
    ["truncated", /Short video/],
    ["shortSound", /Short audio/],
    ["silentRender", /Exported Sequence.webm/],
    ["stalled", /Incomplete picture/],
    ["tailTimeout", /Incomplete picture/],
    ["normal", /Exported Sequence.mp4/],
    ["cancel", /canceled/],
    ["broken", /Codec unavailable/],
  ]) {
    kind = mode;
    const render = deck.render(
      mode === "normal" ? "mp4" : "webm",
      mode === "stalled" ? 1920 : 1280,
      30,
      mode === "silentRender" ? 0.08 : 1,
      () => [[0, 2, 0, 1, 1]],
      mode === "silentRender" ? [] : cues,
    );
    await deck.render();
    await render;
    assert.match(status, pattern);
    assert.equal(deck.busy, false);
  }
  assert.equal(output, "Sequence.mp4");
  window.dispatchEvent(new Event("pagehide"));
  assert.ok(deck.picker.removed);
  assert.equal(resources.size, 0);
} finally {
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
}
