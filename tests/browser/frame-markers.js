import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkFrameMarkers(page, upload, click, download) {
  const scene = {
    version: 1,
    root: "app",
    width: 320,
    height: 180,
    fps: 24,
    symbols: {
      app: {
        frames: 12,
        sceneStarts: { 1: "First", 6: "Second" },
        labels: { start: 1 },
        children: [
          {
            symbol: "tile",
            name: "red",
            keys: {
              1: { visible: true, x: 8 },
              4: { visible: true, x: 48 },
              7: { visible: true, x: 104 },
            },
          },
          {
            symbol: "tile",
            name: "blue",
            y: 50,
            keys: { 1: { visible: true }, 4: { visible: true, x: 72 } },
          },
          {
            symbol: "tile",
            name: "fixed",
            y: 80,
            locked: true,
            frameMarkers: { 3: { text: "locked note", type: "comment" } },
          },
          { symbol: "alt", name: "green", y: 120 },
        ],
        art: [["rect", 0, 0, 320, 180, "#ffffff"]],
      },
      tile: {
        frames: 1,
        w: 32,
        h: 22,
        art: [["rect", 0, 0, 32, 22, "#112233"]],
      },
      alt: {
        frames: 1,
        w: 32,
        h: 22,
        art: [["rect", 0, 0, 32, 22, "#009900"]],
      },
    },
  };
  const project = {
    scene,
    name: "Layer notes",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  };
  const cell = (layer, f) =>
    page.getByTitle(layer + " · " + f, { exact: true });
  const go = (layer, f) => cell(layer, f).click();
  const kind = page.locator("#frameMark"),
    label = page.locator("#label");
  const put = async (type, text) => {
    await kind.selectOption(type);
    await label.fill(text);
    await label.press("Tab");
  };
  const op = (name) => page.selectOption("#frameOps", name);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const read = async () => (await save()).scene.symbols.app;
  const marks = async (name) =>
    (await read()).children.find((p) => p.name === name).frameMarkers;
  const drag = async (a, b, copy = false) => {
    if (copy) await page.keyboard.down("Alt");
    await a.dragTo(b);
    if (copy) await page.keyboard.up("Alt");
  };
  const memo = "Private timing sketch";
  await upload(project);
  assert.equal(await label.inputValue(), "start");
  assert.equal(await kind.locator("option:disabled").count(), 2);
  assert.equal(
    await cell("Scene", 1).locator(".frameMark").getAttribute("title"),
    "start",
  );
  await go("fixed", 3);
  assert.ok(await label.isDisabled());
  await go("red", 4);
  await put("comment", memo);
  await go("blue", 4);
  await put("anchor", "start");
  assert.match(await page.innerText("#note"), /another label/);
  await put("anchor", "endWalk");
  await go("red", 4);
  assert.equal(await kind.inputValue(), "comment");
  assert.equal(await label.inputValue(), memo);
  assert.equal(
    await cell("blue", 4).locator(".frameMark").getAttribute("data-type"),
    "anchor",
  );
  await put("label", "endWalk");
  assert.match(await page.innerText("#note"), /another label/);
  await put("label", "rest");
  await put("label", "");
  assert.equal(await kind.inputValue(), "comment");
  await put("comment", "");
  assert.equal(await marks("red"), undefined);
  await click("undo");
  await go("red", 7);
  await put("anchor", "arrival");
  await put("anchor", "arrival ");
  await go("red", 3);
  await put("comment", "Hold");
  const saved = await save();
  await click("projects");
  await upload(saved);
  await go("red", 3);
  await cell("red", 4).click({ modifiers: ["Shift"] });
  await drag(cell("red", 4), cell("red", 6));
  assert.equal((await marks("red"))[5].text, "Hold");
  assert.equal((await marks("red"))[6].text, memo);
  await click("undo");
  await go("red", 4);
  await drag(cell("red", 4), cell("red", 3));
  assert.match(await page.innerText("#note"), /unmarked/);
  await drag(cell("red", 3), cell("blue", 4));
  assert.match(await page.innerText("#note"), /unmarked/);
  await drag(cell("red", 3), cell("fixed", 6));
  assert.match(await page.innerText("#note"), /unmarked/);
  await drag(cell("red", 3), cell("blue", 8), true);
  assert.equal((await marks("red"))[3].text, "Hold");
  assert.equal((await marks("blue"))[8].text, "Hold");
  await click("undo");
  await drag(cell("red", 3), cell("blue", 8));
  assert.equal((await marks("red"))[3], undefined);
  assert.equal((await read()).children[1].keys[8], undefined);
  await click("undo");
  await drag(cell("red", 7), cell("red", 10));
  assert.equal((await marks("red"))[10].text, "arrival");
  await click("undo");
  await drag(cell("red", 7), cell("red", 10), true);
  assert.equal((await marks("red"))[10].text, "arrival_copy1");
  await click("undo");
  await drag(cell("red", 4), cell("blue", 9));
  assert.equal((await marks("blue"))[9].text, memo);
  await click("undo");
  await go("red", 4);
  await cell("red", 7).click({ modifiers: ["Shift"] });
  await op("reverse");
  assert.equal((await marks("red"))[4].text, "arrival");
  assert.equal((await marks("red"))[7].text, memo);
  await click("undo");
  await go("red", 3);
  await cell("red", 7).click({ modifiers: ["Shift"] });
  await op("copy");
  await go("blue", 6);
  await op("paste");
  assert.equal((await marks("blue"))[6].text, "Hold");
  assert.equal((await marks("blue"))[10].text, "arrival_copy1");
  await click("undo");
  await go("red", 4);
  await cell("blue", 7).click({ modifiers: ["Shift"] });
  await op("copy");
  await go("red", 8);
  await op("paste");
  const copied = (await read()).children.filter((p) =>
    p.name.startsWith("item"),
  );
  assert.equal(copied.length, 2);
  assert.equal(copied[0].frameMarkers[8].text, memo);
  assert.equal(copied[1].frameMarkers[8].text, "endWalk_copy1");
  await click("undo");
  await go("red", 3);
  await cell("red", 7).click({ modifiers: ["Shift"] });
  await op("copy");
  await go("green", 2);
  await op("paste");
  const inserted = (await read()).children.at(-1);
  assert.deepEqual(Object.keys(inserted.frameMarkers), ["2", "3", "6"]);
  await click("undo");
  await go("red", 7);
  await op("cut");
  assert.equal((await marks("red"))[7], undefined);
  await go("red", 11);
  await op("paste");
  assert.equal((await marks("red"))[11].text, "arrival");
  await click("undo");
  await click("undo");
  await go("red", 3);
  await click("extend");
  assert.equal((await marks("red"))[5].text, memo);
  assert.equal((await marks("blue"))[5].text, "endWalk");
  await click("cutFrame");
  assert.deepEqual((await read()).sceneStarts, scene.symbols.app.sceneStarts);
  assert.equal((await marks("red"))[4].text, memo);
  await click("cutFrame");
  assert.equal((await marks("blue"))[4], undefined);
  await click("undo");
  await go("Scene", 1);
  const frames = await reveal(page, page.getByLabel("Frames", { exact: true }));
  await frames.fill("5");
  await frames.press("Tab");
  assert.equal((await marks("red"))[7], undefined);
  await click("undo");
  await go("red", 4);
  await (
    await reveal(
      page,
      page.locator("#properties").getByText("Duplicate", { exact: true }),
    )
  ).click();
  assert.equal(
    (await read()).children[1].frameMarkers[7].text,
    "arrival_copy1",
  );
  await click("undo");
  await page
    .locator(".layerHead")
    .getByText("red", { exact: true })
    .click({ button: "right" });
  await page
    .locator("#layerMenu")
    .getByRole("button", { name: "Duplicate layers", exact: true })
    .click();
  assert.equal((await marks("red_copy1"))[7].text, "arrival_copy1");
  await click("undo");
  await go("Scene", 1);
  await reveal(page, page.locator("#svgExport"));
  await download("svgExport");
  const destinations = await page.evaluate(async (scene) => {
    const { createPlayer, sceneList } = await import("/player.js");
    const player = await createPlayer({
      container: document.createElement("div"),
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const root = player.root;
    root.gotoAndStop("endWalk", "First");
    const end = root.currentFrame;
    root.gotoAndStop("arrival", "Second");
    const data = [
      end,
      root.currentFrame,
      root.currentFrameLabel,
      root.currentScene.name,
      sceneList({ frames: 1 })[0].labels,
    ];
    player.destroy();
    return data;
  }, saved.scene);
  assert.deepEqual(destinations, [4, 2, "arrival", "Second", []]);
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const movie = Buffer.from(
    html.split("data:text/javascript;base64,")[1].split('"')[0],
    "base64",
  ).toString("utf8");
  assert.ok(movie.includes("arrival"));
  assert.ok(!movie.includes(memo));
  assert.ok(!movie.includes("locked note"));
  await click("projects");
}
