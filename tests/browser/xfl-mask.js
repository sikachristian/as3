import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkXflMask(page, upload, click, download) {
  const project = await page.evaluate(async () => {
    const { readFolder } = await import("/xfl.js");
    const { nameImport } = await import("/import-names.js");
    const rect = (name, x, y, w, h, ink = "#000000") =>
      `<DOMRectangleObject name="${name}" x="${x}" y="${y}" objectWidth="${w}" objectHeight="${h}"><fills><FillStyle index="1"><SolidColor color="${ink}"/></FillStyle></fills></DOMRectangleObject>`;
    const frame = (i, d, body) =>
      `<DOMFrame index="${i}" duration="${d}"><elements>${body}</elements></DOMFrame>`;
    const layer = (attrs, frames) =>
      `<DOMLayer ${attrs}><frames>${frames}</frames></DOMLayer>`;
    const shape =
      '<DOMShape name="leftCut"><fills><FillStyle index="1"><SolidColor/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|240 0|240 800|0 800|0 0"/></edges></DOMShape>';
    const layers = [
      layer(
        'name="Window" layerType="mask" locked="true"',
        frame(0, 2, shape + rect("slit", 50, 0, 10, 40)) +
          frame(2, 1, "") +
          frame(3, 2, rect("centerCut", 25, 0, 15, 40)),
      ),
      layer(
        'parentLayerIndex="0"',
        frame(0, 1, rect("redPanel", 0, 0, 60, 20, "#ff0000")) +
          frame(1, 4, rect("bluePanel", 0, 0, 60, 20, "#0000ff")),
      ),
      layer('layerType="folder" parentLayerIndex="0"', ""),
      layer(
        'parentLayerIndex="2"',
        frame(0, 5, rect("greenPanel", 0, 20, 60, 20, "#00ff00")),
      ),
      layer('layerType="masked"', frame(0, 5, rect("narrow", 0, 40, 60, 10))),
      layer("", frame(0, 5, rect("maskLayer1", 60, 0, 10, 50, "#ff00ff"))),
      layer(
        'layerType="mask" visible="false"',
        frame(0, 5, rect("hiddenCut", 72, 0, 5, 10)),
      ),
      layer('parentLayerIndex="6"', frame(0, 5, rect("extra", 70, 0, 10, 10))),
      layer('layerType="masked" parentLayerIndex="99"', ""),
      layer('layerType="mask"', ""),
    ].join("");
    const xml =
      '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24" width="120" height="100"><timelines><DOMTimeline><layers>' +
      layers +
      "</layers></DOMTimeline></timelines></DOMDocument>";
    return nameImport(
      await readFolder(
        [
          Object.assign(new Blob([xml]), {
            webkitRelativePath: "Masks/DOMDocument.xml",
          }),
        ],
        "package {import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}}}",
      ),
    );
  });
  const symbols = project.scene.symbols;
  const find = (name) => symbols.scene.children.find((p) => p.name === name);
  const window = find("maskLayer1_");
  assert.equal(window.locked, true);
  assert.equal(symbols[window.symbol].children[0].locked, undefined);
  assert.equal(window.sync, "once");
  assert.deepEqual(
    symbols[window.symbol].children.map((p) => p.show),
    [
      [1, 2],
      [1, 2],
      [4, 5],
    ],
  );
  assert.equal(
    symbols[symbols[window.symbol].children[0].symbol].kind,
    "paint",
  );
  for (const name of ["redPanel", "bluePanel", "greenPanel", "narrow"])
    assert.equal(find(name).mask, window.name);
  assert.equal(find("maskLayer1").mask, undefined);
  assert.equal(find("maskLayer7").hidden, true);
  assert.equal(find("maskLayer10").hidden, true);
  assert.equal(find("maskLayer10").guide, true);
  assert.ok(
    project.legacy.warnings.includes("Masked layer without a mask parent"),
  );
  await upload(project);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const saved = await save();
  await upload(saved);
  const result = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("/player.js");
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const canvas = container.querySelector("canvas");
      const ctx = canvas.getContext("2d");
      return [1, 2, 3, 4, 5, 1].map((n) => {
        player.root.gotoAndStop(n);
        player.redraw();
        return [
          [6, 8],
          [30, 8],
          [55, 8],
          [6, 30],
          [30, 30],
          [65, 8],
        ].map(([x, y]) =>
          Array.from(
            ctx.getImageData(
              (x * canvas.width) / 120,
              (y * canvas.height) / 100,
              1,
              1,
            ).data,
          )
            .slice(0, 3)
            .join(),
        );
      });
    } finally {
      player.destroy();
    }
  }, saved.scene);
  const R = "255,0,0",
    B = "0,0,255",
    W = "255,255,255",
    G = "0,255,0",
    M = "255,0,255";
  assert.deepEqual(result, [
    [R, W, R, G, W, M],
    [B, W, B, G, W, M],
    [W, W, W, W, W, M],
    [W, B, W, W, G, M],
    [W, B, W, W, G, M],
    [R, W, R, G, W, M],
  ]);
  await page.getByTitle("redPanel · 1", { exact: true }).click();
  const field = await reveal(
    page,
    page.locator("#properties").getByLabel("Mask layer", { exact: true }),
  );
  assert.equal(await field.inputValue(), window.name);
  await field.selectOption("");
  const edited = (await save()).scene.symbols.scene.children;
  assert.equal(edited.find((p) => p.name === "redPanel").mask, "");
  assert.equal(edited.find((p) => p.name === "bluePanel").mask, window.name);
  await click("projects");
}
