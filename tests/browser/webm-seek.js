import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

export async function checkWebMSeek(page, movie) {
  const file = await movie.path();
  // The tile moves on frame 2. Check the actual packets independently of
  // Chromium's media element and preserve all frames, including duplicates.
  const pixels = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    file,
    "-fps_mode",
    "passthrough",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.equal(pixels.length, 12 * 80 * 40 * 3);
  function check(red, blue, where) {
    assert(red > 200 && blue < 30, where + " red channels " + [red, blue]);
  }
  for (let i = 0; i < 12; i++) {
    const start = (i * 40 + 10) * 80;
    const red = (x) => pixels[(start + x) * 3];
    check(red(i ? 50 : 10), red(i ? 10 : 50), "Decoded WebM frame " + (i + 1));
  }

  const result = await sampleWebM(page, file, 0.65, 0.01);
  assert.deepEqual(result.info, [80, 40, 1]);
  for (const name of ["initial", "rewind"]) {
    const [time, left, right] = result[name];
    assert.equal(time, 0, name + " WebM frame timestamp in µs");
    check(left, right, name + " WebM frame at " + time);
  }
  const [time, left, right] = result.later;
  assert.equal(time, 583000, "WebM frame timestamp at 0.65 s in µs");
  check(right, left, "WebM frame at " + time);
}

export async function sampleWebM(page, file, later, rewind) {
  return page.evaluate(
    async ({ url, later, rewind }) => {
      const el = document.createElement("video");
      // loadeddata and seeked can fire before a drawable frame exists.
      // Require both the media event and a newly presented frame.
      const wait = async (event) => {
        let timer;
        try {
          await Promise.race([
            Promise.all([
              new Promise((resolve) => (el[event] = resolve)),
              new Promise((resolve) => el.requestVideoFrameCallback(resolve)),
            ]),
            new Promise((_, reject) => {
              el.onerror = () => reject(Error(el.error.message));
              timer = setTimeout(
                () =>
                  reject(
                    Error("WebM frame not presented at " + el.currentTime),
                  ),
                5000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      };
      const c = new OffscreenCanvas(80, 40).getContext("2d");
      const sample = () => {
        const frame = new VideoFrame(el);
        try {
          c.drawImage(frame, 0, 0);
          const red = (x) => c.getImageData(x, 10, 1, 1).data[0];
          return [frame.timestamp, red(10), red(50)];
        } finally {
          frame.close();
        }
      };
      const seek = async (time) => {
        const ready = wait("onseeked");
        el.currentTime = time;
        await ready;
        return sample();
      };
      try {
        const ready = wait("onloadeddata");
        el.src = url;
        await ready;
        return {
          info: [el.videoWidth, el.videoHeight, el.duration],
          initial: sample(),
          later: await seek(later),
          rewind: await seek(rewind),
        };
      } finally {
        el.removeAttribute("src");
        el.load();
      }
    },
    {
      url: "data:video/webm;base64," + (await readFile(file)).toString("base64"),
      later,
      rewind,
    },
  );
}
