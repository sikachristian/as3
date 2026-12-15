import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classicTextFile } from "../binary-text.js";

export async function checkBinaryTextImport(page, click, download) {
  await page.setInputFiles("#file", {
    name: "Caption.fla",
    mimeType: "application/octet-stream",
    buffer: classicTextFile(),
  });
  await page.waitForFunction(() => !document.getElementById("file").disabled);
  const report = await download("recoverAssets");
  const zip = await readFile(await report.path());
  assert.ok(zip.includes(Buffer.from("recovery.json")));
  const file = await download("save");
  const { scene } = JSON.parse(await readFile(await file.path(), "utf8"));
  const fields = scene.symbols[scene.root].children;
  assert.equal(fields.length, 2);
  assert.deepEqual([fields[0].x, fields[0].y], [79, 27]);
  assert.equal(fields[0].alpha, 128 / 255);
  const caption = scene.symbols[fields[0].symbol];
  assert.equal(caption.text, "Live caption");
  assert.equal(caption.ink, "#316294");
  assert.equal(caption.field, "output");
  assert.equal(scene.symbols[fields[1].symbol].text, "");
  await click("projects");
}
