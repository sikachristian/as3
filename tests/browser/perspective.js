import { reveal } from "./inspector.js";
import { pose } from "../../packages/runtime/index.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function checkPerspective(page, upload, click, download) {
  const keys = {1:{x:60,y:30,visible:true,tween:true},5:{x:60,y:30,visible:true}};
  await upload({
    name:"Projection",actions:{1:"stop();"},
    main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    scene:{version:1,width:200,height:120,fps:12,root:"app",symbols:{
      app:{frames:5,art:[["rect",0,0,200,120,"#ffffff"]],children:[
        {name:"card",symbol:"tile",keys},
      ]},
      tile:{w:80,h:60,frames:1,art:[["rect",0,0,80,60,"#ff0000"]]},
    }},
  });
  const jump = n => page.getByTitle("card · "+n,{exact:true}).click();
  const toggle = async () => (await reveal(page,page.getByText("3D rotation",{exact:true}))).click();
  const field = name => reveal(page,page.getByLabel(name,{exact:true}));
  const set = async (name,value) => {
    const node = await field(name);
    await node.fill(String(value));
    await node.dispatchEvent("change");
  };
  const pixels = el => [65,78,82,100,118,123,135].map(x=>
    el.getContext("2d").getImageData(x*el.width/200,el.height/2,1,1).data[1]);
  await jump(1);
  await toggle();
  await set("Focal length",200);
  await set("3D pivot X",40);
  await set("3D pivot Y",30);
  await set("Translate Z",200);
  const expected=[255,255,0,0,0,255,255];
  assert.deepEqual(await page.locator("#art canvas").last().evaluate(pixels),expected);
  await jump(5);
  await set("Rotate X °",30);
  await set("Rotate Y °",60);
  await (await field("3D axes")).selectOption("global");
  await jump(3);
  assert.equal(+(await (await field("Rotate Y °")).inputValue()),30);
  const doc=JSON.parse(await readFile(await (await download("save")).path(),"utf8"));
  const layer=doc.scene.symbols.app.children[0];
  assert.equal(pose(layer,3).depth,100);
  assert.equal(pose(layer,3).tiltX,15);
  await click("projects");
  await upload(doc);
  await jump(1);
  await click("test");
  const canvas=page.frameLocator("iframe").locator("canvas");
  await canvas.waitFor({timeout:15000});
  assert.deepEqual(await canvas.evaluate(pixels),expected);
  await page.click("#movie [data-close]");
  await jump(5);
  const angled=await page.locator("#art canvas").last().evaluate(pixels);
  assert.equal(angled[3],0);
  assert.equal(angled[0],255);
  assert.equal(angled[6],255);
  await toggle();
  assert.deepEqual(await page.locator("#art canvas").last().evaluate(pixels),[0,0,0,0,0,0,0]);
  await click("projects");
}
