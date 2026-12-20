import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkLibraryFolders(page, upload, click, download) {
  const bitmap = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    return c.toDataURL().split(",")[1];
  });
  const part = { frames: 1, w: 8, h: 8 };
  const empty = {
    name: "Empty",
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip{public function Main(){}}}",
    actions: {},
    scene: {
      version: 1, width: 320, height: 180, fps: 24, root: "app",
      symbols: { app: { frames: 2, children: [] } },
    },
  };
  const project = structuredClone(empty);
  project.name = "Folders";
  Object.assign(project.scene.symbols, {
    rotor: { ...part, title: "Rotor", libraryPath: "Props/Kit", children: [] },
    gear: { ...part, registration: { sync: "loop" } },
    panel: { ...part, kind: "rect" },
    imported: { ...part, xflType: "graphic" },
    submit: { ...part, button: "Go" },
    push: { ...part, stateButton: true, frames: 4, children: [] },
    linked: { ...part, xflType: "button" },
    label: { ...part, field: "output", text: "Score" },
    input: { ...part, field: "input", text: "" },
    pixel: { ...part, bitmap },
    film: { ...part, video: [bitmap] },
    sketch: { ...part, inlineArt: true },
  });
  project.scene.sounds = {
    chime: { name: "Chime.wav", duration: 1, peaks: [0.2], bytes: wave().toString("base64") },
  };
  project.kit = [{ title: "Gear assembly", width: 8, height: 8, layers: [] }];
  const save = async () => JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const open = async (data) => {
    await upload(data);
    if (await page.locator("#assets").isHidden()) await click("libraryTab");
  };
  const group = path => page.locator('#library [data-folder="' + path + '"]');
  await open(project);
  assert.equal(await group("Props/Kit").isVisible(), true);
  await click("libraryByType");
  await click("undo");
  assert.equal(await page.isChecked("#libraryByType"), false);
  assert.equal(await group("Props/Kit").count(), 1);
  await click("redo");
  assert.equal(await page.isChecked("#libraryByType"), true);
  const sorted = await save();
  assert.equal(sorted.libraryByType, true);
  const { symbols } = sorted.scene;
  assert.equal(symbols.app.libraryPath, undefined);
  assert.equal(symbols.sketch.libraryPath, undefined);
  assert.equal(symbols.rotor.libraryPath, "MovieClips/Props/Kit");
  for (const id of ["gear", "panel", "imported"])
    assert.equal(symbols[id].libraryPath, "Symbols");
  for (const id of ["submit", "push", "linked"])
    assert.equal(symbols[id].libraryPath, "Buttons");
  assert.equal(symbols.label.libraryPath, "Text");
  assert.equal(symbols.input.libraryPath, "Inputs");
  assert.equal(symbols.pixel.libraryPath, "Images");
  assert.equal(symbols.film.libraryPath, "Videos");
  assert.equal(sorted.scene.sounds.chime.libraryPath, "Sounds");
  assert.equal(sorted.kit[0].libraryPath, "Components");
  const rotor = group("MovieClips/Props/Kit").locator("button");
  assert.equal(await rotor.isVisible(), false);
  // Wait for the queued disclosure event before clearing search. Otherwise
  // opening and closing can coalesce into one toggle on fast machines.
  await group("MovieClips/Props/Kit").evaluate(folder => {
    folder.addEventListener("toggle", () => {
      folder.dataset.revealed = String(folder.open);
    }, { once: true });
  });
  await page.fill("#search", "props/kit");
  await page.locator('#library details[data-revealed="true"]').waitFor();
  assert.equal(await rotor.isVisible(), true);
  assert.equal(await group("Symbols").isVisible(), false);
  await page.fill("#search", "");
  assert.equal(await rotor.isVisible(), false);
  await group("Symbols").locator("summary").click();
  assert.equal(await group("Symbols").locator("button:visible").count(), 3);

  await click("manageAssets");
  assert.equal(await page.isChecked("#organizeByType"), true);
  await click("organizeByType");
  await click("organizeByType");
  await page.selectOption("#assetList", "rotor");
  await page.fill("#assetFolder", "Set / Hands");
  await click("assetSave");
  assert.equal(await page.inputValue("#assetFolder"), "MovieClips/Set/Hands");
  await click("assetCopy");
  await click("assetPaste");
  await click("acceptTransfer");
  await page.click("#organizer [data-close]");
  assert.equal(await group("MovieClips/Set/Hands").locator("button").count(), 2);
  assert.equal(await group("Symbols").locator("button:visible").count(), 3);

  // The Library action must leave the rest of the editor interactive.
  await click("newSymbol");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.id), "newSymbolName");
  await click("newSymbol");
  assert.equal(await page.isHidden("#newSymbolForm"), true);
  await click("newSymbol");
  await page.keyboard.press("Escape");
  assert.equal(await page.isHidden("#newSymbolForm"), true);
  await click("newSymbol");
  await click("cancelSymbol");
  await click("newSymbol");
  await page.fill("#newSymbolName", "   ");
  await page.keyboard.press("Enter");
  assert.equal(await page.isVisible("#newSymbolForm"), true);
  await page.fill("#newSymbolName", "  Winder  ");
  await page.keyboard.press("Enter");
  await page.click("#crumbs button:first-child");
  const updated = await save();
  assert.equal(Object.values(updated.scene.symbols).find(d => d.title === "Winder").libraryPath, "MovieClips");
  await click("projects");
  await open(updated);
  assert.equal(await page.isChecked("#libraryByType"), true);
  assert.equal(await group("MovieClips/Set/Hands").locator("button").count(), 2);
  await click("libraryByType");
  assert.equal((await save()).scene.symbols.rotor.libraryPath, "MovieClips/Set/Hands");
  await click("projects");
  await open(empty);
  await click("libraryByType");
  assert.equal(await page.isVisible("#emptyLibrary"), true);
  await click("projects");
}
