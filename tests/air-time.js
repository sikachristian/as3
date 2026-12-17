import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pose, solveBones } from "../packages/runtime/index.js";

const { scene } = JSON.parse(
  readFileSync("examples/Air Time.as3studio", "utf8"),
);
const root = scene.symbols[scene.root];
const { push, apex, touchdown } = root.labels;
assert.equal(root.frames, 90);
assert.equal(scene.fps, 30);
let start;
for (let frame = 1; frame <= root.frames; frame++) {
  const parts = root.children.map((placement) => ({
    placement,
    name: placement.name,
    ...pose(placement, frame),
  }));
  solveBones(parts, frame, scene.fps);
  const rig = Object.fromEntries(parts.map((part) => [part.name, part]));
  for (const [side, ankleX] of [
    ["Left", 459],
    ["Right", 421],
  ]) {
    const chain = rig["rig" + side + "Thigh"]._chain;
    const foot = rig["rig" + side + "Foot"];
    // The toe is 37 px forward and 20 px below the trainer's ankle pivot.
    const angle = (foot.rotation * Math.PI) / 180;
    const x = foot.x + 37 * Math.cos(angle) - 20 * Math.sin(angle);
    const y = foot.y + 37 * Math.sin(angle) + 20 * Math.cos(angle);
    const label = side + " foot at frame " + frame;
    if (frame <= push || frame >= touchdown) {
      assert(
        Math.abs(y - 610) < 0.2 && Math.abs(x - ankleX - 37) < 0.2,
        label + " slipped",
      );
    } else assert(y < 610, label + " touched the floor during flight");
    if (frame === apex) assert(y < 470, label + " did not lift at apex");
    assert(
      Math.hypot(chain.tx - foot.x, chain.ty - foot.y) < 0.001,
      label + " detached",
    );
  }
  const values = parts.map((p) => [
    p.x,
    p.y,
    p.rotation,
    p.scaleX,
    p.scaleY,
    p.alpha,
  ]);
  if (frame === 1) start = values;
  if (frame === root.frames)
    assert.deepEqual(values, start, "Air Time loop seam");
}
console.log("Air Time passed 90 frames of foot contact, joint and loop checks");
