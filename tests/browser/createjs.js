import { reveal } from "./inspector.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkCreateJS(page, upload, click) {
  const project = {
    name: "Canvas sample",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {
      1: "stop();",
      2: 'trace("private script");',
      3: "play();",
      4: "  ",
    },
    scene: {
      version: 1,
      width: 80,
      height: 40,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 4,
          labels: { start: 1, end: 4 },
          art: [["rect", 0, 0, 80, 40, "#223344"]],
          children: [{ name: "marker", symbol: "dot", x: 5, y: 10 }],
        },
        dot: {
          frames: 4,
          children: [
            {
              name: "face",
              symbol: "square",
              track: ["x", 1, 4, 0, 30, "linear"],
            },
          ],
        },
        square: {
          frames: 1,
          w: 6,
          h: 6,
          art: [["rect", 0, 0, 6, 6, "#ff0000"]],
        },
      },
    },
  };
  await upload(project);
  const exportButton = page.locator("#createjsExport");
  const save = async () => {
    const download = page.waitForEvent("download");
    await (await reveal(page, exportButton)).click();
    const archive = await download;
    assert.match(archive.suggestedFilename(), /-createjs.zip$/);
    const bytes = await readFile(await archive.path());
    const files = {};
    let pos = 0;
    while (bytes.readUInt32LE(pos) === 0x04034b50) {
      const size = bytes.readUInt32LE(pos + 18),
        start = pos + 30 + bytes.readUInt16LE(pos + 26);
      const name = bytes.toString("utf8", pos + 30, start);
      assert.match(name, /^[\w.-]+\.[a-z]+$/);
      files[name] = bytes.subarray(start, start + size);
      pos = start + size;
    }
    return files;
  };
  const files = await save();
  assert.deepEqual(
    files["easeljs.min.js"],
    await readFile("node_modules/easeljs/lib/easeljs.min.js"),
  );
  assert.deepEqual(
    files["EaselJS-LICENSE.txt"],
    await readFile("node_modules/easeljs/LICENSE.txt"),
  );
  const report = JSON.parse(files["translation.json"]);
  assert.deepEqual(report.translatedRootActions, { 1: "stop", 3: "play" });
  assert.deepEqual(report.translateRootFrames, [2]);
  await mkdir("coverage/createjs", { recursive: true });
  for (const [name, bytes] of Object.entries(files)) {
    assert.ok(!bytes.includes("private script"));
    await writeFile("coverage/createjs/" + name, bytes);
  }
  const preview = await page.context().browser().newPage();
  try {
    await preview.context().setOffline(true);
    await preview.goto(pathToFileURL("coverage/createjs/index.html").href);
    await preview.waitForFunction(() => window.preview);
    await preview.waitForTimeout(250);
    const check = await preview.evaluate(() => {
      const { sprite, stage, step, seek } = window.preview;
      const other = AS3Library.createSprite();
      const pixel = (x) =>
        Array.from(
          stage.canvas.getContext("2d").getImageData(x, 12, 1, 1).data,
        );
      const first = [sprite.currentFrame, pixel(7), pixel(17)];
      step();
      const next = [sprite.currentFrame, pixel(7), pixel(17)];
      other.gotoAndStop(3);
      const independent =
        other.currentFrame !== sprite.currentFrame &&
        other instanceof createjs.Sprite;
      seek(3);
      return { first, next, independent, labels: AS3Library.data.labels };
    });
    const red = [255, 0, 0, 255],
      clear = [0, 0, 0, 0];
    assert.deepEqual(check, {
      first: [0, red, clear],
      next: [1, clear, red],
      independent: true,
      labels: project.scene.symbols.app.labels,
    });
    await preview.waitForFunction(
      () => window.preview.sprite.currentFrame === 0,
    );
    await preview.evaluate(() => {
      window.preview.pause();
      window.preview.play();
      window.preview.dispose();
    });
  } finally {
    await preview.close();
  }
  await click("projects");
  delete project.scene.symbols.app.labels;
  await upload(project);
  await save();
  await page.route("**/easeljs.min.js", (r) =>
    r.fulfill({ status: 404, body: "" }),
  );
  await (await reveal(page, exportButton)).click();
  await page
    .getByText(/CreateJS export failed/)
    .first()
    .waitFor();
  await page.unroute("**/easeljs.min.js");
  await click("projects");
}
