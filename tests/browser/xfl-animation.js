import assert from "node:assert/strict";
export async function checkAnimatedXfl(page) {
  const result = await page.evaluate(async () => {
    const { readFolder } = await import("/xfl.js");
    const { createPlayer } = await import("/player.js");
    const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
    const file = (name, source) =>
      Object.assign(new Blob([source]), {
        webkitRelativePath: "Example/" + name,
      });
    const timeline = (frames) =>
      "<DOMTimeline><layers><DOMLayer><frames>" +
      frames +
      "</frames></DOMLayer></layers></DOMTimeline>";
    const key = (index, elements, extra = "") =>
      '<DOMFrame index="' +
      index +
      '" ' +
      extra +
      "><elements>" +
      elements +
      "</elements></DOMFrame>";
    const instance = (name, mode, x) =>
      '<DOMSymbolInstance libraryItemName="Clip" name="' +
      name +
      '" symbolType="graphic" loop="' +
      mode +
      '"><matrix><Matrix tx="' +
      x +
      '"/></matrix></DOMSymbolInstance>';
    const body =
      instance("instance2", "loop", 0) +
      instance("", "single frame", 25) +
      instance("instance2", "play once", 50);
    const stage =
      "<DOMDocument " +
      ns +
      ' frameRate="24"><fonts><DOMFontItem/></fonts><symbols><Include href="Clip.xml"/></symbols><timelines>' +
      timeline(key(0, body, 'duration="3" name="intro"')) +
      '</timelines><Actionscript><script>throw new Error("ignored");</script></Actionscript></DOMDocument>';
    const shape = (color) =>
      '<DOMShape><fills><FillStyle index="1"><SolidColor color="' +
      color +
      '"/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|400 0|400 400|0 400|0 0"/></edges></DOMShape>';
    const frames =
      key(0, shape("#ff0000"), 'name="red"') +
      key(1, shape("#0000ff"), 'name="blue"');
    const load = (root, keys) =>
      readFolder(
        [
          file("DOMDocument.xml", root),
          file(
            "LIBRARY/Clip.xml",
            "<DOMSymbolItem " +
              ns +
              ' name="Clip" symbolType="graphic"><timeline>' +
              timeline(keys) +
              "</timeline></DOMSymbolItem>",
          ),
        ],
        "unused",
      );
    const errors = [];
    for (const [doc, seq] of [
      [stage.replace("<fonts>", "<media/><fonts>"), frames],
      [stage, frames.replace('name="red"', 'tweenType="shape"')],
    ]) {
      try {
        await load(doc, seq);
      } catch (error) {
        errors.push(error.message);
      }
    }
    const doc = await load(stage, frames);
    const container = document.createElement("div");
    const player = await createPlayer({
      container,
      project: {
        scene: doc.scene,
        link: ({ flash }) => flash.display.MovieClip,
      },
    });
    try {
      const sample = () => {
        const canvas = container.querySelector("canvas");
        return [8, 33, 58].map((x) =>
          Array.from(
            canvas
              .getContext("2d")
              .getImageData(
                (x * canvas.width) / 550,
                (8 * canvas.height) / 400,
                1,
                1,
              ).data,
          ).slice(0, 3),
        );
      };
      const pixels = [];
      for (let i = 1; i <= 3; i++) {
        player.root.gotoAndStop(i);
        player.redraw();
        pixels.push(sample());
      }
      return {
        pixels,
        errors,
        notes: doc.importNotes,
        actions: doc.actions,
        labels: doc.scene.symbols.art1.labels,
      };
    } finally {
      player.destroy();
    }
  });
  const red = [255, 0, 0],
    blue = [0, 0, 255];
  assert.deepEqual(result.pixels, [
    [red, red, red],
    [blue, red, blue],
    [red, red, blue],
  ]);
  assert.deepEqual(result.labels, { red: 1, blue: 2 });
  assert.deepEqual(result.actions, {});
  assert.deepEqual(result.notes, [
    "ActionScript omitted",
    "Embedded fonts replaced with local fonts",
  ]);
  assert.match(result.errors[0], /media/);
  assert.match(result.errors[1], /tween/);
}
