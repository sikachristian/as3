import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";
// Generate a four-color GIF without an encoder dependency. A clear code
// between palette indices keeps every LZW code three bits wide.
function gif(frames, repeats, width = 8, height = 4) {
  const bytes = [...Buffer.from("GIF89a")];
  const word = (v) => bytes.push(v & 255, v >> 8);
  word(width);
  word(height);
  bytes.push(0x81, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 255, 0, 255, 0);
  if (repeats !== undefined) {
    bytes.push(0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1);
    word(repeats);
    bytes.push(0);
  }
  for (const [left, w, color, delay, disposal] of frames) {
    bytes.push(0x21, 0xf9, 4, disposal * 4 + 1);
    word(delay);
    bytes.push(0, 0, 0x2c);
    word(left);
    word(0);
    word(w);
    word(4);
    bytes.push(0, 2);
    let bits = 0,
      size = 0;
    const block = [];
    function put(code) {
      bits |= code << size;
      size += 3;
      if (size >= 8) {
        block.push(bits & 255);
        bits >>= 8;
        size -= 8;
      }
    }
    for (let n = 0; n < w * 4; n++) {
      put(4);
      put(color);
    }
    put(5);
    if (size) block.push(bits);
    bytes.push(block.length, ...block, 0);
  }
  return Buffer.from([...bytes, 0x3b]);
}
const frames = [
  [0, 2, 1, 5, 1],
  [2, 2, 2, 1, 3],
  [4, 2, 3, 6, 2],
  [6, 2, 2, 15, 1],
];
export async function checkGifImport(page, upload, click, download) {
  const doc = {
    name: "Frames",
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    scene: {
      version: 1,
      width: 120,
      height: 80,
      fps: 20,
      root: "app",
      symbols: {
        app: {
          frames: 2,
          children: [],
          art: [["rect", 0, 0, 120, 80, "#ffffff"]],
        },
      },
    },
  };
  await upload(doc);
  const send = (buffer, mimeType = "image/gif") =>
    page.setInputFiles("#imageFile", { name: "Dance.GIF", mimeType, buffer });
  const note = (message) =>
    page
      .locator("#note")
      .filter({ hasText: message })
      .waitFor({ state: "attached" });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const at = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
  };
  const pixel = async (n) => {
    await at(n);
    return page
      .locator("#art canvas")
      .last()
      .evaluate((el) => {
        const g = el.getContext("2d");
        return [1, 3, 5, 7].map((x) =>
          Array.from(g.getImageData(x, 1, 1, 1).data).slice(0, 3),
        );
      });
  };
  const clip = ({ scene }) =>
    scene.symbols[scene.symbols.app.children[0].symbol];
  await at(2);
  await send(gif(frames, 1));
  await note("Imported GIF · 4 drawings · 11 frames.");
  const saved = await save(),
    { symbols } = saved.scene;
  const graphic = clip(saved);
  assert.deepEqual([graphic.w, graphic.h, graphic.frames], [8, 4, 11]);
  assert.equal(symbols.app.frames, 12);
  assert.equal(symbols.app.children[0].sync, "once");
  assert.deepEqual(symbols.app.children[0].show, [2, 12]);
  assert.deepEqual(
    graphic.children.map((p) => p.show),
    [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 6],
      [7, 7],
      [8, 8],
      [9, 11],
    ],
  );
  assert.equal(symbols[graphic.children[4].symbol].title, "Dance.GIF · 1");
  assert.equal(symbols[graphic.children[5].symbol].title, "Dance.GIF · 3");
  const red = [255, 0, 0],
    green = [0, 255, 0],
    blue = [0, 0, 255],
    white = [255, 255, 255];
  await click("undo");
  assert.equal((await save()).scene.symbols.app.children.length, 0);
  await click("redo");
  assert.deepEqual(await pixel(1), [white, white, white, white]);
  assert.deepEqual(await pixel(2), [red, white, white, white]);
  assert.deepEqual(await pixel(3), [red, blue, white, white]);
  assert.deepEqual(await pixel(4), [red, white, green, white]);
  assert.deepEqual(await pixel(5), [red, white, white, blue]);
  await upload(saved);
  assert.deepEqual(await pixel(9), [red, white, green, white]);
  await page
    .getByTitle(symbols.app.children[0].name + " · 9", { exact: true })
    .click();
  await (
    await reveal(
      page,
      page.locator("#properties").getByText("Edit symbol", { exact: true }),
    )
  ).click();
  assert.equal(await page.inputValue("#frame"), "1");
  await page.getByTitle("drawing2 · 2", { exact: true }).click();
  await (
    await reveal(
      page,
      page.locator("#properties").getByText("Break apart", { exact: true }),
    )
  ).click();
  const edited = await save();
  assert.equal(
    edited.scene.symbols[clip(edited).children[1].symbol].kind,
    "rect",
  );
  doc.scene.symbols.app.frames = 40;
  await upload(doc);
  await send(gif(frames, 0), "application/octet-stream");
  await note("Imported GIF · 4 drawings · 27 frames.");
  const loop = await save();
  assert.equal(loop.scene.symbols.app.children[0].sync, "loop");
  assert.deepEqual(await pixel(29), [red, blue, white, white]);
  doc.scene.symbols.app.frames = 2;
  await upload(doc);
  await send(
    gif([
      [0, 2, 1, 0, 1],
      [0, 2, 1, 10, 1],
    ]),
  );
  await note("Imported GIF · 2 drawings · 4 frames.");
  assert.equal(clip(await save()).frames, 4);
  await upload(doc);
  const oversize = async (name) => {
    await page.evaluate((name) => {
      const input = document.getElementById("imageFile");
      const transfer = new DataTransfer();
      transfer.items.add(new File(["short"], name));
      input.files = transfer.files;
      Object.defineProperty(input.files[0], "size", { value: 500000000 });
      input.dispatchEvent(new Event("change"));
    }, name);
  };
  await oversize("oversize.png");
  await note("Image exceeds local project size limit");
  await oversize("oversize.GIF");
  await note("under 48 MiB");
  await send(gif(frames, 0, 9000));
  await note("under 8,192 px");
  await send(gif(frames, 0, 8000, 4001));
  await note("under 8,192 px");
  await send(gif(frames, 0, 0));
  await note("under 8,192 px");
  await send(gif(frames, 0, 8, 0));
  await note("under 8,192 px");
  // Recheck the native track metadata even when the container passed preflight.
  await page.evaluate(() => {
    const native = window.ImageDecoder;
    window.ImageDecoder = class {
      tracks = { selectedTrack: { frameCount: 1201 } };
      close() { window.ImageDecoder = native; }
    };
  });
  await send(gif(frames));
  await note("1,200 GIF drawings");
  await send(gif(Array(1201).fill(frames[0])));
  await note("1,200 GIF drawings");
  await send(gif(frames, 5000));
  await note("2,000 timeline frames");
  await at(2);
  await send(
    gif([
      [0, 2, 1, 5000, 1],
      [2, 2, 2, 5000, 1],
    ]),
  );
  await note("does not fit");
  await page.evaluate(() => {
    window.savedImageDecoder = window.ImageDecoder;
    window.ImageDecoder = undefined;
  });
  try {
    await send(gif(frames));
    await note("requires WebCodecs");
  } finally {
    await page.evaluate(() => {
      window.ImageDecoder = window.savedImageDecoder;
      delete window.savedImageDecoder;
    });
  }
  await page.evaluate(() => {
    const prototype = HTMLCanvasElement.prototype;
    const original = prototype.toDataURL;
    prototype.toDataURL = function (...args) {
      if (this.width === 8) {
        prototype.toDataURL = original;
        return { split: () => ["", { length: 64 * 1024 * 1024 }] };
      }
      return original.apply(this, args);
    };
  });
  await send(gif(frames));
  await note("64 MiB project limit");
  await page.evaluate(() => {
    const original = ImageDecoder.prototype.decode;
    ImageDecoder.prototype.decode = async function (options) {
      const out = await original.call(this, options);
      if (options.frameIndex === 1) {
        ImageDecoder.prototype.decode = original;
        const f = document.getElementById("frame");
        f.value = 1;
        f.dispatchEvent(new Event("change"));
      }
      return out;
    };
  });
  await send(gif(frames));
  await note("Timeline changed during import");
  assert.equal((await save()).scene.symbols.app.children.length, 0);
  doc.scene.fps = 24;
  await upload(doc);
  const timed = Array.from({length:96}, (_,i) => [
    0, 2, 1+i%3, Math.round((i+1)*100/24)-Math.round(i*100/24), 2,
  ]);
  await send(gif(timed,0));
  await note("96 drawings · 96 frames");
  const timeline=(await save()).scene.symbols;
  const poses=timeline[timeline.app.children[0].symbol].children;
  assert.equal(poses.length,96);
  for (const [i,p] of poses.entries()) {
    assert.deepEqual(p.show,[i+1,i+1]);
    assert.equal(timeline[p.symbol].title,"Dance.GIF · "+(i+1));
  }
  doc.scene.fps = 20;
  doc.scene.symbols.app.stateButton = true;
  doc.scene.symbols.app.frames = 4;
  await upload(doc);
  await send(gif(frames));
  await note("does not fit");
  await click("projects");
}
