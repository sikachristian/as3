import assert from "node:assert/strict";

export async function checkXflMorph(page) {
  const result = await page.evaluate(async () => {
    const { readFolder } = await import("/xfl.js");
    const { pose, createPlayer } = await import("/player.js");
    const layer = frames => "<DOMLayer><frames>" + frames + "</frames></DOMLayer>";
    const frame = (index, body, tween = "") =>
      `<DOMFrame index="${index}" duration="4" ${tween}><elements>${body}</elements></DOMFrame>`;
    const square = (x, color, extra = "", close = true) =>
      `<DOMShape><fills><FillStyle index="1"><SolidColor color="${color}" ${extra}/></FillStyle></fills>
       <edges><Edge fillStyle1="1" edges="!${x} 0|${x+400} 0|${x+400} 400|${x} 400${close ? "|"+x+" 0" : ""}"/></edges></DOMShape>`;
    const red = square(0,"#ff0000"), blue = square(800,"#0000ff");
    const tween = 'tweenType="shape"';
    const movie = async layers => {
      const xml = `<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" width="120" height="100" frameRate="24">
        <timelines><DOMTimeline><layers>${layers}</layers></DOMTimeline></timelines></DOMDocument>`;
      const file = Object.assign(new Blob([xml]), { webkitRelativePath: "Scene/DOMDocument.xml" });
      return (await readFolder([file],"Demo")).scene;
    };
    const scene = await movie(layer(frame(0, red, tween) +
      frame(4, blue, tween+' acceleration="100" shapeTweenBlend="angular"') +
      frame(8,square(1600,"#00ff00"))));
    const p = scene.symbols.scene.children[0];
    const container = document.createElement("div");
    const player = await createPlayer({ container, project: {
      scene, link: ({flash}) => flash.display.MovieClip,
    }});
    const canvas = container.querySelector("canvas"), ctx = canvas.getContext("2d");
    const colors = [1,3,5,7,9,12,3].map(n => {
      player.root.gotoAndStop(n);
      player.redraw();
      const x = Math.round(pose(p,n).x);
      return [x, ...ctx.getImageData((x+10)*canvas.width/120,10*canvas.height/100,1,1).data];
    });
    player.destroy();
    const keep = await movie([
      [red.replace(/edges="[^"]+"/, 'edges="!0 0|0 0|0 0|0 0"'),blue],
      ["<DOMShape/>", blue], [red, square(0,"#000000",'alpha="0.2"')],
      [square(0,"#000000","",false),blue], [red, blue + red], [red, ""],
    ].map(([a,b]) => layer(frame(0,a,tween)+frame(4,b))).join(""));
    return { colors, count:scene.symbols.scene.children.length, blend:p.keys[5].shapeBlend,
      length:p.keys[9].shape.points.length, visible:pose(p,13).visible,
      held:keep.symbols.scene.children.length };
  });
  assert.deepEqual(result, { count:1, blend:"angular", length:96, visible:false, held:12,
    colors:[[0,255,0,0,255],[20,128,0,128,255],[40,0,0,255,255],
      [70,0,191,64,255],[80,0,255,0,255],[80,0,255,0,255],[20,128,0,128,255]] });
}
