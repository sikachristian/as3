import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
import { wave } from "../audio.js";

export async function checkVideoTrim(page, upload, click, download) {
  const video = await page.evaluate(() =>
    Array.from({ length: 6 }, (_, i) => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d");
      g.fillStyle = "rgb(" + 32 * (i + 1) + ",0,0)";
      g.fillRect(0, 0, 32, 32);
      return c.toDataURL().split(",")[1];
    }),
  );
  const points = [1, 3, 6].map((frame) => ({
    frame,
    name: "cue" + frame,
    parameters: { original: frame },
  }));
  const audio = {
    1: { id: "sound", mode: "stream", plays: 1, volume: 1, start: 0, end: 1 },
  };
  const doc = {
    name: "Trimmed film",
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    scene: {
      version: 1,
      width: 64,
      height: 32,
      fps: 8,
      root: "app",
      sounds: {
        sound: {
          name: "music.wav",
          duration: 1,
          bytes: wave().toString("base64"),
          peaks: Array(128).fill(0.25),
        },
      },
      symbols: {
        app: {
          frames: 8,
          cues: audio,
          children: [
            {
              name: "leftFilm",
              symbol: "film",
              sync: "loop",
              videoCues: points,
            },
            { name: "rightFilm", symbol: "film", sync: "once", x: 32 },
          ],
        },
        film: { kind: "video", title: "Film", frames: 6, w: 32, h: 32, video },
        shape: { frames: 1, art: [["rect", 0, 0, 12, 12, "#0000ff"]] },
      },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const choose = async (name) =>
    page.locator(".layerHead").getByText(name, { exact: true }).click();
  const field = async (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const set = async (label, n) => {
    const input = await field(label);
    await input.fill(String(n));
    await input.press("Tab");
  };
  const action = async (title) =>
    (await reveal(page, page.getByText(title, { exact: true }))).click();
  const seek = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  const colors = async (target) =>
    target.evaluate((c) =>
      [16, 48].map((x) =>
        Math.round(c.getContext("2d").getImageData(x, 16, 1, 1).data[0] / 32),
      ),
    );
  await upload(doc);
  await choose("rightFilm");
  await action("Video cue points…");
  assert.equal(await page.locator("#markerRows > div").count(), 0);
  await page.keyboard.press("Escape");
  await (await field("Playback")).selectOption("loop");
  await (await field("Playback")).selectOption("once");
  await action("Pick frame");
  assert(await page.getByTitle("Choose frame 1", { exact: true }).isEnabled());
  await set("Video in", 3);
  await set("Video out", 5);
  await choose("leftFilm");
  await set("Video in", 3);
  await set("Video in", 2);
  await set("Video out", 4);
  await set("First frame", 6);
  assert.equal(await (await field("First frame")).inputValue(), "4");
  await action("Pick frame");
  assert(await page.getByTitle("Choose frame 1", { exact: true }).isDisabled());
  assert(await page.getByTitle("Choose frame 5", { exact: true }).isDisabled());
  await page.getByTitle("Choose frame 2", { exact: true }).click();
  await action("Reset video trim");
  assert.equal(await (await field("First frame")).inputValue(), "1");
  await click("undo");
  await choose("leftFilm");
  await (await field("Playback")).selectOption("single");
  await seek(4);
  assert.deepEqual(await colors(page.locator("#art canvas")), [2, 5]);
  await (await field("Playback")).selectOption("");
  await set("First frame", 6);
  await (await field("Playback")).selectOption("loop");
  await set("First frame", 2);
  const expected = [
    [2, 3],
    [3, 4],
    [4, 5],
    [2, 5],
    [3, 5],
    [4, 5],
    [2, 5],
    [3, 5],
  ];
  for (let i = 1; i <= 8; i++) {
    await seek(i);
    assert.deepEqual(
      await colors(page.locator("#art canvas")),
      expected[i - 1],
    );
  }
  await page.selectOption("#framePreview", "fit");
  await page.waitForFunction(
    () =>
      document
        .querySelector('[title="leftFilm · 4"] canvas')
        ?.getContext("2d")
        .getImageData(32, 20, 1, 1).data[0] === 64,
  );
  await page.selectOption("#framePreview", "");
  await action("Video cue points…");
  assert.match(await page.textContent("#markerStatus"), /2–4/);
  await click("addMarker");
  assert.equal(
    await page
      .locator("#markerRows")
      .getByLabel("Source frame")
      .last()
      .inputValue(),
    "3",
  );
  await page.keyboard.press("Escape");
  const saved = await save();
  const [left, right] = saved.scene.symbols.app.children;
  assert.deepEqual(left.videoTrim, [2, 4]);
  assert.deepEqual(right.videoTrim, [3, 5]);
  assert.deepEqual(left.videoCues, points);
  assert.deepEqual(saved.scene.symbols.app.cues, audio);
  assert.deepEqual(saved.scene.symbols.film.video, video);
  await (await field("Swap symbol")).selectOption("shape");
  assert.equal(
    (await save()).scene.symbols.app.children[0].videoTrim,
    undefined,
  );
  await click("undo");
  await choose("leftFilm");
  if (await page.isHidden("#assets")) await click("libraryTab");
  await click("convert");
  await click("makeClip");
  const wrapped = (await save()).scene.symbols;
  const content = wrapped[wrapped.app.children[0].symbol].children[0];
  assert.deepEqual(content.videoTrim, [2, 4]);
  assert.deepEqual(content.videoCues, points);
  await click("projects");
  await upload(saved);
  const runtime = await page.evaluate(async (scene) => {
    const { createPlayer, graphicFrame } = await import("/player.js");
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const { leftFilm, rightFilm } = player.root;
      const cues = [];
      player.root.addEventListener("cuePoint", (e) =>
        cues.push([e.info.frame, e.info.parameters.original]),
      );
      const frames = [];
      for (let n = 1; n <= 8; n++) {
        player.root.gotoAndStop(n);
        player.redraw();
        frames.push([leftFilm.currentFrame, rightFilm.currentFrame]);
      }
      const delayed = {
        ...scene.symbols.app.children[0],
        show: [4, 8],
        start: 3,
      };
      return {
        frames,
        cues,
        offset: [1, 4, 5, 6, 7].map((n) => graphicFrame(delayed, n, 6)),
      };
    } finally {
      player.destroy();
    }
  }, saved.scene);
  assert.deepEqual(runtime, {
    frames: expected,
    cues: [
      [3, 3],
      [3, 3],
      [3, 3],
    ],
    offset: [3, 3, 4, 2, 3],
  });
  const movie = await (await download("exportMp4")).path();
  const rgb = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    movie,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-",
  ]);
  assert.equal(rgb.length, 64 * 32 * 3 * 8);
  assert.deepEqual(
    expected.map((_, n) =>
      [16, 48].map((x) => Math.round(rgb[((n * 32 + 16) * 64 + x) * 3] / 32)),
    ),
    expected,
  );
  await click("projects");
  saved.actions = { 1: "gotoAndStop(4);" };
  await upload(saved);
  const html = await readFile(await (await download("publish")).path(), "utf8");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.setContent(html);
    assert.deepEqual(await colors(offline.locator("canvas")), [2, 5]);
  } finally {
    await offline.close();
  }
  await click("projects");
  saved.scene.symbols.app.children.push({
    name: "spare",
    symbol: "shape",
    x: 100,
  });
  saved.scene.symbols.film.videoSource = "source.flv";
  delete saved.scene.symbols.film.video;
  await upload(saved);
  await choose("leftFilm");
  await action("Relink video…");
  const flv = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=blue:s=32x32:r=8:d=0.25",
    "-c:v",
    "flv",
    "-f",
    "flv",
    "pipe:1",
  ]);
  await page.setInputFiles("#videoFile", {
    name: "short.flv",
    mimeType: "video/x-flv",
    buffer: flv,
  });
  await page
    .locator("#note")
    .filter({ hasText: "Linked short.flv" })
    .waitFor({ timeout: 15000 });
  await action("Video cue points…");
  assert.match(await page.textContent("#markerStatus"), /inactive/);
  const dormant = page.locator("#markerRows").getByLabel("Source frame").last();
  await dormant.fill("5");
  await click("saveMarkers");
  assert.match(await page.textContent("#markerStatus"), /Check/);
  await dormant.fill("6");
  await click("saveMarkers");
  const short = (await save()).scene.symbols;
  assert.equal(short.film.frames, 2);
  for (const p of short.app.children.slice(0, 2)) {
    assert.deepEqual(p.videoTrim, [2, 2]);
    assert.equal(p.start, 2);
  }
  assert.deepEqual(short.app.children[0].videoCues, points);
  assert.deepEqual(short.app.cues, audio);
  await click("undo");
  await click("undo");
  assert.deepEqual(
    (await save()).scene.symbols.app.children,
    saved.scene.symbols.app.children,
  );
  await click("projects");
}
