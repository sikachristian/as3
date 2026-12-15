import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reveal } from "./inspector.js";
export async function checkFonts(page) {
  const families = await page.evaluate(async () => {
    const names = await (await fetch("/fonts.json")).json();
    const fonts = [...document.fonts].filter((f) =>
      names.includes(f.family.replaceAll('"', "")),
    );
    for (let i = 0; i < fonts.length; i += 6)
      await Promise.all(
        fonts.slice(i, i + 6).map((f) =>
          f.load().catch(() => {
            throw Error(f.family);
          }),
        ),
      );
    return [
      ...new Set(
        fonts
          .filter((f) => f.status === "loaded")
          .map((f) => f.family.replaceAll('"', "")),
      ),
    ];
  });
  assert.equal(families.length, 100);
  const control = page.getByLabel("Typeface", { exact: true });
  await page.click("#form");
  await page.getByTitle("titleField · 1", { exact: true }).click();
  await reveal(page, control);
  assert.equal(await control.locator("optgroup option").count(), 100);
  // Ignore late font paints when the user has already changed layers.
  await control.evaluate((select) => {
    select.value = "Lato";
    select.dispatchEvent(new Event("change"));
    document.querySelector('[title="firstName · 1"]').click();
  });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  assert.equal(await page.getByLabel("Instance", { exact: true }).inputValue(), "firstName");
  await page.getByTitle("titleField · 1", { exact: true }).click();
  await reveal(page, control);
  await control.selectOption("system-ui");
  await control.selectOption("Poppins");
  await (
    await reveal(page, page.getByLabel("Weight", { exact: true }))
  ).selectOption("700");
  await page.waitForFunction(() =>
    getComputedStyle(document.querySelector("#art output")).fontFamily.includes(
      "Poppins",
    ),
  );
  const download = async (id) => {
    const event = page.waitForEvent("download", { timeout: 30000 });
    await page.click("#" + id);
    return readFileSync(await (await event).path(), "utf8");
  };
  await page.click("#saveOptions");
  const data = await download("downloadProject");
  await page.click("#projects");
  await page.setInputFiles("#file", {
    name: "Fonts.as3studio",
    mimeType: "application/json",
    buffer: Buffer.from(data),
  });
  await page.waitForSelector("#art output");
  await page.click("#publish");
  const html = await download("confirmpublish");
  assert.match(html, /data:font\/woff2;base64/);
  assert.ok(html.includes("SIL OPEN FONT LICENSE"));
  assert.ok(!html.includes("Noto Sans JP"));
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.setContent(html);
    await offline.waitForSelector("output", { timeout: 8000 });
    assert.equal(
      await offline.evaluate(
        () =>
          document.fonts.check('700 18px "Poppins"') &&
          getComputedStyle(
            document.querySelector("output"),
          ).fontFamily.includes("Poppins"),
      ),
      true,
    );
  } finally {
    await offline.close();
  }
  await page.click("#projects");
}
