import assert from "node:assert/strict";
import { instanceName, nameImport } from "../apps/desktop/import-names.js";

assert.equal(instanceName(undefined, []), "artwork");
assert.equal(
  instanceName("URL icon.JPG", [{ name: "UrLicOn" }, { name: "urlIcon2" }]),
  "urlIcon3",
);
assert.equal(instanceName("20-bees", []), "art20Bees");
assert.equal(instanceName("class", []), "artClass");
assert.equal(instanceName("toString", []), "artToString");
assert.equal(instanceName("a".repeat(100), []), "a".repeat(65));

const children = [
  { name: "instance1", symbol: "m" },
  { name: "instance2", symbol: "guide" },
  { name: "kite", symbol: "kite", mask: "instance1", motionGuide: "instance2" },
  { name: "KITE", symbol: "kite", originalName: "kept" },
  { name: "mask", symbol: "m" },
  { name: "instance3", symbol: "missing" },
  { name: "shape", symbol: "shape" },
];
const symbols = {
  root: { children },
  m: { title: "  Board  " },
  guide: {
    title: "layer 4",
    originalTitle: "Original",
    children: [{ name: "instance7", symbol: "pic" }],
  },
  pic: { bitmap: "x" },
  kite: { title: "bitmap-4" },
  shape: { text: " Shape " },
  caption: { field: true },
  movie: { kind: "video" },
  playing: { frames: 2 },
  wide: { w: 10, h: 1 },
  tall: { w: 1, h: 10 },
  flat: { w: 5, h: 4 },
  duplicate: { title: "BOARD" },
  role: { title: "btPlay" },
};
const project = { scene: { root: "root", symbols } };
assert.equal(nameImport(project), project);
assert.deepEqual(
  children.map((p) => p.name),
  ["board", "stageClip", "kite", "kite2", "board2", "artwork", "shape"],
);
assert.equal(children[0].originalName, "instance1");
assert.equal(children[3].originalName, "kept");
assert.equal(children[2].mask, "board");
assert.equal(children[2].motionGuide, "stageClip");
assert.equal(symbols.guide.originalTitle, "Original");
assert.equal(symbols.kite.originalTitle, "bitmap-4");
assert.deepEqual(
  Object.values(symbols)
    .slice(1)
    .map((d) => d.title),
  [
    "Board",
    "Stage Clip",
    "Stage Clip Image",
    "Kite",
    "Shape",
    "Text",
    "Video",
    "Animation",
    "Bar",
    "Line",
    "Shape 2",
    "BOARD 2",
    "Play Button",
  ],
);

const names = [
  "btplay",
  "btstop",
  "btpause",
  "seekbar",
  "bg",
  "instance1",
  "up",
];
const player = {
  scene: {
    root: "stage",
    symbols: {
      stage: {
        title: "Player",
        children: names.map((name, i) => ({ name, symbol: "s" + i })),
      },
      ...Object.fromEntries(names.map((_, i) => ["s" + i, {}])),
    },
  },
};
nameImport(player);
assert.deepEqual(
  player.scene.symbols.stage.children.map((p) => p.name),
  [
    "playButton",
    "stopButton",
    "pauseButton",
    "seekBar",
    "seekBackground",
    "playerBackground",
    "volumeUpButton",
  ],
);
assert.equal(player.scene.symbols.s5.title, "Player Background");
console.log("Import names, role hints, collisions and references passed");

// A child named button would shadow the player’s native control element.
for (const name of [
  "button",
  "bitmap",
  "def",
  "placement",
  "enter",
  "listeners",
]) {
  assert.notEqual(instanceName(name, []), name);
  const child = { name, symbol: "art" };
  nameImport({
    scene: {
      root: "stage",
      symbols: { stage: { children: [child] }, art: { title: name } },
    },
  });
  assert.notEqual(child.name, name);
  assert.equal(child.originalName, name);
}
