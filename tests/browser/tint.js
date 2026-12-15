import {reveal} from "./inspector.js";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pose} from "../../packages/runtime/index.js";
export async function checkTint(page,upload,click,download){
  const keys={1:{tween:true,visible:true,x:16,y:16},5:{visible:true,x:16,y:16}};
  await upload({name:"Tint",actions:{},scene:{version:1,width:200,height:120,fps:12,root:"app",symbols:{
    app:{frames:5,art:[["rect",0,0,200,120,"#ffffff"]],children:[
      {name:"card",symbol:"tile",keys},{name:"other",symbol:"tile",x:96,y:16},
    ]},
    tile:{frames:1,kind:"rect",fill:"#0000ff",w:48,h:48,art:[["rect",0,0,48,48,"#0000ff"]]},
  }},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const jump=(name,f)=>page.getByTitle(name+" · "+f,{exact:true}).click();
  const choose=async mode=>(await reveal(page,page.getByLabel("Instance color",{exact:true}))).selectOption(mode);
  const set=async(label,value)=>{
    const field=await reveal(page,page.getByLabel(label,{exact:true}));
    await field.fill(String(value));await field.dispatchEvent("change");
  };
  const pixel=async(x,rgb)=>page.waitForFunction(({x,rgb})=>{
    const c=Array.from(document.querySelectorAll("#art canvas")).at(-1);
    if (!c) return false;
    const data=c.getContext("2d").getImageData(x*c.width/200,32*c.height/120,1,1).data;
    return rgb.every((n,i)=>Math.abs(n-data[i])<=2);
  },{x,rgb});
  const save=async()=>JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  await jump("other",1);
  await choose("brightness");
  await set("Color amount %",-60);
  await pixel(112,[0,0,102]);
  await set("Color amount %",50);
  await pixel(112,[128,128,255]);
  await choose("alpha");await set("Color amount %",50);
  await pixel(112,[128,128,255]);
  await choose("none");await pixel(112,[0,0,255]);
  await choose("advanced");
  await set("Red offset",400);await set("Blue multiplier %",0);
  await set("Alpha offset",30);
  await pixel(112,[255,0,0]);
  const clean=await save();
  await jump("card",1);
  await choose("tint");
  await set("Color amount %",100);
  await jump("card",3);await pixel(32,[128,0,128]);
  await click("projects");await upload(clean);
  await jump("card",5);
  await choose("tint");
  await set("Tint color","#00ff00");
  await set("Color amount %",100);
  await pixel(32,[0,255,0]);
  await jump("card",3);await pixel(32,[0,128,128]);
  await jump("card",1);
  await choose("tint");
  await set("Color amount %",100);
  await choose("advanced");
  await pixel(32,[255,0,0]);
  await jump("card",3);await pixel(32,[128,128,0]);
  const stored=await save();
  const first=stored.scene.symbols.app.children[0];
  assert.deepEqual(pose(first,3).colorEffect.values,[0,0,0,100,127.5,127.5,0,0]);
  await jump("card",5);await choose("none");
  await jump("card",3);await pixel(32,[128,0,128]);
  await click("undo");
  await click("projects");await upload(stored);await jump("card",3);
  await pixel(32,[128,128,0]);
  await page.locator("#surface").click({position:{x:5,y:5}});
  const svg=await readFile(await(await download("svgExport")).path(),"utf8");
  assert.match(svg,/feComponentTransfer/);
  assert.match(svg,/Positive alpha offsets/);
  await click("projects");
}
