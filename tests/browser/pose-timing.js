import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkPoseTiming(page, upload, click, download) {
  const children = [
    {
      name: "arm",
      symbol: "bone",
      x: 50,
      y: 100,
      ik: { a: 72, b: 72, lower: "forearm", target: "goal" },
    },
    { name: "forearm", symbol: "bone" },
    { name: "goal", symbol: "point", x: 150, y: 100 },
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 220,
    fps: 30,
    root: "app",
    symbols: {
      app: { frames: 97, children, art: [["rect", 0, 0, 320, 220, "#ffffff"]] },
      bone: { frames: 1, w: 72, h: 6, art: [["rect", 0, 0, 72, 6, "#224466"]] },
      point: { frames: 1, w: 6, h: 6, art: [["circle", 0, 0, 3, "#993344"]] },
    },
  };
  await upload({
    name: "Armature timing",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const cell = (n) => page.getByTitle("arm · " + n, { exact: true });
  const jump = (n) => cell(n).click();
  const field = (name) => page.getByLabel(name, { exact: true });
  const command = async (name) =>
    (
      await reveal(
        page,
        page.getByRole("button", { name, exact: true, includeHidden: true }),
      )
    ).click();
  const set = async (name, value) => {
    const input = await reveal(page, field(name));
    await input.fill(String(value));
    await input.press("Tab");
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const tip = () =>
    field("arm tip").evaluate((el) => [
      +el.getAttribute("cx"),
      +el.getAttribute("cy"),
    ]);
  const shift = async (from, to, copy = false, paired = true) => {
    await cell(from).scrollIntoViewIfNeeded();
    const b = await cell(from).boundingBox();
    const pitch = await cell(from).evaluate(
      (el) =>
        el.parentElement.children[2].getBoundingClientRect().x -
        el.parentElement.children[1].getBoundingClientRect().x,
    );
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    if (paired) await page.keyboard.down("Meta");
    if (copy) await page.keyboard.down("Alt");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + pitch * (to - from), y, { steps: 4 });
    await page.mouse.up();
    if (copy) await page.keyboard.up("Alt");
    if (paired) await page.keyboard.up("Meta");
  };
  const issue = async (regex) =>
    assert.match(await page.textContent("#note"), regex);
  const times = async (expected) => {
    const layers = (await save()).scene.symbols.app.children;
    for (const i of [0, 2])
      assert.deepEqual(Object.keys(layers[i].keys).map(Number), expected);
  };
  const retime = async (n, copy = false) => {
    await set("Pose frame", n);
    await command(copy ? "Copy pose here" : "Move pose here");
  };
  await jump(1);
  await command("Insert pose");
  await retime(4);
  await issue(/first pose/);
  for (const [n, y] of [
    [25, 52],
    [49, 100],
  ]) {
    await jump(n);
    await command("Insert pose");
    await page.getByTitle("goal · " + n, { exact: true }).click();
    await set("Y", y);
  }
  await times([1, 25, 49]);
  await jump(25);
  await retime(49);
  await issue(/no root/);
  await retime(98);
  await issue(/existing timeline frame/);
  await retime(17);
  await times([1, 17, 49]);
  await click("undo");
  await times([1, 25, 49]);
  await click("redo");
  await shift(17, 20);
  await times([1, 20, 49]);
  // Ordinary key dragging should continue to affect just this layer.
  await shift(20, 19, false, false);
  const single = (await save()).scene.symbols.app.children;
  assert.ok(single[0].keys[19] && single[2].keys[20]);
  await click("undo");
  await shift(20, 22, true);
  await times([1, 20, 22, 49]);
  await click("undo");
  await jump(20);
  await retime(24, true);
  await times([1, 20, 24, 49]);
  await click("undo");
  await jump(16);
  await click("key");
  await shift(16, 17);
  await issue(/Insert a pose/);
  await click("undo");
  await jump(20);
  assert.deepEqual(await tip(), [150, 52]);
  await command("Bone spring");
  await set("Bone strength", 28);
  await set("Bone damping", 0);
  const free = await tip();
  assert.ok(Math.abs(free[1] - 52) > 0.1);
  await jump(80);
  const residual = Math.abs((await tip())[1] - 100);
  await set("Bone damping", 120);
  assert.equal(await field("Bone damping").inputValue(), "100");
  assert.ok(Math.abs((await tip())[1] - 100) < residual);
  await jump(20);
  const soft = await tip();
  await set("Bone strength", 80);
  assert.ok(Math.abs((await tip())[1] - 52) < Math.abs(soft[1] - 52));
  await command("Bone spring");
  assert.deepEqual(await tip(), [150, 52]);
  assert.ok(await field("Bone damping").isDisabled());
  await command("Bone spring");
  await set("Bone damping", 35);
  const saved = await save();
  const preview = [];
  for (const n of [1, 11, 20, 31, 49, 60, 97]) {
    await jump(n);
    preview.push([n, ...(await tip())]);
  }
  const playback = await page.evaluate(
    async ({ scene, frames }) => {
      const { createPlayer, pose, solveBones } = await import("/player.js");
      const player = await createPlayer({
        container: document.createElement("div"),
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      const output = [];
      let current = 1;
      for (const n of frames) {
        for (; current < n; current++) player.step();
        if (player.root.currentFrame !== n)
          throw Error("Unexpected playback frame");
        const { tx, ty } = player.root.arm._chain;
        output.push([n, tx, ty]);
      }
      player.root.gotoAndStop(20);
      player.redraw();
      const { tx, ty } = player.root.arm._chain;
      player.destroy();
      // Exercise the same placement identities after a curve or FPS edit.
      const parts = scene.symbols.app.children;
      const read = (fps) => {
        const nodes = parts.map((placement) => ({
          ...pose(placement, 11),
          placement,
          name: placement.name,
        }));
        solveBones(nodes, 11, fps);
        return nodes[0]._chain.ty;
      };
      const initial = read(scene.fps);
      parts[2].keys[20].y += 20;
      const adjusted = read(scene.fps);
      parts[2].keys[20].y -= 20;
      const restored = read(scene.fps);
      const faster = read(60);
      return {
        output,
        seek: [20, tx, ty],
        initial,
        adjusted,
        restored,
        faster,
      };
    },
    { scene: saved.scene, frames: preview.map(([n]) => n) },
  );
  assert.notEqual(playback.initial, playback.adjusted);
  assert.equal(playback.initial, playback.restored);
  assert.notEqual(playback.initial, playback.faster);
  assert.deepEqual(playback.output, preview);
  assert.deepEqual(playback.seek, preview[2]);
  await click("projects");
  await upload(saved);
  await jump(20);
  assert.deepEqual(await tip(), preview[2].slice(1));
  await (await reveal(page, field("Kinematics"))).selectOption("fk");
  await set("Upper angle", 10);
  await jump(32);
  await command("Insert pose");
  await set("Upper angle", 45);
  const fk = await tip();
  await command("Bone spring");
  assert.notDeepEqual(await tip(), fk);
  await click("projects");
  saved.scene.symbols.app.children[2].locked = true;
  await upload(saved);
  await jump(20);
  await retime(23);
  await issue(/Unlock/);
  await times([1, 20, 49]);
  await click("projects");
}
