import { createPlayer } from "./player.js";
import { bundle } from "./zip.js";

function spritePixels(ctx, w, h, trim) {
  let left = 0,
    top = 0,
    right = w,
    bottom = h;
  let pixels = ctx.getImageData(0, 0, w, h);
  if (trim) {
    left = w;
    top = h;
    right = bottom = 0;
    const { data } = pixels;
    // Only the first and last nontransparent pixels in each row affect the bounds.
    for (let y = 0; y < h; y++) {
      const alpha = y * w * 4 + 3;
      let x = 0;
      while (x < w && !data[alpha + x * 4]) x++;
      if (x === w) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      bottom = y + 1;
      x = w - 1;
      while (x >= right && !data[alpha + x * 4]) x--;
      right = Math.max(right, x + 1);
    }
    // Empty frames retain a transparent pixel and their timing.
    if (!right) {
      left = top = 0;
      right = bottom = 1;
    }
    // Copy only the retained rows from the first read. A subarray alone
    // would keep the entire frame alive until atlas packing finishes.
    if (right - left !== w || bottom - top !== h) {
      pixels = new ImageData(right - left, bottom - top);
      const stride = pixels.width * 4;
      for (let y = top; y < bottom; y++) {
        const start = (y * w + left) * 4;
        pixels.data.set(data.subarray(start, start + stride), (y - top) * stride);
      }
    }
  }
  return {
    offsetX: left,
    offsetY: top,
    w: pixels.width,
    h: pixels.height,
    pixels,
  };
}
// Split every intersecting free rectangle at the four edges of a placed
// sprite and remove contained regions. Rotation is deliberately disabled.
function maxRects(parts, width) {
  let free = [{ x: 0, y: 0, right: width, bottom: Infinity }];
  const contains = (a, b) =>
    a.x <= b.x && a.y <= b.y && a.right >= b.right && a.bottom >= b.bottom;
  for (const part of parts
    .slice()
    .sort((a, b) => b.height - a.height || b.width - a.width)) {
    const { width: w, height: h } = part;
    const available = free.filter(
      (r) => r.right - r.x >= w && r.bottom - r.y >= h,
    );
    const { x, y } = available.sort((a, b) => a.y - b.y || a.x - b.x)[0];
    part.x = x;
    part.y = y;
    const next = [];
    for (const r of free) {
      if (x >= r.right || x + w <= r.x || y >= r.bottom || y + h <= r.y)
        next.push(r);
      else {
        if (x > r.x) next.push({ ...r, right: x });
        if (y > r.y) next.push({ ...r, bottom: y });
        if (x + w < r.right) next.push({ ...r, x: x + w });
        if (y + h < r.bottom) next.push({ ...r, y: y + h });
      }
    }
    free = next.filter(
      (r, i) =>
        !next.some(
          (other, j) =>
            i !== j && contains(other, r) && (j < i || !contains(r, other)),
        ),
    );
  }
}
function packAtlas(sheet, frames, parts, indices, settings) {
  const { extrude, border, padding, packing } = settings;
  const gap = extrude * 2 + padding;
  for (const p of parts) {
    p.width = p.w + gap;
    p.height = p.h + gap;
  }
  const maxW = Math.max(...parts.map((p) => p.width)),
    maxH = Math.max(...parts.map((p) => p.height));
  if (packing === "maxrects") {
    const area = parts.reduce((n, p) => n + p.width * p.height, 0);
    maxRects(parts, Math.max(maxW, Math.ceil(Math.sqrt(area))));
  } else {
    const cols = Math.ceil(Math.sqrt((parts.length * maxH) / maxW));
    for (const [i, p] of parts.entries()) {
      p.x = (i % cols) * maxW;
      p.y = Math.floor(i / cols) * maxH;
    }
  }
  const width =
    2 * border - padding + Math.max(...parts.map((p) => p.x + p.width));
  const height =
    2 * border - padding + Math.max(...parts.map((p) => p.y + p.height));
  if (width * height > 32000000 || Math.max(width, height) > 16384)
    return false;
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext("2d");
  for (const p of parts) {
    p.x += border + extrude;
    p.y += border + extrude;
    const { w, h, x, y, pixels } = p;
    ctx.putImageData(pixels, x, y);
    // Extend edge pixels into the gutter without scaling the sprite.
    if (extrude) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, x, y, 1, h, x - extrude, y, extrude, h);
      ctx.drawImage(sheet, x + w - 1, y, 1, h, x + w, y, extrude, h);
      const left = x - extrude,
        span = w + 2 * extrude;
      ctx.drawImage(sheet, left, y, span, 1, left, y - extrude, span, extrude);
      ctx.drawImage(
        sheet,
        left,
        y + h - 1,
        span,
        1,
        left,
        y + h,
        span,
        extrude,
      );
    }
  }
  frames.forEach((frame, i) => {
    const { x, y, w, h, offsetX, offsetY } = parts[indices[i]];
    Object.assign(frame, {
      sourceW: frame.w,
      sourceH: frame.h,
      x,
      y,
      w,
      h,
      offsetX,
      offsetY,
    });
  });
  return true;
}
// Export an editable EaselJS player plus a reusable, transparent stage
// sprite. Never interpolate user-authored script text into JavaScript.
async function exportCreateJS(note, download, sheet, frames, main, fps, actions, background) {
  const binary = async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw Error("Missing EaselJS resources");
    return new Uint8Array(await response.arrayBuffer());
  };
  const runtime = await binary("/easeljs.min.js");
  const license = await binary("/easeljs-license.txt");
  const text = (value) => new TextEncoder().encode(value);
  const translated = {},
    manual = [];
  for (const [key, body] of Object.entries(actions)) {
    const command = /^\s*(stop|play)\s*\(\s*\)\s*;?\s*$/.exec(body);
    if (command) translated[key] = command[1];
    else if (body.trim()) manual.push(Number(key));
  }
  const { w, h } = frames[0];
  const metadata = {
    width: w,
    height: h,
    fps,
    background,
    labels: main.labels,
    frames: frames.map(({ x, y, w, h }) => [x, y, w, h]),
    actions: translated,
  };
  const imageURL = sheet.toDataURL();
  const report = {
    version: "EaselJS 1.0.2",
    translatedRootActions: translated,
    translateRootFrames: manual,
    notes: [
      "Only standalone root stop() and play() actions are translated for the preview. Frame numbers are one-based.",
      "Rewrite all other frame actions, document classes and symbol scripts in JavaScript. No AS3 source is included.",
      "The transparent PNG contains flattened stage poses. Symbol instances, vector editing, button interaction, sound and independent child playback are omitted.",
      "Load easeljs.min.js and library.js, await AS3Library.ready and add AS3Library.createSprite() to your own Stage. Sprite frames start at zero. Keep sheet.png beside the HTML and retain the EaselJS license.",
    ],
  };
  const library = `// Reusable EaselJS sprite. Frame rectangles are in sheet pixels.
window.AS3Library = (() => {
  const data = ${JSON.stringify(metadata)};
  const image = new Image();
  image.src = location.protocol === "file:" ? "${imageURL}" : "sheet.png";
  const ready = image.decode();
  function createSprite() {
    const sheet = new createjs.SpriteSheet({
      images: [image],
      frames: data.frames,
      framerate: data.fps
    });
    return new createjs.Sprite(sheet);
  }
  return { data, ready, createSprite };
})();
`;
  const preview = `// Edit the one-based frame actions here.
AS3Library.ready.then(() => {
  const { data, createSprite } = AS3Library;
  const canvas = document.getElementById("stage");
  canvas.width = data.width;
  canvas.height = data.height;
  canvas.style.backgroundColor = data.background;
  const stage = new createjs.Stage(canvas);
  stage.tickOnUpdate = false;
  const sprite = stage.addChild(createSprite());
  let playing = true;
  function seek(frame) {
    sprite.gotoAndStop(frame - 1);
    const command = data.actions[frame];
    if (command === "stop") playing = false;
    if (command === "play") playing = true;
    stage.update();
  }
  function step() {
    seek(1 + ((sprite.currentFrame + 1) % data.frames.length));
  }
  seek(1);
  createjs.Ticker.framerate = data.fps;
  const tick = createjs.Ticker.on("tick", () => { if (playing) step(); });
  window.preview = {
    stage, sprite, seek, step,
    play() { playing = true; },
    pause() { playing = false; },
    dispose() { createjs.Ticker.off("tick", tick); stage.enableDOMEvents(false); }
  };
});
`;
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AS3 Studio 1.0 RC · CreateJS preview</title>
<style>body{margin:0;display:grid;min-height:100vh;place-items:center;background:#15181c}canvas{max-width:100%;max-height:100vh}</style>
<canvas id="stage"></canvas>
<script src="easeljs.min.js"></script>
<script src="library.js"></script>
<script src="preview.js"></script></html>`;
  download(
    bundle([
      ["index.html", text(html)],
      ["library.js", text(library)],
      ["preview.js", text(preview)],
      ["translation.json", text(JSON.stringify(report, null, 2))],
      [
        "sheet.png",
        Uint8Array.from(atob(imageURL.split(",")[1]), (c) => c.charCodeAt(0)),
      ],
      ["easeljs.min.js", runtime],
      ["EaselJS-LICENSE.txt", license],
    ]),
    "-createjs.zip",
  );
  note(
    "CreateJS stage sprite exported without sound. Only standalone root stop() and play() are translated. Review translation.json.",
  );
}
export async function renderSprites({ copy, timelineActions, images, note, download, swf, settings, createJS }) {
  const { width: w, height: h, fps, symbols } = copy;
  const main = symbols[copy.root],
    count = main.frames;
  const cols = Math.min(count, Math.ceil(Math.sqrt((count * h) / w))),
    rows = Math.ceil(count / cols);
  const width = w * cols,
    height = h * rows;
  if (
    width * height > 32000000 ||
    Math.max(width, height) > 16384 ||
    (Math.max(w, h) > 6553 && swf)
  )
    return note(
      "Sprite sheet too large. Reduce the frame count or stage size.",
    );
  const background = createJS && main.art[0][5];
  if (!swf) main.art.shift();
  const container = document.createElement("div");
  const player = await createPlayer({
    linearExport: true,
    staticArtwork: true,
    container,
    images,
    project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    if (
      container.querySelector("input,textarea,output,button[data-as3-button]")
    )
      return note(
        "Use Publish for text fields and buttons. PNG export requires canvas layers. SWF also uses canvas layers.",
      );
    const sheet = document.createElement("canvas");
    sheet.width = width;
    sheet.height = height;
    // Reuse the rendered frame at native resolution. A separate canvas
    // is needed only when the backing store must be resampled.
    const source = container.querySelector("canvas");
    let tile = source;
    if (source.width !== w || source.height !== h) {
      tile = document.createElement("canvas");
      tile.width = w;
      tile.height = h;
    }
    const png = async (canvas) =>
      new Uint8Array(
        await (
          await new Promise((resolve) => canvas.toBlob(resolve))
        ).arrayBuffer(),
      );
    const frames = [],
      files = [];
    const ctx = tile.getContext("2d");
    const parts = [],
      indices = [],
      seen = new Map();
    for (let i = 0; i < count; i++) {
      if (i) player.step();
      if (tile !== source) {
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(source, 0, 0, w, h);
      }
      const x = (i % cols) * w,
        y = Math.floor(i / cols) * h;
      const encoded = tile.toDataURL().split(",")[1];
      if (settings) {
        if (settings.stack && seen.has(encoded))
          indices.push(seen.get(encoded));
        else {
          seen.set(encoded, parts.length);
          indices.push(parts.length);
          parts.push(spritePixels(ctx, w, h, settings.trim));
        }
      } else sheet.getContext("2d").drawImage(tile, x, y);
      const file = "frames/" + String(i + 1).padStart(4, "0") + ".png";
      frames.push({ file, x, y, w, h, time: i / fps });
      // Avoid waiting for a separate browser idle period for each frame.
      files.push([
        file,
        Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0)),
      ]);
      note("Rendering PNG " + (i + 1) + " / " + count);
      if (i % 8 === 0) await new Promise(requestAnimationFrame);
    }
    if (swf) {
      const { bitmapMovie } = await import("./swf.js");
      download(bitmapMovie(w, h, fps, files), ".swf");
      return note("SWF 8 exported as bitmap frames without scripts or sound.");
    }
    if (createJS) {
      try {
        await exportCreateJS(
          note, download,
          sheet,
          frames,
          main,
          fps,
          timelineActions,
          background,
        );
      } catch {
        note(
          "CreateJS export failed. Check the local EaselJS installation and retry.",
        );
      }
      return;
    }
    if (settings && !packAtlas(sheet, frames, parts, indices, settings))
      return note("Sprite sheet too large. Reduce padding or stage size.");
    files.push(
      ["sheet.png", await png(sheet)],
      [
        "sheet.json",
        new TextEncoder().encode(
          JSON.stringify(
            {
              width: sheet.width,
              height: sheet.height,
              fps,
              frames,
              labels: main.labels,
              ...(settings && { settings }),
            },
            null,
            2,
          ),
        ),
      ],
    );
    download(bundle(files), "-sprites.zip");
    note(
      "Exported transparent frames, sprite sheet and timing data without scripts or audio.",
    );
  } finally {
    player.destroy();
  }
}
