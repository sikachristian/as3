// Optional integration test using the local source archive, without redistributing artwork.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readXfl } from "../apps/desktop/xfl.js";
import { nameImport } from "../apps/desktop/import-names.js";
import { projectBitmaps } from "../packages/runtime/index.js";
import { validateScene } from "../packages/scene/validate.js";
import { bitmapMovie, swfImages } from "../apps/desktop/swf.js";

const source = new File([await readFile(process.argv[2])], "Ending P1.fla");
const { scene, legacy } = nameImport(await readXfl(source, ""));
validateScene(scene);
const root = scene.symbols[scene.root];
assert.deepEqual(
  [scene.width, scene.height, scene.fps, root.frames],
  [1920, 1080, 24, 313],
);
assert.equal(legacy.importReport.stageSource, "document");
assert.equal(legacy.importReport.omitted, 0);
assert.deepEqual(legacy.importReport.missingReferences, {});
assert.equal(legacy.importReport.symbols, 150);
assert.equal(legacy.importReport.drawings, 564);
assert.deepEqual(
  root.children.map((p) => Object.keys(p.keys).length),
  [1, 1, 1, 57, 92, 1, 1, 58, 78, 36, 20, 74, 19, 86, 50, 47, 1],
);
const images = Object.values(scene.symbols).filter((d) => d.bitmap);
assert.equal(images.length, 14);
// Two placements share the same bitmap payload in this document.
assert.equal(projectBitmaps(scene.symbols).size, 13);
assert.ok(images.some((d) => d.w === 10280 && d.h === 1320));
for (const d of images) {
  const png = Buffer.from(d.bitmap, "base64");
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [d.w, d.h]);
}
const movie = bitmapMovie(720, 480, 24, [
  [1, Buffer.from(images.find((d) => d.w === 1385).bitmap, "base64")],
]);
const { width, height } = await swfImages(movie);
assert.deepEqual([width, height], [720, 480]);
console.log("Ending P1 artwork, timeline and native stage checks passed");
