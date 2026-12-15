import { reveal } from "./inspector.js";
import { pose } from "../../packages/runtime/index.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function checkRoving(page, upload, click, download) {
  const keys = (xs) => Object.fromEntries(xs.map((x,i)=>[
    1+2*i,{x,y:24,visible:true,tween:i<xs.length-1,rotation:i*15},
  ]));
  const stopped = keys([20,50,70]);
  stopped[1].tween = false;
  stopped[3].rove = true;
  await upload({
    name:"Roving",actions:{},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    scene:{version:1,width:240,height:140,fps:12,root:"app",symbols:{
      app:{frames:10,art:[],children:[
        {name:"runner",symbol:"tile",keys:keys([20,30,90,140,200])},
        {name:"fixed",symbol:"tile",keys:keys([20,20,20])},
        {name:"hold",symbol:"tile",keys:stopped},
      ]},
      tile:{w:12,h:12,frames:1,art:[["rect",0,0,12,12,"#ff0000"]]},
    }},
  });
  const jump = (name,n) => page.getByTitle(name+" · "+n,{exact:true}).click();
  const toggle = async () => (await reveal(page,page.getByText("Rove position key",{exact:true}))).click();
  const saved = async () => JSON.parse(await readFile(await (await download("save")).path(),"utf8"));
  const read = async () => +(await page.getByLabel("X",{exact:true}).inputValue());
  await jump("hold",3);
  await jump("fixed",3);
  await toggle();
  await jump("runner",3);
  await toggle();
  assert.equal(await read(),55);
  await jump("runner",5);
  await toggle();
  await jump("runner",3);
  assert.equal(await read(),60);
  await jump("runner",8);
  assert.equal(await read(),170);
  const doc=await saved();
  const [p,still,hold]=doc.scene.symbols.app.children;
  assert.equal(still.rovingSpans,undefined);
  assert.equal(hold.rovingSpans,undefined);
  assert.equal(pose(p,5).rotation,30);
  assert.equal(pose(p,5).x,100);
  await click("projects");
  await upload(doc);
  await jump("runner",5);
  assert.equal(await read(),100);
  await toggle();
  assert.equal(await read(),90);
  await click("undo");
  await jump("runner",5);
  assert.equal(await read(),100);
  await click("projects");
}
