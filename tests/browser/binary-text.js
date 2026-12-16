import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classicTextFile } from "../binary-text.js";

export async function checkBinaryTextImport(page, click, download) {
  const main = {
    name: "Caption.fla",
    mimeType: "application/octet-stream",
    buffer: classicTextFile(),
  };
  const other = { ...main, name: "Library.fla" };
  const reject = async (start, pattern) => {
    const alert = page.waitForEvent("dialog");
    const action = start();
    const dialog = await alert;
    assert.match(dialog.message(), pattern);
    await dialog.accept();
    await action;
  };
  await reject(
    () => page.setInputFiles("#file", [main, other, main]),
    /two binary FLAs/,
  );
  await reject(
    () => page.setInputFiles("#file", [main, { ...other, name: "wrong.json" }]),
    /two binary FLAs/,
  );
  await click("pairFla");
  await page.setInputFiles("#mainFla", { ...main, buffer: Buffer.from("PK") });
  await page.setInputFiles("#otherFla", other);
  await reject(() => click("importPair"), /ZIP-based/);
  await page.setInputFiles("#file", [other, main]);
  await click("swapFla");
  assert.equal(
    await page.locator("#mainFla").evaluate((el) => el.files[0].name),
    main.name,
  );
  await click("importPair");
  await page.waitForSelector("#work");
  assert.equal(await page.inputValue("#name"), "Caption");
  await page
    .getByText(/No matching missing symbols/)
    .waitFor({ state: "attached" });
  await click("projects");
  await page.setInputFiles("#file", main);
  await page.waitForFunction(() => !document.getElementById("file").disabled);
  const report = await download("recoverAssets");
  const zip = await readFile(await report.path());
  assert.ok(zip.includes(Buffer.from("recovery.json")));
  const file = await download("save");
  const project = JSON.parse(await readFile(await file.path(), "utf8"));
  const { scene } = project;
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

  // Older Studio files kept warnings without a structured import report.
  delete project.legacy.importReport;
  project.legacy.warnings = ["Original text formatting unavailable"];
  await page.setInputFiles("#file", {
    name: "Caption.as3studio",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.waitForSelector("#work");
  assert.equal(await page.innerText("#note"), project.legacy.warnings[0]);
  await click("projects");
}
