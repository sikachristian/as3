import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { pack } from "../xfl.js";

// Three independent frames with an unambiguous RGB order.
function footage(format) {
  const pixels = Buffer.alloc(16 * 16 * 3 * 3);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 256; j++) pixels[(i * 256 + j) * 3 + i] = 255;
  return execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-s",
      "16x16",
      "-framerate",
      "12.5",
      "-i",
      "pipe:0",
      "-pix_fmt",
      "yuv420p",
      "-threads",
      "1",
      ...(format === "mp4"
        ? [
            "-c:v",
            "libx264",
            "-movflags",
            "frag_keyframe+empty_moov",
            "-bf",
            "0",
          ]
        : ["-c:v", "libvpx"]),
      "-f",
      format,
      "pipe:1",
    ],
    { input: pixels },
  );
}

export async function checkXflVideo(page, upload, click, download) {
  const xml = (
    items,
    layers = "",
  ) => `<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" width="80" height="40" backgroundColor="#000000" frameRate="12.5">
    <media>${items}</media>
    <timelines><DOMTimeline><layers>${layers}</layers></DOMTimeline></timelines></DOMDocument>`;
  const layer = (
    name,
    x,
    start,
    attrs = "",
  ) => `<DOMLayer name="${name}"><frames><DOMFrame index="${start}" duration="${6 - start}">
  <elements><DOMVideoInstance name="film${x}" libraryItemName="${name}" ${attrs}><matrix><Matrix tx="${x}" ty="4"/></matrix></DOMVideoInstance></elements>
  </DOMFrame></frames></DOMLayer>`;
  const doc = xml(
    `<DOMVideoItem name="Take" href="LIBRARY/Footage/take%201.MP4"/>
    <DOMVideoItem name="Alternate" sourceExternalFilepath="Footage/take 1.MP4"/>
    <DOMVideoItem name="Blue.webm"/>
    <DOMVideoItem name="Corrupt" href="bad.mp4"/>
    <DOMVideoItem name="Outside" href="https://example.invalid/Blue.webm"/>
    <DOMVideoItem name="Traversal" href="../Blue.webm"/>
    <DOMVideoItem name="Offline" sourceExternalFilepath="file:///Movies/Blue.webm"/>
    <DOMVideoItem name="Too large" href="big.mp4"/>`,
    layer("Take", 4, 1) +
      layer("Alternate", 24, 0, 'loop="loop" firstFrame="1"') +
      layer("Blue.webm", 44, 0, 'loop="single frame" firstFrame="2"') +
      layer("Outside", 64, 0),
  );
  const files = [
    ["LIBRARY/Footage/take 1.MP4", footage("mp4")],
    ["LIBRARY/Blue.webm", footage("webm")],
    ["LIBRARY/bad.mp4", "not video"],
    ["LIBRARY/../Blue.webm", "not a valid relative path"],
    ["DOMDocument.xml", doc],
  ];
  const decoded = [];
  const observe = (request) => {
    if (request.url().endsWith("/import-video"))
      decoded.push(request.headers()["x-frame-rate"]);
  };
  page.on("request", observe);
  const folder = async (entries) =>
    page.evaluate(
      async (list) => {
        const { readFolder } = await import("/xfl.js");
        const files = list.map(([name, data]) =>
          Object.assign(
            new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
            { webkitRelativePath: "Test/" + name },
          ),
        );
        files.unshift({
          webkitRelativePath: "Test/LIBRARY/big.mp4",
          size: 67108865,
        });
        return readFolder(files, "unused");
      },
      entries.map(([name, data]) => [
        name,
        Buffer.from(data).toString("base64"),
      ]),
    );
  const project = await folder(files);
  assert.deepEqual(decoded, ["12.5", "12.5", "12.5"]);
  const { symbols } = project.scene;
  const children = symbols.scene.children;
  assert.equal(children.length, 3);
  const [take, repeat, still] = [4, 24, 44].map((x) =>
    children.find((p) => p.x === x),
  );
  assert.equal(take.symbol, repeat.symbol);
  assert.notEqual(take.symbol, still.symbol);
  assert.deepEqual(take.show, [2, 6]);
  assert.deepEqual(
    [take.sync, repeat.sync, repeat.start, still.sync, still.start],
    ["once", "loop", 2, "single", 3],
  );
  for (const p of [take, still]) {
    const d = symbols[p.symbol];
    assert.deepEqual(
      [d.kind, d.w, d.h, d.frames, d.video.length],
      ["video", 16, 16, 3, 3],
    );
    assert.equal(d.videoSource, undefined);
  }
  assert.equal(project.legacy.media.length, 8);
  for (const warning of [
    "Missing local video: Outside",
    "Missing local video: Traversal",
    "Missing local video: Offline",
    "Missing local video: Too large",
    "Could not decode local video: Corrupt",
    "Unresolved video placement: Outside",
  ])
    assert(project.legacy.warnings.includes(warning), warning);
  const archive = pack([["LIBRARY/big.mp4", "skipped"], ...files]);
  // Simulate an oversized member without allocating or inflating it.
  archive.writeUInt32LE(
    67108865,
    archive.indexOf(Buffer.from("504b0102", "hex")) + 24,
  );
  await page.setInputFiles("#file", {
    name: "Video.fla",
    mimeType: "application/zip",
    buffer: archive,
  });
  await page.waitForFunction(() => !document.getElementById("file").disabled);
  page.off("request", observe);
  assert.equal(decoded.length, 6);
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  for (const p of [take, still])
    assert.deepEqual(
      saved.scene.symbols[p.symbol].video,
      symbols[p.symbol].video,
    );
  const pixels = async (n) => {
    await page.fill("#frame", String(n));
    await page.press("#frame", "Tab");
    return page.locator("#art canvas").evaluate((c) =>
      [12, 32, 52].map((x) => {
        const rgb = c.getContext("2d").getImageData(x, 12, 1, 1).data;
        return [...rgb.slice(0, 3)].findIndex((n) => n > 180);
      }),
    );
  };
  assert.deepEqual(await pixels(1), [-1, 1, 2]);
  assert.deepEqual(await pixels(2), [0, 2, 2]);
  assert.deepEqual(await pixels(3), [1, 0, 2]);
  assert.deepEqual(await pixels(6), [2, 0, 2]);
  await click("projects");
  await upload(saved);
  assert.deepEqual(await pixels(2), [0, 2, 2]);
  await click("projects");

  // Large decoder responses and excessive aliases must leave the rest
  // of the document intact. Exercise the bounds without huge test assets.
  const reject = (route) =>
    route.fulfill({ json: { w: 8192, h: 8192, video: ["a", "b"] } });
  await page.route("**/import-video", reject);
  try {
    const names = Array.from({ length: 17 }, (_, i) => i + ".mp4");
    const limited = await folder([
      [
        "DOMDocument.xml",
        xml(
          names.map((name) => '<DOMVideoItem name="' + name + '"/>').join(""),
        ),
      ],
      ...names.map((n) => ["LIBRARY/" + n, "stub"]),
    ]);
    assert(
      limited.legacy.warnings.includes("Video exceeds project budget: 0.mp4"),
    );
    assert(
      limited.legacy.warnings.includes("Video import limited to 16 sources"),
    );
  } finally {
    await page.unroute("**/import-video", reject);
  }
}
