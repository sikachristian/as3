import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { reveal } from "./inspector.js";
export async function checkMaskExport(page, upload, click, download) {
  const rect = (w, h, fill) => ({
    frames: 1,
    kind: "rect",
    w,
    h,
    fill,
    art: [["rect", 0, 0, w, h, fill]],
  });
  const scene = {
    version: 1,
    width: 240,
    height: 160,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 5,
        art: [["rect", 0, 0, 240, 160, "#cccccc"]],
        children: [
          { name: "topRow", symbol: "red", x: 10, y: 10 },
          { name: "lowerRow", symbol: "blue", x: 10, y: 70 },
          {
            name: "windowMask",
            symbol: "window",
            keys: {
              1: { visible: true, x: 10, y: 0, tween: true },
              5: { visible: true, x: 130, y: 0 },
            },
          },
          {
            name: "strip",
            symbol: "red",
            x: 10,
            y: 124,
            alpha: 0.5,
            blendMode: "multiply",
            effect: [
              {
                type: "color",
                brightness: 0,
                contrast: 100,
                saturation: 100,
                hue: 0,
              },
              { type: "blur", radius: 2 },
            ],
          },
        ],
      },
      red: rect(200, 32, "#ff0000"),
      blue: rect(200, 32, "#0000ff"),
      aperture: rect(60, 112, "#ccff00"),
      window: {
        frames: 1,
        w: 60,
        h: 112,
        art: [],
        children: [
          { name: "visiblePane", symbol: "aperture", x: 0, y: 0 },
          {
            name: "hiddenPane",
            shearX: 0.5,
            symbol: "aperture",
            x: 60,
            y: 0,
            keys: { 1: { visible: false } },
          },
        ],
      },
    },
  };
  await upload({
    name: "Mask export",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: { 1: "stop();" },
  });
  const jump = (layer, n = 1) =>
    page.getByTitle(layer + " · " + n, { exact: true }).click();
  const link = async (layer, mask) => {
    await jump(layer);
    await (
      await reveal(page, page.getByLabel("Mask layer", { exact: true }))
    ).selectOption(mask);
  };
  const sample = (canvas) =>
    canvas.evaluate((c) => {
      const ctx = c.getContext("2d");
      return [
        [30, 20],
        [90, 20],
        [150, 20],
        [30, 80],
        [90, 80],
        [150, 80],
        [60, 135],
        [10, 125],
      ].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
    });
  const stage = () => sample(page.locator("#art canvas"));
  await link("topRow", "windowMask");
  await link("lowerRow", "windowMask");
  const red = [255, 0, 0, 255],
    blue = [0, 0, 255, 255],
    gray = [204, 204, 204, 255];
  const linked = await stage();
  assert.deepEqual(linked.slice(0, 6), [red, gray, gray, blue, gray, gray]);
  await jump("topRow", 3);
  assert.deepEqual((await stage()).slice(0, 6), [
    gray,
    red,
    gray,
    gray,
    blue,
    gray,
  ]);
  await jump("topRow", 5);
  assert.deepEqual((await stage()).slice(0, 6), [
    gray,
    gray,
    red,
    gray,
    gray,
    blue,
  ]);
  await link("lowerRow", "");
  await jump("strip");
  const dark = await stage();
  assert.deepEqual(dark.slice(0, 6), [red, gray, gray, blue, blue, blue]);
  await (
    await reveal(page, page.getByText("Disable effect 1", { exact: true }))
  ).click();
  const light = await stage();
  assert.notDeepEqual(light[6], dark[6]);
  assert.ok(light[6][0] > light[6][2] && light[6][2] > 0);
  assert.notDeepEqual(light[6], light[7]);
  const preview = page.frameLocator("iframe").locator("canvas");
  await click("test");
  await preview.waitFor({ timeout: 20000 });
  assert.deepEqual(await sample(preview), light);
  await page.click("#movie [data-close]");
  const file = await download("publish");
  const offline = await page.context().browser().newPage({ offline: true });
  try {
    await file.saveAs("coverage/Mask.html");
    await offline.goto(pathToFileURL("coverage/Mask.html").href);
    assert.deepEqual(await sample(offline.locator("canvas")), light);
  } finally {
    await offline.close();
  }
  await click("projects");
}
