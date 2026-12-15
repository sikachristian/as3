import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkSvgImport(page, upload, click, download) {
  const doc = {
    name: "Vector",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 160,
      height: 100,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 2,
          art: [["rect", 0, 0, 160, 100, "#ffffff"]],
          children: [],
        },
      },
    },
  };
  const art = `<?xml version="1.0"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 10 160 100">
<style>.st0{fill:url(#fade);stroke:navy;stroke-width:2;stroke-linejoin:round;stroke-linecap:round} #accent{fill:lime}</style>
<defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" gradientTransform="translate(2,0)" x1="0" y1="0" x2="48" y2="0"><stop offset="0" style="stop-color:red"/><stop offset="50%" stop-color="#ff00ff" stop-opacity="0.5"/><stop offset="1" stop-color="blue"/></linearGradient>
<radialGradient id="ball"><stop/><stop offset="1" stop-color="#fff"/></radialGradient></defs>
<g id="Layer_1" data-name="Backdrop" transform="translate(20 20)">
<rect id="Ribbon" class="st0" width="52" height="32" rx="3"/>
<g id="Medallion" transform="matrix(1,0,.2,1,60,0)" opacity=".8"><circle id="accent" cx="16" cy="16" r="15"/><ellipse cx="64" cy="16" rx="14" ry="11" fill="url(#ball)"/></g></g>
<path id="Ink" d="M20,60 C28,55 42,65 50,60 S60,70 65,60 Q70,50 75,60 T85,60 h5 v20 H20Z" fill="rgb(255,136,0)"/>
<line x1="95" y1="55" x2="155" y2="55" stroke="#333" fill="none"/>
<polygon points="100,70 115,70 110,90" style="fill:#369"/>
<polyline points="125,90 130,77 140,90" fill="none" stroke="blue"/>
<text x="20" y="104" style="font-size:12px;font-family:Arial;font-weight:600;fill:green">Hello</text>
</svg>`;
  const file = (data) => ({
    name: "Vector.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(data),
  });
  const load = (data) => page.setInputFiles("#svgFile", file(data));
  const note = (text) =>
    page
      .locator("#note")
      .filter({ hasText: text })
      .waitFor({ state: "attached" });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  await upload(doc);
  if (await page.locator("#assets").isHidden()) await click("libraryTab");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    click("importSvg"),
  ]);
  await chooser.setFiles(file("bad"));
  await note("Invalid SVG document.");
  await load("x".repeat(2097153));
  await note("under 2 MiB");
  const unexpected = [];
  const route = async (r) => {
    unexpected.push(r.request().url());
    await r.abort();
  };
  await page.route("https://assets.invalid/**", route);
  try {
    for (const item of [
      '<image href="https://assets.invalid/pixel"/>',
      "<script>window.svgExecuted=true</script>",
      '<rect onload="window.svgExecuted=true"/>',
      "<style>.a{fill:url(https://assets.invalid/x)}</style>",
      "<foreignObject/>",
    ]) {
      await load("<svg>" + item + "</svg>");
      await note("Remove active content");
    }
    await load(art);
    await note("Imported SVG · 8 layers");
    assert.deepEqual(unexpected, []);
    assert.equal(await page.evaluate(() => window.svgExecuted), undefined);
  } finally {
    await page.unroute("https://assets.invalid/**", route);
  }
  const saved = await save();
  const defs = saved.scene.symbols,
    container = defs[defs.app.children[0].symbol];
  assert.deepEqual([container.w, container.h], [160, 100]);
  assert.equal(container.children.length, 6);
  const layer = container.children[0];
  assert.deepEqual([layer.layerName, layer.x, layer.y], ["Backdrop", 10, 10]);
  const [tile, circle] = defs[layer.symbol].children;
  assert(Math.abs(circle.shearX - 0.2) < 1e-7);
  assert.equal(circle.alpha, 0.8);
  const ribbon = defs[tile.symbol];
  assert.equal(ribbon.libraryPath, "Vector.svg/Backdrop");
  assert.deepEqual(ribbon.gradientAxis, [
    [2, 0],
    [50, 0],
  ]);
  assert.equal(ribbon.gradientStops[1].alpha, 0.5);
  assert.equal(ribbon.lineColor, "#000080");
  assert.equal(defs[defs[circle.symbol].children[1].symbol].gradient, "radial");
  const ink = container.children[1];
  assert.deepEqual(defs[ink.symbol].anchors[1].right, [58, 55]);
  assert.equal(defs[ink.symbol].penClosed, true);
  assert.equal(defs[container.children.at(-1).symbol].text, "Hello");
  const pixels = async () =>
    page
      .locator("#art canvas")
      .last()
      .evaluate((c) => {
        const g = c.getContext("2d");
        return [
          [15, 20],
          [58, 20],
          [89, 26],
          [30, 60],
        ].map(([x, y]) => Array.from(g.getImageData(x, y, 1, 1).data));
      });
  const wanted = await pixels();
  assert(wanted[0][0] > 220 && wanted[1][2] > 220 && wanted[2][1] > 230);
  assert.deepEqual(wanted[3], [255, 136, 0, 255]);
  await click("undo");
  assert.equal((await save()).scene.symbols.app.children.length, 0);
  await click("redo");
  assert.deepEqual(await pixels(), wanted);
  await upload(saved);
  assert.deepEqual(await pixels(), wanted);
  const action = async (name) =>
    (
      await reveal(
        page,
        page.locator("#properties").getByText(name, { exact: true }),
      )
    ).click();
  await page
    .getByTitle(defs.app.children[0].name + " · 1", { exact: true })
    .click();
  await action("Edit symbol");
  await page.locator('.track[data-index="1"] > button').first().click();
  await action("Edit anchors");
  await action("Add anchor");
  assert.equal(
    (await save()).scene.symbols[ink.symbol].anchors.length,
    defs[ink.symbol].anchors.length + 1,
  );
  await action("Finish Pen");
  await upload(doc);
  await load(`<svg xmlns:xlink="http://www.w3.org/1999/xlink" width="160px" height="100" viewBox="0 0 80 50">
    <defs><rect id="window" width="20" height="20"/>
    <clipPath id="face"><use xlink:href="#window"/></clipPath>
    <clipPath id="bar"><polygon points="10,0 30,0 30,15 10,15"/></clipPath>
    </defs>
    <g transform="translate(2,2)" clip-path="url(#face)"><rect width="75" height="40" fill="red"/></g>
    <rect transform="translate(34,0)" clip-path="url(#bar)" width="40" height="30" fill="green"/>
    <rect transform="translate(20,30)" clip-path="url(#face)" width="20" height="10" fill="blue"/>
  </svg>`);
  await note("Imported SVG · 3 layers");
  assert.deepEqual(await pixels(), [
    [255, 0, 0, 255],
    [255, 255, 255, 255],
    [0, 128, 0, 255],
    [255, 255, 255, 255],
  ]);
  const masked = (await save()).scene.symbols;
  const layers = masked[masked.app.children[0].symbol].children;
  assert.equal(layers[0].mask, layers[1].name);
  assert.equal(layers[4].mask, layers[5].name);
  // A file finishing after the user changes projects must leave the new timeline untouched.
  await page.evaluate(() => {
    window.releaseFile = Promise.withResolvers();
    const input = document.getElementById("svgFile");
    const transfer = new DataTransfer();
    transfer.items.add(new File(["x"], "late.svg"));
    input.files = transfer.files;
    input.files[0].text = () => window.releaseFile.promise;
    input.dispatchEvent(new Event("change"));
  });
  await upload(doc);
  await page.evaluate(() => {
    window.releaseFile.resolve('<svg><rect width="8" height="8"/></svg>');
    delete window.releaseFile;
  });
  await note("Document changed. Reopen the SVG file.");
  await page.fill("#frame", "2");
  await page.locator("#frame").press("Tab");
  await load('<svg><path d="m1 2 3 4s2 3 4 2t3 2"/></svg>');
  await note("Imported SVG · 1 layers");
  assert.deepEqual((await save()).scene.symbols.app.children[0].show, [2, 2]);
  const errors = await page.evaluate(async () => {
    const { readSvg } = await import("./svg-import.js");
    const parse = (s) => readSvg("<svg>" + s + "</svg>", "Input");
    const ok = parse(
      '<text>Plain</text><g display="none"/><g/><rect width="0"/><title>Ignored</title><path d="M1 1A10 10 0 1 0 20 10" mask="url(#mask)"/><path d="M0 0L1 2 M3 4L5 6" fill-rule="evenodd"/><use href="#missing"/>',
    );
    parse(
      '<clipPath id="bad"><use href="#nothing"/></clipPath><rect width="4" height="4" clip-path="url(#bad)"/><circle r="2" clip-path="url(#unknown)"/>',
    );
    return [
      ok.warnings,
      ...[
        "<g/>",
        '<circle r="5" transform="scale(0)"/>',
        '<path d="M1 2L3 4L8"/>',
        '<path d="M1 2"/>',
        '<path d="bad"/>',
        '<line x2="4" stroke="invalid"/>',
        '<circle r="2" transform="bad"/>',
        '<circle r="2" fill="url(#bad)"/>',
        '<linearGradient id="f"/><circle r="2" fill="url(#f)"/>',
        "<g/>".repeat(1200),
        "<g>".repeat(33) + "</g>".repeat(33),
      ].map((s) => {
        try {
          parse(s);
          return false;
        } catch (e) {
          return e.message;
        }
      }),
    ];
  });
  assert.equal(errors[0].length, 4);
  assert(errors.slice(1).every(Boolean), JSON.stringify(errors));
  await click("projects");
}
