import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkMotionPlus(page, upload, click, download) {
  const curve = [0.15, 0.2, 0.3, 0.8, 0.5, 0.55, 0.65, 0.45, 0.85, 0.9];
  const tint = {
    mode: "tint",
    color: "#ff0000",
    amount: 60,
    values: [40, 40, 40, 100, 153, 0, 0, 0],
  };
  const end = { mode: "advanced", values: [75, 50, 75, 40, 80, 5, 15, 1] };
  const children = [
    {
      name: "source",
      symbol: "tile",
      perspective: { x: 9, y: 7, distance: 320, global: true },
      keys: {
        1: {
          visible: true,
          x: 20,
          y: 30,
          rotation: 5,
          tween: true,
          curves: {
            shearX: "in",
            tiltY: "out",
            depth: curve,
            alpha: "smooth",
            unused: "ignored",
          },
        },
        4: {
          visible: true,
          x: 35,
          y: 32,
          rotation: 35,
          alpha: 0.5,
          shearX: 0.5,
          shearY: -0.2,
          tiltX: 20,
          tiltY: 15,
          depth: 30,
          colorEffect: tint,
          tween: true,
          rove: true,
          channels: [
            "x",
            "y",
            "rotation",
            "alpha",
            "shearX",
            "shearY",
            "tiltX",
            "tiltY",
            "depth",
          ],
          curves: { shearY: "", tiltX: "smooth" },
        },
        8: {
          visible: true,
          x: 125,
          y: 70,
          rotation: 95,
          alpha: 0.75,
          shearX: 0.8,
          shearY: 0.3,
          tiltX: 60,
          tiltY: -10,
          depth: 40,
          colorEffect: end,
        },
      },
    },
    {
      name: "other",
      symbol: "large",
      x: 130,
      y: 80,
      pivotX: 2,
      pivotY: 8,
      rotation: 10,
      shearX: 0.2,
      depth: 4,
      alpha: 0.875,
    },
    {
      name: "finish",
      symbol: "large",
      x: 220,
      y: 120,
      perspective: { x: 5, y: 10, distance: 560, global: false },
      tiltY: 15,
      keys: { 12: { visible: true, x: 245 } },
    },
    { name: "letter", symbol: "field", x: 20, y: 130 },
  ];
  const app = {
    frames: 12,
    art: [["rect", 0, 0, 320, 180, "#ffffff"]],
    children,
  };
  const doc = {
    name: "Transfer",
    main: "package { public class Main {} }",
    actions: {},
    scene: {
      version: 1,
      root: "app",
      width: 320,
      height: 180,
      fps: 12,
      symbols: {
        app,
        tile: {
          frames: 1,
          w: 16,
          h: 16,
          art: [["rect", 0, 0, 16, 16, "#2494dd"]],
        },
        large: {
          frames: 1,
          w: 40,
          h: 30,
          art: [["rect", 0, 0, 40, 30, "#ff4411"]],
        },
        field: { frames: 1, field: "output", w: 40, h: 18, text: "Label" },
      },
    },
  };
  const cell = (name, f) =>
    page.getByTitle(name + " · " + f, { exact: true }).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layers = async () => (await save()).scene.symbols.app.children;
  const action = async (label, modifiers = []) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(label, { exact: true }),
      )
    ).click({ modifiers });
  const panel = page.locator('details[aria-label="Motion presets"]');
  const open = async () => {
    await reveal(page, panel);
    if (!(await panel.evaluate((el) => el.open)))
      await panel.locator("summary").click();
  };
  const command = (label) =>
    panel.getByRole("button", { name: label, exact: true }).click();
  const selected = panel.getByLabel("Motion preset", { exact: true });
  const send = async (xml) => {
    const chosen = page.waitForEvent("filechooser");
    await command("Import XML");
    await (
      await chosen
    ).setFiles({
      name: "movement.xml",
      mimeType: "text/xml",
      buffer: Buffer.from(xml),
    });
  };
  await upload(doc);
  await cell("source", 1);
  await action("Copy motion");
  await open();
  await panel.getByLabel("Motion preset name").fill("Plane");
  await command("Save preset");
  const file = page.waitForEvent("download");
  await command("Export XML");
  const xml = await readFile(await (await file).path(), "utf8");
  await command("Delete preset");
  await send(xml);
  await selected.selectOption("Plane");
  const content = JSON.parse(xml.match(/>(.*)</)[1]);
  assert.equal(content[1].values[0], 35);
  assert.deepEqual(content[0].perspective, {
    x: 1,
    y: -1,
    distance: 320,
    global: true,
  });
  assert.equal(content[0].curves.unused, undefined);
  assert.deepEqual(content[0].curves.depth, curve);
  for (const change of [
    { perspective: { x: 1, y: 2, distance: 0, global: false } },
    { tiltX: "30" },
    { rove: 2 },
    { colorEffect: { ...tint, color: "bad" } },
    { colorEffect: { ...tint, values: [100] } },
    { curves: { tiltY: "wrong" } },
  ]) {
    const bad = structuredClone(content);
    Object.assign(bad[0], change);
    await send(
      '<StudioPreset type="Motion" name="Bad">' +
        JSON.stringify(bad) +
        "</StudioPreset>",
    );
    await page.getByText("Invalid Motion preset XML.").waitFor();
  }
  assert.equal(await selected.locator("option").count(), 1);
  await cell("letter", 1);
  await action("Paste motion");
  assert.match(await page.textContent("#note"), /artwork or a MovieClip/);
  assert(await page.isDisabled("#undo"));
  await cell("other", 2);
  await action("Paste motion");
  const [source, target] = await layers();
  assert.deepEqual(target.perspective, {
    x: 21,
    y: 14,
    distance: 320,
    global: true,
  });
  assert.deepEqual(
    [target.name, target.symbol, target.pivotX, target.pivotY],
    ["other", "large", 2, 8],
  );
  assert.equal(target.keys[2].colorEffect.mode, "none");
  assert.deepEqual(target.keys[5].colorEffect, tint);
  assert.deepEqual(target.keys[9].colorEffect, end);
  assert.equal(target.keys[5].rove, true);
  assert.deepEqual(target.keys[5].channels, children[0].keys[4].channels);
  assert.deepEqual(target.keys[2].curves.depth, curve);
  assert.equal(target.keys[5].x, 145);
  assert.notEqual(pose(target, 5).x, 145);
  const offsets = {
    x: 110,
    y: 50,
    rotation: 5,
    alpha: -0.125,
    shearX: 0.2,
    shearY: 0,
    tiltX: 0,
    tiltY: 0,
    depth: 4,
  };
  for (let n = 1; n <= 8; n++) {
    const a = pose(source, n),
      b = pose(target, n + 1);
    for (const [k, offset] of Object.entries(offsets))
      assert(
        Math.abs((a[k] ?? 0) + offset - (b[k] ?? 0)) < 1e-5,
        k + " frame " + n,
      );
    if (a.colorEffect)
      assert.deepEqual(b.colorEffect.values, a.colorEffect.values);
  }
  await click("undo");
  assert.deepEqual((await layers())[1], children[1]);
  await click("redo");
  assert.deepEqual((await layers())[1], target);
  await cell("finish", 3);
  await action("Paste motion", ["Shift"]);
  const finish = (await layers())[2];
  assert.deepEqual(finish.perspective, children[2].perspective);
  assert.deepEqual(
    [finish.keys[10].x, finish.keys[10].tiltY, finish.keys[10].depth],
    [220, 15, 0],
  );
  assert.equal(finish.keys[3].tiltY, 25);
  assert.equal(finish.keys[12].x, 245);
  await click("projects");
  await upload({ ...doc, name: "Imported" });
  await cell("other", 2);
  await open();
  await selected.selectOption("Plane");
  await command("Apply preset");
  assert.deepEqual((await layers())[1], target);
  await click("undo");
  await open();
  await command("Delete preset");
  const old = [0, 2].map((at) => ({
    at,
    values: [at * 5, 0, 0, 1, 1, 1],
    tween: at === 0,
    ease: "linear",
    bendX: 0,
    bendY: 0,
    curves: { x: "linear" },
  }));
  await send(
    '<StudioPreset type="Motion" name="Legacy">' +
      JSON.stringify(old) +
      "</StudioPreset>",
  );
  await selected.selectOption("Legacy");
  await command("Apply preset");
  const legacy = (await layers())[1];
  assert.equal(legacy.keys[4].x, 140);
  assert.equal(legacy.keys[4].depth, 4);
  assert.equal(legacy.keys[4].shearX, 0.2);
  assert.equal(legacy.perspective, undefined);
  await open();
  await command("Delete preset");
  await click("projects");
}
