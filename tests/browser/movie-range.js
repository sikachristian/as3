import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { reveal } from "./inspector.js";
export async function checkMovieRange(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 81,
    height: 41,
    fps: 12,
    root: "app",
    symbols: {
      app: {
        frames: 4,
        art: [["rect", 0, 0, 81, 41, "#113355"]],
        cues: { 1: 660 },
        children: [
          {
            name: "red",
            symbol: "nested",
            sync: "loop",
            keys: { 1: { visible: true, x: 0 }, 3: { visible: true, x: 40 } },
          },
        ],
      },
      nested: { frames: 1, children: [{ name: "child", symbol: "tile" }] },
      tile: {
        frames: 1,
        w: 20,
        h: 20,
        art: [["rect", 0, 0, 20, 20, "#ff0000"]],
      },
    },
  };
  await upload({
    name: "Transparency",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip { public function Main(){} } }",
    actions: {},
  });
  await click("loopFrames");
  await page.click("#exportMp4", { button: "right" });
  await page.selectOption("#movieFormat", "mov");
  await page.fill("#movieFirst", "3");
  await page.fill("#movieCount", "6");
  assert.match(await page.textContent("#movieSummary"), /0.50 s/);
  const movie = await download("movieRender");
  assert.match(movie.suggestedFilename(), /\.mov$/);
  const probe = async (file) =>
    JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        await file.path(),
      ]),
    ).streams;
  const [video, sound] = await probe(movie);
  assert.deepEqual(
    [
      video.codec_name,
      video.width,
      video.height,
      video.nb_frames,
      sound.codec_name,
      sound.channels,
    ],
    ["png", 81, 41, "6", "pcm_s16le", 2],
  );
  assert(Math.abs(+sound.duration - 0.5) < 1 / 44100);
  const raw = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    await movie.path(),
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-",
  ]);
  assert.equal(raw.length, 6 * 81 * 41 * 4);
  const alpha = (n, x) => raw[4 * (n * 81 * 41 + 10 * 81 + x) + 3];
  assert.deepEqual(
    Array.from({ length: 6 }, (_, n) => [alpha(n, 10), alpha(n, 50)]),
    [
      [0, 255],
      [0, 255],
      [255, 0],
      [255, 0],
      [0, 255],
      [0, 255],
    ],
  );
  await click("loopFrames");
  await (await reveal(page, page.locator("#movieSettings"))).click();
  assert.equal(await page.inputValue("#movieCount"), "4");
  await page.uncheck("#movieSound");
  const silent = await download("movieRender");
  assert.deepEqual(
    (await probe(silent)).map((s) => s.codec_name),
    ["h264"],
  );
  await click("projects");
}
