import assert from "node:assert/strict";
import {
  readSource,
  checkFiles,
  format,
} from "../apps/desktop/project-files.js";
import { prepareClassic } from "../apps/desktop/local-scripts.js";
import {
  projectBitmaps,
  loadImages,
} from "../packages/runtime/player-images.js";
import {
  customFilter,
  softwareFilters,
} from "../packages/runtime/canvas-filters.js";

function prepare(files, options = {}) {
  const scene = {
    symbols: {
      root: { children: [{ instanceActions: "on (release) { trace(1); }" }] },
      nested: { actions: { 1: "stop();" } },
    },
  };
  const project = {
    scene,
    actions: { 1: "stop();" },
    actionScriptVersion: 2,
    classicFiles: files,
    ...options,
  };
  return { scene, ...prepareClassic(project) };
}
for (const name of [
  "./x.as",
  "../x.as",
  "tmp/.cache/x.as",
  "x",
  "file:///a.as",
  "p\\x.as",
  "x?".repeat(257),
])
  assert.equal(format(name), undefined);
const files = new Map([["header.as", "stop();"]]);
await assert.rejects(readSource(files, "header.as", 0), /Duplicate/);
assert.throws(() => checkFiles(new Map([["a.as", {}]])), /Invalid local file/);
assert.throws(
  () => checkFiles(new Map(Array.from({ length: 257 }, (_, n) => [n, ""]))),
  /256/,
);
const MiB = 1024 * 1024;
assert.throws(
  () => checkFiles(new Map([["a.txt", "X".repeat(MiB * 2)]])),
  /1 MiB/,
);
assert.throws(
  () =>
    checkFiles(
      new Map([
        ["a.png", "X".repeat(MiB * 10)],
        ["b.jpg", "X".repeat(MiB * 10)],
      ]),
    ),
  /total/,
);
assert.throws(() => prepare({ "evil.js": "" }), /supported file/);
const sample = prepare(
  {
    "data.as": 'trace("inside");',
    "shared.as": "trace(8);",
    "ui/init.as": "#include '../shared.as';",
    "ui/Card.as":
      '/* class Wrong */ class ui.Card { function f() { #include "init.as" } }',
    "test.xml": "YQ==",
    "s.wav": "YWI=",
    "song.mp3": "YWJj",
    "fake.as":
      'trace("class Wrong"); // interface Wrong\n/* class Wrong extends Card */',
  },
  {
    actions: {
      1: String.raw`#include ".\DATA.as"
  // #include "unavailable.as"
  trace('#include "skip.as"');
  /* #include "never.as" */`,
    },
    classicSources: {
      Base: 'class Base { function run(){ #include "data.as" } }',
    },
  },
);
assert.match(sample.classes.Card, /trace\(8\)/);
assert.match(sample.classes.Base, /inside/);
assert.deepEqual(Object.keys(sample.classes), ["Base", "Card"]);
assert.equal(sample.scene.classicAssets["test.xml"].mime, "application/xml");
assert.equal(sample.scene.sounds["s.wav"].bytes, "YWI=");
assert.match(sample.actions[1], /inside/);
assert.match(sample.actions[1], /never.as/);
assert.deepEqual(
  prepare({ "Class.as": "class Item {}" }, { actionScriptVersion: 1 }).classes,
  {},
);
assert.throws(
  () => prepare({ "new.as": "class X {}", "legacy.as": "class test.X {}" }),
  /Duplicate/,
);
assert.throws(() => prepare({ "a.as": "class __proto__ {}" }), /reserved/);
for (const sounds of [{ "a.wav": {} }, { key: { name: "a.wav" } }])
  assert.throws(
    () => prepare({ "a.wav": "" }, { scene: { symbols: {}, sounds } }),
    /Library/,
  );
function rejection(body, files, re) {
  assert.throws(() => prepare(files, { actions: { 1: body } }), re);
}
rejection('#include "../x.as"', {}, /Invalid local/);
rejection('#include "x.as"', {}, /Missing/);
rejection('#include "xx.as"', { "XX.AS": "", "Xx.as": "" }, /ambiguous/);
rejection('#include "a.as"', { "a.as": '#include "a.as"' }, /Circular/);
rejection('#include "a.as"'.repeat(4097), { "a.as": "" }, /Too many/);
rejection('#include "a.as"'.repeat(8), { "a.as": " ".repeat(MiB) }, /limit/);
rejection(
  '#include "0.as"',
  Object.fromEntries(
    Array.from({ length: 34 }, (_, n) => [
      n + ".as",
      '#include "' + (n + 1) + '.as"',
    ]),
  ),
  /limit/,
);

const image =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const data = prepare({ "clip.png": image, "vars.txt": "aGk=" }).scene;
const cache = new Map([[image, {}]]);
const preload = projectBitmaps(data.symbols, data.classicAssets);
assert.equal(preload.size, 1);
await loadImages(data, [], cache, preload);
const surface = { canvas: { width: 1, height: 1 } };
const callback = {
  processPixels(ctx) {
    ctx.drawn = true;
  },
};
assert(customFilter(callback));
softwareFilters(surface, callback);
assert(surface.drawn);
console.log(
  "Local includes, class dependencies, media paths, size limits and pixel callbacks passed.",
);
