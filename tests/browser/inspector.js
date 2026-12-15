export async function reveal(page, target) {
  if (await page.locator("#properties").isHidden())
    await page.click("#propertiesTab");
  const group = target.locator("xpath=ancestor::details[@name='inspector']");
  if ((await group.count()) && !(await group.evaluate((el) => el.open)))
    await group.locator(":scope > summary").click();
  return target;
}
