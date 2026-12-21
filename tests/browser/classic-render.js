import assert from "node:assert/strict";

// Use the built-in player with actual canvas and DOM controls, independently
// of the interpreter tests. Check both rendering paths after a style change.
export async function checkClassicRender(p) {
  const result = await p.evaluate(async () => {
    const { createPlayer } = await import("./player.js");
    const { readText } = await import("./xfl-text.js");
    const xml =
      '<DOMDynamicText width="120" height="40"><textRuns>' +
      '<DOMTextRun><characters>red</characters><textAttrs><DOMTextAttrs fillColor="#ff0000" size="18" italic="true" underline="true"/></textAttrs></DOMTextRun>' +
      '<DOMTextRun><characters>&lt;b&gt;blue</characters><textAttrs><DOMTextAttrs fillColor="#0000ff" face="_serif" bold="true" size="19"/></textAttrs></DOMTextRun>' +
      '<DOMTextRun><characters>!</characters><textAttrs><DOMTextAttrs fillColor="invalid" size="0"/></textAttrs></DOMTextRun>' +
      "</textRuns></DOMDynamicText>";
    const { definition } = readText(
      new DOMParser().parseFromString(xml, "application/xml").documentElement,
    );
    const scene = {
      version: 1,
      width: 140,
      height: 110,
      fps: 12,
      root: "root",
      symbols: {
        root: {
          frames: 1,
          children: [
            { name: "painted", symbol: "painted" },
            { name: "copy", symbol: "copy", y: 52 },
          ],
        },
        painted: { ...definition, canvasText: true },
        copy: definition,
      },
    };
    const container = document.createElement("div");
    document.body.append(container);
    const player = await createPlayer({
      container,
      autoplay: true,
      project: {
        scene,
        link: ({ flash }) => flash.display.MovieClip,
        initialize(stage, clips, images, canvas) {
          stage._mouseHidden = true;
        },
      },
    });
    const canvas = container.querySelector("canvas");
    canvas.dispatchEvent(new MouseEvent("mousemove"));
    const { painted, copy } = player.root;
    const style = copy.button.querySelector("span span").style;
    const pixels = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0,
      blue = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 240 && pixels[i + 2] < 10) red++;
      if (pixels[i + 2] > 240 && pixels[i] < 10) blue++;
    }
    const output = [
      canvas.style.cursor,
      red > 0,
      blue > 0,
      style.fontStyle,
      style.textDecoration,
      copy.button.textContent,
      copy.button.querySelectorAll("b").length,
    ];
    copy._textRuns = undefined;
    painted.def = {
      ...painted.def,
      align: "center",
      font: undefined,
      spacing: undefined,
    };
    painted.text = "A\nb";
    painted._textRuns = [{ start: 1, end: 2 }];
    player.redraw();
    output.push(copy.button.childElementCount, copy.text);
    painted.def = { ...painted.def, align: "right" };
    player.redraw();
    player.destroy();
    container.remove();
    return output;
  });
  assert.deepEqual(result, [
    "none",
    true,
    true,
    "italic",
    "underline",
    "red<b>blue!",
    0,
    0,
    "red<b>blue!",
  ]);
}
