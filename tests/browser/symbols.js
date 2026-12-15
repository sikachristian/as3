import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function checkSymbols(
  page,
  upload,
  click,
  download,
  draw,
  inspectButton,
  prop,
) {
  await click("blank");
  await draw("rect", 80, 80, 128, 64);
  await click("convert");
  await page.getByLabel("Bottom right", { exact: true }).click();
  await page.fill("#clipName", "Panel");
  await click("makeClip");
  await inspectButton("Duplicate");
  await prop("X", 280);
  await inspectButton("Duplicate");
  await prop("X", 480);
  await inspectButton("Make unique");
  await inspectButton("Edit in place");
  await draw("circle", 504, 96, 32, 32);
  await page.locator("#crumbs button").first().click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const saved = await save();
  await click("projects");
  await upload(saved);
  const { scene } = await save();
  const layers = scene.symbols[scene.root].children;
  assert.deepEqual(
    layers.map((p) => [p.x, p.y, p.pivotX, p.pivotY]),
    [80, 280, 480].map((x) => [x, 80, 128, 64]),
  );
  assert.equal(layers[0].symbol, layers[1].symbol);
  assert.notEqual(layers[1].symbol, layers[2].symbol);
  assert.deepEqual(
    layers.map((p) => scene.symbols[p.symbol].children.length),
    [1, 1, 2],
  );
  assert.deepEqual(scene.symbols, saved.scene.symbols);
  await click("projects");
}
