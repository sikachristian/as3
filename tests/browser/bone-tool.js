import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateScene } from "../../packages/scene/validate.js";
import { reveal } from "./inspector.js";

export async function checkBoneTool(page, upload, click, download) {
  const arm = [58, 76],
    bend = [172, 84],
    wrist = [272, 100],
    side = [80, 200],
    end = [184, 204],
    other = [276, 208],
    last = [356, 244];
  const piece = (name, x, y, props = {}) => ({
    name,
    x,
    y,
    symbol: "art",
    ...props,
  });
  const project = {
    name: "Construction",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 400,
      height: 320,
      fps: 24,
      root: "app",
      symbols: {
        art: {
          frames: 1,
          w: 48,
          h: 24,
          kind: "rect",
          fill: "#596dc1",
          art: [["rect", 0, 0, 48, 24, "#596dc1"]],
        },
        free: { frames: 1, art: [["rect", 0, 0, 48, 24, "#596dc1"]] },
        app: {
          frames: 5,
          children: [
            piece("arm", 40, 62, {
              rotation: 24,
              scaleX: -1.2,
              pivotX: 24,
              pivotY: 12,
            }),
            piece("lower", 148, 72, { rotation: -12 }),
            piece("hand", 248, 88, { rotation: 23 }),
            piece("side", 56, 188),
            piece("end", 160, 192),
            piece("other", 252, 196),
            piece("last", 332, 232, { symbol: "free" }),
            piece("locked", 136, 260, { locked: true }),
            piece("animated", 218, 260, {
              keys: { 1: { x: 218, y: 260, visible: true } },
            }),
          ],
          art: [["rect", 0, 0, 400, 320, "#ffffff"]],
        },
      },
    },
  };
  const tool = page.locator('[data-tool="bone"]');
  const field = (name) => page.getByLabel(name, { exact: true });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const jump = (f) => page.getByTitle("arm · " + f, { exact: true }).click();
  const coord = async (name) =>
    field(name).evaluate((el) => [
      +el.getAttribute("cx"),
      +el.getAttribute("cy"),
    ]);
  const near = (point, expected) =>
    assert.ok(
      Math.hypot(point[0] - expected[0], point[1] - expected[1]) < 1.6,
      JSON.stringify({ point, expected }),
    );
  await page.evaluate(() => {
    window.gestureEvents = [];
    for (const name of ["pointerdown", "pointerup", "pointercancel", "lostpointercapture", "gotpointercapture", "dragstart"])
      document.addEventListener(name, e => {
        if (e.type === "pointerdown") window.gestureEvents = [];
        window.gestureEvents.push([name, e.target.id || e.target.tagName, e.clientX, e.clientY]);
      }, true);
  });
  const gesture = async (from, to, mode = "") => {
    await page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const rect = await page.locator("#surface").boundingBox();
    const move = ([x, y]) =>
      page.mouse.move(
        rect.x + (x * rect.width) / 400,
        rect.y + (y * rect.height) / 320,
        { steps: 4 },
      );
    await move(from);
    if (mode === "branch") await page.keyboard.down("Shift");
    const hit = await page.evaluate(([x,y]) => document.elementFromPoint(x,y)?.outerHTML.slice(0,120),
      [rect.x+from[0]*rect.width/400,rect.y+from[1]*rect.height/320]);
    await page.mouse.down();
    await move(to);
    if (mode === "extend") {
      const state = await page.evaluate(() => ({
        events: window.gestureEvents,
        note: document.getElementById("note").textContent,
        tool: document.querySelector("[data-tool].active")?.dataset.tool,
        line: document.querySelector("#joints line")?.outerHTML,
        capture: document.getElementById("surface").hasPointerCapture(1),
      }));
      assert.ok(state.line, JSON.stringify({from, to, state, hit, rect}));
    }
    if (mode === "cancel" || mode === "escape") {
      assert.equal(await page.locator("#joints line").count(), 1);
      if (mode === "cancel")
        await page.dispatchEvent("#surface", "pointercancel");
      else await page.keyboard.press("Escape");
    }
    await page.mouse.up();
    if (mode === "branch") await page.keyboard.up("Shift");
    assert.equal(await page.locator("#joints line").count(), 0);
  };
  await upload(project);
  assert.equal(
    await page
      .locator('[data-tool="select"] + button')
      .getAttribute("data-tool"),
    "pencil",
  );
  await page.keyboard.press("y");
  assert.equal(await page.locator('[data-tool="pencil"].active').count(), 1);
  await page.keyboard.press("v");
  await gesture([12, 18], [12, 18]);
  await jump(2);
  await tool.click();
  await gesture(arm, bend);
  assert.match(await page.innerText("#note"), /frame 1/);
  await jump(1);
  await gesture([12, 18], bend);
  await gesture(arm, arm);
  await gesture(arm, [146, 270]);
  await gesture(arm, [226, 270]);
  await gesture(arm, bend, "cancel");
  await gesture(arm, bend, "escape");
  assert.ok(await page.locator('[data-tool="select"].active').count());
  assert.ok(await page.locator("#undo").isDisabled());
  await tool.click();
  const original = await save();
  await gesture(arm, bend);
  near(await coord("arm root"), arm);
  near(await coord("arm bend"), bend);
  const pair = await save();
  validateScene(pair.scene);
  const children = (doc) => doc.scene.symbols.app.children;
  assert.equal(children(pair).length, 10);
  assert.equal(children(pair)[0].ik.lower, "lower");
  await click("undo");
  assert.deepEqual(children(await save()), children(original));
  await click("redo");
  // Hit the already attached artwork, safely outside the joint stroke
  // even when the platform rounds mouse positions to whole CSS pixels.
  await gesture([157, 78], side);
  assert.match(await page.innerText("#note"), /Start on unlocked/);
  const elbow = await coord("arm bend");
  await gesture(elbow, wrist, "cancel");
  assert.equal(await field("arm wrist").count(), 0);
  // Exercise a surface-targeted press at the same stage coordinate too.
  await field("arm bend").evaluate(el => el.style.pointerEvents = "none");
  await gesture(elbow, wrist, "extend");
  assert.equal(await field("arm wrist").count(), 1, await page.innerText("#note"));
  near(await coord("arm wrist"), wrist);
  assert.equal(children(await save())[0].ik.hand, "hand");
  await click("undo");
  assert.equal(await field("arm wrist").count(), 0);
  await click("redo");
  await gesture(arm, side);
  // Construct the branch as one uninterrupted drag sequence. Verify the
  // complete parent/child graph against the downloaded project afterward.
  const lastJoint = async part => (await page.locator(
    '#joints circle[aria-label$=" ' + part + '"]',
  ).last().getAttribute("aria-label")).split(" ")[0];
  const branchId = await lastJoint("bend");
  near(await coord(branchId + " bend"), side);
  await gesture(await coord(branchId + " bend"), end, "extend");
  assert.equal(await field(branchId + " wrist").count(), 1, await page.innerText("#note"));
  near(await coord(branchId + " wrist"), end);
  await gesture(end, other);
  const subId = await lastJoint("tip");
  await gesture(await coord(subId + " tip"), last);
  const saved = await save();
  const branch = children(saved).find((p) => p.ik?.lower === "side");
  const sub = children(saved).find((p) => p.ik?.lower === "other");
  assert.equal(branch.name, branchId);
  assert.equal(branch.ik.parent, "arm");
  assert.equal(branch.ik.joint, "shoulder");
  assert.equal(sub.name, subId);
  assert.equal(sub.ik.parent, branch.name);
  assert.equal(sub.ik.joint, "wrist");
  validateScene(saved.scene);
  assert.equal(
    children(saved).find((p) => p.ik?.lower === "last").ik.joint,
    "tip",
  );
  await click("projects");
  await upload(saved);
  near(await coord(branch.name + " wrist"), end);
  const matrices = await page.evaluate(
    async ([original, saved]) => {
      const { createPlayer, placementMatrix } = await import("/player.js");
      return Promise.all(
        [original, saved].map(async ({ scene }) => {
          const player = await createPlayer({
            container: document.createElement("div"),
            project: { scene, link: ({ flash }) => flash.display.MovieClip },
          });
          player.root.gotoAndStop(1);
          player.redraw();
          const values = scene.symbols.app.children.slice(0, 7).map((p) => {
            const m = placementMatrix(player.root[p.name], p);
            return [m.a, m.b, m.c, m.d, m.e, m.f].map(
              (v) => Math.round(v * 1e5) + 0,
            );
          });
          player.destroy();
          return values;
        }),
      );
    },
    [original, saved],
  );
  assert.deepEqual(matrices[0], matrices[1]);
  await click("projects");
  children(pair)[0].ik.elbowLimits = [-90, 90];
  await upload(pair);
  await click("bones");
  await tool.click();
  await gesture(bend, wrist);
  assert.match(await page.innerText("#note"), /Shift-drag/);
  await gesture(bend, wrist, "branch");
  const link = children(await save()).find((p) => p.ik?.lower === "hand");
  assert.equal(link.ik.joint, "elbow");
  await page.keyboard.press("v");
  assert.ok(await page.locator("#joints").isHidden());
  await click("bones");
  await jump(1);
  await (await reveal(page, field("Third bone"))).selectOption("side");
  await (await reveal(page, field("Third bone"))).selectOption("");
  await click("projects");
}
