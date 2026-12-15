import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";

export async function checkTimelineMore(page, upload, click, download) {
  const children = [
    {
      name: "red",
      symbol: "tile",
      x: 16,
      y: 24,
      pivotX: 4,
      pivotY: 8,
      keys: {
        1: { visible: true, x: 16, tween: true },
        9: { visible: true, x: 144 },
      },
    },
    { name: "fixed", symbol: "tile", locked: true, x: 48, y: 72 },
    { name: "hidden", symbol: "tile", hidden: true, x: 48, y: 104 },
    {
      name: "blue",
      symbol: "tile",
      x: 48,
      y: 136,
      alpha: 0.8,
      rotation: 6,
      scaleX: -1,
      show: [4, 6],
    },
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 240,
    fps: 12,
    root: "app",
    symbols: {
      app: { frames: 10, children, art: [["rect", 0, 0, 320, 240, "#ffffff"]] },
      tile: {
        frames: 1,
        w: 16,
        h: 16,
        art: [["rect", 0, 0, 16, 16, "#2266aa"]],
      },
    },
  };
  const project = {
    name: "Multiple frames",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  const cell = (name, f) => page.getByTitle(name + " · " + f, { exact: true });
  const layer = (name) =>
    page
      .locator(".layerHead button")
      .filter({ hasText: new RegExp("^" + name + "$") });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const transform = () => page.selectOption("#frameOps", "transform");
  const setFrame = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  await upload(project);
  await transform();
  assert.match(await page.innerText("#note"), /visible, unlocked/);
  await cell("red", 3).click();
  await cell("blue", 7).click({ modifiers: ["Shift"] });
  await page.selectOption("#frameOps", "copy");
  assert.match(await page.textContent("#note"), /Copied 5 frames/);
  await transform();
  assert.equal(
    await page.textContent("#rangeDescription"),
    "Frames 3–7 · red, blue",
  );
  for (const [name, value] of Object.entries({
    dx: 8,
    dy: -8,
    sx: 150,
    sy: 75,
    angle: 35,
    opacity: 50,
  }))
    await page.fill(
      '#rangeTransform input[name="' + name + '"]',
      String(value),
    );
  await click("applyRange");
  const saved = await save();
  const changed = saved.scene.symbols.app.children;
  assert.deepEqual(changed.slice(1, 3), children.slice(1, 3));
  assert.equal(changed[0].pivotX, 4);
  assert.equal(changed[0].pivotY, 8);
  for (const i of [0, 3])
    for (let f = 1; f <= 10; f++) {
      const original = pose(children[i], f),
        next = pose(changed[i], f);
      const moved = f >= 3 && f <= 7 && original.visible;
      assert.equal(next.visible, original.visible);
      for (const k of ["x", "y", "scaleX", "scaleY", "rotation", "alpha"]) {
        const expected = moved
          ? {
              x: original.x + 8,
              y: original.y - 8,
              scaleX: original.scaleX * 1.5,
              scaleY: original.scaleY * 0.75,
              rotation: original.rotation + 35,
              alpha: original.alpha * 0.5,
            }[k]
          : original[k];
        assert.equal(next[k], expected, k + " on " + i + " at " + f);
      }
    }
  await click("undo");
  assert.deepEqual((await save()).scene.symbols.app.children, children);
  await click("redo");
  assert.deepEqual((await save()).scene.symbols.app.children, changed);
  await click("undo");
  await layer("red").click();
  await setFrame(5);
  await click("onion");
  await click("editRange");
  await page.click("#editRange", { button: "right" });
  assert.equal(await page.textContent("#rangeDescription"), "Frames 3–7 · red");
  assert.equal(
    await page.inputValue('#rangeTransform input[name="sx"]'),
    "100",
  );
  await page.keyboard.press("Escape");
  const surface = await page.locator("#surface").boundingBox();
  const at = (x, y) =>
    page.mouse.move(
      surface.x + (x * surface.width) / 320,
      surface.y + (y * surface.height) / 240,
    );
  await at(240, 160);
  await page.mouse.click(
    surface.x + (240 * surface.width) / 320,
    surface.y + (160 * surface.height) / 240,
  );
  // The playhead is at 5 (x=80). Start the drag on frame 3's skin at x=48.
  await at(56, 32);
  await page.mouse.down();
  await at(72, 40);
  await page.mouse.up();
  const moved = (await save()).scene.symbols.app.children;
  assert.equal(await page.inputValue("#frame"), "5");
  for (let n = 1; n <= 10; n++)
    assert.equal(
      pose(moved[0], n).x,
      pose(children[0], n).x + (n >= 3 && n <= 7 ? 16 : 0),
    );
  await click("undo");
  const ruler = (n) =>
    page
      .locator("#rows .track")
      .first()
      .locator(":scope > button")
      .nth(n - 1);
  await click("anchorOnion");
  await ruler(3).click();
  await ruler(3).dragTo(ruler(4));
  assert.equal(await page.locator("#rows .ghostSpan").count(), 4);
  await click("anchorOnion");
  await click("onion");
  // A normal drag must still affect only the current pose.
  await setFrame(5);
  await at(240, 160);
  await page.mouse.down();
  await page.mouse.up();
  await at(88, 32);
  await page.mouse.down();
  await at(104, 40);
  await page.mouse.up();
  const regular = (await save()).scene.symbols.app.children[0];
  assert.deepEqual(Object.keys(regular.keys), ["1", "5", "9"]);
  await click("undo");
  await cell("red", 3).click();
  await cell("red", 7).click({ modifiers: ["Shift"] });
  await click("loopFrames");
  const spans = () => page.locator("#rows .loopSpan").count();
  assert.equal(await spans(), 5);
  await ruler(3).dragTo(ruler(4));
  await ruler(7).dragTo(ruler(6));
  assert.equal(await spans(), 3);
  await setFrame(1);
  const sequence = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const play = document.getElementById("play"),
            frame = document.getElementById("frame");
          const result = [];
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(Error("Playback did not advance six frames"));
          }, 5000);
          const observer = new MutationObserver(() => {
            result.push(Number(frame.value));
            if (result.length === 6) {
              clearTimeout(timeout);
              observer.disconnect();
              play.click();
              resolve(result);
            }
          });
          observer.observe(document.querySelector("#rows .track"), {
            attributes: true,
            attributeFilter: ["class"],
            subtree: true,
          });
          play.click();
        }),
    );
  assert.deepEqual(await sequence(), [4, 5, 6, 4, 5, 6]);
  await click("loopFrames");
  assert.equal(await spans(), 0);
  assert.deepEqual(await sequence(), [7, 8, 9, 10, 1, 2]);
  await click("loopFrames");
  assert.equal(await spans(), 10);
  await click("cutFrame");
  assert.equal(await spans(), 9);
  await click("projects");
  await upload(saved);
  assert.equal(await spans(), 0);
  assert.deepEqual((await save()).scene.symbols.app.children, changed);
  await page.click('[data-tool="rect"]');
  await at(160, 64);
  await page.mouse.down();
  await at(176, 80);
  await page.mouse.up();
  assert.equal((await save()).scene.symbols.app.children.length, 5);
  await click("undo");
  await click("projects");
}
