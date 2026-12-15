import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function checkFindReplace(page, upload, click, download) {
  const red = "#ff0000",
    blue = "#1234ab";
  const triangle = [
    [
      [0, 0],
      [20, 0],
      [0, 20],
    ],
  ];
  const gradient = {
    frames: 1,
    kind: "rect",
    w: 80,
    h: 40,
    fill: red,
    endColor: red,
    gradient: "linear",
    gradientStops: [
      { offset: 0, color: red, alpha: 0.5 },
      { offset: 0.5, color: "#ffffff", alpha: 1 },
      { offset: 1, color: red, alpha: 1 },
    ],
    art: [["rect", 0, 0, 80, 40, red]],
  };
  const symbols = {
    app: {
      frames: 3,
      art: [
        ["rect", 0, 0, 400, 300, "#ffffff"],
        ["text", 8, 30, 16, "Cat + cat.", "#f00"],
      ],
      children: [
        { name: "nest", symbol: "group" },
        { name: "copy", symbol: "title", y: 150, locked: true },
        { name: "shape", symbol: "gradient", x: 150, y: 80 },
      ],
    },
    group: {
      frames: 1,
      children: [
        { name: "label", symbol: "title", y: 60 },
        { name: "go", symbol: "action", x: 250, y: 180 },
      ],
    },
    title: {
      frames: 1,
      field: "output",
      w: 200,
      h: 40,
      ink: red,
      text: "Cat cat CAT concatenate. cat.\n猫",
      font: "serif",
      title: "<b>Title</b>",
    },
    action: { frames: 1, button: "Cat", over: "#FF0000", down: "#003344" },
    gradient,
    spare: {
      frames: 1,
      field: "input",
      text: "cat.",
      w: 80,
      h: 30,
      font: "serif",
    },
    keyframed: {
      frames: 3,
      children: [
        {
          name: "tile",
          symbol: "gradient",
          keys: {
            1: { visible: true },
            2: { shape: { fill: red } },
            3: {
              shape: { fill: red, style: { endColor: red, lineColor: red } },
            },
          },
        },
      ],
    },
    mixed: {
      frames: 1,
      art: [
        ["circle", 1, 1, 5, "#f008"],
        ["paint", 0, 0, triangle, 0, "#ff0000a1", 1, "#ff000055"],
        ["rect", 0, 0, 4, 2, "tomato"],
        [
          "vector",
          0,
          0,
          20,
          20,
          "",
          "M0,0L20,0Z",
          {
            matrix: [1, 0, 0, 1, 0, 0],
            stops: [
              [0, red],
              [1, "#ff00ff"],
            ],
          },
        ],
      ],
    },
    combined: {
      frames: 1,
      kind: "paint",
      w: 20,
      h: 20,
      fill: red,
      combined: [
        { count: 1, fill: red, ink: red, stroke: 1 },
        { count: 1, fill: "#00ffff", ink: red, stroke: 1 },
      ],
      art: [
        ["paint", 0, 0, triangle, 0, red, 1, red],
        ["paint", 0, 0, triangle, 0, "#00ffff", 1, red],
      ],
    },
    imported: {
      frames: 1,
      gradientStops: [
        { offset: 0, color: "#00ffff", alpha: 1 },
        { offset: 1, color: red, alpha: 1 },
      ],
    },
    unknown: {
      children: [{ symbol: "absent" }],
      frames: 1,
      inlineArt: true,
      fill: red,
      art: [["external", 0, 0, 0, 0, red]],
    },
  };
  const scene = {
    version: 1,
    root: "app",
    width: 400,
    height: 300,
    fps: 10,
    symbols,
  };
  const doc = {
    name: "Cat",
    main: "package {public class Main {}}",
    actions: { 1: 'trace("Cat #ff0000");' },
    scene,
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const read = async () => (await save()).scene.symbols;
  const open = async (kind) => {
    await page.keyboard.press(kind === "font" ? "Meta+f" : "Control+f");
    await page.selectOption("#findKind", kind);
  };
  const count = () => page.locator("#findResults option").count();
  await upload(doc);
  await click("libraryTab");
  await click("findReplace");
  assert(await page.isDisabled("#replaceAll"));
  await page.fill("#matchText", "Cat");
  assert.match(await page.textContent("#findCount"), /1 unsupported/);
  await page.fill("#newText", "$&");
  assert.equal(await count(), 4);
  await page.selectOption("#findWhere", "tree");
  assert.equal(await count(), 3);
  await page.check("#findWord");
  await page.check("#findCase");
  const layout = await page.locator("#findResults").evaluate((list) => {
    const [a, b] = list.options;
    return (
      a.offsetTop < b.offsetTop &&
      list.closest("dialog").scrollHeight <= innerHeight
    );
  });
  assert(layout);
  await click("findNext");
  assert.match(await page.inputValue("#findResults"), /<b>Title<\/b>/);
  await click("replaceOne");
  let data = await save();
  assert.equal(
    data.scene.symbols.title.text,
    "$& cat CAT concatenate. cat.\n猫",
  );
  assert.deepEqual(data.scene.symbols.app.art, symbols.app.art);
  assert.equal(data.scene.symbols.action.button, "Cat");
  await click("undo");
  assert.equal((await read()).title.text, symbols.title.text);
  await open("text");
  await page.fill("#matchText", "cat.");
  await page.fill("#newText", "Dog");
  await click("replaceAll");
  data = await save();
  assert.equal(data.scene.symbols.app.art[1][4], "Cat + Dog");
  assert.equal(data.scene.symbols.spare.text, "Dog");
  assert.equal(
    data.scene.symbols.title.text,
    "Cat cat CAT concatenate. Dog\n猫",
  );
  assert.equal(data.name, "Cat");
  assert.deepEqual(data.actions, doc.actions);
  await click("undo");
  assert.equal((await read()).spare.text, "cat.");
  await click("redo");
  assert.equal((await read()).spare.text, "Dog");
  await open("font");
  await page.selectOption("#matchFont", "serif");
  await page.selectOption("#newFont", "Roboto");
  assert.equal(await count(), 2);
  await click("replaceAll");
  data = await read();
  assert.equal(data.title.font, "Roboto");
  assert.equal(data.spare.font, "Roboto");
  await open("color");
  await page.fill("#matchColor", red);
  await page.fill("#newColor", blue);
  assert.match(await page.textContent("#findCount"), /2 unsupported/);
  await click("replaceAll");
  const changed = await read();
  assert.equal(changed.app.art[1][5], blue);
  assert.equal(changed.title.ink, blue);
  assert.equal(changed.action.over, blue);
  assert.deepEqual(
    changed.gradient.gradientStops.map((stop) => stop.color),
    [blue, "#ffffff", blue],
  );
  assert.equal(changed.gradient.gradientStops[0].alpha, 0.5);
  assert.equal(changed.gradient.fill, blue);
  assert.equal(changed.gradient.endColor, blue);
  assert.equal(changed.gradient.art[0][5], blue);
  assert.equal(changed.mixed.art[0][4], blue + "88");
  assert.equal(changed.mixed.art[1][5], blue + "a1");
  assert.equal(changed.mixed.art[1][7], blue + "55");
  assert.equal(changed.mixed.art[2][5], "tomato");
  assert.equal(changed.mixed.art[3][7].stops[0][1], blue);
  assert.equal(changed.imported.gradientStops[1].color, blue);
  assert.equal(changed.imported.endColor, undefined);
  assert.deepEqual(changed.unknown, symbols.unknown);
  assert.equal(changed.keyframed.children[0].keys[2].shape.fill, blue);
  assert.equal(
    changed.keyframed.children[0].keys[3].shape.style.lineColor,
    blue,
  );
  assert.deepEqual(changed.combined.art[0], [
    "paint",
    0,
    0,
    triangle,
    0,
    blue,
    1,
    blue,
  ]);
  assert.equal(changed.combined.combined[1].ink, blue);
  assert.equal(changed.combined.fill, blue);
  await click("undo");
  assert.deepEqual(await read(), data);
  await click("projects");
}
