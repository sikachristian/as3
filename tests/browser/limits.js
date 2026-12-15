import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { solveBones } from "../../packages/runtime/index.js";
export async function checkLimits(page, upload, click, download) {
  const rig = {
    a: 40,
    b: 30,
    lower: "forearm",
    target: "tip",
    shoulderLimits: [-30, 15],
    elbowLimits: [10, 50],
  };
  const upper = { x: 0, y: 0, placement: { ik: rig } },
    lower = { name: "forearm", placement: {} },
    tip = { name: "tip", x: 0, y: 20, placement: {} };
  const solve = () => solveBones([upper, lower, tip]);
  solve();
  assert.ok(Math.abs(upper.rotation - 15) < 1e-6);
  assert.ok(Math.abs(lower.rotation - 65) < 1e-6);
  Object.assign(upper, { fk: true, shoulder: -100, flex: -40 });
  solve();
  assert.ok(Math.abs(upper.rotation + 30) < 1e-6);
  assert.ok(Math.abs(lower.rotation + 20) < 1e-6);
  await click("posing");
  await page.getByTitle("rigLeftArm · 1", { exact: true }).click();
  const field = (n) => page.getByLabel(n, { exact: true });
  const edit = async (n, v) => {
    await reveal(page, field(n));
    await field(n).fill(v);
    await field(n).press("Tab");
  };
  const mode = async (title, value) =>
    (await reveal(page, field(title + " rotation"))).selectOption(value);
  await mode("Shoulder", "range");
  await edit("Shoulder minimum", "-25");
  await edit("Shoulder maximum", "40");
  await mode("Elbow", "fixed");
  await edit("Elbow fixed angle", "30");
  assert.equal(await page.locator("#joints .rotationLimit").count(), 2);
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const ik = saved.scene.symbols[saved.scene.root].children.find(
    (p) => p.name === "rigLeftArm",
  ).ik;
  assert.deepEqual(ik.shoulderLimits, [-25, 40]);
  assert.deepEqual(ik.elbowLimits, [30, 30]);
  await mode("Elbow", "free");
  assert.equal(await page.locator("#joints .rotationLimit").count(), 1);
  await click("undo");
  assert.equal(await field("Elbow fixed angle").inputValue(), "30");
  await click("projects");
}
