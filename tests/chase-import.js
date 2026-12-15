// Supply the original chase.fla and the publisher's 17-7.fla locally.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { readXfl } from "../apps/desktop/xfl.js";
import { nameImport, stageClipLayers } from "../apps/desktop/import-names.js";
import { validateScene } from "../packages/scene/validate.js";
const [source, companion] = await Promise.all(
  process.argv
    .slice(2, 4)
    .map(async (file) => new File([await readFile(file)], basename(file))),
);
const original = await readXfl(source, "");
assert.deepEqual(original.legacy.importReport.missingReferences, { 281: 14 });
const fixed = await readXfl(source, "", companion);
const { scene, legacy } = fixed;
assert.deepEqual(legacy.importReport.missingReferences, {});
assert.deepEqual(legacy.unresolved, []);
assert.equal(legacy.importReport.omitted, 0);
assert.equal(legacy.recovery.unresolvedPlacements, 0);
assert.equal(legacy.importReport.linked[0].placements, 14);
assert.equal(scene.symbols.clip281.title, "Bubble 1 Stand");
assert.equal(scene.symbols.clip281.children.length, 7);
assert.equal(scene.symbols.clip410.children.length, 14);
const placements = (s) =>
  s.symbols.clip410.children.map(({ name, ...pose }) => pose);
assert.deepEqual(placements(scene), placements(original.scene));
assert.deepEqual(scene.symbols.scene, original.scene.symbols.scene);
// Generated instance and drawing IDs depend on build order. Compare the
// local artwork and transforms recursively, independent of those IDs.
function art(s, id) {
  const d = s.symbols[id];
  return [
    d.title,
    d.art,
    d.children?.map(({ name, symbol, ...pose }) => [pose, art(s, symbol)]),
  ];
}
for (const p of scene.symbols.clip281.children)
  assert.deepEqual(art(scene, p.symbol), art(original.scene, p.symbol));
validateScene(stageClipLayers(nameImport(fixed)).scene);
assert.equal(scene.symbols.scene.frames, 695);
assert.equal(scene.symbols.scene.children.length, 187);
const bytes = new Uint8Array(await companion.arrayBuffer());
const owner = new Uint8Array(await source.arrayBuffer());
const { streams } = await import("../apps/desktop/binary-fla.js");
const parent = streams(owner.buffer).get("Symbol 410");
const at = Buffer.from(bytes.buffer).indexOf(parent);
assert.ok(at >= 0);
bytes[at + 4] ^= 1;
const different = await readXfl(source, "", new File([bytes], "different.fla"));
assert.deepEqual(different.legacy.importReport.missingReferences, { 281: 14 });
console.log(
  "Chase relinks 14 placements, preserves the stage and rejects a changed owner",
);
