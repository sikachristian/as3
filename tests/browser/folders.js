import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function checkFolders(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 320,
    height: 240,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        art: [["rect", 0, 0, 320, 240, "#ffffff"]],
        frames: 5,
        children: ["first", "second", "third"].map((name, i) => ({
          name,
          symbol: "tile",
          x: i * 60,
        })),
      },
      tile: {
        frames: 1,
        w: 40,
        h: 40,
        art: [["rect", 0, 0, 40, 40, "#ff0000"]],
      },
    },
  };
  await upload({
    name: "Folders",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const layer = (name) =>
    page
      .locator(".layerHead button")
      .filter({ hasText: new RegExp("^" + name + "$") });
  const folder = (name) =>
    page.locator(".folderRow button").filter({ hasText: name });
  const menu = (name) => folder(name).click({ button: "right" });
  const rename = async (name) => {
    await menu("Folder");
    await page.fill("#folderName", name);
    await click("renameFolder");
  };
  const pixel = () =>
    page
      .locator("#art canvas")
      .evaluate((c) => c.getContext("2d").getImageData(15, 15, 1, 1).data[1]);
  await layer("first").dispatchEvent("drop");
  await layer("first").click({ button: "right" });
  await click("newFolder");
  await menu("Folder");
  await page.fill("#folderName", " ");
  await click("renameFolder");
  await page.keyboard.press("Escape");
  await rename("Parent");
  await menu("Parent");
  await click("insideFolder");
  await rename("Child");
  await layer("first").dragTo(folder("Child"));
  await layer("second").dragTo(folder("Parent"));
  await folder("Parent").dragTo(folder("Child"));
  assert.match(await page.locator("#note").textContent(), /itself/);
  await folder("Child").locator(".disclosure").click();
  assert.ok(await layer("first").isHidden());
  assert.equal(await pixel(), 0);
  await folder("Child").locator(".disclosure").click();
  await page.getByLabel("Visibility · folder Parent", { exact: true }).click();
  assert.equal(await pixel(), 255);
  await page.getByLabel("Visibility · folder Child", { exact: true }).click();
  assert.equal(await pixel(), 0);
  await page.getByLabel("Lock · folder Parent", { exact: true }).click();
  await page.getByLabel("Outline · folder Child", { exact: true }).click();
  await menu("Parent");
  await click("collapseFolders");
  assert.ok(await folder("Child").isHidden());
  await menu("Parent");
  await click("expandFolders");
  await layer("third").dragTo(layer("second"));
  await folder("Child").dragTo(layer("second"));
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const data = saved.scene.symbols.app;
  assert.deepEqual(
    data.children.map((p) => p.name),
    ["third", "first", "second"],
  );
  assert.equal(data.layerFolders[1].folder, data.layerFolders[0].id);
  assert.equal(data.children[1].wire, true);
  assert.equal(data.children[2].locked, true);
  await click("projects");
  await upload(saved);
  await folder("Parent").locator(".disclosure").click();
  assert.ok(await layer("third").isHidden());
  await folder("Parent").locator(".disclosure").click();
  await page.selectOption("#framePreview", "fit");
  await page.locator('[title="third · 2"] canvas').waitFor();
  await page.selectOption("#framePreview", "");
  await menu("Child");
  await click("ungroupFolder");
  assert.equal(await folder("Child").count(), 0);
  await click("undo");
  assert.equal(await folder("Child").count(), 1);
  await click("projects");
}
