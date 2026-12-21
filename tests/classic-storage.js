import assert from "node:assert/strict";
import { installStorage } from "../packages/compiler/classic-storage.js";
import {
  classicLibrary,
  nativeInstance,
} from "../packages/compiler/classic-library.js";
import { classicVM } from "../packages/compiler/classic-vm.js";
import { parseClassic } from "../packages/compiler/classic.js";

const records = new Map([["unrelated", "preserve"]]);
const browser = {
  location: { pathname: "/demo.html", protocol: "https:" },
  localStorage: {
    getItem: (key) => records.get(key),
    setItem: (key, val) => records.set(key, val),
    removeItem: (key) => records.delete(key),
  },
};
function movie(project = "launch", host = browser, version = 2) {
  const lib = classicLibrary(version);
  const vm = classicVM(version, lib);
  // Use an isolated in-memory Storage implementation in all tests.
  installStorage(lib, project, vm.charge, host);
  const ctor = lib.get(lib.globals, "SharedObject"),
    scope = new Map();
  return {
    ...lib,
    ctor,
    load: lib.get(ctor, "getLocal"),
    run: (code) => vm.run(parseClassic(code, version, "storage"), scope),
    value: (key) => lib.get(scope, key),
  };
}
const { load, ctor, get, set, value, run } = movie();
assert.throws(() => ctor(), /getLocal/);
assert.equal(load(""), null);
assert.equal(load("x".repeat(257)), null);
assert.equal(load("slot", "x".repeat(1025)), null);
assert.equal(load("slot", "/", true) instanceof Map, true);
assert.equal(movie("x", {}).load("secure", "", true), null);
run(`
var save=SharedObject.getLocal("slot");
var oldSize=save.getSize();
save.data.name="Pilot";
save.data.stage=2;
save.data.preferences={sound:true,last:null,colors:["rose",undefined,new Date(400)]};
save.data.special=[NaN,Infinity,-Infinity,-0,new Date(NaN)];
save.data.other=save.data.preferences;
save.data.date=save.data.preferences.colors[2];
save.data.preferences.owner=save.data;
save.data.loop=[];
save.data.loop.push(save.data.loop);
var ok=save.flush();
var size=save.getSize();
`);
assert.equal(value("ok"), true);
assert.equal(value("oldSize"), 0);
assert(value("size") > 0);
const save = value("save");
assert.equal(load("slot"), save);
assert(nativeInstance(save, ctor));
assert.equal(records.size, 2);
const record = [...records.keys()].find((s) =>
  s.startsWith("flashERAS:local:v1:"),
);
assert.equal(value("size"), Buffer.byteLength(records.get(record)));
assert.notEqual(load("slot", "/different"), save);
assert.equal(get(movie("other").load("slot"), "getSize")(), 0);
const reopened = movie(),
  copy = reopened.load("slot");
const restored = reopened.get(copy, "data");
assert.equal(restored.get("other"), restored.get("preferences"));
assert.equal(restored.get("preferences").get("owner"), restored);
assert.equal(
  restored.get("date"),
  restored.get("preferences").get("colors")[2],
);
assert.equal(restored.get("loop")[0], restored.get("loop"));
const [nan, plus, minus, zero, invalidDate] = restored.get("special");
assert(Number.isNaN(nan));
assert.equal(plus, Infinity);
assert.equal(minus, -Infinity);
assert(Object.is(zero, -0));
assert(Number.isNaN(invalidDate.getTime()));
restored.delete("special");
get(save, "data").delete("special");
assert.deepEqual(restored, get(save, "data"));
reopened.get(copy, "clear")();
assert.equal(reopened.get(copy, "getSize")(), 0);
assert.deepEqual([...records], [["unrelated", "preserve"]]);
for (const invalid of [
  "bad JSON",
  "[]",
  "{}",
  "42",
  '["object",[[1,true]]]',
  '["date","abc"]',
  '["object",[["attack",["ref",-1]]]]',
  '["object",[["attack",["ref","constructor"]]]]',
  '["ref",0]',
  '["number","1"]',
  '["array","abc"]',
  "x".repeat(102401),
]) {
  records.set(record, invalid);
  const next = movie();
  assert.equal(next.get(next.load("slot"), "getSize")(), 0);
}
records.delete(record);

const data = get(save, "data");
let tooDeep = null;
for (let i = 0; i < 35; i++) tooDeep = [tooDeep];
for (const v of [
  tooDeep,
  () => {},
  "x".repeat(102401),
  "é".repeat(55000),
  [new Array(62000), new Array(62000)],
]) {
  set(data, "invalid", v);
  assert.equal(get(save, "flush")(), false);
}
assert(!records.has(record));
for (let i = 2; i < 127; i++) load("slot" + i);
assert.throws(() => load("over limit"), /Too many SharedObjects/);

const opaque = movie(
  "sandbox",
  {
    get localStorage() {
      throw Error("Storage denied");
    },
  },
  1,
);
opaque.run(
  'var progress=SharedObject.getLocal("test");progress.Data.score=42;var ok=progress.flush();',
);
assert.equal(opaque.value("ok"), false);
assert.equal(opaque.get(opaque.load("test"), "data").get("score"), 42);
const minimal = classicLibrary(2);
installStorage(minimal);
installStorage(minimal, "blank", undefined, browser);
assert(minimal.get(minimal.globals.get("SharedObject"), "getLocal")("slot"));
const repeat = movie();
assert.throws(
  () =>
    repeat.run(
      'var s=SharedObject.getLocal("loop");s.data.a=1;while(true)s.flush();',
    ),
  /instruction limit/,
);
console.log(
  "SharedObject local saves, isolation, size limits and opaque-origin fallback passed",
);
