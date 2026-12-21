import assert from "node:assert/strict";
import { classicVideo } from "../packages/compiler/classic-video.js";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { classicVM } from "../packages/compiler/classic-vm.js";
import { MovieClip } from "../packages/runtime/display-list.js";
import { Event } from "../packages/runtime/events.js";

const lib = classicLibrary(2),
  vm = classicVM(2, lib),
  table = (obj) => new Map(Object.entries(obj));
const { get, set, globals } = lib,
  root = new MovieClip();
const frames = ["YQ==", "YWI=", "YWJj"],
  images = new Map(frames.map((frame, i) => [frame, { i }]));
const audio = [];
set(globals, "Sound", () =>
  table({
    attachSound: (id) => audio.push(id),
    start: (offset) => audio.push(offset),
    stop: () => audio.push("stop"),
  }),
);
const reel = {
  w: 20,
  h: 10,
  video: frames,
  frames: 3,
  title: "Sample.flv",
  soundtrack: "local",
  embeddedCues: [
    { frame: 2, name: "door" },
    { frame: 2, name: "bell", type: "event" },
  ],
};
const scene = {
  fps: 10,
  symbols: {
    s: { frames: 1 },
    m: reel,
    b: { ...reel, soundtrack: null, embeddedCues: undefined },
  },
};
const { attachVideo } = classicVideo({ lib, vm, root, scene, images, table });
const conn = get(globals, "NetConnection")(),
  make = get(globals, "NetStream"),
  stream = make(conn);
const call = (method, ...args) => get(stream, method)(...args);
const tick = () => root.dispatchEvent(new Event("enterFrame"));
const target = new MovieClip(),
  listeners = [],
  markers = [];
set(stream, "onStatus", (e) => listeners.push(get(e, "code")));
set(stream, "onCuePoint", (e) => markers.push(get(e, "name") + get(e, "time")));
set(stream, "onMetaData", (e) => assert.equal(get(e, "duration"), 0.3));
assert.equal(get(stream, "bytesTotal"), 0);
assert.equal(get(stream, "bytesLoaded"), 0);
assert.equal(get(stream, "currentFps"), 0);
call("pause");
call("seek", 1);
assert.throws(() => attachVideo(target, conn), /embedded NetStream/);
attachVideo(target, stream);
assert(!call("play", "Sample.flv"));
assert(!get(conn, "connect")("https://external"));
assert(get(conn, "connect")(null));
assert(get(conn, "isConnected"));
assert(!call("play", "remote.flv"));
assert(call("play", "Sample.flv"));
assert.equal(get(stream, "bytesTotal"), 6);
assert.equal(get(stream, "bytesLoaded"), 6);
assert.equal(get(stream, "currentFps"), 10);
assert.equal(get(stream, "bufferLength"), 0.3);
assert.equal(target.bitmap.i, 0);
assert.equal(target.def.h, 10);
assert.equal(target.def.w, 20);
call("setBufferTime", 2);
assert.equal(get(stream, "bufferTime"), 2);
tick();
assert.equal(get(stream, "time"), 0.1);
assert.deepEqual(markers, ["door0.1", "bell0.1"]);
assert.equal(target.bitmap.i, 1);
call("pause");
call("pause", true);
tick();
assert.equal(target.bitmap.i, 1);
call("seek", 0);
assert.equal(target.bitmap.i, 0);
call("pause", false);
call("seek", 0.2);
assert.equal(target.bitmap.i, 2);
tick();
assert(!root.hasEventListener("enterFrame"));
assert.deepEqual(audio, ["local", 0, "stop", 0, "stop", 0.2, "stop"]);
assert.deepEqual(listeners, [
  "NetStream.Play.StreamNotFound",
  "NetStream.Play.StreamNotFound",
  "NetStream.Play.Start",
  "NetStream.Pause.Notify",
  "NetStream.Seek.Notify",
  "NetStream.Unpause.Notify",
  "NetStream.Seek.Notify",
  "NetStream.Play.Stop",
]);
attachVideo(target, null);
assert.equal(target.bitmap, null);
assert(call("play", "b", 0.1, 0.1));
tick();
call("close");
const other = get(globals, "NetConnection")();
get(other, "connect")(null);
for (let i = 0; i < 64; i++) get(make(i === 0 ? other : conn), "play")("b");
assert.throws(() => call("play", "b"), /Too many video streams/);
get(conn, "close")();
assert(root.hasEventListener("enterFrame"));
get(other, "close")();
assert(!root.hasEventListener("enterFrame"));
get(conn, "connect")(null);
const early = make(conn),
  late = make(conn);
get(early, "play")("m", 0, 0);
get(late, "play")("m");
set(early, "onStatus", () => get(conn, "close")());
tick();
get(late, "pause")(true);
get(late, "pause")(false);
get(late, "setBufferTime")(0);
get(conn, "connect")(null);
set(late, "onStatus", (e) => {
  if (get(e, "code") === "NetStream.Play.Start") get(late, "close")();
});
get(late, "play")("b");
assert.equal(get(late, "bufferLength"), 0);
console.log(
  "Classic embedded video, clock, local soundtrack, status and cues passed",
);
