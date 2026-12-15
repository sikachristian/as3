// Optional regression check against the local source, without bundling the FLA.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readXfl } from "../apps/desktop/xfl.js";
import { nameImport, stageClipLayers } from "../apps/desktop/import-names.js";
import { graphicFrame, pose } from "../packages/runtime/index.js";
import { validateScene } from "../packages/scene/validate.js";
const file = new File(
  [await readFile(process.argv[2])],
  "Pico Christmas assetss.fla",
);
const project = nameImport(await readXfl(file, ""));
const { scene, legacy } = project;
validateScene(scene);
const { symbols } = scene,
  report = legacy.importReport;
assert.deepEqual(
  [scene.width, scene.height, scene.fps, symbols.scene.frames],
  [1920, 1080, 24, 330],
);
assert.equal(report.omitted, 0);
assert.deepEqual(report.missingReferences, {});
assert.equal(report.symbols, 160);
const placements = Object.values(symbols).flatMap((d) => d.children ?? []);
assert.equal(placements.filter((c) => c.symbol.startsWith("clip")).length, 556);
assert.equal(placements.filter((c) => c.hidden).length, 29);
assert.equal(symbols.clip12.children.length, 5);
assert.deepEqual(Object.keys(symbols.clip12.children[0].keys), [
  "1",
  "3",
  "5",
  "7",
  "9",
]);
// Recompose the first left-note placement and compare with the stored 16.16 matrix.
const p = symbols[symbols.clip18.children[0].symbol].children[0];
const angle = (p.rotation * Math.PI) / 180,
  a = p.scaleX * Math.cos(angle),
  b = p.scaleX * Math.sin(angle);
assert.deepEqual(
  [
    a,
    b,
    a * p.shearX - p.scaleY * Math.sin(angle),
    b * p.shearX + p.scaleY * Math.cos(angle),
  ].map((x) => Math.round(x * 65536)),
  [36525, -54387, 56201, 33481],
);
console.log("Pico source placements, nested visibility, poses and skew passed");

// A held exposure may repeat its artwork. It must still resolve to a visible
// drawing, and the miss pose must composite its tint over the base colors.
function visibleAt(d, frame, active = []) {
  for (const p of d.children ?? []) {
    if (p.hidden || !pose(p, frame).visible) continue;
    const child = symbols[p.symbol];
    active.push(p);
    visibleAt(child, graphicFrame(p, frame, child.frames), active);
  }
  return active;
}
for (let frame = 1; frame <= 330; frame++) {
  const active = visibleAt(symbols.scene, frame);
  assert.ok(
    active.some((p) => symbols[p.symbol].art.length),
    "Blank frame " + frame,
  );
  if (frame === 81) assert.ok(active.some((p) => p.blendMode === "hardlight"));
}
assert.equal(placements.filter((p) => p.blendMode === "hardlight").length, 4);
console.log("All 330 frames have art, including the Hard Light exposure at 81");

const source = symbols[symbols.scene.children[0].symbol].children;
stageClipLayers(project);
validateScene(scene);
const layers = symbols.scene.children;
assert.equal(layers.length, 27);
assert.equal(new Set(layers.map((p) => p.layerName)).size, 27);
assert.deepEqual(layers.map((p) => p.symbol), source.map((p) => p.symbol));
for (let frame = 1; frame <= 330; frame++) {
  const displayed = (list) => list.filter((p) => pose(p, frame).visible)
    .map((p) => [p.symbol, graphicFrame(p, frame, symbols[p.symbol].frames), pose(p, frame)]);
  assert.deepEqual(displayed(layers), displayed(source));
}
console.log("27 separate Pico layers preserve every exposure and local frame");
