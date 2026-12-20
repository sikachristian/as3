// Real file import, editing, encoding and recovery. Run with npm run test:cutroom.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";
import { validateScene } from "../../packages/scene/validate.js";

const project = JSON.parse(readFileSync("examples/Cutroom.as3studio"));
validateScene(project.scene);
assert.equal(
  project.actions[1],
  readFileSync("examples/cutroom/Cutroom.as", "utf8"),
);
assert.equal(
  project.sources.Sequence,
  readFileSync("examples/cutroom/Sequence.as", "utf8"),
);
const folder = mkdtempSync(join(tmpdir(), "cutroom-"));
const server = studio().listen(0, "127.0.0.1");
await once(server, "listening");
const browser = process.env.WEBKIT_BIN
  ? await webkit.launch({ executablePath: process.env.WEBKIT_BIN })
  : await chromium.launch(
      process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: "chrome" },
    );
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
// Install file chooser interception before moving between the sandboxed
// player and the offline file. Each import should trigger exactly one picker.
let pickers = 0;
page.on("filechooser", () => pickers++);
page.on("pageerror", (err) => errors.push(err.message.slice(0, 160)));
page.setDefaultTimeout(10000);
let host = page,
  stage;
const coords = (x, y) => [
  stage.x + (x * stage.width) / 1440,
  stage.y + (y * stage.height) / 900,
];
const click = (x, y) => page.mouse.click(...coords(x, y));
const drag = async (x, y, a, b) => {
  await page.mouse.move(...coords(x, y));
  await page.mouse.down();
  await page.mouse.move(...coords(a, b), { steps: 8 });
  await page.mouse.up();
};
const label = (id) => host.getByLabel(id, { exact: true });
const read = (id) => label(id).textContent();
const press = (key) => page.keyboard.press(key);
async function ready() {
  const c = host.locator("canvas");
  await c.waitFor({ timeout: 50000 });
  // Wait until the AS3 listeners have actually been installed.
  await label("programHint")
    .filter({ hasText: /0 clips/ })
    .waitFor({ state: "attached" });
  await c.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  stage = await c.boundingBox();
}
async function open(files, status) {
  const chooser = page.waitForEvent("filechooser");
  await host.locator("canvas").click({
    position: { x: 226 * stage.width / 1440, y: 86 * stage.height / 900 },
  });
  await (await chooser).setFiles(files);
  await label("statusLine")
    .filter({ hasText: status })
    .waitFor({ state: "attached" });
}
async function save(x, ext) {
  const transfer = page.waitForEvent("download", { timeout: 35000 });
  await click(x, 27);
  if (host !== page) await page.click("#saveResult");
  const result = await transfer;
  assert.equal(result.suggestedFilename(), "Sequence." + ext);
  const path = join(folder, "Sequence." + ext);
  await result.saveAs(path);
  return path;
}
function manifest(file) {
  const data = readFileSync(file);
  const off = data.readUInt32BE(0) + 4;
  return [JSON.parse(data.subarray(4, off)), data.subarray(off)];
}
// A timecode can advance with a blank bitmap. Compare both posters and
// both monitors with independently decoded frames of the sample media.
async function checkPictures() {
  function frame(name, seconds) {
    return Array.from(execFileSync("ffmpeg", [
      "-loglevel", "error", "-ss", String(seconds), "-i", "demos/cutroom/" + name,
      "-frames:v", "1", "-vf", "scale=64:36", "-pix_fmt", "rgba", "-f", "rawvideo", "-",
    ]));
  }
  await page.waitForFunction(({ garden, orbit, seek }) => {
    const stage = document.querySelector("canvas");
    const sample = document.createElement("canvas");
    sample.width = 64;
    sample.height = 36;
    const ctx = sample.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    function difference(expected, x, y, w, h) {
      ctx.drawImage(stage, x, y, w, h, 0, 0, 64, 36);
      const { data } = ctx.getImageData(0, 0, 64, 36);
      return data.reduce((sum, value, i) => sum + Math.abs(value - expected[i]), 0) / data.length;
    }
    // Allow decoder and downsampling differences. At 6s + 6 frames Program
    // must be closer to Orbit at 2.2s than to its temporary loading poster.
    const program = difference(seek, 769, 117, 416, 234);
    return program < 14 && program < difference(orbit, 769, 117, 416, 234) &&
      difference(garden, 25, 156, 80, 45) < 14 &&
      difference(orbit, 25, 215, 80, 45) < 14 &&
      difference(garden, 315, 117, 416, 234) < 14;
  }, {
    garden: frame("Clockbloom.mp4", 0),
    orbit: frame("Orbit.mp4", 0),
    seek: frame("Orbit.mp4", 2.2),
  });
}
function verify(path, video, audio) {
  const streams = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      path,
    ]),
  ).streams;
  assert.ok(
    streams.some(
      (s) => s.codec_name === video && s.width === 1280 && s.height === 720,
    ),
  );
  assert.ok(streams.some((s) => s.codec_name === audio));
  // Audio can run to eight seconds even if a saturated video encoder stalls.
  const pictureTimes = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "packet=pts_time",
      "-of",
      "csv=p=0",
      path,
    ],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .map(parseFloat)
    .filter(Number.isFinite);
  assert(
    Math.max(...pictureTimes) > 7.6,
    "Picture must reach the end of the edit",
  );
  const pcm = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    path,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "8000",
    "-f",
    "s16le",
    "-",
  ]);
  assert(Math.abs(pcm.length / 16000 - 8) < 0.6);
  assert(pcm.some((_, i) => i % 2 === 0 && Math.abs(pcm.readInt16LE(i)) > 300));
  // The garden and ribbon have visibly different color distributions.
  const pixels = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    path,
    "-an",
    "-vf",
    "fps=1,scale=32:18",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  const frame = 32 * 18 * 3;
  assert(pixels.length >= 7 * frame);
  const diff = pixels
    .subarray(frame, 2 * frame)
    .reduce((n, x, i) => n + Math.abs(x - pixels[6 * frame + i]), 0);
  assert(diff > frame * 12);
}
try {
  const origin = "http://127.0.0.1:" + server.address().port;
  await page.goto(origin + "/#" + server.capability);
  await page.waitForFunction(() => !document.body.inert);
  await page.selectOption("#collection", "motion");
  await page.click("#cutroom");
  await page.waitForSelector("#art canvas");
  await page.click("#test");
  host = page.frameLocator("#movie iframe");
  await ready();
  await drag(934, 28, 725, 210);
  assert.equal(pickers, 0);
  const cancel = page.waitForEvent("filechooser");
  await click(934, 28);
  const first = await cancel;
  assert.ok(await first.element().evaluate(input => input.isConnected));
  await first.setFiles([]);
  assert.equal(await read("assetCount"), "00");
  await open("demos/cutroom/Studio.cutroom", "Project opened");
  await page.waitForSelector("#openSample", { state: "hidden" });
  // Change the previous success message so the test must observe a fresh
  // import when the same file is selected again.
  await press("v");
  await label("statusLine").filter({ hasText: "Move clips" }).waitFor({ state: "attached" });
  await open("demos/cutroom/Studio.cutroom", "Project opened");
  assert.equal(await read("pgmLength"), "00:00:08:00");
  assert.equal(await read("volume2"), "70%");
  const portable = await save(1071, "cutroom");
  assert.deepEqual(
    manifest(portable)[0],
    manifest("demos/cutroom/Studio.cutroom")[0],
  );
  await page.click("#movie [data-close]");
  host = page;
  await page.context().setOffline(true);
  const url = pathToFileURL(resolve("demos/Cutroom.html")).href;
  await page.goto(url);
  await ready();
  await open(
    ["Clockbloom.mp4", "Orbit.mp4", "Springs.wav"].map(
      (name) => "demos/cutroom/" + name,
    ),
    "Media imported",
  );
  assert.equal(await read("assetCount"), "03");
  await drag(80, 174, 153, 684);
  await drag(80, 236, 632, 684);
  await drag(80, 292, 153, 742);
  await click(380, 685);
  await click(103, 688);
  await press("d");
  assert.match(await read("statusLine"), /unlocked track/);
  assert.match(await read("programHint"), /^3 clips/);
  await click(103, 688);
  assert.equal(await read("statusLine"), "V1 unlocked");
  await click(632, 574);
  await press("m");
  await drag(1108, 685, 988, 685);
  await press("z");
  await click(269, 524);
  await click(392, 687);
  assert.match(await read("programHint"), /^4 clips/);
  await click(485, 524);
  await press("z");
  await press("z");
  await press("v");
  await click(77, 235);
  await click(419, 396);
  await press("o");
  await drag(75, 236, 275, 626);
  assert.match(await read("programHint"), /^4 clips/);
  await press("z");
  await click(555, 435);
  await click(840, 686);
  await click(160, 863);
  assert.equal(await read("transition"), "Dissolve");
  await click(810, 742);
  await click(410, 866);
  await drag(1338, 190, 1338, 226);
  await press("Home");
  await press("Space");
  await label("pgmClock")
    .filter({ hasText: /00:00:0[1-7]/ })
    .waitFor({ state: "attached" });
  await press("Space");
  const sequence = await save(1071, "cutroom");
  const [header, files] = manifest(sequence);
  assert.deepEqual(header, manifest(portable)[0]);
  header.state.regions[0][0] = 99;
  const corrupt = join(folder, "corrupt.cutroom");
  const body = Buffer.from(JSON.stringify(header));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  writeFileSync(corrupt, Buffer.concat([size, body, files]));
  await open(corrupt, "Invalid sequence data");
  assert.equal(await read("pgmLength"), "00:00:08:00");
  await page.reload();
  await ready();
  await open(sequence, "Project opened");
  await click(797, 688);
  await click(897, 575);
  assert.equal(await read("transition"), "Dissolve");
  assert.equal(await read("volume2"), "70%");
  await checkPictures();
  if (process.env.CUTROOM_SCREENSHOT) {
    await page.screenshot({ path: process.env.CUTROOM_SCREENSHOT });
  }
  await click(1265, 28);
  await press("Escape");
  await label("statusLine")
    .filter({ hasText: "Export canceled" })
    .waitFor({ state: "attached" });
  verify(await save(1265, "mp4"), "h264", "aac");
  verify(await save(1375, "webm"), "vp8", "opus");
  assert.equal(pickers, 6);
  assert.deepEqual(errors, []);
  console.log(
    "Cutroom passed Test Movie, offline edits, project recovery, cancel and both audio/video exports",
  );
} finally {
  await browser.close();
  server.close();
  rmSync(folder, { recursive: true, force: true });
}
