import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {graphicFrame,pose} from "../../packages/runtime/index.js";
import {reveal} from "./inspector.js";
export async function checkDrawingKeys(page,upload,click,download){
  const symbol={frames:10,w:40,h:40,children:[
    {name:"open",symbol:"blue",show:[10,10]},
    {name:"closed",symbol:"red",show:[1,9]},
  ]};
  const keys={1:{visible:true,x:0,tween:true},6:{visible:true,x:100}};
  await upload({name:"Drawing keys",actions:{},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    scene:{version:1,width:200,height:120,fps:12,root:"main",symbols:{
      main:{frames:9,sceneStarts:{1:"A",4:"B"},children:[{name:"mouth",symbol:"poses",keys}]},
      poses:symbol,red:{frames:1,art:[["rect",0,0,40,40,"#ff0000"]]},blue:{frames:1,art:[["rect",0,0,40,40,"#0000ff"]]},
    }}});
  const save=async()=>JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  const layer=doc=>doc.scene.symbols.main.children[0];
  const sequence=(p,len)=>Array.from({length:len},(_,i)=>graphicFrame(p,i+1,10));
  const jump=(n,shift=false)=>page.getByTitle("mouth · "+n,{exact:true}).click({modifiers:shift?["Shift"]:[]});
  const command=async text=>(await reveal(page,page.locator("#properties").getByText(text,{exact:true}))).click();
  const frame=n=>page.getByTitle("Choose frame "+n,{exact:true}).click();
  await jump(2);
  await command("Key drawing");
  await command("Later");
  await frame(10);
  await jump(5);
  await command("Key drawing");
  await command("Earlier");
  await frame(3);
  const saved=await save();
  assert.deepEqual(sequence(layer(saved),6),[1,10,10,10,3,3]);
  assert.equal(pose(layer(saved),3).x,40);
  const colors = await page.evaluate(async scene => {
    const {createPlayer}=await import("/player.js");
    const container=document.createElement("div");
    const player=await createPlayer({container,project:{scene,link:({flash})=>flash.display.MovieClip}});
    const canvas=container.querySelector("canvas");
    const samples=[1,3,6].map(n=>{
      if (n === 6) player.root.gotoAndStop(3, "B");
      else player.root.gotoAndStop(n, "A");
      player.redraw();
      return Array.from(canvas.getContext("2d").getImageData(((n-1)*20+10)*canvas.width/200,10*canvas.height/120,1,1).data);
    });
    player.destroy();
    return samples;
  },saved.scene);
  assert.deepEqual(colors,[[255,0,0,255],[0,0,255,255],[255,0,0,255]]);
  await command("Remove drawing key");
  await jump(2);
  await command("Remove drawing key");
  assert.equal(layer(await save()).drawings,undefined);
  await click("projects");
  await upload(saved);
  const cell=n=>page.getByTitle("mouth · "+n,{exact:true});
  await cell(2).dragTo(cell(5));
  assert.match(await page.innerText("#note"),/without a drawing key/);
  await cell(2).dragTo(cell(3));
  assert.deepEqual(layer(await save()).drawings,{3:10,5:3});
  await page.keyboard.down("Alt");
  await cell(3).dragTo(cell(7));
  await page.keyboard.up("Alt");
  assert.deepEqual(layer(await save()).drawings,{3:10,5:3,7:10});
  await click("projects");await upload(saved);
  await command("Move scene later");
  assert.deepEqual(sequence(layer(await save()),9),[10,3,3,3,3,3,1,10,10]);
  await click("undo");
  await jump(1);
  await click("extend");
  assert.equal(layer(await save()).drawings[3],10);
  await click("cutFrame");
  await jump(1);await jump(6,true);
  await page.selectOption("#frameOps","reverse");
  assert.deepEqual(sequence(layer(await save()),6),[3,3,10,10,10,1]);
  await click("undo");
  await jump(1);await jump(3,true);
  await page.selectOption("#frameOps","copy");
  await jump(7);
  await page.selectOption("#frameOps","paste");
  assert.deepEqual(sequence(layer(await save()),9).slice(6),[1,10,10]);
  await click("projects");
}
