import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";
export async function checkReshape(page, upload, click, download) {
  const line = {
    kind: "line",
    frames: 1,
    w: 160,
    h: 1,
    points: [
      [0, 0],
      [1, 0],
    ],
    stroke: 6,
    fill: "#ff0000",
    art: [
      [
        "stroke",
        0,
        0,
        [
          [0, 0],
          [160, 0],
        ],
        6,
        "#ff0000",
      ],
    ],
  };
  const scene = {
    version: 1,
    width: 400,
    height: 320,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 4,
        art: [["rect", 0, 0, 400, 320, "#ffffff"]],
        children: [
          { name: "road", symbol: "line", x: 64, y: 64 },
          { name: "ink", symbol: "pencil", x: 64, y: 224 },
          {
            name: "traveler",
            symbol: "dot",
            keys: {
              1: { tween: true, visible: true },
              4: { x: 22, visible: true },
            },
          },
        ],
      },
      line,
      pencil: {
        ...line,
        kind: "pencil",
        points: [
          [0, 0],
          [0.5, 0],
          [1, 0],
        ],
      },
      dot: { frames: 1, w: 8, h: 8, art: [["rect", 0, 0, 8, 8, "#000000"]] },
    },
  };
  await upload({
    name: "Path",
    scene,
    main: "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
    actions: {},
  });
  const layer = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  const data = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"))
      .scene.symbols;
  const move = async (label, x, y, cancel = false) => {
    const box = await page.locator("#surface").boundingBox();
    await page.locator('#pathHandles [aria-label="' + label + '"]').hover();
    await page.mouse.down();
    await page.mouse.move(
      box.x + (x * box.width) / 400,
      box.y + (y * box.height) / 320,
      { steps: 5 },
    );
    if (cancel)
      await page.locator("#pathHandles").dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  await layer("road");
  await action("Edit path");
  await page.locator('[aria-label="Path point 1"]').click();
  const scale = await reveal(
    page,
    page.getByLabel("Scale X %", { exact: true }),
  );
  await scale.fill("0");
  await scale.press("Tab");
  await move("Bend segment", 145, 98);
  assert.equal((await data()).line.points.length, 2);
  await click("undo");
  await action("Edit path");
  await move("Bend segment", 145, 98, true);
  assert.equal((await data()).line.points.length, 2);
  await move("Bend segment", 145, 98);
  assert.deepEqual((await data()).line.points[1], [0.5, 64]);
  await click("zoomIn");
  await move("Path point 2", 145, 146);
  assert.deepEqual((await data()).line.points[1], [0.5, 80]);
  await click("undo");
  await click("zoomFit");
  const pixel = (el) =>
    el.evaluate((c) =>
      Array.from(c.getContext("2d").getImageData(144, 96, 1, 1).data),
    );
  assert.deepEqual(await pixel(page.locator("#art canvas")), [255, 0, 0, 255]);
  await page.locator("#surface").click({ position: { x: 144, y: 96 } });
  assert.equal(
    await page.getByLabel("Instance", { exact: true }).inputValue(),
    "road",
  );
  await page.locator("#surface").click({ position: { x: 100, y: 140 } });
  await click("test");
  const preview = page.frameLocator("iframe").locator("canvas");
  await preview.waitFor({ timeout: 45000 }).catch(async (error) => { throw Error((await page.innerText("#error")) || error.message); });
  assert.deepEqual(await pixel(preview), [255, 0, 0, 255]);
  await page.click("#movie [data-close]");
  await layer("road");
  await action("Make guide");
  await layer("traveler");
  await (
    await reveal(page, page.getByLabel("Motion guide", { exact: true }))
  ).selectOption("road");
  assert.equal((await data()).app.children[2].motionPath[8][1], 96);
  await layer("ink");
  await action("Edit path");
  await move("Path point 2", 144, 248);
  assert.deepEqual((await data()).pencil.points[1], [0.5, 24]);
  await action("Finish path");
  await click("projects");
}
