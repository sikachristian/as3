import assert from "node:assert/strict";
import { pack } from "../xfl.js";

const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const layer = (frames, extra = "") =>
  `<DOMLayer ${extra}><frames>${frames}</frames></DOMLayer>`;
const key = (elements, extra = "", script = "") =>
  `<DOMFrame ${extra}>${script}<elements>${elements}</elements></DOMFrame>`;
const motion = (x) =>
  `<DOMSymbolInstance libraryItemName="Icon" name="icon" symbolType="graphic" loop="single frame"><matrix><Matrix tx="${x}"/></matrix><color><Color alphaMultiplier="0.5"/></color></DOMSymbolInstance>`;
const paint = `<DOMShape name="paint">
  <FillStyle index="1"><SolidColor color="#ff1122" alpha="0.5"/></FillStyle>
  <Edge fillStyle1="1" edges="!#14 #28.00S2|220 40!220 40[220 240 20 240"/>
  <Edge fillStyle0="1" edges="!20 40|20 240"/>
  <Edge/><Edge edges="!0 0"/>
</DOMShape>`;
const gradient = (type, matrix = "") =>
  `<DOMRectangleObject objectWidth="30" objectHeight="10" topLeftRadius="2">
    <FillStyle index="1"><${type}Gradient>${matrix}
      <GradientEntry color="#123456"/><GradientEntry color="#654321"/>
    </${type}Gradient></FillStyle>
  </DOMRectangleObject>`;
const script = "<Actionscript><script>stop();</script></Actionscript>";
const matrix = '<matrix><Matrix tx="22" ty="3"/></matrix>';
function archive() {
  // The first three instances would all have the same name after automatic
  // suffixing unless the importer checks names already used in the timeline.
  const still = (name) =>
    `<DOMSymbolInstance libraryItemName="Icon" name="${name}"/>`;
  const group = `<DOMGroup name="group">${matrix}<members>
    <DOMBitmapInstance libraryItemName="Dot">${matrix}</DOMBitmapInstance>
    <DOMStaticText width="34" height="9"><characters>Hi</characters><characters>!</characters><DOMTextAttrs size="14" fillColor="#abcdef"/></DOMStaticText>
    <DOMDynamicText/><DOMUnsupported/>
  </members></DOMGroup>`;
  const pen = `<DOMShape name="pen"><FillStyle index="1"/>
    <StrokeStyle index="1"><SolidStroke weight="2"><SolidColor color="#112233"/></SolidStroke></StrokeStyle>
    <StrokeStyle index="2"/>
    <Edge strokeStyle="1" edges="!0 0|20 0!0 0|0 20"/>
    <Edge strokeStyle="2" edges="!0 0|#FFFFFF 20"/>
    <Edge fillStyle1="1" edges="!10 10|20 20!10 10|10 20"/>
  </DOMShape>`;
  const base = [
    still("pin"),
    still("pin_3"),
    still("pin"),
    still("9"),
    still("constructor"),
    group,
    pen,
    paint,
    gradient("Linear"),
    gradient("Radial", '<Matrix a="0" b="1"/>'),
    '<DOMGroup name="empty" a="0" d="2"/>',
    '<DOMSymbolInstance libraryItemName="Icon" symbolType="graphic" c="1"/>',
    '<DOMSymbolInstance libraryItemName="missing"/>',
  ].join("");
  const keys =
    key(
      motion(10) + still("other"),
      'duration="3" tweenType="motion" name="begin"',
      script,
    ) +
    key(motion(40), 'index="3" tweenType="motion" name="begin"') +
    key(motion(50), 'index="4" tweenType="shape"') +
    '<DOMFrame index="5"/>';
  const stage = `<DOMDocument ${ns} frameRate="24">
    <media><DOMBitmapItem name="Dot" href="Dot.png"/><DOMBitmapItem name="External"/><DOMSoundItem name="Sound"/></media>
    <symbols><Include href="Missing&amp;#032.xml"/><Include href="Icon.xml"/></symbols>
    <timelines><DOMTimeline><layers>
      ${layer(keys, 'name="Animation"')}
      ${layer(key(still("guide")), 'layerType="guide"')}
      ${layer(key(still("hidden")), 'visible="false"')}
      ${layer(key(base, 'duration="6"'))}
    </layers></DOMTimeline></timelines></DOMDocument>`;
  const clip = `<DOMSymbolItem ${ns} name="Icon"><filters><BlurFilter/></filters>
    <timeline><DOMTimeline><layers>${layer(key(gradient("Linear"), "", script))}</layers></DOMTimeline></timeline>
  </DOMSymbolItem>`;
  return pack([
    ["DOMDocument.xml", stage],
    ["LIBRARY/Icon.xml", clip],
    ["LIBRARY/Dot.png", Buffer.from(png, "base64")],
  ]).toString("base64");
}

export async function checkXflMore(page) {
  const shapes = await page.evaluate(async (xml) => {
    const { readFolder } = await import("/xfl.js");
    const doc = await readFolder([Object.assign(new Blob([xml]), {
      webkitRelativePath: "Objects/DOMDocument.xml",
    })], "");
    const defs = doc.scene.symbols;
    return defs.scene.children.map(p => {
      const d = defs[p.symbol];
      const path = new Path2D(d.art[0][6]);
      const ctx = document.createElement("canvas").getContext("2d");
      return { x: p.x, y: p.y, d, hits: [20, 30, 37].map(x => ctx.isPointInPath(path, x, 10)) };
    });
  }, `<DOMDocument ${ns}><timelines><DOMTimeline><layers>${layer(key(`
    <DOMOvalObject x="4" y="5" objectWidth="40" objectHeight="20" innerRadius="60">
      <matrix><Matrix a="2" d="3" tx="10" ty="20"/></matrix>
      <fill><SolidColor color="#abcdef" alpha="0.4"/></fill>
      <stroke><SolidStroke weight="2"><fill><SolidColor color="#993300" alpha="0.6"/></fill></SolidStroke></stroke>
    </DOMOvalObject>
    <DOMRectangleObject objectWidth="40" objectHeight="20" topLeftRadius="4" bottomLeftRadius="-3">
      <fill><LinearGradient><GradientEntry color="#123456"/><GradientEntry color="#fedcba"/></LinearGradient></fill>
    </DOMRectangleObject>
    <DOMOvalObject objectWidth="12" objectHeight="12" startAngle="45" endAngle="120" closePath="false">
      <stroke><SolidStroke/></stroke>
    </DOMOvalObject><DOMOvalObject objectWidth="5" objectHeight="5" endAngle="90"><fill/></DOMOvalObject><DOMOvalObject objectWidth="7" objectHeight="7" endAngle="90" innerRadius="40"/>`))}</layers></DOMTimeline></timelines></DOMDocument>`);
  const [ring, corners, arc] = shapes;
  assert.deepEqual([ring.x, ring.y, ring.d.kind, ring.d.fill, ring.d.fillOpacity], [18, 35, "ellipse", "#abcdef", 0.4]);
  assert.deepEqual([ring.d.outline, ring.d.lineColor, ring.d.lineOpacity], [2, "#993300", 0.6]);
  assert.deepEqual(ring.hits, [false, false, true]);
  assert.deepEqual(corners.d.corners, [4, 4, 4, -3]);
  assert.equal(corners.d.independent, true);
  assert.equal(corners.d.endColor, "#fedcba");
  assert.deepEqual(arc.d.oval, { start: 45, end: 120, inner: 0 });
  assert.ok(arc.d.openPath && arc.d.fillOpacity === 0);
  const run = (kind, width = 120) =>
    `<DOM${kind}Text width="${width}" height="48" name="${kind}" lineType="multiline" isSelectable="false">
      ${matrix}<color><Color alphaMultiplier="0.5"/></color>
      <textRuns><DOMTextRun><characters>One&#13;Two</characters>
        <textAttrs><DOMTextAttrs alpha="0.4" face="_serif" alignment="right" bold="true" letterSpacing="1.5"/></textAttrs>
      </DOMTextRun></textRuns>
    </DOM${kind}Text>`;
  const fields = await page.evaluate(async (xml) => {
    const { readFolder } = await import("/xfl.js");
    const doc = await readFolder([Object.assign(new Blob([xml]), {
      webkitRelativePath: "Fields/DOMDocument.xml",
    })], "");
    const defs = doc.scene.symbols;
    const rows = defs.scene.children.flatMap(p => defs[p.symbol].children ?? [p]);
    return {
      warnings: doc.legacy.warnings,
      styles: rows.map(p => {
        const d = defs[p.symbol];
        return [d.field, d.text, p.x, p.alpha, d.font, d.weight, d.spacing, d.align, d.mode, d.canvasText];
      }),
    };
  }, `<DOMDocument ${ns}><timelines><DOMTimeline><layers>${layer(key(
    run("Static") + run("Input") + `<DOMGroup>${matrix}<members>${run("Dynamic")}</members></DOMGroup>` + run("Static", 0)
  ))}</layers></DOMTimeline></timelines></DOMDocument>`);
  const expected = ["One\nTwo", 22, 0.2, "serif", 700, 1.5, "right", "multiline"];
  assert.deepEqual(fields.styles.slice(0, 3), [
    ["output", ...expected, true],
    ["input", ...expected, false],
    ["output", ...expected, true],
  ]);
  assert.equal(fields.styles[3][1], "One\rTwo");
  assert.ok(fields.warnings.includes("Using basic text styling: Static"));
  const result = await page.evaluate(async (data) => {
    const { readXfl, readFolder } = await import("/xfl.js");
    const { stageClipLayers } = await import("/import-names.js");
    const { swfImages, bitmapMovie } = await import("/swf.js");
    const from64 = (value) =>
      Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    const doc = await readXfl(new File([from64(data)], "timeline.fla"), "");
    const { symbols } = doc.scene;
    const flat = Object.values(symbols);
    const stage = symbols.scene;
    const find = (name) => stage.children.find((p) => p.name === name);
    const group = symbols[find("group").symbol];
    const paint = symbols[find("paint").symbol];
    const pen = symbols[find("pen").symbol];
    const pixel = flat.find((d) => d.bitmap);
    const small = await readFolder(
      [
        Object.assign(
          new Blob([
            '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24" backgroundColor="#eeeeee"><media/><timelines><DOMTimeline><layers/></DOMTimeline></timelines></DOMDocument>',
          ]),
          { webkitRelativePath: "Simple/DOMDocument.xml" },
        ),
      ],
      "",
    );
    // A movie with a negative left edge is 1 px wider than one starting at zero.
    const movie = new Uint8Array(
      await (
        await bitmapMovie(20, 10, 24, [["dot", from64(pixel.bitmap)]])
      ).arrayBuffer(),
    );
    for (let i = 0; i < 18; i++) {
      const bit = 5 + i;
      movie[8 + (bit >> 3)] |= ((-20 >>> (17 - i)) & 1) << (7 - (bit % 8));
    }
    const { width, height, images } = await swfImages(new Blob([movie]));
    const track = {
      name: "wrap",
      symbol: "layer1",
      hidden: true,
      locked: true,
      mask: "mask",
    };
    const mask = { name: "mask", symbol: "layer2" };
    const plain = { name: "plain", symbol: "layer3" };
    const direct = { name: "direct", symbol: "clip1" };
    const nesting = {
      scene: {
        root: "stage",
        symbols: {
          stage: { children: [track, mask, plain, direct] },
          layer1: {
            children: [
              { name: "direct", symbol: "clip1" },
              { name: "copy", symbol: "clip1" },
              { name: "line", symbol: "path" },
            ],
          },
          layer2: { children: [direct] },
          layer3: { children: [{ name: "art", symbol: "path" }] },
          clip1: {
            title: "Person",
            children: [{ name: "nested", symbol: "path" }],
          },
          path: {},
        },
      },
    };
    stageClipLayers(nesting);
    const untouched = nesting.scene.symbols.stage.children.length;
    nesting.legacy = { importReport: {}, recovery: {} };
    stageClipLayers(nesting);
    return {
      width,
      height,
      images,
      untouched,
      tracks: nesting.scene.symbols.stage.children,
      count: nesting.legacy.importReport.stageLayers,
      warnings: doc.legacy.warnings,
      scripts: doc.legacy.scripts,
      small: [small.legacy.warnings, small.scene.symbols.scene.art[0].at(-1)],
      frames: stage.frames,
      labels: stage.labels,
      names: stage.children.map((p) => p.name),
      hidden: stage.children.filter((p) => p.hidden).map((p) => p.name),
      motion: stage.children.filter((p) => p.keys).map((p) => [p.keys, p.sync]),
      group: group.children.map((p) => [p.x, p.y]),
      text: flat.filter((d) => d.field).map((d) => [d.text, d.ink, d.size]),
      size: [pixel.w, pixel.h],
      empty: find("empty").scaleY,
      paint: [
        paint.kind,
        paint.fill,
        paint.w,
        paint.h,
        paint.polygons[0].length,
        find("paint").x,
        find("paint").y,
      ],
      strokes: pen.art,
      gradients: flat
        .filter((d) => d.gradient)
        .map((d) => [d.gradient, d.angle, d.fill, d.endColor]),
    };
  }, archive());
  assert.deepEqual(
    [result.width, result.height, result.images],
    [21, 10, [png]],
  );
  assert.deepEqual(result.size, [1, 1]);
  assert.equal(result.untouched, 4);
  assert.equal(result.count, 6);
  const flags = { hidden: true, locked: true, mask: "mask" };
  assert.deepEqual(result.tracks, [
    { name: "direct2", symbol: "clip1", layerName: "Person", ...flags },
    { name: "copy", symbol: "clip1", layerName: "Person 2", ...flags },
    { name: "line", symbol: "path", layerName: "line", ...flags },
    { name: "mask", symbol: "layer2" },
    { name: "plain", symbol: "layer3" },
    { name: "direct", symbol: "clip1" },
  ]);
  assert.deepEqual(result.small, [[], "#eeeeee"]);
  assert.deepEqual(result.scripts, [
    { symbol: "Scene 1", layer: "Animation", frame: 1, source: "stop();" },
    { symbol: "Icon", layer: "Layer", frame: 1, source: "stop();" },
  ]);
  assert.deepEqual(result.warnings, [
    "Missing local symbol file: Missing&#032.xml",
    "DOMBitmapItem retained as a library reference only",
    "DOMSoundItem retained as a library reference only",
    "DOMUnsupported skipped",
    "Unresolved DOMSymbolInstance: missing",
    "Shape tweens kept as keyframes",
    "Filters omitted",
    "ActionScript preserved as inactive source",
  ]);
  assert.equal(result.frames, 6);
  assert.deepEqual(result.labels, { begin: 1 });
  assert.deepEqual(result.names.slice(0, 5), [
    "pin",
    "pin_3",
    "pin_3_",
    "asset_9",
    "asset_constructor",
  ]);
  assert.equal(new Set(result.names).size, result.names.length);
  assert.deepEqual(result.hidden, ["hidden", "guide"]);
  const pose = {
    y: 0,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    alpha: 0.5,
    visible: true,
  };
  assert.deepEqual(result.motion, [
    [
      {
        1: { ...pose, x: 10, tween: true },
        3: { ...pose, x: 30 },
        4: { visible: false },
      },
      "single",
    ],
    [{ 4: { ...pose, x: 40, tween: true }, 5: { visible: false } }, "single"],
  ]);
  assert.deepEqual(result.group, [
    [0, 0],
    [0, 0],
    [0, 0],
  ]);
  assert.deepEqual(result.text, [
    ["Hi!", "#abcdef", 14],
    ["", "#000000", 12],
  ]);
  assert.equal(result.empty, 2);
  assert.deepEqual(result.paint, ["paint", "#ff112280", 10, 10, 7, 1, 2]);
  assert.deepEqual(result.strokes, [
    [
      "stroke",
      0,
      0,
      [
        [0, 0],
        [1, 0],
      ],
      2,
      "#112233",
    ],
    [
      "stroke",
      0,
      0,
      [
        [0, 0],
        [0, 1],
      ],
      2,
      "#112233",
    ],
    [
      "stroke",
      0,
      0,
      [
        [0, 0],
        [-0.05, 1],
      ],
      1,
      "#000000",
    ],
  ]);
  const linear = ["linear", 0, "#123456", "#654321"];
  assert.deepEqual(result.gradients, [
    linear,
    ["radial", 90, "#123456", "#654321"],
    linear,
  ]);
}
