import assert from "node:assert/strict";
export async function checkHelp(page) {
  const click = (id) => page.click("#" + id);
  const keys = page.locator("#shortcutWindow"),
    tour = page.locator("#tour");
  const draft = await page.evaluate(() => localStorage.getItem("studio.v1"));
  await click("shortcuts");
  await keys.waitFor();
  assert.equal(await keys.locator("section").count(), 6);
  await page.fill("#shortcutSearch", "shift f6");
  assert.equal(await keys.locator("[data-search]:visible").count(), 1);
  assert.match(await keys.innerText(), /Clear keyframe/);
  await page.fill("#shortcutSearch", "missing command");
  await page.waitForSelector("#noShortcuts");
  await page.keyboard.press("Escape");
  if (await keys.isVisible()) await page.keyboard.press("Escape");
  await page.keyboard.press("?");
  await keys.waitFor();
  if (process.env.HELP_SHOTS)
    await keys.screenshot({ path: process.env.HELP_SHOTS + "/keys.png" });
  await click("tourFromKeys");
  await tour.waitFor();
  await click("tourMotion");
  const image = () => page.locator("#tourArt").evaluate((c) => c.toDataURL());
  const start = await image();
  await page.waitForTimeout(150);
  assert.equal(await image(), start);
  await click("tourMotion");
  await page.waitForTimeout(620);
  assert.notEqual(await image(), start);
  await page.keyboard.press("ArrowLeft");
  assert.match(await page.innerText("#tourCount"), /1 \/ 8/);
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1024, height: 450 });
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    () =>
      document.getElementById("tourCard").getBoundingClientRect().right <=
      document.querySelector(".dockHead").getBoundingClientRect().left,
  );
  await click("tourBack");
  await page.setViewportSize(size);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  for (let i = 1; i <= 8; i++) {
    await page.waitForTimeout(300);
    assert.match(await page.innerText("#tourCount"), new RegExp(i + " / 8"));
    const card = await page.locator("#tourCard").boundingBox(),
      light = await page.locator("#tourLight").boundingBox();
    assert.ok(
      card.x + card.width <= light.x ||
        card.y + card.height <= light.y ||
        light.x + light.width <= card.x ||
        light.y + light.height <= card.y,
      "Spotlight blocked on step " + i,
    );
    if (i === 3 && process.env.HELP_SHOTS)
      await page.screenshot({ path: process.env.HELP_SHOTS + "/tour.png" });
    if (i === 6) {
      // Reduced motion immediately draws the stopped state on the Actions card.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.getByRole("button", { name: "Play animation" }).waitFor();
      await click("tourBack");
      await click("tourNext");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.getByRole("button", { name: "Pause animation" }).waitFor();
    }
    await click("tourNext");
  }
  await tour.waitFor({ state: "hidden" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("tourStart");
  assert.equal(await page.innerText("#tourMotion"), "Play");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(
    await page.evaluate(() => localStorage.getItem("studio.v1")),
    draft,
  );
}
