import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { pack } from "../xfl.js";

// Lossless ARGB cache with a zlib stream split across several chunks.
function bitmap(w = 3, h = 1) {
  const head = Buffer.alloc(26);
  head.writeUInt16BE(0x0305);
  head.writeUInt16LE(w * 4, 2);
  head.writeUInt16LE(w, 4);
  head.writeUInt16LE(h, 6);
  head[24] = head[25] = 1;
  const z = deflateSync(
    Buffer.from([255, 255, 0, 0, 128, 0, 128, 0, 0, 0, 0, 0]),
  );
  return Buffer.concat([
    head,
    Buffer.from([3, 0]),
    z.subarray(0, 3),
    Buffer.from([z.length - 3, 0]),
    z.subarray(3),
    Buffer.alloc(2),
  ]);
}
export async function checkXflCache(page) {
  const original =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const records = [
    ["bin/Bitmap 1.dat", bitmap()],
    ["bin/ignored.dat", bitmap()],
    ["bin/invalid.dat", Buffer.alloc(16)],
    ["bin/large.dat", bitmap(8193, 1)],
    ["bin/tall.dat", bitmap(1, 8193)],
    ["bin/area.dat", bitmap(8000, 8000)],
    ["bin/width.dat", bitmap(0, 1)],
    ["bin/height.dat", bitmap(1, 0)],
    ["bin/stream.dat", bitmap(3, 2)],
    ["LIBRARY/Original.png", Buffer.from(original, "base64")],
  ];
  const media = [
    ["Recovered", "Bitmap 1"],
    ["Alias", "Bitmap 1"],
    ["Original.png", "ignored"],
    ["Gone", "missing"],
    ["Invalid", "invalid"],
    ["Large", "large"],
    ["Tall", "tall"],
    ["Area", "area"],
    ["ZeroWidth", "width"],
    ["ZeroHeight", "height"],
    ["Truncated", "stream"],
    ["Over", "over"],
  ]
    .map(
      ([name, key]) =>
        '<DOMBitmapItem name="' + name + '" bitmapDataHRef="' + key + '.dat"/>',
    )
    .join("");
  const xml =
    '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24"><media>' +
    media +
    '</media><timelines><DOMTimeline><layers><DOMLayer><frames><DOMFrame><elements><DOMBitmapInstance name="testA" libraryItemName="Recovered"/><DOMBitmapInstance name="testB" libraryItemName="Alias"/></elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>';
  records.push(["DOMDocument.xml", Buffer.from(xml)]);
  const zip = pack([...records, ["bin/over.dat", Buffer.alloc(8000001)]]);
  const result = await page.evaluate(
    async ({ files, encoded }) => {
      const { readXfl, readFolder } = await import("/xfl.js");
      const { decodeBitmap } = await import("/player.js");
      const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const archive = await readXfl(
        new File([bytes(encoded)], "Shapes.fla"),
        "",
      );
      const selected = files.map(([name, data]) =>
        Object.assign(new Blob([bytes(data)]), {
          webkitRelativePath: "Shapes/" + name,
        }),
      );
      selected.push({
        webkitRelativePath: "Shapes/bin/over.dat",
        size: 8000001,
      });
      const folder = await readFolder(selected, "");
      const { symbols } = archive.scene;
      const image = await decodeBitmap(
        symbols[symbols.scene.children[0].symbol].bitmap,
      );
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const g = canvas.getContext("2d");
      g.drawImage(image, 0, 0);
      image.close();
      return { archive, folder, pixels: [...g.getImageData(0, 0, 3, 1).data] };
    },
    {
      files: records.map(([name, bytes]) => [name, bytes.toString("base64")]),
      encoded: zip.toString("base64"),
    },
  );
  assert.deepEqual(result.archive.scene, result.folder.scene);
  const { symbols } = result.archive.scene;
  assert.equal(
    symbols.scene.children[0].symbol,
    symbols.scene.children[1].symbol,
  );
  assert.deepEqual(
    Object.values(symbols)
      .filter((s) => s.bitmap)
      .map((s) => [s.title, s.w, s.h]),
    [
      ["Original.png", 1, 1],
      ["Recovered", 3, 1],
    ],
  );
  assert.equal(symbols.bitmap1.bitmap, original);
  assert.deepEqual(result.pixels, [255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 0, 0]);
  assert.ok(
    result.archive.legacy.warnings.includes(
      "Could not decode cached bitmap Truncated",
    ),
  );
  assert.ok(
    result.archive.legacy.warnings.includes(
      "DOMBitmapItem retained as a library reference only",
    ),
  );
}
