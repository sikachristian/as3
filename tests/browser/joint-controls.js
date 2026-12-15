import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pose, solveBones } from "../../packages/runtime/index.js";

export async function checkJointControls(page, upload, click, download) {
  const first = {
    fk: true,
    x: 96,
    y: 120,
    shoulder: 0,
    flex: 0,
    wrist: 0,
    visible: true,
    tween: true,
  };
  const ik = {
    a: 64,
    b: 56,
    c: 32,
    lower: "middle",
    hand: "hand",
    target: "goal",
  };
  const children = [
    {
      name: "arm",
      symbol: "bone",
      keys: { 1: first, 9: { ...first, x: 156, tween: false } },
      ik,
    },
    { name: "middle", symbol: "bone" },
    { name: "hand", symbol: "bone" },
    { name: "goal", symbol: "point", x: 208, y: 145 },
  ];
  const scene = {
    version: 1,
    width: 384,
    height: 280,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 9, children, art: [["rect", 0, 0, 384, 280, "#ffffff"]] },
      bone: { frames: 1, w: 52, h: 6, art: [["rect", 0, 0, 52, 6, "#223344"]] },
      point: { frames: 1, w: 6, h: 6, art: [["circle", 0, 0, 3, "#ff0000"]] },
    },
  };
  const project = {
    scene,
    name: "Translation limits",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  const field = (name) => page.getByLabel(name, { exact: true });
  const choose = async (name, mode) =>
    (await reveal(page, field(name))).selectOption(mode);
  const set = async (name, n) => {
    const t = await reveal(page, field(name));
    await t.fill(String(n));
    await t.press("Tab");
  };
  const read = async (name) => +(await field(name).inputValue());
  const joint = (name) => field("arm " + name);
  const marker = (name) =>
    joint(name).evaluate((el) => [
      +el.getAttribute("cx"),
      +el.getAttribute("cy"),
    ]);
  const jump = (n) => page.getByTitle("arm · " + n, { exact: true }).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const menu = async (part, name) => {
    await joint(part).click({ button: "right" });
    await page
      .locator("#stageMenu")
      .getByRole("button", { name, exact: true })
      .click();
  };
  const drag = async (name, dx, dy, cancel = false) => {
    const rect = await page.locator("#surface").boundingBox(),
      box = await joint(name).boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(
      x + (dx * rect.width) / scene.width,
      y + (dy * rect.height) / scene.height,
      { steps: 4 },
    );
    if (cancel) await page.dispatchEvent("#joints", "pointercancel");
    await page.mouse.up();
  };
  await upload(project);
  await jump(1);
  await menu("bend", "Release Y");
  await menu("root", "Lock Y");
  await menu("root", "Constrain X");
  await set("Shoulder X minimum", 88);
  await set("Shoulder X maximum", 120);
  assert.ok(await field("Shoulder Y position").isDisabled());
  await drag("root", 64, -48);
  assert.deepEqual(await marker("root"), [120, 120]);
  await click("undo");
  assert.deepEqual(await marker("root"), [96, 120]);
  await drag("shoulder X translation", -48, 0, true);
  assert.equal(await read("Shoulder X position"), 96);
  await drag("shoulder X translation", -48, 0);
  assert.deepEqual(await marker("root"), [88, 120]);
  await click("undo");
  await set("Elbow Y position", 8);
  await choose("Elbow X translation", "range");
  await set("Elbow X minimum", -10);
  await set("Elbow X maximum", 12);
  await joint("elbow X translation").click();
  await drag("elbow X translation", 0, -44);
  assert.equal(await read("Elbow X position"), -10);
  assert.deepEqual((await marker("bend")).map(Math.round), [168, 110]);
  await menu("wrist", "Constrain Y");
  await drag("wrist Y translation", 80, 0);
  assert.equal(await read("Wrist Y position"), 24);
  assert.deepEqual((await marker("wrist")).map(Math.round), [248, 110]);
  await menu("wrist", "Lock Y");
  assert.equal(await joint("wrist Y translation").count(), 0);
  await jump(9);
  await set("Elbow X position", 99);
  assert.equal(await read("Elbow X position"), 12);
  await jump(5);
  assert.equal(await read("Elbow X position"), 1);
  assert.equal(await read("Shoulder X position"), 120);
  assert.equal(await read("Elbow Y position"), 4);
  await set("Elbow Y position", 20);
  assert.equal((await save()).scene.symbols.app.children[0].keys[5].elbowY, 20);
  await click("undo");
  assert.equal(await read("Elbow Y position"), 4);
  await jump(1);
  await menu("root", "Constrain rotation");
  await set("Shoulder minimum", -90);
  await set("Shoulder maximum", 90);
  await drag("shoulder minimum angle", 23, 0);
  await drag("shoulder maximum angle", 35, 0);
  assert.ok(Math.abs((await read("Shoulder minimum")) + 45) < 2);
  assert.ok(Math.abs((await read("Shoulder maximum")) - 45) < 2);
  await set("Upper angle", 130);
  assert.match(await field("Solved Shoulder angle").textContent(), /45°/);
  await menu("bend", "Lock rotation");
  await drag("elbow locked angle", -16, 7);
  assert.ok(Math.abs(await read("Elbow fixed angle")) > 10);
  await menu("bend", "Release rotation");
  assert.equal(await field("Elbow rotation").inputValue(), "free");
  await menu("root", "Release rotation");
  await set("Upper angle", 0);
  await choose("Deformation", "@solid");
  const saved = await save();
  const stage = [];
  for (const n of [1, 5, 9]) {
    await jump(n);
    stage.push(await Promise.all(["root", "bend", "wrist", "tip"].map(marker)));
  }
  await click("projects");
  await upload(saved);
  await jump(5);
  assert.equal(await read("Elbow X position"), 1);
  assert.equal(await read("Wrist Y position"), 24);
  assert.deepEqual(await marker("bend"), stage[1][1]);
  const playback = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const results = [1, 5, 9].map((n) => {
      player.root.gotoAndStop(n);
      player.redraw();
      const { x, y, jx, jy, wx, wy, tx, ty } = player.root.arm._chain;
      return [
        [x, y],
        [jx, jy],
        [wx, wy],
        [tx, ty],
      ];
    });
    player.destroy();
    return results;
  }, saved.scene);
  assert.deepEqual(playback, stage);
  await choose("Third bone", "");
  await jump(1);
  assert.equal(await joint("wrist").count(), 0);
  await click("projects");
  // A translated chain still reaches a reachable IK goal on either branch.
  const layers = saved.scene.symbols.app.children;
  layers[0].keys[1].fk = false;
  for (const reverse of [false, true]) {
    layers[0].ik.reverse = reverse;
    const nodes = layers.map((placement) => ({
      ...pose(placement, 1),
      name: placement.name,
      placement,
    }));
    solveBones(nodes);
    const { tx, ty } = nodes[0]._chain;
    assert.ok(Math.hypot(tx - layers[3].x, ty - layers[3].y) < 1e-6);
  }
}
