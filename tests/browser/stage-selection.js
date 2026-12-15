import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
export async function checkStageSelection(page,upload,click,download){
  const children=[32,112,192,272,352].map((x,i)=>({name:"tile"+i,symbol:"tile",x,y:80}));
  children[3].locked=true;
  children[4].hidden=true;
  await upload({name:"Pick",actions:{},scene:{version:1,width:440,height:240,fps:24,root:"app",symbols:{
    app:{frames:3,children},
    tile:{kind:"rect",fill:"#ff0000",frames:1,w:48,h:48,art:[["rect",0,0,48,48,"#ff0000"]]},
  }},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const tool=(name)=>page.click('[data-tool="'+name+'"]');
  const move=async(x,y)=>{
    const b=await page.locator("#surface").boundingBox();
    await page.mouse.move(b.x+x*b.width/440,b.y+y*b.height/240);
  };
  const drag=async(a,...pts)=>{
    await move(...a);await page.mouse.down();
    for(const q of pts)await move(...q);
    await page.mouse.up();
  };
  const selected=async count=>{
    const path=await page.locator("#selectionOverlay path").getAttribute("d");
    assert.equal((path?.match(/M/g)??[]).length,count);
  };
  await click("alignObjects");
  assert.match(await page.textContent("#note"),/Select visible/);
  await tool("marquee");
  await drag([12,94],[181,103]);
  await selected(2);
  await drag([48,96],[64,120]);
  await selected(2);
  const saved=JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  assert.deepEqual(saved.scene.symbols.app.children.map(c=>[c.x,c.y]),[[48,104],[128,104],[192,80],[272,80],[352,80]]);
  await click("undo");
  await page.keyboard.press("l");
  await drag([12,45],[97,45],[96,148],[8,155],[12,45]);
  await selected(1);
  await tool("marquee");
  await page.keyboard.down("Shift");
  await drag([128,89],[139,112]);
  await page.keyboard.up("Shift");
  await selected(2);
  await click("convert");
  assert.equal(await page.locator("#members input:checked").count(),2);
  await page.keyboard.press("Escape");
  await tool("lasso");
  await page.keyboard.down("Alt");
  for(const xy of [[172,50],[424,50],[424,185],[172,185]]){
    await move(...xy);await page.mouse.down();await page.mouse.up();
  }
  await page.keyboard.up("Alt");
  await page.keyboard.press("Enter");
  await selected(1);
  await tool("lasso");
  await move(22,22);await page.mouse.down();await move(160,60);
  await page.dispatchEvent("#surface","pointercancel");await page.mouse.up();
  await selected(0);
  await tool("lasso");await move(220,40);await page.keyboard.down("Alt");
  await page.mouse.down();await page.mouse.up();await page.keyboard.up("Alt");
  await page.keyboard.press("Escape");await selected(0);
  await tool("marquee");await drag([280,16],[320,60]);await selected(0);
  await tool("marquee");await drag([16,45],[260,157]);
  const align=async (mode,stage)=>{
    await click("alignObjects");
    await page.selectOption("#alignChoice",mode);
    await page.locator("#alignStage").setChecked(stage);
    await click("alignApply");
    return JSON.parse(await readFile(await(await download("save")).path(),"utf8")).scene.symbols.app.children.slice(0,3);
  };
  assert.deepEqual((await align("x-space",true)).map(p=>p.x),[0,196,392]);
  assert.deepEqual((await align("y-0.5",false)).map(p=>p.y),[80,80,80]);
  assert.deepEqual((await align("y-1",true)).map(p=>p.y),[192,192,192]);
  await tool("marquee");await drag([5,200],[22,225]);
  await click("alignObjects");
  await page.selectOption("#alignChoice","y-space");
  await click("alignApply");
  assert.match(await page.textContent("#alignMessage"),/two or more/);
  await page.click("#alignDialog [data-close]");
  await tool("lasso");await move(80,20);await page.mouse.down();await move(120,145);
  await page.keyboard.press("Escape");await page.mouse.up();
  await selected(0);
  await click("projects");
}
