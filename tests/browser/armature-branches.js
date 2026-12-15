import { reveal } from "./inspector.js";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

export async function checkArmatureBranches(page, upload, click, download) {
  const segment = (name) => ({ name, symbol: "bone" });
  const branch = (name, shoulder, a) => [
    {
      ...segment(name),
      x: 44,
      y: 64,
      pivotX: 3,
      pivotY: 2,
      fk: true,
      shoulder,
      ik: { a, b: a, lower: name + "End", target: name + "Aim" },
    },
    segment(name + "End"),
    { name: name + "Aim", symbol: "point", x: 250, y: 180 },
  ];
  const first = {
    x: 100,
    y: 110,
    shoulder: 0,
    flex: 0,
    wrist: 0,
    fk: true,
    visible: true,
    tween: true,
  };
  // Children paint behind their parent. Solve order must be independent of depth.
  const children = [
    ...branch("leaf", 0, 12),
    ...branch("fork", 90, 30),
    ...branch("arm", 0, 50),
    segment("hand"),
  ];
  const arm = children[6];
  arm.pivotX = arm.pivotY = 0;
  arm.keys = { 1: first, 9: { ...first, x: 180, shoulder: 90 } };
  Object.assign(arm.ik, { hand: "hand", c: 24 });
  const project = {
    name: "Forked arm",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 384,
      height: 320,
      fps: 24,
      symbols: {
        app: {
          frames: 9,
          children,
          art: [["rect", 0, 0, 384, 320, "#ffffff"]],
        },
        bone: {
          frames: 1,
          w: 16,
          h: 4,
          art: [["rect", 0, 0, 16, 4, "#125599"]],
        },
        point: {
          frames: 1,
          w: 4,
          h: 4,
          art: [["rect", 0, 0, 4, 4, "#aa0000"]],
        },
      },
    },
  };
  const field = (name) => page.getByLabel(name, { exact: true });
  const choose = async (name, value) =>
    (await reveal(page, field(name))).selectOption(value);
  const inspect = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const jump = (name, f = 1) =>
    page.getByTitle(name + " · " + f, { exact: true }).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layer = async (name) =>
    (await save()).scene.symbols.app.children.find((p) => p.name === name);
  const mark = async (name) =>
    field(name).evaluate((el) => [
      +el.getAttribute("cx"),
      +el.getAttribute("cy"),
    ]);
  const near = (point, expected) =>
    assert.ok(
      Math.hypot(point[0] - expected[0], point[1] - expected[1]) < 1e-6,
      JSON.stringify({ point, expected }),
    );
  await upload(project);
  await jump("fork");
  await choose("Branch parent", "arm");
  near(await mark("fork bend"), [150, 140]);
  assert.equal(await field("fork root").count(), 0);
  assert.equal(await field("Shoulder X translation").count(), 0);
  await click("undo");
  near(await mark("fork root"), [47, 66]);
  await click("redo");
  await choose("Branch joint", "shoulder");
  near(await mark("fork bend"), [100, 140]);
  await choose("Branch joint", "tip");
  near(await mark("fork bend"), [224, 140]);
  await choose("Branch joint", "wrist");
  near(await mark("fork bend"), [200, 140]);
  await inspect("Select parent · arm");
  await choose("Third bone", "");
  assert.equal((await layer("fork")).ik.joint, "tip");
  await click("undo");
  await inspect("Select branch · fork");
  await choose("Branch joint", "elbow");
  await choose("Branch parent", "");
  assert.equal((await layer("fork")).ik.parent, undefined);
  await choose("Branch parent", "arm");
  await jump("leaf");
  await choose("Branch parent", "arm");
  near(await mark("leaf bend"), [162, 110]);
  await inspect("Select sibling · fork");
  near(await mark("fork bend"), [150, 140]);
  await inspect("Select sibling · leaf");
  await choose("Branch parent", "fork");
  await choose("Branch joint", "tip");
  near(await mark("leaf bend"), [150, 182]);
  await jump("arm");
  assert.equal(await field("Branch parent").count(), 0);
  await inspect("Select branch · fork");
  assert.deepEqual(
    await field("Branch parent")
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => o.value)),
    ["", "arm"],
  );
  const drag = async (name, dx, dy) => {
    const box = await field(name).boundingBox();
    const stage = await page.locator("#surface").boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(
      x + (dx * stage.width) / 384,
      y + (dy * stage.height) / 320,
      { steps: 3 },
    );
    await page.mouse.up();
  };
  await drag("fork bend", -20, -5);
  assert.ok((await mark("fork bend"))[0] < 142);
  near(await mark("arm bend"), [150, 110]);
  await click("undo");
  await drag("fork tip", -20, -5);
  assert.ok((await mark("fork tip"))[0] < 142);
  near(await mark("fork bend"), [150, 140]);
  await click("undo");
  await choose("Kinematics", "ik");
  near(await mark("fork tip"), [150, 170]);
  await choose("Kinematics", "fk");
  await inspect("Select parent · arm");
  const name = await reveal(page, field("Instance"));
  await name.fill("body");
  await name.press("Tab");
  assert.equal((await layer("fork")).ik.parent, "body");
  await click("undo");
  await jump("arm");
  await page.keyboard.press("F8");
  await page.click("#groupBox summary");
  for (const n of ["armEnd", "armAim", "hand"])
    await page.locator("#members").getByText(n, { exact: true }).click();
  await click("makeClip");
  assert.match(await page.innerText("#groupError"), /entire rig/);
  await page.keyboard.press("Escape");
  await inspect("Create armature folder");
  const header = page.locator(".folderRow button").first();
  await header.click({ button: "right" });
  await page
    .locator("#folderMenu")
    .getByRole("button", { name: "Duplicate layers", exact: true })
    .click();
  assert.equal((await layer("fork_copy1")).ik.parent, "arm_copy1");
  await click("undo");
  const saved = await save();
  const folder = saved.scene.symbols.app.layerFolders[0];
  assert.equal(folder.name, "Armature · arm");
  assert.ok(
    saved.scene.symbols.app.children.every((p) => p.folder === folder.id),
  );
  await click("undo");
  assert.equal((await layer("fork")).folder, undefined);
  await click("redo");
  await inspect("Create armature folder");
  assert.equal((await save()).scene.symbols.app.layerFolders.length, 2);
  await click("undo");
  await click("projects");
  await upload(saved);
  const positions = [];
  for (const f of [1, 5, 9]) {
    await jump("arm", f);
    positions.push(
      await Promise.all(
        ["arm bend", "fork bend", "fork tip", "leaf bend"].map(mark),
      ),
    );
  }
  near(positions[2][1], [150, 160]);
  near(positions[2][3], [108, 160]);
  const playback = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const frames = [1, 5, 9].map((f) => {
      player.root.gotoAndStop(f);
      player.redraw();
      const { arm, fork, leaf } = player.root;
      return [
        [fork.x + 3, fork.y + 2],
        [fork._chain.jx, fork._chain.jy],
        [leaf.x + 3, leaf.y + 2],
        [leaf._chain.jx, leaf._chain.jy],
      ];
    });
    player.destroy();
    return frames;
  }, saved.scene);
  assert.deepEqual(playback, positions);
  await jump("arm");
  await choose("IK target", "");
  assert.equal((await layer("fork")).ik.parent, undefined);
  await click("undo");
  await choose("IK target", "");
  await choose("IK target", "armAim");
  assert.equal((await layer("arm")).ik.target, "armAim");
  await click("undo");
  await click("undo");
  await choose("Lower bone", "");
  assert.equal((await layer("fork")).ik.parent, undefined);
  await click("undo");
  const remove = async (name) => {
    const head = page.locator(".layerHead").getByText(name, { exact: true });
    await head.click({ button: "right" });
    await page
      .locator("#layerMenu")
      .getByRole("button", { name: "Delete layers", exact: true })
      .click();
    assert.equal((await layer("fork")).ik.parent, undefined);
    await click("undo");
  };
  await remove("arm");
  await remove("armEnd");
  await jump("armEnd");
  await inspect("Delete");
  assert.equal((await layer("fork")).ik.parent, undefined);
  await click("undo");
  await click("projects");
  const leaf = saved.scene.symbols.app.children[0];
  delete leaf.folder;
  delete leaf.pivotX;
  delete leaf.pivotY;
  delete leaf.ik.joint;
  await upload(saved);
  await jump("arm");
  near(await mark("leaf bend"), [162, 110]);
  await inspect("Create armature folder");
  assert.equal((await save()).scene.symbols.app.layerFolders.length, 1);
  await click("projects");
}
