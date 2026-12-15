import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pack } from "../xfl.js";
import { reveal } from "./inspector.js";

export async function checkXflImages(page, upload, click, download) {
  const { photo, png } = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 12;
    canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 12, 8);
    const photo = canvas.toDataURL("image/jpeg", 1).split(",")[1];
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(0, 0, 12, 8);
    return { photo, png: canvas.toDataURL().split(",")[1] };
  });
  // First frame is blue, second is red. The XFL bitmap is a still.
  const gif = Buffer.from(
    "474946383961010001008000000000ffff000021f904000a0000002c00000000010001000002024401002c00000000010001000002024c01003b",
    "hex",
  );
  const media = `<DOMBitmapItem name="Photo" href="LIBRARY/Album/Sun%20set.JPEG"/>
<DOMBitmapItem name="Chip.gif"/><DOMBitmapItem name="Leaf" href="Leaf.PNG"/>
<DOMBitmapItem name="Unused" href="extra.jpg"/><DOMBitmapItem name="External" href="https://example.invalid/missing.jpeg"/>
<DOMBitmapItem name="Unknown" href="unselected.gif" sourceExternalFilepath="file:///test.gif"/><DOMBitmapItem/>`;
  const elements = ["Photo", "Chip.gif", "Leaf"]
    .map(
      (name, i) =>
        '<DOMBitmapInstance name="item' +
        i +
        '" libraryItemName="' +
        name +
        '"><matrix><Matrix tx="' +
        20 * i +
        '" a="' +
        (i === 1 ? 10 : 1) +
        '" d="' +
        (i === 1 ? 10 : 1) +
        '"/></matrix></DOMBitmapInstance>',
    )
    .join("");
  const xml =
    '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" width="120" height="80" frameRate="24"><media>' +
    media +
    '</media><timelines><DOMTimeline><layers><DOMLayer name="Pictures"><frames><DOMFrame index="0"><elements>' +
    elements +
    "</elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>";
  const records = [
    ["DOMDocument.xml", Buffer.from(xml)],
    ["LIBRARY/Album/Sun set.JPEG", Buffer.from(photo, "base64")],
    ["LIBRARY/Chip.gif", gif],
    ["LIBRARY/Leaf.PNG", Buffer.from(png, "base64")],
    ["LIBRARY/extra.jpg", Buffer.from(photo, "base64")],
    ["LIBRARY/notes.txt", Buffer.from("Ignored")],
  ];
  const main =
    "package { import flash.display.MovieClip; public class Main extends MovieClip { public function Main(){} } }";
  const opened = await page.evaluate(
    async ({ files, zip, main }) => {
      const { readXfl, readFolder } = await import("/xfl.js");
      const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const folder = await readFolder(
        files.map(([name, text]) =>
          Object.assign(new Blob([bytes(text)]), {
            webkitRelativePath: "Pictures/" + name,
          }),
        ),
        main,
      );
      const archive = await readXfl(
        new File([bytes(zip)], "Pictures.fla"),
        main,
      );
      const bad = [];
      const source = bytes(files[2][1]);
      for (const [index, value] of [
        [0, 0],
        [7, 33],
        [29, 2],
        [31, 2],
        [27, 0],
        [10, 0],
        [9, 33],
      ]) {
        const copy = source.slice();
        copy[index] = value;
        try {
          await readFolder(
            [
              ["DOMDocument.xml", bytes(files[0][1])],
              ["LIBRARY/Chip.gif", copy],
            ].map(([name, data]) =>
              Object.assign(new Blob([data]), {
                webkitRelativePath: "Bad/" + name,
              }),
            ),
            main,
          );
        } catch (error) {
          bad.push(index);
        }
      }
      return { folder, archive, bad };
    },
    {
      files: records.map(([name, data]) => [name, data.toString("base64")]),
      zip: pack(records).toString("base64"),
      main,
    },
  );
  assert.deepEqual(opened.folder.scene, opened.archive.scene);
  assert.deepEqual(opened.bad, [0, 7, 29, 31, 27, 10, 9]);
  const { symbols } = opened.archive.scene;
  const images = Object.values(symbols).filter((s) => s.kind === "bitmap");
  assert.deepEqual(
    images.map((d) => [d.title, d.w, d.h]),
    [
      ["Photo", 12, 8],
      ["Chip.gif", 1, 1],
      ["Leaf", 12, 8],
      ["Unused", 12, 8],
    ],
  );
  assert.deepEqual(
    images.map((d) => d.bitmap),
    [photo, gif.toString("base64"), png, photo],
  );
  assert.ok(
    opened.archive.legacy.warnings.includes(
      "DOMBitmapItem retained as a library reference only",
    ),
  );
  await upload(opened.archive);
  const pixels = () =>
    page
      .locator("#art canvas")
      .last()
      .evaluate((canvas) => {
        const ctx = canvas.getContext("2d");
        return [4, 24, 44].map((x) =>
          Array.from(
            ctx.getImageData(
              (x * canvas.width) / 120,
              (4 * canvas.height) / 80,
              1,
              1,
            ).data,
          )
            .slice(0, 3)
            .map((v) => (v > 180 ? 255 : 0)),
        );
      });
  const expected = [
    [255, 0, 0],
    [0, 0, 255],
    [0, 255, 0],
  ];
  assert.deepEqual(await pixels(), expected);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  await upload(await save());
  assert.deepEqual(await pixels(), expected);
  await page.getByTitle("item0 · 1", { exact: true }).click();
  await (
    await reveal(
      page,
      page.locator("#properties").getByText("Break apart", { exact: true }),
    )
  ).click();
  const edited = (await save()).scene.symbols;
  assert.equal(edited[edited.scene.children[0].symbol].kind, "rect");
  await click("projects");
}
