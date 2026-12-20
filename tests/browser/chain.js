import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pose, solveBones } from "../../packages/runtime/index.js";

export async function checkChain(page, upload, click, download) {
  const ik = {
    a: 40,
    b: 30,
    c: 20,
    hand: "third",
    lower: "middle",
    target: "target",
  };
  const arm = { x: 0, y: 0, placement: { ik } },
    middle = { name: "middle", placement: {} },
    hand = { name: "third", placement: { pivotX: 3, pivotY: 2 } },
    goal = { name: "target", x: 40, y: 25, placement: {} };
  solveBones([arm, middle, goal]);
  assert.equal(arm._chain, null);
  for (const reverse of [false, true]) {
    ik.reverse = reverse;
    solveBones([arm, middle, hand, goal]);
    assert.ok(
      Math.hypot(arm._chain.tx - goal.x, arm._chain.ty - goal.y) < 1e-7,
    );
    assert.ok(Math.abs(hand.x + 3 - arm._chain.wx) < 1e-7);
    assert.equal(arm._chain.wrist < 0, reverse);
  }
  assert.equal(
    pose(
      {
        keys: { 1: { wrist: 0, tween: true }, 5: { wrist: 60, visible: true } },
      },
      3,
    ).wrist,
    30,
  );
  // Both sleeves share one vector source. The two arms still deform
  // independently, and solving a new frame must not replace the texture.
  const shared = await page.evaluate(async () => {
    const { createPlayer } = await import("/player.js");
    const { scene } = await (await fetch("/posing")).json();
    for (const def of Object.values(scene.symbols)) delete def.scripts;
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const { rigLeftArm: left, rigRightArm: right } = player.root;
      const texture = left._texture;
      player.step();
      return (
        texture instanceof ImageBitmap &&
        texture === right._texture &&
        texture === left._texture &&
        left._mesh !== right._mesh
      );
    } finally {
      player.destroy();
    }
  });
  assert.equal(shared, true);
  await click("posing");
  await page.getByTitle("rigLeftArm · 1", { exact: true }).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const select = async (name, value) =>
    (await reveal(page, field(name))).selectOption(value);
  const edit = async (name, value) => {
    const target = await reveal(page, field(name));
    await target.fill(value);
    await target.press("Tab");
  };
  const button = async (name) =>
    (
      await reveal(
        page,
        page.getByRole("button", { name, exact: true, includeHidden: true }),
      )
    ).click();
  const joint = (part) => field("rigLeftArm " + part);
  const drag = async (part, dx, dy) => {
    const b = await joint(part).boundingBox(),
      x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  await select("Third bone", "rigTorso");
  await select("Third bone", "");
  await select("Third bone", "rigTorso");
  await edit("Third length", "38");
  await select("Deformation", "@solid");
  await button("Bind points");
  await field("Mesh point 3").dispatchEvent("click");
  assert.equal(await field("Selected mesh point").inputValue(), "2");
  await select("Bound bones", "0");
  await select("Bound bones", "");
  await select("Bound bones", "0");
  await select("Selected mesh point", "41");
  await select("Bound bones", "1,2");
  await select("Selected mesh point", "83");
  await select("Bound bones", "2");
  await button("Finish binding");
  await select("Wrist rotation", "range");
  await edit("Wrist minimum", "-10");
  await edit("Wrist maximum", "10");
  await drag("tip", 20, 3);
  await select("Kinematics", "fk");
  assert.ok(
    Math.abs(Number(await field("Wrist angle").inputValue()) + 10) < 0.01,
  );
  await edit("Wrist angle", "5");
  await drag("wrist", 12, -6);
  await drag("tip", 55, -44);
  assert.ok(Math.abs(Number(await field("Wrist angle").inputValue())) > 10);
  const stage = await Promise.all(
    ["root", "bend", "wrist", "tip"].map((part) =>
      joint(part).evaluate((node) => [
        +node.getAttribute("cx"),
        +node.getAttribute("cy"),
      ]),
    ),
  );
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const playback = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    player.step();
    const arm = player.root.rigLeftArm;
    const { x, y, jx, jy, wx, wy, tx, ty, wrist, hand } = arm._chain;
    const result = {
      pose: [
        [x, y],
        [jx, jy],
        [wx, wy],
        [tx, ty],
      ],
      wrist,
      covered: hand._covered,
      mesh: arm._mesh.flat(),
    };
    player.destroy();
    return result;
  }, saved.scene);
  assert.deepEqual(playback.pose, stage);
  assert.ok(Math.abs((Math.abs(playback.wrist) * 180) / Math.PI - 10) < 1e-6);
  assert.equal(playback.covered, true);
  assert.equal(playback.mesh.length, 98);
  const layers = saved.scene.symbols[saved.scene.root].children;
  const upper = layers.find((p) => p.name === "rigLeftArm");
  assert.deepEqual(upper.ik.skin.bindings, { 2: [0], 41: [1, 2], 83: [2] });
  const restored = layers.map((p) => ({
    ...pose(p, 1),
    placement: p,
    name: p.name,
  }));
  solveBones(restored);
  assert.deepEqual(
    restored.find((p) => p.name === upper.name)._mesh.flat(),
    playback.mesh,
  );
  await select("Third bone", "");
  assert.equal(await joint("wrist").count(), 0);
  await button("Bind points");
  await select("Selected mesh point", "41");
  assert.equal(await field("Bound bones").inputValue(), "1");
  await select("Selected mesh point", "83");
  assert.equal(await field("Bound bones").inputValue(), "");
  await button("Finish binding");
  await click("projects");
}
