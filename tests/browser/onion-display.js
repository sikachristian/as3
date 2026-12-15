import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
export async function checkOnionDisplay(page,upload,click,download){
  const actor={name:"actor",symbol:"tile",keys:{
    1:{x:10,y:20,tween:true,visible:true},5:{x:130,y:20,visible:true}
  }};
  await upload({name:"Ghost colors",actions:{},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}",
    scene:{version:1,width:160,height:80,root:"app",fps:12,symbols:{
      app:{frames:5,children:[actor,{name:"locked",symbol:"tile",locked:true}]},
      tile:{frames:1,w:16,h:16,art:[["rect",0,0,16,16,"#00ff00"]]},
    }}});
  const open=()=>page.click("#onion",{button:"right"});
  const inspect=async expected=>page.waitForFunction(expected=>{
    const canvas=document.getElementById("ghosts");
    if (!canvas.width || canvas.hidden) return false;
    const ctx=canvas.getContext("2d");
    return expected.every((alpha,i)=>{
      const [r,g,b,a]=ctx.getImageData((18+i*30)*canvas.width/160,28*canvas.height/80,1,1).data;
      return Math.abs(a-alpha)<=1 && (!a || (i<2 ? b>r : r>b) && g<200);
    });
  },expected);
  await page.getByTitle("actor · 3",{exact:true}).click();
  await open();
  await page.check("#onionTint");
  await page.fill("#onionAlpha","60");
  await page.fill("#onionDrop","20");
  await click("onionApply");
  await inspect([102,153,0,153,102]);
  await open();
  await page.check("#onionKeys");
  await click("onionApply");
  await inspect([102,0,0,0,102]);
  const saved=JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  await click("projects");await upload(saved);
  await page.getByTitle("actor · 3",{exact:true}).click();
  await open();
  assert(await page.isChecked("#onionKeys"));
  await page.uncheck("#onionKeys");
  await page.fill("#onionStep","2");
  await click("onionApply");
  await inspect([102,0,0,0,102]);
  await open();
  await page.fill("#onionDrop","60");
  await click("onionApply");
  await inspect([0,0,0,0,0]);
  await open();
  await click("onionReset");
  assert.equal(await page.inputValue("#onionAlpha"),"30");
  assert.equal(await page.isChecked("#onionTint"),false);
  await click("onionApply");
  await click("projects");
}
