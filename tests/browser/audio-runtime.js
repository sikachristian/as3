import { wave } from "../audio.js";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkSound(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 100,
    height: 100,
    fps: 12,
    root: "app",
    symbols: {
      app: {
        frames: 1,
        art: [["rect", 0, 0, 100, 100, "#000000"]],
        children: [],
      },
    },
    sounds: { bell: { name: "bell.wav", bytes: wave().toString("base64") } },
  };
  const observed = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("./player.js");
    let api;
    const container = document.createElement("div");
    const make = (scene) =>
      createPlayer({
        container,
        project: {
          scene,
          link: ({ flash }) => {
            api = flash;
            return flash.display.MovieClip;
          },
        },
      });
    const events = [];
    const empty = await make({ ...scene, sounds: undefined });
    const missing = new api.media.Sound(new api.net.URLRequest("missing.wav"));
    missing.addEventListener("ioError", (e) => events.push(e.text));
    await Promise.resolve();
    events.push(missing.play());
    empty.destroy();
    const player = await make(scene);
    player.setMuted(true);
    const { Sound, SoundTransform, SoundChannel } = api.media;
    const sound = new Sound();
    for (const name of ["open", "progress", "complete"])
      sound.addEventListener(name, (e) => events.push(e.type));
    sound.load(new api.net.URLRequest("bell.wav"));
    await Promise.resolve();
    try {
      sound.load(new api.net.URLRequest("bell.wav"));
    } catch (error) {
      events.push(error.name);
    }
    events.push(
      sound.length,
      sound.bytesLoaded,
      sound.bytesTotal,
      sound.url,
      sound.play(sound.length),
    );
    const byId = new Sound(new api.net.URLRequest("bell"));
    const initial = byId.play();
    player.play();
    container.querySelector("canvas").click();
    initial.addEventListener("soundComplete", () =>
      events.push("unexpected completion"),
    );
    initial.stop();
    initial.stop();
    const pos = initial.position;
    const starts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      starts.push([this.loop, this.loopStart, this.loopEnd, ...args]);
      return start.call(this, ...args);
    };
    const channel = sound.play(950, 1, new SoundTransform(0.25, -0.5));
    AudioBufferSourceNode.prototype.start = start;
    events.push(
      channel instanceof SoundChannel,
      channel.soundTransform.volume,
      channel.soundTransform.pan,
    );
    for (let i = 0; i < 64; i++) {
      const t = new SoundTransform(i / 100, i % 2 ? 2 : -2);
      channel.soundTransform = t;
      t.volume = 0;
      const read = channel.soundTransform;
      if (read.volume !== i / 100 || read.pan !== (i % 2 ? 1 : -1))
        throw Error("Stale SoundChannel transform at assignment " + i);
    }
    channel.soundTransform = new SoundTransform(0.25, -0.5);
    const mix = channel.soundTransform;
    mix.volume = 0.5;
    mix.pan = 1;
    events.push(channel.soundTransform.volume);
    channel.soundTransform = mix;
    events.push(channel.soundTransform.volume, channel.soundTransform.pan);
    const done = new Promise((resolve) =>
      channel.addEventListener(api.events.Event.SOUND_COMPLETE, (e) =>
        resolve(e.target === channel),
      ),
    );
    events.push(await done, channel.position, initial.position === pos);
    sound.play(0, 3);
    player.destroy();
    return { events, starts };
  }, scene);
  assert.deepEqual(observed, {
    events: [
      "Missing library sound missing.wav",
      null,
      "open",
      "progress",
      "complete",
      "ArgumentError",
      1000,
      8044,
      8044,
      "bell.wav",
      null,
      true,
      0.25,
      -0.5,
      0.25,
      0.5,
      1,
      true,
      1000,
      true,
    ],
    starts: [[true, 0.95, 1, 0, 0.95, 0.1]],
  });
  await upload({
    name: "Library sound",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {
      1: `
import flash.events.Event;
import flash.net.URLRequest;
import flash.media.Sound;
import flash.media.SoundChannel;
import flash.media.SoundTransform;
stop();
var effect:Sound = new Sound(new URLRequest("bell.wav"));
var quiet:SoundTransform = new SoundTransform(0, 0.5);
var voice:SoundChannel = effect.play(900, 1, quiet);
voice.soundTransform = quiet;
trace("start",effect.length,effect.bytesLoaded,effect.bytesTotal,effect.url,voice.soundTransform.pan);
voice.addEventListener(Event.SOUND_COMPLETE, finished);
function finished(event:Event):void {
  trace("finished",voice.position);
  voice.stop();
}
`,
    },
  });
  const file = await download("publish");
  await file.saveAs("coverage/sound.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    const log = [];
    offline.on("console", (m) => log.push(m.text()));
    const completed = offline.waitForEvent("console", {
      predicate: (m) => m.text() === "finished 1000",
      timeout: 10000,
    });
    await offline.goto(pathToFileURL("coverage/sound.html").href);
    await offline.locator("canvas").click();
    await completed;
    assert.ok(log.includes("start 1000 8044 8044 bell.wav 0.5"));
  } finally {
    await offline.close();
  }
  await click("projects");
}
