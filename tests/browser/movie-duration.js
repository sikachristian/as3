import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkMovieDuration(page, upload, click, download) {
  const project = {
    name: "Seconds",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {} }",
    actions: { 2: "stop();" },
    scene: {
      version: 1,
      root: "app",
      fps: 24,
      width: 80,
      height: 40,
      symbols: {
        app: {
          frames: 4,
          art: [["rect", 0, 0, 80, 40, "#ffffff"]],
          cues: { 1: 440 },
          children: [{ name: "loop", symbol: "loop" }],
        },
        loop: {
          frames: 3,
          children: [
            {
              name: "square",
              symbol: "tile",
              keys: {
                1: { visible: true, x: 0, y: 0 },
                2: { visible: true, x: 20, y: 0 },
                3: { visible: true, x: 40, y: 0 },
              },
            },
          ],
        },
        tile: {
          frames: 1,
          w: 16,
          h: 16,
          art: [["rect", 0, 0, 16, 16, "#ff0000"]],
        },
      },
    },
  };
  await upload(project);
  const fps = await reveal(page, page.getByLabel("FPS", { exact: true }));
  await fps.fill("12.5");
  await fps.press("Tab");
  const open = async (format) => {
    await page.click("#exportMp4", { button: "right" });
    await page.selectOption("#movieFormat", format);
    assert.equal(await page.inputValue("#movieRange"), "frames");
    assert.equal(await page.inputValue("#movieCount"), "4");
    assert.ok(await page.isHidden("#movieSeconds"));
  };
  const seconds = async (v) => {
    await page.selectOption("#movieRange", "seconds");
    await page.fill("#movieSeconds", v);
    assert.ok(await page.isHidden("#movieCount"));
  };
  const render = async () => {
    const f = await download("movieRender");
    return await f.path();
  };
  const inspect = (path) =>
    JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-show_packets",
        "-of",
        "json",
        path,
      ]),
    );
  const duration = (actual, expected) =>
    assert(Math.abs(actual - expected) < 0.0001, actual + " vs " + expected);
  await open("mov");
  await page.fill("#movieFirst", "2");
  await page.selectOption("#movieRange", "end");
  assert.match(
    await page.textContent("#movieSummary"),
    /12.5 fps · 3 frames · 0.24 s/,
  );
  await page.fill("#movieFirst", "3");
  assert.match(await page.textContent("#movieSummary"), /2 frames · 0.16 s/);
  const end = inspect(await render());
  assert.equal(end.streams[0].nb_frames, "2");
  duration(end.format.duration, 0.16);
  for (const format of ["mov", "mp4", "webm", "wav"]) {
    await open(format);
    await seconds("");
    assert.match(await page.textContent("#movieSummary"), /valid export range/);
    await seconds("200");
    assert.match(
      await page.locator("#movieRange").evaluate((el) => el.validationMessage),
      /2,000 frames/,
    );
    await seconds("0.345");
    assert.match(
      await page.textContent("#movieSummary"),
      /12.5 fps · 5 frames · 0.345 s/,
    );
    const file = await render();
    const result = inspect(file);
    duration(result.format.duration, 0.345);
    if (format === "wav") {
      const bytes = await readFile(file);
      assert.equal(bytes.length, 44 + 15215 * 4);
      assert.ok(bytes.subarray(44).some((n) => n));
      continue;
    }
    const video = result.packets.filter((p) => p.codec_type === "video");
    assert.deepEqual(
      video.map((p) => +p.pts_time),
      [0, 0.08, 0.16, 0.24, 0.32],
    );
    duration(video.at(-1).duration_time, 0.025);
    assert.equal(result.streams[1].codec_type, "audio");
    if (format === "webm") {
      const audio = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        file,
        "-f",
        "s16le",
        "-",
      ]);
      assert.equal(audio.length, 48000 * 0.345 * 4);
    }
    if (format === "mov") {
      const pixels = execFileSync("ffmpeg", [
        "-v",
        "error",
        "-i",
        file,
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "-",
      ]);
      assert.equal(pixels.length, 80 * 40 * 4 * 5);
      // The linear exporter ignores the root stop script. The independent
      // three-frame clip keeps advancing across a four-frame root loop.
      for (let frame = 0; frame < 5; frame++)
        for (let x = 0; x < 3; x++) {
          const a = pixels[(frame * 80 * 40 + 80 * 5 + x * 20 + 5) * 4 + 3];
          assert.equal(a, frame % 3 === x ? 255 : 0);
        }
    }
  }
  await open("webm");
  const full = inspect(await render());
  duration(full.format.duration, 0.32);
  await open("gif");
  await seconds("0.33");
  assert.match(await page.textContent("#movieSummary"), /4 frames · 0.330 s/);
  const gif = inspect(await render());
  duration(gif.format.duration, 0.33);
  assert.equal(gif.packets.length, 4);
  duration(gif.packets.at(-1).duration_time, 0.09);
  await click("projects");
}
