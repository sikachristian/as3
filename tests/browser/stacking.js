import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
export async function checkStacking(page, click, download) {
  const box = { x: 10, y: 20, width: 100, height: 50 };
  const rect = (name, r, g, b) => ({
    name,
    type: "RECTANGLE",
    absoluteBoundingBox: box,
    fills: [{ type: "SOLID", color: { r, g, b } }],
  });
  const text = (name, textAlignHorizontal) => ({
    ...rect(name, 1, 1, 1),
    type: "TEXT",
    characters: "Test",
    style: { fontSize: 16, textAlignHorizontal },
  });
  const group = (name, children) => ({
    name,
    type: "FRAME",
    absoluteBoundingBox: box,
    children,
  });
  const clear = rect("Clear", 1, 0, 0);
  clear.fills[0].opacity = 0;
  const fixture = group("Stack", [
    rect("Backdrop", 1, 0, 0),
    group("Panel", [
      text("One", "LEFT"),
      text("Two", "CENTER"),
      text("Three", "RIGHT"),
      {
        ...group("Badges", [clear, rect("Front", 0, 1, 0), rect("Back", 0, 0, 1)]),
        itemReverseZIndex: true,
      },
    ]),
  ]);
  const size = await page.locator("#art canvas").evaluate((c) => ({
    width: c.width,
    height: c.height,
  }));
  fixture.absoluteBoundingBox = { ...box, ...size };
  await click("kit");
  await page.setInputFiles("#kitFile", {
    name: "stack.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await click("confirmkit");
  const place = () =>
    page.locator("#library").getByText("Stack", { exact: true }).click();
  const labels = () =>
    page.locator("#rows .layerHead button").allTextContents();
  const green = async (canvas) =>
    assert.deepEqual(
      await canvas.evaluate((c) =>
        Array.from(c.getContext("2d").getImageData(42, 42, 1, 1).data),
      ),
      [0, 255, 0, 255],
    );
  await place();
  const expected = [
    "▾ Panel",
    "▾ Badges",
    "Clear",
    "Front",
    "Back",
    "Three",
    "Two",
    "One",
    "Backdrop",
  ];
  assert.deepEqual((await labels()).slice(1), expected);
  const toggle = page.locator("#rows .track .switch").nth(3);
  await toggle.scrollIntoViewIfNeeded();
  const bounds = await toggle.boundingBox();
  await page.mouse.move(bounds.x + 3, bounds.y + 3);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 3, 1);
  await toggle.dispatchEvent("pointercancel");
  await page.mouse.up();
  await click("undo");
  await green(page.locator("#art canvas"));
  assert.equal(await page.locator("#art output").count(), 0);
  const save = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const timeline = save.scene.symbols[save.scene.root];
  assert.equal(timeline.children.at(-1).x, 0);
  assert.equal(timeline.children.at(-2).layerName, "Front");
  await page
    .locator(".layerHead")
    .getByText("Front", { exact: true })
    .dragTo(page.locator(".layerHead").getByText("Three", { exact: true }));
  await click("undo");
  assert.deepEqual((await labels()).slice(1), expected);
  await click("undo");
  await click("libraryTab");
  await page.check("#linkedKit");
  await place();
  const edit = page.getByText("Edit symbol", { exact: true });
  await (await reveal(page, edit)).click();
  assert.deepEqual((await labels()).slice(1), expected);
  await page.locator("#crumbs button").first().click();
  await click("test");
  const canvas = page.frameLocator("iframe").locator("canvas");
  await canvas.waitFor({ timeout: 15000 });
  await green(canvas);
  await page.click("#movie [data-close]");
  await click("projects");
  await click("blank");
}
