// Run with a local copy of the original FLA. No third-party artwork is checked in.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readBinaryFla } from "../apps/desktop/binary-fla.js";
import { nameImport, stageClipLayers } from "../apps/desktop/import-names.js";
import { validateScene } from "../packages/scene/validate.js";
const source = new File(
  [await readFile(process.argv[2])],
  "CandyBarAdventure.fla",
);
const project = nameImport(await readBinaryFla(source, ""));
const { scene } = project;
validateScene(scene);
const { symbols } = scene,
  root = symbols[scene.root];
assert.deepEqual(
  [scene.width, scene.height, scene.fps, root.frames],
  [550, 400, 18, 1040],
);
assert.equal(root.children.length, 26);
assert.equal(
  root.children.reduce((n, p) => n + Object.keys(p.keys).length, 0),
  1396,
);
const mask = root.children.find((p) => p.layerName === "Groozy");
assert.equal(root.children.filter((p) => p.mask === mask.name).length, 3);
assert.deepEqual(Object.keys(root.cues).map(Number), [78, 149, 213, 393, 456]);
for (const { id } of Object.values(root.cues))
  assert.equal(
    Buffer.from(scene.sounds[id].bytes, "base64").toString("ascii", 0, 4),
    "RIFF",
  );
for (const name of ["Arm Straight", "Eye Normal"]) {
  const drawing = Object.values(symbols).find(
    (d) => d.title === name + " Artwork 1",
  );
  assert.equal(drawing.art[0][6].split("M").length, 2);
}
assert.ok(Object.values(symbols).some((d) => d.art.some((op) => op[7]?.stops)));
for (const d of Object.values(symbols)) {
  for (const field of ["left", "top", "w", "h"])
    if (field in d) assert.ok(Number.isFinite(d[field]), d.title);
}
console.log("CandyBar timeline, masks, fills, contours and cues passed");

const masked = root.children.filter((p) => p.mask === mask.name)
  .flatMap((p) => symbols[p.symbol].children.map((child) => child.symbol));
stageClipLayers(project);
validateScene(scene);
assert.ok(root.children.includes(mask));
assert.deepEqual(root.children.filter((p) => p.mask === mask.name).map((p) => p.symbol), masked);
console.log("Separate stage layers retain the composite mask and target order");
