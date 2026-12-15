import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function checkLibraryOrganizer(page, upload, click, download) {
  const art = (color) => ({frames:2, w:24, h:16, art:[["rect",0,0,24,16,color]]});
  await upload({name:"Organizer",actions:{},scene:{
    version:1,width:240,height:180,fps:12,root:"app",symbols:{
      app:{frames:2,children:[{symbol:"old",name:"walk",x:5},{symbol:"nest",name:"loop",x:38}]},
      nest:{frames:2,children:[{symbol:"old",name:"inner",x:13}]},
      old:art("#ff0000"), alt:art("#0000ff"), extra:{...art("#009900"),frames:3},
      unused:{...art("#999999"),title:"Test"},
    }}, main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const organize = async () => {
    if(await page.locator("#assets").isHidden()) await click("libraryTab");
    await click("manageAssets");
  };
  const close = () => page.click("#organizer [data-close]");
  const pick = id => page.selectOption("#assetList",id);
  const save = async () => JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  await organize();
  await page.selectOption("#assetSort","Uses");
  assert.equal(await page.locator("#assetList option").first().getAttribute("value"),"old");
  await pick("nest");
  assert.equal(await page.innerText("#assetUses"),"1 placement");
  await pick("old");
  assert.equal(await page.innerText("#assetUses"),"2 placements");
  assert.equal(await page.isDisabled("#assetRemove"),true);
  assert.deepEqual(await page.locator("#assetSwap option").evaluateAll(os=>os.map(o=>o.value)),["alt","unused"]);
  await page.locator("#assetFrame").press("End");
  await page.waitForFunction(()=>document.querySelector("#assetSample canvas")?.getContext("2d").getImageData(32,20,1,1).data[0]===255);
  await page.fill("#assetName","Test");
  await click("assetSave");
  assert.match(await page.innerText("#assetMessage"),/unique/);
  await page.fill("#assetFolder"," Ink / Walk /");
  await click("assetSave");
  await page.selectOption("#assetScope","Ink/Walk");
  assert.equal(await page.locator("#assetList option").count(),1);
  await page.selectOption("#assetSwap","alt");
  await click("assetReplace");
  assert.equal(await page.isDisabled("#assetReplace"),true);
  await close();
  const saved = await save();
  const {symbols} = saved.scene;
  assert.equal(symbols.old.libraryPath,"Ink/Walk");
  assert.equal(symbols.app.children[0].symbol,"alt");
  assert.deepEqual(symbols.nest.children.map(p=>[p.symbol,p.name,p.x]),[["alt","inner",13]]);
  await click("undo");
  assert.equal((await save()).scene.symbols.nest.children[0].symbol,"old");
  await click("projects");
  saved.scene.symbols.extra.linkage = "Actor";
  saved.scene.symbols.tile = {frames:1,w:1,h:1,bitmap:await page.evaluate(()=>{
    const c = document.createElement("canvas");
    c.width=c.height=1;
    return c.toDataURL().split(",")[1];
  })};
  saved.scene.symbols.texture = {frames:1,w:1,h:1,inlineArt:true,kind:"rect",fill:"#ff0000",
    bitmapFill:{source:"tile",x:0,y:0,w:1,h:1,rotation:0,skew:0}};
  saved.scene.symbols.app.children.push({name:"patch",symbol:"texture"});
  saved.scene.symbols.rig = {frames:1,inlineArt:true,children:[
    {name:"arm",symbol:"alt",ik:{skin:{source:"nest"}}}
  ]};
  saved.scene.symbols.btn = {frames:1,button:"Start"};
  saved.scene.symbols.label = {frames:1,field:"output",text:"Score"};
  saved.scene.symbols.prompt = {frames:1,field:"input"};
  await upload(saved);
  await organize();
  await page.selectOption("#assetScope","/");
  for(const [id, caption] of [["btn","Start"],["label","Score"],["prompt","Input field"]]) {
    await pick(id);
    assert.equal(await page.innerText("#assetSample"),caption);
  }
  await pick("nest");
  assert.match(await page.innerText("#assetUses"),/armature texture/);
  await pick("tile");
  assert.equal(await page.isDisabled("#assetRemove"),true);
  assert.match(await page.innerText("#assetUses"),/bitmap fill/);
  await page.uncheck("#assetSmooth");
  const file = {name:"new.png",mimeType:"image/png",buffer:Buffer.from("broken")};
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"),click("assetUpdate")]);
  await chooser.setFiles(file);
  await page.locator("#assetMessage").filter({hasText:"failed"}).waitFor();
  await page.evaluate(()=>{
    const input = document.querySelector("#assetFile");
    const data = new DataTransfer();
    const f = new File(["1"], "huge.png");
    data.items.add(f);
    input.files=data.files;
    Object.defineProperty(input.files[0],"size",{value:500000000});
    input.dispatchEvent(new Event("change"));
  });
  assert.match(await page.innerText("#assetMessage"),/48 MiB/);
  const updated = await page.evaluate(()=>{
    const c = document.createElement("canvas");
    c.width=16;c.height=32;
    return c.toDataURL().split(",")[1];
  });
  file.buffer=Buffer.from(updated,"base64");
  await page.evaluate(()=>{
    const original = window.createImageBitmap;
    window.createImageBitmap = async (...args)=>{
      window.createImageBitmap=original;
      const bitmap=await original.apply(window,args);
      document.querySelector("#organizer").close();
      return bitmap;
    };
  });
  await page.setInputFiles("#assetFile",file);
  await page.waitForSelector("#organizer",{state:"hidden"});
  await organize();
  await pick("tile");
  assert.equal(await page.innerText("#assetSize"),"1 × 1 px");
  await page.setInputFiles("#assetFile",file);
  await page.locator("#assetSize").filter({hasText:"16 × 32 px"}).waitFor();
  await pick("extra");
  assert.match(await page.innerText("#assetUses"),/Actor/);
  assert.equal(await page.isDisabled("#assetRemove"),true);
  await pick("unused");
  await click("assetRemove");
  await page.selectOption("#assetScope","Ink/Walk");
  await click("assetRemove");
  await close();
  const after = (await save()).scene.symbols;
  assert.equal(after.old,undefined);
  assert.equal(after.tile.bitmap,updated);
  assert.equal(after.tile.smoothing,false);
  assert.equal(after.tile.w,1);
  await click("projects");
  saved.scene.symbols={app:{frames:1,children:[]}};
  await upload(saved);
  await organize();
  assert.match(await page.innerText("#assetMessage"),/No symbols/);
  await close();
  await click("projects");
}
