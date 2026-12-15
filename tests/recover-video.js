import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recoverVideo, recoverVideoFile } from "../tools/recover-video.js";

// Fake packet payloads and PNG chunks exercise framing and timing without
// requiring a system FFmpeg executable in CI.
export async function checkRecoverVideo() {
  const flv = Buffer.alloc(49);
  flv.set([70, 76, 86, 1, 1, 0, 0, 0, 9]);
  for (const [offset, time, type] of [
    [13, 0, 0x14],
    [31, 100, 0x24],
  ]) {
    flv.set(
      [9, 0, 0, 3, 0, 0, time, 0, 0, 0, 0, type, 0, 0, 0, 0, 0, 14],
      offset,
    );
  }
  function png(color) {
    const image = Buffer.alloc(45);
    image.set(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
    image.writeUInt32BE(16, 16);
    image.writeUInt32BE(8, 20);
    image[28] = color;
    image.write("IEND", 37);
    return image;
  }
  const first = png(0),
    last = png(1);
  const a = first.toString("base64"),
    b = last.toString("base64");
  const decoder = async (bytes) => {
    assert.deepEqual(bytes, flv);
    return Buffer.concat([first, last]);
  };
  const source = {
    id: "M 42",
    bytes: flv.toString("base64"),
    packets: 2,
    frames: 4,
    width: 16,
    height: 8,
    fps: 20,
  };
  const placement = {
    id: source.id,
    symbol: "target",
    x: 20,
    y: 10,
    scaleX: -2,
    scaleY: 3,
    rotation: 17,
    frame: 4,
  };
  const doc = {
    scene: {
      fps: 30,
      symbols: {
        recoveredVideo: { frames: 1 },
        target: {
          frames: 4,
          children: [{ name: "video", symbol: "recoveredVideo" }],
        },
      },
    },
    legacy: { videos: [source], videoPlacements: [placement] },
  };
  const before = JSON.stringify(doc);
  const result = await recoverVideo(doc, decoder);
  assert.equal(JSON.stringify(doc), before);
  const { recoveredVideo2, target } = result.scene.symbols;
  assert.deepEqual(recoveredVideo2.video, [a, a, a, b, b, b]);
  assert.equal(target.frames, 9);
  assert.deepEqual(target.children[1], {
    name: "video2",
    symbol: "recoveredVideo2",
    x: 20,
    y: 10,
    scaleX: -2,
    scaleY: 3,
    rotation: 17,
    sync: "once",
    show: [4, 9],
  });
  assert.equal(result.legacy.convertedVideos[source.id], "recoveredVideo2");
  await assert.rejects(recoverVideo(result, decoder), /already converted/);
  await assert.rejects(
    recoverVideo(doc, async () => first),
    /Incomplete/,
  );
  const dir = await mkdtemp(join(tmpdir(), "studio-video-"));
  try {
    const input = join(dir, "before.as3studio"),
      output = join(dir, "after.as3studio");
    await writeFile(input, before);
    await recoverVideoFile(input, output, decoder);
    assert.deepEqual(JSON.parse(await readFile(output, "utf8")), result);
    await assert.rejects(recoverVideoFile(input, input, decoder), {
      code: "EEXIST",
    });
    assert.equal(await readFile(input, "utf8"), before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  doc.scene.fps = 10;
  assert.deepEqual(
    (await recoverVideo(doc, decoder)).scene.symbols.recoveredVideo2.video,
    [a, b],
  );
  placement.symbol = "missing";
  await assert.rejects(recoverVideo(doc, decoder), /Missing recovered/);
  source.frames = 1000;
  await assert.rejects(recoverVideo(doc, decoder), /budget/);
  source.frames = 4;
  source.bytes = flv.subarray(0, 44).toString("base64");
  await assert.rejects(recoverVideo(doc, decoder), /Invalid recovered/);
}
