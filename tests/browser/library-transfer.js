import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { wave } from "../audio.js";

export async function checkLibraryTransfer(page, upload, click, download) {
  const project = (name, symbols, sounds) => ({
    name,
    main: "package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    actions: {},
    scene: {
      version: 1,
      width: 240,
      height: 180,
      fps: 12,
      root: "app",
      includeHidden: false,
      symbols: { app: { frames: 3, children: [] }, ...symbols },
      sounds,
    },
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const library = async () => {
    if (await page.locator("#assets").isHidden()) await click("libraryTab");
  };
  const organize = async () => {
    await library();
    await click("manageAssets");
  };
  const close = () => page.click("#organizer [data-close]");
  const pick = (id) => page.selectOption("#assetList", id);
  const copy = async (id) => {
    await pick(id);
    await click("assetCopy");
    return page.innerText("#assetMessage");
  };
  const bitmap = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#d68432";
    ctx.fillRect(0, 0, 8, 8);
    return c.toDataURL().split(",")[1];
  });
  const tone = {
    name: "tone.wav",
    duration: 1,
    peaks: [0.2, 0.4],
    bytes: wave().toString("base64"),
  };
  const cue = {
    id: "tone",
    mode: "event",
    plays: 1,
    start: 0,
    end: 0.3,
    volume: 1,
  };
  const piece = { frames: 1, w: 8, h: 8 };
  const src = project(
    "Source",
    {
      cart: {
        frames: 3,
        title: "Cart",
        libraryPath: "Kit",
        w: 16,
        h: 8,
        children: [
          { symbol: "panel", name: "left" },
          { symbol: "panel", name: "right", x: 8 },
          {
            symbol: "tile",
            name: "label",
            hidden: true,
            ik: { skin: { source: "tile" } },
          },
          {
            symbol: "tile",
            name: "solid",
            hidden: true,
            ik: { skin: { source: "@solid" } },
          },
          { symbol: "movie", name: "movie", hidden: true },
        ],
        cues: { 1: [cue, 440], 2: { ...cue, mode: "stop" } },
      },
      tile: { ...piece, bitmap },
      panel: {
        ...piece,
        inlineArt: true,
        kind: "rect",
        fill: "#000000",
        art: [["rect", 0, 0, 8, 8, "#000000"]],
        bitmapFill: {
          source: "tile",
          x: 0,
          y: 0,
          w: 8,
          h: 8,
          rotation: 0,
          skew: 0,
        },
      },
      movie: { ...piece, kind: "video", video: [bitmap] },
      linked: { ...piece, linkage: "Driver" },
      broken: { ...piece, cues: { 1: { ...cue, id: "absent" } } },
    },
    { tone },
  );
  await upload(src);
  await organize();
  assert.match(await copy("linked"), /class links/);
  assert.match(await copy("broken"), /missing sound/);
  assert.match(await copy("cart"), /Copied Cart/);
  await page.fill("#assetName", "Changed");
  await click("assetSave");
  await pick("tile");
  await page.uncheck("#assetSmooth");
  await close();
  assert.equal((await save()).scene.symbols.tile.smoothing, false);
  await click("projects");
  const dst = project(
    "Target",
    {
      cart: { ...piece, title: "Cart", libraryPath: "Kit" },
      tile: { ...piece, art: [["rect", 0, 0, 8, 8, "#0000ff"]] },
    },
    { tone: { ...tone, peaks: [1] } },
  );
  await upload(dst);
  await organize();
  await click("assetPaste");
  const names = page.locator("#transferNames input");
  assert.deepEqual(
    await names.evaluateAll((nodes) => nodes.map((n) => n.value)),
    ["Cart copy 1", "panel", "tile copy 1", "movie", "tone.wav copy 1"],
  );
  await page.click("#transferDialog [data-close]");
  await click("assetPaste");
  for (const value of ["", "bad/name", "Cart"]) {
    await names.first().fill(value);
    await click("acceptTransfer");
    assert.match(await page.innerText("#transferStatus"), /unique/);
  }
  await names.first().fill("Imported");
  await names.nth(2).fill("panel");
  await click("acceptTransfer");
  assert.match(await page.innerText("#transferStatus"), /unique/);
  await names.nth(2).fill("Paint");
  await page.evaluate(() => {
    const original = Blob;
    window.Blob = class extends original {
      get size() {
        window.Blob = original;
        return 65 * 1024 * 1024;
      }
    };
  });
  await click("acceptTransfer");
  assert.match(await page.innerText("#transferStatus"), /64 MiB/);
  await click("acceptTransfer");
  const id = await page.inputValue("#assetList");
  assert.match(await page.innerText("#assetMessage"), /independent/);
  const preview = () =>
    page.waitForFunction(
      () =>
        document
          .querySelector("#assetSample canvas")
          ?.getContext("2d")
          .getImageData(16, 20, 1, 1).data[0] === 214,
    );
  await preview();
  await close();
  await click("undo");
  const undone = await save();
  assert.deepEqual(Object.keys(undone.scene.symbols), ["app", "cart", "tile"]);
  assert.deepEqual(undone.scene.sounds, dst.scene.sounds);
  await click("redo");
  await page.locator("#library button").filter({ hasText: "Imported" }).click();
  const saved = await save();
  const { symbols, sounds } = saved.scene;
  assert.equal(symbols.app.children[0].symbol, id);
  assert.deepEqual(symbols.cart, dst.scene.symbols.cart);
  assert.deepEqual(symbols.tile, dst.scene.symbols.tile);
  const cart = symbols[id],
    [left, right, rig, solid, movie] = cart.children;
  assert.equal(cart.title, "Imported");
  assert.equal(cart.libraryPath, "Kit");
  assert.equal(left.symbol, right.symbol);
  assert.equal(symbols[left.symbol].bitmapFill.source, rig.symbol);
  assert.equal(rig.ik.skin.source, rig.symbol);
  assert.equal(solid.ik.skin.source, "@solid");
  assert.deepEqual(symbols[movie.symbol].video, [bitmap]);
  assert.equal(symbols[rig.symbol].bitmap, bitmap);
  assert.equal(symbols[rig.symbol].title, "Paint");
  assert.equal(symbols[rig.symbol].smoothing, undefined);
  assert.deepEqual(sounds.tone, dst.scene.sounds.tone);
  const sound = cart.cues[1][0].id;
  assert.equal(cart.cues[2].id, sound);
  assert.deepEqual(sounds[sound], { ...tone, name: "tone.wav copy 1" });
  await click("projects");
  await upload(saved);
  await organize();
  await pick(id);
  await preview();
  await close();
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const movieSource = Buffer.from(
    html.split("data:text/javascript;base64,")[1].split('"')[0],
    "base64",
  ).toString("utf8");
  assert.ok(movieSource.includes(bitmap));
  assert.ok(movieSource.includes(tone.bytes));
  assert.ok(movieSource.includes(sound));
  await page
    .locator("#library button")
    .filter({ hasText: "Paint" })
    .click({ button: "right" });
  await click("libraryCopy");
  await click("projects");
  await upload(project("Empty", {}));
  await organize();
  assert.ok(await page.isDisabled("#assetCopy"));
  await click("assetPaste");
  await click("acceptTransfer");
  assert.equal(await page.innerText("#assetSize"), "8 × 8 px");
  await close();
  await click("projects");
}
