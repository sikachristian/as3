import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {writePsd} from "ag-psd";
export async function checkPsd(page,upload,click,download) {
  await upload({name:"Artwork",actions:{},scene:{version:1,width:160,height:120,fps:24,root:"app",symbols:{
    app:{frames:2,children:[]}}},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const pixels = (w,h,c) => ({width:w,height:h,data:new Uint8ClampedArray(Array(w*h).fill(c).flat())});
  const imageData=pixels(24,16,[255,0,0,255]);
  const text={text:"Sky",style:{font:{name:"Arial"},fontSize:12,fillColor:{r:4,g:8,b:12}}};
  const source={width:48,height:32,imageData:pixels(48,32,[0,0,255,255]),children:[
    {name:"Under",left:2,top:3,imageData,mask:{left:2,top:3,defaultColor:0,imageData:pixels(8,12,[255,255,255,255])}},
    {name:"Type",opacity:0.5,children:[
      {name:"Caption",imageData,text,blendMode:"multiply"},
      {name:"Skip",hidden:true,imageData},
    ]},
    {name:"Empty"},
  ]};
  const file = (p=source)=>({name:"art.psd",mimeType:"application/octet-stream",buffer:Buffer.from(writePsd(p))});
  const open = async () => {
    await page.setInputFiles("#psdFile",file());
    await page.waitForSelector("#psdDialog[open] #psdApply");
  };
  const apply = async () => {
    await click("psdApply");
    await page.waitForSelector("#psdDialog",{state:"hidden"});
  };
  const save = async()=>JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  const skip = () => page.locator("#psdLayers input").first().uncheck();
  const alert = async (msg)=>page.locator("#note").filter({hasText:msg}).waitFor({state:"attached"});
  if(await page.locator("#assets").isHidden()) await click("libraryTab");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"),click("importPsd")]);
  await chooser.setFiles({...file(),buffer:Buffer.from("bad")});
  await alert("PSD import failed");
  await page.evaluate(()=>{
    const input=document.getElementById("psdFile");
    const transfer=new DataTransfer();
    transfer.items.add(new File(["x"],"large.psd"));
    input.files=transfer.files;
    Object.defineProperty(input.files[0],"size",{value:500000000});
    input.dispatchEvent(new Event("change"));
  });
  await alert("under 48 MiB");
  const depth=file();
  depth.buffer.writeUInt16BE(16,22);
  await page.setInputFiles("#psdFile",depth);
  await alert("8-bit RGB");
  const large=file();
  large.buffer.writeUInt32BE(9000,18);
  await page.setInputFiles("#psdFile",large);
  await alert("8,192 px");
  await page.setInputFiles("#psdFile",file({width:1,height:1,children:Array.from({length:257},()=>({name:"L"}))}));
  await alert("256 layers");
  await page.setInputFiles("#psdFile",file({width:1,height:1,children:[{name:""}]}));
  await page.waitForSelector("#psdDialog[open]");
  assert.equal(await page.inputValue("#psdLayout"),"composite");
  await page.click("#psdDialog [data-close]");
  await open();
  await page.getByLabel("Empty",{exact:true}).check();
  await click("psdApply");
  await page.locator("#psdError").filter({hasText:"No saved pixels"}).waitFor();
  for(const box of await page.locator("#psdLayers input").all()) await box.uncheck();
  await click("psdApply");
  assert.match(await page.innerText("#psdError"),/Select at least/);
  await page.click("#psdDialog [data-close]");
  await open();
  await skip();
  await page.check("#psdEditable");
  await apply();
  let {symbols}= (await save()).scene;
  const layers=symbols[symbols.app.children[0].symbol].children;
  assert.equal(layers.length,2);
  assert.equal(layers[1].blendMode,"multiply");
  assert.equal(layers[0].x,2);
  const caption=symbols[layers[1].symbol];
  assert.equal(caption.text,"Sky");
  assert.equal(caption.ink,"#04080c");
  assert.equal(caption.libraryPath,"art.psd/Type");
  assert.ok(Math.abs(layers[1].alpha-0.5)<0.01);
  const inspect = async bitmap => page.evaluate(async data=>{
    const image = new Image();
    image.src="data:image/png;base64,"+data;
    await image.decode();
    const c=document.createElement("canvas").getContext("2d");
    c.drawImage(image,0,0);
    return [0,16].map(x=>Array.from(c.getImageData(x,0,1,1).data));
  },bitmap);
  assert.deepEqual(await inspect(symbols[layers[0].symbol].bitmap),[[255,0,0,255],[0,0,0,0]]);
  await click("undo");
  await page.fill("#frame","2");
  await page.locator("#frame").press("Tab");
  await open();
  await skip();
  await page.selectOption("#psdLayout","frames");
  await apply();
  symbols=(await save()).scene.symbols;
  assert.deepEqual(symbols[symbols.app.children[0].symbol].children.map(p=>p.show),[[1,1],[2,2]]);
  await click("undo");
  await open();
  await page.selectOption("#psdLayout","composite");
  await apply();
  symbols=(await save()).scene.symbols;
  const composite=symbols[symbols[symbols.app.children[0].symbol].children[0].symbol];
  assert.deepEqual((await inspect(composite.bitmap))[0],[0,0,255,255]);
  await click("undo");
  const huge = {text:"Huge",style:{...text.style,fontSize:2000}};
  await page.setInputFiles("#psdFile",file({...source,children:[{imageData,text:huge}]}));
  await page.check("#psdDialog[open] #psdEditable");
  await click("psdApply");
  await page.locator("#psdError").filter({hasText:"rasterized text"}).waitFor();
  await page.click("#psdDialog [data-close]");
  const bold = {text:"Bold",style:{...text.style,font:{name:"Arial-Bold"}}};
  await page.setInputFiles("#psdFile",file({...source,children:[{imageData,text:bold}]}));
  await page.check("#psdDialog[open] #psdEditable");
  await apply();
  assert.equal(Object.values((await save()).scene.symbols).find(d=>d.text==="Bold").weight,700);
  await click("undo");
  await open();
  await page.evaluate(()=>{
    document.getElementById("psdApply").click();
    document.getElementById("psdDialog").close();
  });
  await page.waitForFunction(()=>document.querySelector("#psdError").textContent.includes("Document changed"));
  await click("projects");
}
