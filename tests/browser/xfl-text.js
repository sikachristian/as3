import assert from "node:assert/strict";

export async function checkXflText(page) {
  const result = await page.evaluate(async () => {
    const { readText } = await import("/xfl-text.js");
    const read = (runs, extra = "") => {
      const element = new DOMParser().parseFromString(
        `<DOMDynamicText xmlns="http://ns.adobe.com/xfl/2008/" width="96.5" height="28.25" ${extra}><textRuns>${runs}</textRuns></DOMDynamicText>`,
        "application/xml",
      ).documentElement;
      return readText(element);
    };
    const run = (attributes, characters = "") =>
      `<DOMTextRun><characters>${characters}</characters><textAttrs><DOMTextAttrs ${attributes}/></textAttrs></DOMTextRun>`;
    const styled = read(
      run(
        'face="Display Bold" size="14.5" alignment="right" letterSpacing="0.25" fillColor="#123aBc" alpha="0.45"',
        "A &amp; B&#13;",
      ) + run('fillColor="#ff0000"', "<![CDATA[<C>]]>"),
      'isSelectable="false" lineType="multiline"',
    );
    const empty = read(
      run('face="ArialMT" alignment="center" bitmapSize="260" bold="true"'),
    );
    const plain = read("<DOMTextRun/>");
    const unsafe = read(run('face="bad;face"'));
    let rejected = 0;
    for (const attr of [
      'size="0"',
      'alpha="1.2"',
      'letterSpacing="bad"',
      'fillColor="red"',
    ]) {
      try {
        read(run(attr));
      } catch (error) {
        if (error.message.includes("Unsupported XFL text")) rejected++;
      }
    }
    const { createPlayer } = await import("/player.js");
    await document.fonts.load("14px Inter");
    const label = (attrs) =>
      read(
        run(attrs, "WIDE"),
        'fontRenderingMode="bitmap" isSelectable="false"',
      ).definition;
    const ink = label(
      'face="Absent_XFL_Typeface" size="14" fillColor="#7291cb" autoKern="false"',
    );
    const scene = {
      version: 1,
      width: 128,
      height: 210,
      root: "app",
      fps: 24,
      symbols: {
        app: {
          frames: 1,
          children: [
            "ink",
            "space",
            "local",
            "smooth",
            "standard",
            "native",
            "simple",
          ].map((name, i) => ({ name, symbol: name, y: i * 30 })),
        },
        ink,
        space: { ...ink, spacing: 4 },
        local: label('face="Inter" size="14" alignment="center"'),
        smooth: { ...styled.definition, text: "Test" },
        standard: {
          frames: 1,
          field: "output",
          w: 96,
          h: 28,
          size: 12,
          weight: 400,
          ink: "#000000",
          align: "left",
          canvasText: true,
          bitmapText: true,
          text: "TEST",
        },
        simple: { frames: 1, w: 96, h: 28, field: "output", text: "Default" },
        native: read(run('autoKern="false"')).definition,
      },
    };
    const host = document.createElement("div");
    const player = await createPlayer({
      container: host,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const ctx = host.querySelector("canvas").getContext("2d");
    const measure = (row) => {
      const pixels = ctx.getImageData(0, row * 30, 100, 28).data;
      let left = 100,
        right = 0,
        partial = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (!pixels[i]) continue;
        const x = Math.floor(i / 4) % 100;
        left = Math.min(left, x);
        right = Math.max(right, x);
        if (pixels[i] < 255) partial++;
      }
      return { left, right, partial };
    };
    const metrics = [0, 1, 2, 3, 4].map(measure);
    const kerning = player.root.native.button.style.fontKerning;
    player.root.ink.text = "I";
    player.redraw();
    const short = measure(0);
    player.destroy();
    return { styled, empty, plain, unsafe, rejected, metrics, kerning, short };
  });
  assert.deepEqual(result.styled, {
    definition: {
      frames: 1,
      field: "output",
      canvasText: true,
      selectable: false,
      text: "A & B\n<C>",
      textRuns: [
        {
          start: 0,
          end: 6,
          font: '"Display Bold", sans-serif',
          size: 14.5,
          weight: 700,
          ink: "#123aBc",
          italic: false,
          underline: false,
        },
        {
          start: 6,
          end: 9,
          font: '"Display Bold", sans-serif',
          size: 14.5,
          weight: 700,
          ink: "#ff0000",
          italic: false,
          underline: false,
        },
      ],
      w: 96.5,
      h: 28.25,
      size: 14.5,
      font: '"Display Bold", sans-serif',
      spacing: 0.25,
      ink: "#123aBc",
      weight: 700,
      align: "right",
      mode: "multiline",
    },
    placement: { alpha: 0.45 },
  });
  assert.equal(result.empty.definition.text, "");
  assert.equal(result.empty.definition.size, 13);
  assert.equal(result.empty.definition.weight, 700);
  assert.equal(result.empty.definition.font, "Arial, sans-serif");
  assert.equal(result.empty.definition.align, "center");
  assert.equal(result.empty.definition.selectable, true);
  assert.equal(result.empty.definition.canvasText, false);
  assert.equal(result.plain.definition.size, 12);
  assert.equal(result.plain.definition.align, "left");
  assert.equal(result.plain.placement.alpha, 1);
  assert.equal(result.unsafe.definition.font, "sans-serif");
  assert.equal(result.rejected, 4);
  const [ink, space, local, smooth, standard] = result.metrics;
  assert.equal(ink.partial, 0);
  assert.ok(ink.right > result.short.right && result.short.right > 0);
  assert.ok(space.right > ink.right + 8);
  assert.ok(local.left > ink.left && local.partial === 0);
  assert.ok(smooth.right > 90 && smooth.partial > 0);
  assert.equal(standard.partial, 0);
  assert.equal(result.kerning, "none");
}
