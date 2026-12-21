import assert from "node:assert/strict";
import { environment } from "../packages/compiler/classic-environment.js";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { classicVM } from "../packages/compiler/classic-vm.js";
import "./classic-geometry.js";
import {
  Event,
  EventDispatcher,
  timerClass,
} from "../packages/runtime/events.js";

const timers = new Set();
let channel,
  plays = 0,
  stops = 0;
class Sound {
  load(req) {
    this.length = 3000;
    this.bytesLoaded = this.bytesTotal = 240;
    assert.equal(req.url, "ring");
  }
  play(offset, repeats, transform) {
    if (!this.length) return null;
    plays++;
    channel = Object.assign(new EventDispatcher(), {
      position: offset,
      repeats,
      soundTransform: transform,
      stop() {
        stops++;
      },
    });
    return channel;
  }
}
class SoundTransform {
  volume = 1;
  pan = 0;
}
class URLRequest {
  constructor(url) {
    this.url = url;
  }
}
const flash = {
  media: { Sound, SoundTransform },
  net: { URLRequest },
  utils: { Timer: timerClass(timers), getTimer: () => 350 },
};
const root = Object.assign(new EventDispatcher(), {
  stageWidth: 640,
  stageHeight: 440,
});
const scope = new Map(),
  lib = classicLibrary(2),
  vm = classicVM(2, lib);
const table = (data) => new Map(Object.entries(data));
const log = [];
environment({
  lib,
  vm,
  root,
  scope,
  flash,
  trace: (...args) => log.push(args),
  table,
});
const { get, set, globals } = lib;
const ref = (key) => get(globals, key);
const call = (obj, key, ...args) => get(obj, key)(...args);
assert.equal(ref("_global"), globals);
assert.equal(ref("_root"), scope);
assert.equal(ref("_level0"), scope);
assert.equal(ref("getTimer")(), 350);
assert.equal(ref("MovieClip")(), undefined);
assert.equal(ref("Matrix"), get(get(ref("flash"), "geom"), "Matrix"));
assert.equal(get(ref("Stage"), "width"), 640);
assert.equal(get(ref("Stage"), "height"), 440);
ref("trace")("hi", 23, [4, 5], scope);
assert.deepEqual(log.pop(), ["hi", "23", "4,5", "[object Object]"]);

const key = ref("Key"),
  mouse = ref("Mouse");
const listener = table({
  onKeyDown: () => log.push(call(key, "getCode")),
  onKeyUp: () => log.push(call(key, "getAscii")),
  onMouseMove: () => log.push("move"),
  onMouseWheel: (delta) => log.push(delta),
});
assert(call(key, "addListener", listener));
assert(!call(key, "addListener", listener));
assert(call(mouse, "addListener", listener));
function dispatch(type, props) {
  root.dispatchEvent(Object.assign(new Event(type), props));
}
dispatch("keyDown", { keyCode: 65, charCode: 97 });
assert(call(key, "isDown", 65));
dispatch("keyUp", { keyCode: 65, charCode: 97 });
assert(!call(key, "isDown", 65));
dispatch("mouseMove");
dispatch("mouseDown");
dispatch("mouseWheel", { delta: 3 });
assert.deepEqual(log.splice(0), [65, 97, "move", 3]);
assert(call(mouse, "removeListener", listener));
const broadcaster = new Map();
call(ref("AsBroadcaster"), "initialize", broadcaster);
call(broadcaster, "addListener", listener);
set(listener, "action", function (arg) {
  log.push([this === listener, arg]);
});
call(broadcaster, "broadcastMessage", "action", 8);
assert.deepEqual(log.pop(), [true, 8]);
for (let i = 1; i < 256; i++) call(broadcaster, "addListener", new Map());
assert.throws(
  () => call(broadcaster, "addListener", new Map()),
  /Too many listeners/,
);

function tick(delay) {
  for (const timer of [...timers]) timer.advance(delay);
}
const interval = ref("setInterval")(
  function (a, b) {
    log.push([this === scope, a, b]);
  },
  20,
  1,
  2,
);
ref("setTimeout")(listener, "action", 0, "later");
tick(1);
assert.deepEqual(log.pop(), [true, "later"]);
assert.equal(timers.size, 1);
tick(19);
tick(20);
assert.deepEqual(log.splice(0), [
  [true, 1, 2],
  [true, 1, 2],
]);
ref("clearInterval")(interval);
const ids = Array.from({ length: 256 }, () => ref("setTimeout")(() => {}, 200));
assert.throws(
  () => ref("setInterval")(() => {}, 400),
  /Too many ActionScript timers/,
);
for (const id of ids) ref("clearTimeout")(id);
assert.equal(timers.size, 0);

const sound = ref("Sound")();
call(sound, "start");
assert.equal(plays, 0);
assert.equal(get(sound, "position"), 0);
call(sound, "attachSound", "ring");
assert.equal(get(sound, "duration"), 3000);
assert.equal(call(sound, "getBytesLoaded"), 240);
assert.equal(call(sound, "getBytesTotal"), 240);
call(sound, "setVolume", 75);
assert.equal(call(sound, "getVolume"), 75);
call(sound, "start", 0.25, 3);
assert.equal(channel.repeats, 2);
assert.equal(get(sound, "position"), 250);
call(sound, "setPan", -25);
assert.equal(call(sound, "getPan"), -25);
assert.equal(channel.soundTransform.pan, -0.25);
call(sound, "stop");
assert.equal(stops, 1);
call(sound, "start");
set(sound, "onSoundComplete", () => log.push("done"));
channel.dispatchEvent(new Event("soundComplete"));
assert.equal(log.pop(), "done");
for (let n = 0; n < 128; n++) {
  const s = ref("Sound")();
  call(s, "attachSound", "ring");
  call(s, "start");
}
assert.throws(() => call(sound, "start"), /Too many sounds/);
ref("stopAllSounds")();
assert.equal(stops, 129);
const query = ref("LoadVars")();
call(query, "decode", "title=Time+and+space&count=24");
assert.equal(get(query, "title"), "Time and space");
assert.equal(call(query, "toString"), "title=Time+and+space&count=24");
console.log(
  "Classic stage, input, broadcasting, timers, sounds and LoadVars passed",
);

// Stub the platform's parser in Node. The XML tree and its operations remain
// Flash-only handles, independent of the original detached document.
const originalParser = globalThis.DOMParser;
const leaf = { nodeName: "leaf", nodeType: 1, attributes: [], childNodes: [] };
const data = {
  nodeName: "data",
  nodeType: 1,
  attributes: [{ name: "kind", value: 'a"b' }],
  childNodes: [
    { nodeType: 8, nodeValue: "skipped" },
    { nodeType: 3, nodeValue: " " },
    leaf,
    { nodeType: 4, nodeValue: "x<y & z" },
  ],
};
globalThis.DOMParser = class {
  parseFromString(raw, type) {
    assert.equal(type, "application/xml");
    assert(!/DOCTYPE|ENTITY/.test(raw));
    return {
      querySelector: () => raw === "malformed",
      documentElement:
        raw === "huge" ? { ...leaf, childNodes: Array(8192).fill(leaf) } : data,
    };
  }
};
try {
  const doc = ref("XML")("fixture");
  assert.equal(get(doc, "status"), 0);
  const element = get(doc, "firstChild"),
    last = get(element, "lastChild");
  assert.equal(get(last, "parentNode"), element);
  assert.equal(get(element, "childNodes").length, 3);
  assert.equal(get(get(last, "previousSibling"), "nextSibling"), last);
  assert.equal(get(doc, "nextSibling"), null);
  assert.equal(get(element, "nextSibling"), null);
  assert.equal(get(last, "firstChild"), null);
  assert.equal(get(last, "lastChild"), null);
  assert.equal(call(doc, "hasChildNodes"), true);
  assert.equal(
    call(doc, "toString"),
    '<data kind="a&quot;b"> <leaf />x&lt;y &amp; z</data>',
  );
  const clone = call(element, "cloneNode", true);
  assert.equal(call(clone, "toString"), call(element, "toString"));
  const before = call(doc, "createElement", "before");
  const word = call(doc, "createTextNode", "new");
  call(before, "appendChild", word);
  call(element, "insertBefore", before, last);
  assert.equal(get(last, "previousSibling"), before);
  assert.throws(() => call(before, "appendChild", doc), /cycle/);
  call(element, "appendChild", word);
  assert.equal(call(before, "hasChildNodes"), false);
  call(element, "insertBefore", word, word);
  call(element, "appendChild", false);
  call(word, "removeNode");
  assert.equal(get(word, "parentNode"), null);
  assert.equal(get(last, "nodeValue"), "x<y & z");
  assert.equal(
    call(call(element, "cloneNode", false), "toString"),
    '<data kind="a&quot;b" />',
  );
  set(doc, "ignoreWhite", true);
  call(doc, "parseXML", "fixture");
  assert.equal(get(element, "parentNode"), null);
  assert.equal(get(get(doc, "firstChild"), "childNodes").length, 2);
  call(doc, "parseXML", "malformed");
  assert.equal(get(doc, "status"), -6);
  call(doc, "parseXML", "<!DOCTYPE ignored>");
  assert.equal(get(doc, "firstChild"), null);
  assert.throws(() => call(doc, "parseXML", "huge"), /Too many XML nodes/);
  const wide = get(doc, "firstChild");
  call(wide, "appendChild", word);
  assert.throws(
    () => call(wide, "appendChild", before),
    /Too many XML children/,
  );
  const deep = ref("XML")();
  let end = deep;
  for (let i = 0; i < 128; i++) {
    const child = ref("XMLNode")(1, "x");
    call(end, "appendChild", child);
    end = child;
  }
  assert.throws(() => call(end, "appendChild", before), /too deep/);
  const wrapper = ref("XMLNode")(1, "wrapper");
  call(wrapper, "appendChild", deep);
  assert.throws(() => call(wrapper, "toString"), /too deep/);
} finally {
  if (originalParser) globalThis.DOMParser = originalParser;
  else delete globalThis.DOMParser;
}
console.log("AS1 / AS2 local XML tree, serialization and bounds passed");
