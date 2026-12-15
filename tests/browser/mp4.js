import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export async function checkMP4(page, download) {
  const movie = await download("exportMp4");
  assert.match(movie.suggestedFilename(), /\.mp4$/);
  const raw = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    await movie.path(),
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.equal(raw.length, 80 * 40 * 3 * 12);
  for (const [n, x, y] of [
    [0, 10, 50],
    [11, 50, 10],
  ]) {
    const start = (n * 40 + 10) * 80;
    assert(raw[3 * (start + x)] > 180);
    assert(raw[3 * (start + y)] < 30);
  }
  await page.route(
    "**/export-mp4",
    (r) => r.fulfill({ status: 400, body: "Encoder unavailable" }),
    { times: 1 },
  );
  await page.evaluate(() => document.getElementById("mp4Export").click());
  await page.getByText(/MP4 export failed. Encoder unavailable/).waitFor();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done) {
      HTMLCanvasElement.prototype.toBlob = original;
      done(null);
    };
  });
  await page.click("#exportMp4");
  await page.getByText(/Reduce the MP4 render size/).waitFor();
}
