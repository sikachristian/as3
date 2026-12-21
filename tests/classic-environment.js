import assert from "node:assert/strict";
import { environment } from "../packages/compiler/classic-environment.js";
import {
  classicLibrary,
  nativeInstance,
} from "../packages/compiler/classic-library.js";
import { classicVM } from "../packages/compiler/classic-vm.js";
import {
  assetPath,
  assetText,
} from "../packages/compiler/classic-env-assets.js";
import "./classic-geometry.js";
import {
  Event,
  EventDispatcher,
  timerClass,
} from "../packages/runtime/events.js";

const timers = new Set();
let routes = [];
const context = {
  createChannelSplitter: () => ({
    connect(node, input) {
      node.input = input;
    },
  }),
  createChannelMerger: () => ({ connect() {} }),
  createGain() {
    const node = {
      gain: { value: 1 },
      connect(_merge, _input, output) {
        this.output = output;
      },
    };
    routes.push(node);
    return node;
  },
};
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
      source: {
        context,
        buffer: { numberOfChannels: 2 },
        connect() {},
        disconnect() {},
      },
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
const embedded = (mime, source) => ({
  mime,
  data: Buffer.from(source).toString("base64"),
});
const assets = {
  "docs/level one.xml": embedded("application/xml", "fixture"),
  "broken.xml": embedded("application/xml", "malformed"),
  "colors.vars": embedded(
    "application/x-www-form-urlencoded",
    "color=blue&symbol=Í",
  ),
  "card.txt": embedded("text/plain", "hello!"),
  "art.png": embedded("image/png", "bytes"),
};
const nativeEvents = new Map();
const canvas = {
  isConnected: true,
  style: {},
  parentElement: { addEventListener: (name, fn) => nativeEvents.set(name, fn) },
};
const peer = {
  handle: new Map(),
  button: {
    focus: () => nativeEvents.get("focusin")({ target: peer.button }),
    blur: () => nativeEvents.get("focusout")({ relatedTarget: null }),
    setSelectionRange(start, end, direction) {
      peer.selectionBeginIndex = start;
      peer.selectionEndIndex = end;
      peer.caretIndex = direction === "backward" ? start : end;
    },
  },
  setSelection(a, b) {
    peer.button.setSelectionRange(a, b);
  },
};
const clips = [root, peer];
const resolve = (root, name) =>
  ({ field: peer, disabled: { enabled: false }, root })[name];
assert.equal(
  assetPath("./docs/level%20one.xml?refresh=4"),
  "docs/level one.xml",
);
for (const p of [
  "/x",
  "../x",
  "x/./y",
  "x//y",
  "x\\y",
  "%2e%2e/x",
  "file:a",
  "https://a",
  "%zz",
  "x".repeat(1025),
])
  assert.equal(assetPath(p), "");
assert.equal(assetText(undefined, "x"), undefined);
assert.equal(assetText(Object.create(assets), "card.txt"), undefined);
for (const data of [
  0,
  "!!!",
  "/w==",
  "a".repeat(1398104),
  "a".repeat(1398105),
]) {
  assert.equal(assetText({ x: { mime: "text/plain", data } }, "x"), undefined);
}
environment({
  lib,
  vm,
  root,
  scope,
  flash,
  assets,
  sounds: { ring: { name: "ring", bytes: "cmluZw==" } },
  clips,
  canvas,
  resolve,
  path: () => "/form/field",
  wrap: (clip) => clip.handle,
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
assert(nativeInstance(ref("MovieClip")(), ref("MovieClip")));
assert.equal(
  get(get(ref("MovieClip"), "prototype"), "constructor"),
  ref("MovieClip"),
);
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
assert(call(key, "removeListener", listener));
dispatch("keyDown", { keyCode: 20 });
dispatch("keyDown", { keyCode: 20 });
assert(call(key, "isToggled", 20));
dispatch("keyUp", { keyCode: 20 });
dispatch("keyDown", { keyCode: 20 });
assert(!call(key, "isToggled", 20));
assert.equal(call(mouse, "hide"), 1);
assert.equal(canvas.style.cursor, "none");
assert.equal(root._mouseHidden, true);
assert.equal(call(mouse, "show"), 0);
assert.equal(canvas.style.cursor, "default");
const otherLib = classicLibrary(2);
environment({
  lib: otherLib,
  vm: classicVM(2, otherLib),
  root: new EventDispatcher(),
  scope,
  flash,
  table,
});
assert.equal(call(get(otherLib.globals, "Mouse"), "show"), 1);
const selection = ref("Selection");
for (const getter of ["getBeginIndex", "getEndIndex", "getCaretIndex"])
  assert.equal(call(selection, getter), -1);
call(selection, "setSelection", 0, 10);
assert.equal(call(selection, "getFocus"), null);
assert(!call(selection, "setFocus", "missing"));
assert(!call(selection, "setFocus", "disabled"));
assert(!call(selection, "setFocus", "root"));
call(
  selection,
  "addListener",
  table({ onSetFocus: (a, b) => log.push([a, b]) }),
);
set(peer.handle, "onSetFocus", (before) => log.push(["focus", before]));
set(peer.handle, "onKillFocus", (after) => log.push(["blur", after]));
assert(call(selection, "setFocus", "field"));
assert.equal(call(selection, "getFocus"), "_level0.form.field");
call(selection, "setSelection", -1, 8);
assert.equal(call(selection, "getBeginIndex"), 0);
assert.equal(call(selection, "getEndIndex"), 8);
assert.equal(call(selection, "getCaretIndex"), 8);
call(selection, "setSelection", 8, 3);
assert.equal(call(selection, "getCaretIndex"), 3);
assert(call(selection, "setFocus", null));
assert.deepEqual(log.splice(0), [
  ["focus", null],
  [null, peer.handle],
  ["blur", null],
  [peer.handle, null],
]);
nativeEvents.get("focusin")({ target: canvas });
assert.equal(call(selection, "getFocus"), null);
canvas.isConnected = false;
assert(call(selection, "setFocus", "field"));
assert(call(selection, "setFocus", "field"));
await Promise.resolve();
assert(call(selection, "setFocus", "field"));
canvas.isConnected = true;
await Promise.resolve();
assert(call(selection, "setFocus", null));
log.length = 0;
const broadcaster = new Map();
call(ref("AsBroadcaster"), "initialize", broadcaster);
call(broadcaster, "addListener", listener);
assert.deepEqual(get(broadcaster, "_listeners"), [listener]);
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

const dispatcher = get(get(ref("mx"), "events"), "EventDispatcher");
const delegate = get(get(ref("mx"), "utils"), "Delegate");
assert.equal(dispatcher, ref("EventDispatcher"));
assert.equal(delegate, ref("Delegate"));
const source = dispatcher();
const event = table({ type: "refresh", value: 14 });
const handler = table({
  refresh: function (event) {
    log.push([this === handler, get(event, "value")]);
  },
});
const fallback = table({ handleEvent: () => log.push("fallback") });
const callback = call(delegate, "create", handler, get(handler, "refresh"));
const another = function (event) {
  assert.equal(this, source);
  assert.equal(get(event, "target"), source);
  call(source, "removeEventListener", "refresh", callback);
};
for (const item of [another, handler, fallback, callback])
  assert(call(source, "addEventListener", "refresh", item));
assert(!call(source, "addEventListener", "refresh", handler));
call(source, "dispatchEvent", event);
assert.deepEqual(log.splice(0), [[true, 14], "fallback", [true, 14]]);
assert(!call(source, "removeEventListener", "refresh", callback));
for (const item of [another, handler, fallback])
  assert(call(source, "removeEventListener", "refresh", item));
call(source, "dispatchEvent", event);
assert.deepEqual(log, []);
const initialized = new Map();
call(dispatcher, "initialize", initialized);
for (let i = 0; i < 256; i++)
  call(initialized, "addEventListener", "change", new Map());
assert.throws(
  () => call(initialized, "addEventListener", "another", new Map()),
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
call(sound, "setVolume", 0);
assert.equal(call(sound, "getVolume"), 0);
call(sound, "setVolume", 75);
assert.equal(call(sound, "getVolume"), 75);
call(sound, "start", 0.25, 3);
assert.equal(channel.repeats, 2);
assert.equal(get(sound, "position"), 250);
call(sound, "setPan", -25);
assert.equal(call(sound, "getPan"), -25);
assert.equal(channel.soundTransform.pan, -0.25);
assert.deepEqual(Object.fromEntries(call(sound, "getTransform")), {
  ll: 100,
  lr: 0,
  rl: 0,
  rr: 75,
});
call(sound, "setTransform", table({ ll: 0, lr: 80, rl: 90, rr: 0 }));
assert.deepEqual(
  routes.map((n) => [n.input, n.output, n.gain.value]),
  [
    [0, 0, 0],
    [0, 1, 0.8],
    [1, 0, 0.9],
    [1, 1, 0],
  ],
);
call(sound, "setTransform", table({ lr: 50 }));
assert.equal(get(call(sound, "getTransform"), "lr"), 50);
assert.equal(routes[1].gain.value, 0.5);
call(sound, "setPan", 0);
assert.deepEqual(
  routes.map((n) => n.gain.value),
  [1, 0, 0, 1],
);
call(sound, "stop");
assert.equal(stops, 1);
call(sound, "start");
routes = [];
channel.source.buffer.numberOfChannels = 1;
call(sound, "setTransform", table({ ll: 90, rr: 20 }));
assert.deepEqual(
  routes.map((n) => n.input),
  [0, 0, 0, 0],
);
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
set(sound, "onLoad", (ok) => log.push(ok));
call(sound, "loadSound", "./ring#1", true);
assert.equal(plays, 131);
assert.equal(log.length, 0);
tick(1);
assert.deepEqual(log.splice(0), [true]);
call(sound, "loadSound", "ring", false);
call(sound, "loadSound", "unknown", false);
tick(1);
assert.deepEqual(log.splice(0), [false]);
call(sound, "loadSound", "https://ring", true);
tick(1);
assert.deepEqual(log.splice(0), [false]);
const query = ref("LoadVars")();
assert.throws(
  () => call(query, "decode", "name=one&".repeat(4097)),
  /Too many loaded variables/,
);
call(query, "decode", "title=Time+and+space&count=24");
assert.equal(get(query, "title"), "Time and space");
assert.equal(call(query, "toString"), "title=Time+and+space&count=24");
assert.equal(ref("String")(query), "title=Time+and+space&count=24");
const response = ref("LoadVars")();
set(response, "onLoad", (ok) => log.push(ok));
assert(call(response, "load", "card.txt"));
assert(call(response, "load", "./colors.vars"));
assert.equal(get(response, "loaded"), false);
assert.equal(call(response, "getBytesLoaded"), 0);
tick(1);
assert.deepEqual(log.splice(0), [true]);
assert.equal(get(response, "symbol"), "Í");
assert.equal(call(response, "getBytesLoaded"), 20);
assert.equal(call(response, "getBytesTotal"), 20);
assert.equal(call(response, "toString"), "color=blue&symbol=%C3%8D");
set(response, "onData", (raw) => log.push(raw));
call(response, "load", "card.txt");
tick(1);
assert.deepEqual(log.splice(0), ["hello!"]);
for (const url of ["https://example.org/secret", "art.png", "absent.txt"]) {
  call(response, "load", url);
  tick(1);
  assert.deepEqual(log.splice(0), [undefined]);
}
set(response, "huge", "x".repeat(1048576));
assert.throws(() => call(response, "toString"), /LoadVars too large/);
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
const qualified = {
  ...data,
  nodeName: "items",
  attributes: [
    { name: "xmlns:r", value: "urn:one" },
    { name: "xmlns", value: "urn:default" },
  ],
  childNodes: [
    {
      ...leaf,
      nodeName: "r:item",
      attributes: [
        { name: "id", value: "a" },
        { name: "xmlns:r", value: "urn:two" },
      ],
    },
  ],
};
globalThis.DOMParser = class {
  parseFromString(raw, type) {
    assert.equal(type, "application/xml");
    assert(!/DOCTYPE|ENTITY/.test(raw));
    return {
      getElementsByTagNameNS: (uri, name) => {
        assert.equal(name, "parsererror");
        return (raw === "malformed" && uri.includes("xhtml")) ||
          (raw === "moz" && uri.includes("mozilla.org"))
          ? [{}]
          : [];
      },
      documentElement:
        raw === "huge"
          ? { ...leaf, childNodes: Array(8192).fill(leaf) }
          : raw.startsWith("<?xml")
            ? qualified
            : data,
    };
  }
};
try {
  const namespaces = ref("XML")('<?xml version="1.0"?><items/>');
  const item = get(get(namespaces, "idMap"), "a");
  assert.equal(get(ref("XMLNode"), "ELEMENT_NODE"), 1);
  assert.equal(get(ref("XMLNode"), "TEXT_NODE"), 3);
  assert.equal(get(namespaces, "xmlDecl"), '<?xml version="1.0"?>');
  assert.equal(get(item, "prefix"), "r");
  assert.equal(get(item, "localName"), "item");
  assert.equal(get(item, "namespaceURI"), "urn:two");
  assert.equal(call(item, "getPrefixForNamespace", "urn:one"), null);
  assert.equal(call(item, "getPrefixForNamespace", "urn:two"), "r");
  assert.equal(call(item, "getNamespaceForPrefix", ""), "urn:default");
  assert.equal(get(get(item, "parentNode"), "namespaceURI"), "urn:default");
  assert.equal(get(get(item, "parentNode"), "localName"), "items");
  assert.equal(get(namespaces, "prefix"), null);
  assert.equal(get(namespaces, "localName"), null);
  assert.equal(get(namespaces, "namespaceURI"), "");
  set(get(ref("XML"), "prototype"), "ignoreWhite", true);
  assert.equal(
    get(get(ref("XML")("fixture"), "firstChild"), "childNodes").length,
    2,
  );
  set(get(ref("XML"), "prototype"), "ignoreWhite", false);
  const loaded = ref("XML")();
  set(loaded, "onLoad", (ok) => log.push(ok));
  call(loaded, "load", "./docs/level%20one.xml");
  tick(1);
  assert.deepEqual(log.splice(0), [true]);
  assert.equal(get(get(loaded, "firstChild"), "nodeName"), "data");
  call(loaded, "load", "broken.xml");
  tick(1);
  assert.deepEqual(log.splice(0), [false]);
  assert.equal(get(loaded, "status"), -6);
  call(loaded, "load", "file:///etc/passwd");
  tick(1);
  assert.deepEqual(log.splice(0), [false]);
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
  assert.equal(ref("String")(element), call(element, "toString"));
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
  call(doc, "parseXML", "moz");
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
