import assert from "node:assert/strict";

export async function checkXflShape(page) {
  const result = await page.evaluate(async () => {
    const { readShape } = await import("./xfl-shape.js");
    const { createPlayer, draw } = await import("./player.js");
    const parse = (style, edges) =>
      readShape(
        new DOMParser().parseFromString(
          '<DOMShape xmlns="http://ns.adobe.com/xfl/2008/"><fills><FillStyle index="1">' +
            style +
            '</FillStyle><FillStyle index="2"><SolidColor/></FillStyle></fills><edges>' +
            edges +
            "</edges></DOMShape>",
          "application/xml",
        ).documentElement,
      );
    const edge = (path, side = 1) =>
      "<Edge fillStyle" + side + '="1" edges="' + path + '"/>';
    const red = '<SolidColor color="#ff0000" alpha="0.5"/>';
    const rect = edge("!0 0|1200 0|1200 800|0 800|0 0");
    const touching = parse(
      red,
      rect +
        edge("!0 0|-200 0|-200 -200|0 -200|0 0") +
        '<Edge fillStyle1="2" edges="!0 800|600 800|0 1000|0 800"/>',
    );
    const hole = parse(
      red,
      edge("!-200 0|1200 0|1200 800") +
        edge("!1200 800| -200 800 | -200 0") +
        edge("!400 200|600 200|600 400|400 400|400 200", 0),
    );
    const arc = edge("!0 400 [600 -400 1200 400|1200 800|0 800|0 400");
    const stops =
      '<GradientEntry color="#0000ff"/><GradientEntry ratio="1" color="#0000ff" alpha="0"/>';
    const linear = parse(
      '<LinearGradient><matrix><Matrix a="0" b="0.0244140625" c="-0.0244140625" d="0" tx="30" ty="20"/></matrix>' +
        stops +
        "</LinearGradient>",
      arc,
    );
    const radial = parse(
      '<RadialGradient focalPointRatio="0"><matrix><Matrix a="0.0244140625" d="0.0244140625" tx="30" ty="20"/></matrix>' +
        stops +
        "</RadialGradient>",
      rect,
    );
    const stroked = (kind, attrs, path, withFill = false) =>
      readShape(
        new DOMParser().parseFromString(
          '<DOMShape xmlns="http://ns.adobe.com/xfl/2008/">' +
            (withFill
              ? '<fills><FillStyle index="1">' + red + "</FillStyle></fills>"
              : "") +
            '<strokes><StrokeStyle index="2"><' +
            kind +
            " " +
            attrs +
            '><fill><SolidColor color="#00ff00" alpha="0.75"/></fill></' +
            kind +
            '></StrokeStyle></strokes><edges><Edge strokeStyle="2" fillStyle1="' +
            (withFill ? 1 : 0) +
            '" edges="' +
            path +
            '"/></edges></DOMShape>',
          "application/xml",
        ).documentElement,
      );
    const lineArt = stroked(
      "SolidStroke",
      'weight="4" caps="none" joints="bevel"',
      "!100 200|500 200[700 -200 900 200 !100 600|900 600",
    );
    const boxArt = stroked(
      "SolidStroke",
      'weight="4" caps="square" joints="miter" miterLimit="2"',
      "!100 100|1000 100|1000 700|100 700|100 100",
      true,
    );
    const dashArt = stroked(
      "DashedStroke",
      'dash1="6" dash2="4" weight="2"',
      "!100 200|1000 200",
    );
    const canvas = document.createElement("canvas");
    canvas.width = 60;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    const rgba = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    draw(ctx, linear[0]);
    const line = [rgba(30, 2), rgba(30, 37), rgba(1, 2)];
    ctx.clearRect(0, 0, 60, 40);
    draw(ctx, radial[0]);
    const circle = [rgba(30, 20), rgba(5, 20)];
    ctx.clearRect(0, 0, 60, 40);
    draw(ctx, hole[0]);
    const ring = [rgba(5, 5), rgba(25, 15)];
    ctx.clearRect(0, 0, 60, 40);
    draw(ctx, lineArt[0]);
    const strokes = [rgba(8, 10), rgba(4, 10), rgba(20, 20), rgba(15, 30)];
    ctx.clearRect(0, 0, 60, 40);
    draw(ctx, dashArt[0]);
    const dashes = [rgba(7, 10), rgba(13, 10), rgba(17, 10)];
    ctx.clearRect(0, 0, 60, 40);
    for (const op of boxArt) draw(ctx, op);
    const outlines = [
      rgba(20, 20),
      rgba(4, 20),
      ctx.lineWidth,
      ctx.getLineDash(),
    ];
    const scene = {
      version: 1,
      width: 160,
      height: 60,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          children: [
            { name: "tile", symbol: "shape", x: 10 },
            { name: "ink", symbol: "pen" },
            { name: "windowMask", symbol: "shape", x: 90 },
            { name: "masked", symbol: "fill", x: 90, mask: "windowMask" },
          ],
        },
        pen: { frames: 1, w: 44, h: 34, art: lineArt },
        shape: {
          frames: 1,
          w: 70,
          h: 40,
          left: -10,
          art: [...hole, ["rect", 0, 0, 2, 2, "#ff0000"]],
        },
        fill: {
          frames: 1,
          w: 60,
          h: 40,
          art: [["rect", 0, 0, 60, 40, "#ff0000"]],
        },
      },
    };
    const host = document.createElement("div");
    document.body.append(host);
    const player = await createPlayer({
      container: host,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const hit = [];
    for (const [node, x] of [
      [player.root.tile, 10],
      [player.root.masked, 90],
    ]) {
      hit.push(
        node.hitTestPoint(x + 5, 15, true),
        node.hitTestPoint(x + 25, 15, true),
      );
    }
    const ink = player.root.ink;
    const strokeHits = [
      ink.hitTestPoint(8, 10, true),
      ink.hitTestPoint(20, 20, true),
    ];
    ink._wire = "#ff0000";
    player.redraw();
    player.destroy();
    host.remove();
    const invalidStroke = [
      'weight="0"',
      'scaleMode="none"',
      'joints="unknown"',
    ].every((attrs) => {
      try {
        stroked("SolidStroke", attrs, "!0 0|200 0");
        return false;
      } catch (e) {
        return e.message.includes("XFL shape");
      }
    });
    const invalid = [
      [red, "<Edge/>"],
      [red, edge("!0 0|2 2")],
      [red, edge("!0 0|2")],
      [red, edge("!0 0X2 2")],
      [red, '<Edge strokeStyle="1" edges="!0 0|200 0"/>'],
      ["<BitmapFill/>", rect],
      ['<SolidColor alpha="1.3"/>', rect],
      [
        '<LinearGradient><matrix><Matrix a="0"/></matrix>' +
          stops +
          "</LinearGradient>",
        rect,
      ],
    ].every(([style, edges]) => {
      try {
        parse(style, edges);
        return false;
      } catch (e) {
        return e.message.includes("XFL shape");
      }
    });
    return {
      touching: touching.map((op) => op.slice(1, 5)),
      strokes,
      dashes,
      outlines,
      strokeHits,
      strokeBounds: lineArt[0].slice(1, 5),
      bounds: hole[0].slice(1, 5),
      arc: linear[0].slice(1, 5),
      line,
      circle,
      ring,
      hit,
      invalid: invalid && invalidStroke,
    };
  });
  assert.deepEqual(result.touching, [
    [-10, -10, 70, 50],
    [0, 40, 30, 10],
  ]);
  assert.deepEqual(result.bounds, [-10, 0, 70, 40]);
  assert.deepEqual(result.arc, [0, 0, 60, 40]);
  assert.deepEqual(result.ring, [
    [255, 0, 0, 128],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(result.hit, [true, false, true, false]);
  assert.equal(result.line[0][2], 255);
  assert.ok(result.line[0][3] > 230 && result.line[1][3] < 24);
  assert.equal(result.line[2][3], 0);
  assert.ok(result.circle[0][3] > 230 && !result.circle[1][3]);
  assert.deepEqual(result.strokes, [
    [0, 255, 0, 191],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 255, 0, 191],
  ]);
  assert.deepEqual(
    result.dashes.map((px) => px[3]),
    [191, 0, 191],
  );
  assert.deepEqual(result.outlines, [
    [255, 0, 0, 128],
    [0, 255, 0, 191],
    1,
    [],
  ]);
  assert.deepEqual(result.strokeHits, [true, false]);
  assert.deepEqual(result.strokeBounds, [3, -2, 44, 34]);
  assert.equal(result.invalid, true);
}
