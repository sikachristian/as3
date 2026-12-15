import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkTextOutlines(page, upload, click, download) {
  const label = {
    kind: "output",
    field: "output",
    text: "AV B8",
    size: 44,
    weight: "400",
    font: "serif",
    w: 260,
    h: 76,
    ink: "#110022",
    align: "center",
    frames: 1,
  };
  const project = {
    name: "Outline",
    scene: {
      version: 1,
      width: 400,
      height: 300,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 2,
          art: [["rect", 0, 0, 400, 300, "#ffffff"]],
          children: [
            { symbol: "label", name: "word", x: 20, y: 16 },
            { symbol: "label", name: "other", x: 20, y: 144 },
          ],
        },
        label,
      },
    },
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
  };
  const action = async (label) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(label, { exact: true }),
      )
    ).click();
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const layers = ({ scene: { symbols } }) =>
    symbols.app.children.map((p) => ({ ...p, def: symbols[p.symbol] }));
  const split = async () => action("Break apart");
  const start = async (d, p = {}) => {
    const data = structuredClone(project);
    data.scene.symbols.label = d;
    data.scene.symbols.app.children = [{ symbol: "label", name: "word", ...p }];
    await upload(data);
    await layer("word");
  };
  await upload(project);
  await layer("word");
  const offsets = await page
    .locator("#art output")
    .first()
    .evaluate((el) => {
      const range = document.createRange(),
        base = el.getBoundingClientRect();
      return [0, 1, 3, 4].map((i) => {
        range.setStart(el.firstChild, i);
        range.setEnd(el.firstChild, i + 1);
        return (
          ((range.getBoundingClientRect().left - base.left) * 260) / base.width
        );
      });
    });
  await split();
  const broken = await save();
  const letters = layers(broken);
  assert.deepEqual(
    letters.map((l) => l.def.text),
    ["A", "V", "B", "8", "AV B8"],
  );
  for (const [i, x] of offsets.entries())
    assert.ok(Math.abs(letters[i].x - 20 - x) < 1);
  assert.equal(letters[4].symbol, "label");
  assert.equal(letters[4].def.text, label.text);
  await click("undo");
  assert.equal(layers(await save()).length, 2);
  await click("redo");
  await split();
  const a = layers(await save())[0].def;
  assert.equal(a.polygons.length, 2);
  assert.equal(a.fill, label.ink);
  assert.equal(a.text, undefined);
  await layer(letters[2].name);
  await action("Outline remaining characters");
  const outlined = await save();
  const shapes = layers(outlined);
  assert.equal(shapes[2].def.polygons.length, 3);
  assert.equal(shapes[3].def.polygons.length, 3);
  assert.equal(shapes[4].def.text, label.text);
  await upload(outlined);
  const counters = await page
    .locator("#art canvas")
    .last()
    .evaluate((canvas, letter) => {
      const g = canvas.getContext("2d");
      const { x, y, def } = letter;
      const px = (u, v) =>
        g.getImageData(
          ((x + u * def.w) * canvas.width) / 400,
          ((y + v * def.h) * canvas.height) / 300,
          1,
          1,
        ).data[0];
      const centers = def.polygons.slice(1).map((loop) => {
        const a = loop.map((p) => p[0]),
          b = loop.map((p) => p[1]);
        return px(
          (Math.min(...a) + Math.max(...a)) / 2,
          (Math.min(...b) + Math.max(...b)) / 2,
        );
      });
      const dark = Array.from({ length: 40 }, (_, i) => px(i / 40, 0.5)).some(
        (value) => value < 128,
      );
      return { centers, dark };
    }, shapes[3]);
  assert.deepEqual(counters, { centers: [255, 255], dark: true });
  await layer(letters[2].name);
  await action("Edit outline");
  const menu = await reveal(
    page,
    page.getByLabel("Trace contour", { exact: true }),
  );
  await menu.selectOption("1");
  assert.ok((await page.locator("#pathHandles circle").count()) > 3);
  await action("Finish outline");
  await layer("other");
  assert.equal(
    await page.getByLabel("Text", { exact: true }).inputValue(),
    label.text,
  );
  await start(
    {
      ...label,
      canvasText: true,
      kerning: false,
      spacing: 3,
      text: "A V\nOR",
      align: "right",
    },
    {
      x: 10,
      y: 20,
      rotation: 20,
      pivotX: 5,
      pivotY: 2,
      keys: { 1: { x: 10, y: 20 }, 2: { x: 30 } },
    },
  );
  await split();
  const keyed = layers(await save());
  assert.equal(keyed.length, 4);
  assert.equal(keyed[2].y - keyed[0].y, 38);
  assert.equal(keyed[0].keys[2].x - keyed[0].keys[1].x, 20);
  assert.equal(keyed[2].keys[1].y, 58);
  await start(
    { ...label, canvasText: true, text: "AV" },
    { track: ["x", 1, 2, 5, 17] },
  );
  await split();
  const tracked = layers(await save());
  assert.equal(tracked[1].track[3], tracked[1].x + 5);
  assert.equal(tracked[1].track[4], tracked[1].x + 17);
  await start({ ...label, canvasText: true, text: "X", align: "left" });
  await split();
  assert.equal(layers(await save())[0].def.kind, "paint");
  await start({ ...label, text: "O", align: "end" });
  await split();
  assert.equal(layers(await save())[0].def.polygons.length, 2);
  await start({ ...label, text: "O", align: "center" });
  await split();
  assert.equal(layers(await save())[0].def.polygons.length, 2);
  const plain = {
    kind: "output",
    field: "output",
    text: "A\u0301 B",
    w: 112,
    h: 40,
    frames: 1,
    extending: true,
    direction: "ltr",
  };
  await start({ ...plain, kerning: false, text: "i" });
  await split();
  assert.equal(layers(await save())[0].def.polygons.length, 2);
  await start(plain);
  await split();
  assert.equal(layers(await save())[0].def.text, "A\u0301");
  await split();
  assert.equal(layers(await save())[0].def.fill, "#ffffff");
  await start({ ...plain, text: "     " });
  await split();
  assert.match(await page.locator("#note").textContent(), /visible character/);
  await start({ ...label, text: "A".repeat(257) });
  await split();
  assert.match(await page.locator("#note").textContent(), /256/);
  await start({ ...label, text: "\u200b" });
  await split();
  assert.match(await page.locator("#note").textContent(), /No visible glyph/);
  await start({ ...label, bitmapText: true, canvasText: true });
  assert.equal(
    await page
      .locator("#properties")
      .getByText("Break apart", { exact: true })
      .count(),
    0,
  );
  await click("projects");
}
