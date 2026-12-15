import assert from "node:assert/strict";

export async function checkXflTurns(page) {
  const result = await page.evaluate(async () => {
    const { readFolder } = await import("/xfl.js");
    const { pose } = await import("/player.js");
    const file = (path, xml) => Object.assign(new Blob([xml]), { webkitRelativePath: "Spin/" + path });
    const timeline = content => "<DOMTimeline><layers>" + content + "</layers></DOMTimeline>";
    const frame = (index, angle, attrs) => {
      const rad = angle * Math.PI / 180;
      const c = Math.cos(rad), s = Math.sin(rad);
      return `<DOMFrame index="${index}" ${attrs}><elements>
        <DOMSymbolInstance libraryItemName="Wheel"><matrix>
        <Matrix tx="${index * 25}" a="${c}" b="${s}" c="${-s}" d="${c}"/>
        </matrix></DOMSymbolInstance></elements></DOMFrame>`;
    };
    const span = (from, to, direction, ease) =>
      "<DOMLayer><frames>" +
      frame(0, from, `duration="4" tweenType="motion" acceleration="${ease}" motionTweenRotate="${direction}" motionTweenRotateTimes="1"`) +
      frame(4, to, "") + "</frames></DOMLayer>";
    const layers = span(0, 90, "clockwise", 100) + span(0, 90, "counter-clockwise", -100) +
      span(170, -170, "auto", 0) + span(20, 80, "none", 50);
    const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
    const doc = await readFolder([
      file("DOMDocument.xml", `<DOMDocument ${ns} frameRate="23.976"><symbols><Include href="Wheel.xml"/></symbols><timelines>${timeline(layers)}</timelines></DOMDocument>`),
      file("LIBRARY/Wheel.xml", `<DOMSymbolItem ${ns} name="Wheel"><timeline>${timeline("<DOMLayer><frames><DOMFrame><elements/></DOMFrame></frames></DOMLayer>")}</timeline></DOMSymbolItem>`),
    ], "Spin");
    return [doc.scene.fps, ...doc.scene.symbols.scene.children.filter(p => p.keys).reverse().map(p =>
      [2, 3, 4].map(n => {
        const { x, rotation } = pose(p, n);
        return [+x.toFixed(4), +rotation.toFixed(4)];
      }))];
  });
  assert.deepEqual(result, [23.976,
    [[43.75, 196.875], [75, 337.5], [93.75, 421.875]],
    [[6.25, -39.375], [25, -157.5], [56.25, -354.375]],
    [[25, 175], [50, 180], [75, 185]],
    [[34.375, 20], [62.5, 20], [84.375, 20]],
  ]);
}
