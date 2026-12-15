import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkGuideStyle(page, upload, click, download) {
  const line = {
    frames: 1, kind: "pencil", w: 100, h: 20, stroke: 4,
    points: [[0,0],[1,0]], fill: "#00ff00",
    art: [["stroke", 0, 0, [[0,0],[100,0]], 4, "#00ff00"]],
  };
  const runner = {
    name: "runner", symbol: "tile", motionGuide: "track",
    keys: {1: {visible:true, tween:true}, 5:{visible:true}},
  };
  const gradient = {
    ...line, profile: "custom", widthPoints: [[0,2],[0.5,1],[1,0.5]],
    gradient: "linear", gradientStops: [
      {offset:0,color:"#00ff00"}, {offset:0.5,color:"#ff0000",alpha:0.5},
      {offset:0.5,color:"#0000ff"}, {offset:1,color:"#ffffff"},
    ],
  };
  await upload({
    name: "Guide profiles", actions: {1:"stop();"},
    main: "package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    scene: {version:1, width:200,height:120,fps:12,root:"app",symbols:{
      app:{frames:5,art:[["rect",0,0,200,120,"#ffffff"]],children:[
        ...["track","flat","fade","light"].map(name=>({name,symbol:name,guide:true,x:20,y:20})),
        runner,
      ]},
      track:gradient,flat:line,fade:{...line,gradient:"linear",endColor:"#000000"},
      light:{...line,gradient:"linear"},
      tile:{frames:1,w:12,h:12,art:[["rect",0,0,12,12,"#ff0000"]]},
    }},
  });
  const select = (n) => page.getByTitle("runner · "+n,{exact:true}).click();
  const command = async (name) => (await reveal(page,page.getByText(name,{exact:true}))).click();
  const link = async (name) => (await reveal(page,page.getByLabel("Motion guide",{exact:true}))).selectOption(name);
  const read = async () => JSON.parse(await readFile(await (await download("save")).path(),"utf8")).scene.symbols.app.children.at(-1);
  await select(1);
  await command("Follow guide width");
  await command("Follow guide color");
  await select(2);
  await select(3);
  await select(5);
  await select(1);
  const p = await read();
  assert.equal(pose(p,1).scaleX,2);
  assert.equal(pose(p,2).scaleY,1.5);
  assert.equal(pose(p,2).alpha,0.75);
  assert.deepEqual(pose(p,3).colorEffect.values.slice(4,7),[0,0,255]);
  assert.equal(pose({...p,reversePath:true},1).scaleX,0.5);
  await click("test");
  const canvas = page.frameLocator("iframe").locator("canvas");
  await canvas.waitFor({timeout:15000});
  assert.deepEqual(await canvas.evaluate(el => Array.from(el.getContext("2d").getImageData(40,40,1,1).data)),[0,255,0,255]);
  await page.click("#movie [data-close]");
  await link("flat");
  assert.equal((await read()).guideWidths,undefined);
  await link("light");
  await link("fade");
  assert.deepEqual((await read()).guideColors.at(-1),[1,0,0,0,1]);
  await link("");
  assert.equal((await read()).guideColors,undefined);
  await click("projects");
}
