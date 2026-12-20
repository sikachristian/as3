import { studio } from "../../apps/desktop/server.js";
import { once } from "node:events";
import assert from "node:assert/strict";
export async function checkStudio(map) {
  await (await import("../figma.js")).checkKit(map);
  const { checkAssistant, mockAnswer } = await import("../assistant.js");
  await checkAssistant();
  const server = studio({
    key: "mock",
    model: "test",
    request: async () => mockAnswer({}),
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  try {
    const [station, form, ink] = await (await fetch(origin + "/examples")).json();
    assert.deepEqual(await (await fetch(origin + "/starter-projects")).json(), [station, form]);
    assert.deepEqual(await (await fetch(origin + "/ink")).json(), ink);
    const post = (body, source = origin, capability = server.capability) =>
      fetch(origin + "/compile", {
        method: "POST",
        headers: {
          Origin: source,
          "Content-Type": "application/json",
          ...(capability && {
            "X-AS3-Studio-Capability": capability,
          }),
        },
        body: JSON.stringify(body),
      });
    assert.equal((await fetch(origin + "/private")).status, 404);
    const asset = (encoding) => fetch(origin + "/player.js", {
      headers: { "Accept-Encoding": encoding },
    });
    await (await import("./seek.js")).checkUncompressed(origin);
    const preferred = await asset("br, gzip");
    assert.equal(preferred.headers.get("content-encoding"), "br");
    const compressed = await asset("br;q=0, gzip");
    const plain = await asset("gzip;q=0, identity");
    assert.equal(compressed.status, 200);
    assert.equal(compressed.headers.get("content-encoding"), "gzip");
    assert.equal(compressed.headers.get("vary"), "Accept-Encoding");
    assert.equal(plain.headers.get("content-encoding"), null);
    const source = await plain.text();
    assert.equal(await preferred.text(), source);
    assert.equal(await compressed.text(), source);
    assert.match(await (await fetch(origin + "/fonts.css")).text(), /@font-face/);
    assert.equal((await fetch(origin + "/player.js")).status, 200);
    assert.equal((await post(form, origin, null)).status, 400);
    assert.equal((await post(form, origin, "short")).status, 400);
    const other = studio();
    assert.notEqual(other.capability, server.capability);
    assert.equal((await post(form, origin, other.capability)).status, 400);
    assert.equal((await post(form, "https://example.org")).status, 400);
    assert.equal((await post({ ...station, main: 'include "a"' })).status, 400);
    assert.equal(
      (await post({ ...station, actions: { "../x": "stop();" } })).status,
      400,
    );
    const probe = structuredClone(station);
    probe.actions[1] = `stop();
      import flash.display.Scene;
      import flash.geom.Matrix;
      import flash.geom.Rectangle;
      var limits:Rectangle=new Rectangle(0,0,100,100);
      east.startDrag(false,limits);
      east.stopDrag();
      var pointerX:Number=east.mouseX;
      import flash.display.GradientType;
      import flash.display.Shape;
      var ramp:Matrix = new Matrix();
      ramp.createGradientBox(100,80);
      var mark:Shape = new Shape();
      mark.graphics.beginGradientFill(GradientType.LINEAR,[0,255],[1,1],[0,255],ramp);
      mark.graphics.drawRect(0,0,100,80);
      var part:Scene=currentScene;
      var sectionName:String=part.name;
      nextScene();
      prevScene();
      gotoAndStop(1,"Scene 1");
      east.nextFrame();
      east.prevFrame();
      east.gotoAndStop(12);
      east.scaleX = 1.2;
      east.alpha = 0.7;
      import flash.display.DisplayObject;
      var found:DisplayObject = getChildByName("east");
      var target:MovieClip=east;
      swapChildren(target, west);
      setChildIndex(target, 0);
      var step:int = target.framesLoaded;
      var last:String = target.currentLabel;
      var active:Boolean = target.isPlaying;`;
    const check = await post(probe);
    assert.equal(check.status, 200, (await check.text()).slice(0, 700));
    const response = await post(form);
    assert.match(await response.text(), /data:text\/javascript;base64,/);
    await (await import("./editor.js")).editor(
      origin,
      map,
      server.capability,
    );
    await (await import("./timing.js")).timing(post);
  } finally {
    server.close();
  }
}
