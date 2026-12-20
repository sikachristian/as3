import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function checkImageSequence(page, upload, click, download) {
  const project = {name:"Drawings",actions:{},scene:{
    version:1, width:160,height:80,fps:12,root:"app",symbols:{
      app:{frames:2,art:[["rect",0,0,160,80,"#ffffff"]],children:[]}}},
    main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"};
  await upload(project);
  const raw = await page.evaluate(()=>["red","blue"].map((color,i)=>{
    const c=document.createElement("canvas");
    c.width=32;c.height=16;
    const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,32,16);
    return c.toDataURL(i?"image/jpeg":"image/png").split(",")[1];
  }));
  const choose = (...names) => page.setInputFiles("#imageFile",names.map((name,i)=>({
    name,mimeType:i?"image/jpeg":"image/png",buffer:Buffer.from(raw[i%2],"base64"),
  })));
  const save=async()=>JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  const submit=async()=>{
    await click("sequenceApply");
    await page.waitForSelector("#sequenceApply:enabled",{state:"attached"});
  };
  const msg=async(fragment)=>page.locator("#note").filter({hasText:fragment}).waitFor({state:"attached"});
  const pngHeader=(w,h,suffix=0)=>{
    const bytes=Buffer.alloc(25);
    Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).copy(bytes);
    bytes.writeUInt32BE(w,16);bytes.writeUInt32BE(h,20);bytes[24]=suffix;
    return bytes;
  };
  await page.evaluate(()=>{
    window.bitmapDecodeCalls=0;
    window.originalBitmapDecoder=window.createImageBitmap;
    window.createImageBitmap=(...args)=>{
      window.bitmapDecodeCalls++;
      return window.originalBitmapDecoder(...args);
    };
  });
  await page.setInputFiles("#imageFile",{
    name:"oversized.png",mimeType:"image/png",buffer:pngHeader(8193,1),
  });
  await msg("8,192");
  assert.equal(await page.evaluate(()=>window.bitmapDecodeCalls),0);
  const aggregate=structuredClone(project);
  for(let i=0;i<5;i++) aggregate.scene.symbols["image"+i]={
    kind:"bitmap",frames:1,w:1,h:1,title:"Image "+i,
    bitmap:pngHeader(8000,4000,i).toString("base64"),
  };
  async function rejectedOpen(action, message) {
    const event = page.waitForEvent("dialog");
    const opening = action();
    const dialog = await event;
    const text = dialog.message();
    await dialog.accept();
    await opening;
    assert.match(text, message);
  }
  await rejectedOpen(() => upload(aggregate), /128 megapixels/);
  await rejectedOpen(() => page.evaluate(() => {
    const input = document.getElementById("file");
    const files = new DataTransfer();
    files.items.add(new File(["{}"], "too-large.as3studio"));
    input.files = files.files;
    Object.defineProperty(input.files[0], "size", { value: 64*1024*1024 + 1 });
    input.dispatchEvent(new Event("change"));
  }), /under 64 MiB/);
  await page.setInputFiles("#imageFile", Array.from({length: 5}, (_, i) => ({
    name: "large" + i + ".png", mimeType: "image/png", buffer: pngHeader(8000,4000,i),
  })));
  await submit();
  assert.match(await page.innerText("#sequenceError"), /128 megapixels/);
  await page.keyboard.press("Escape");
  await choose("held1.png","held2.jpg");
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      File.prototype.arrayBuffer = read;
      document.getElementById("sequenceDialog").close();
      return read.call(this);
    };
  });
  await submit();
  assert.equal(await page.evaluate(()=>window.bitmapDecodeCalls),0);

  // Opening a damaged project must release earlier decodes and leave the
  // previous project's timeline available.
  await page.evaluate(() => {
    window.released = 0;
    window.createImageBitmap = async () => {
      if (window.bitmapDecodeCalls++) throw Error("Decode failed");
      return { close() { window.released++; } };
    };
  });
  const partial = structuredClone(project);
  partial.scene.symbols.image = { bitmap: raw[0] };
  partial.scene.symbols.other = { bitmap: raw[1] };
  await rejectedOpen(() => upload(partial), /Decode failed/);
  assert.equal(await page.evaluate(() => window.released), 1);
  await page.evaluate(()=>{
    window.createImageBitmap=window.originalBitmapDecoder;
    delete window.originalBitmapDecoder;
    delete window.bitmapDecodeCalls;
    delete window.released;
  });
  assert.deepEqual(Object.keys((await save()).scene.symbols), ["app"]);

  // Keep existing cache entries and concurrent replacements when one of
  // several new player images fails to decode.
  const rollback = await page.evaluate(async ({scene, keys}) => {
    const {createPlayer} = await import("/player.js");
    keys.forEach((bitmap, i) => {
      const symbol = "pic" + i;
      scene.symbols[symbol] = {frames:1, bitmap, w:1, h:1};
      scene.symbols.app.children.push({name:symbol, symbol});
    });
    const previous = {}, replacement = {};
    const images = new Map([[keys[0], previous]]);
    const decode = window.createImageBitmap;
    let calls = 0, released = 0;
    window.createImageBitmap = async () => {
      if (++calls === 3) {
        images.set(keys[1], replacement);
        throw Error("Decode failed");
      }
      return { close() { released++; } };
    };
    try {
      await createPlayer({
        container: document.createElement("div"),
        project: {scene, link: ({flash}) => flash.display.MovieClip},
        images,
      });
    } catch (error) {
      return [error.message, calls, released, images.size,
        images.get(keys[0]) === previous, images.get(keys[1]) === replacement];
    } finally {
      window.createImageBitmap = decode;
    }
  }, {scene:project.scene, keys:[...raw, pngHeader(1,1).toString("base64"), pngHeader(2,2).toString("base64")]});
  assert.deepEqual(rollback, ["Decode failed", 3, 2, 2, true, true]);
  await choose("bad.png","b.jpg");
  await msg("ending in frame numbers");
  await choose("a01.png","a1.jpg");
  await msg("distinct frame numbers");
  await page.evaluate(()=>{
    const input=document.getElementById("imageFile");
    const files=new DataTransfer();
    for(let i=0;i<1201;i++) files.items.add(new File(["x"],i+".png"));
    input.files=files.files;input.dispatchEvent(new Event("change"));
  });
  await msg("at most 1,200");
  await choose("001.png","5000.jpg");
  await submit();
  assert.match(await page.innerText("#sequenceError"),/Skip gaps/);
  await page.selectOption("#sequenceGaps","compact");
  await page.check("#sequenceLibrary");
  await submit();
  let data=(await save()).scene;
  assert.equal(data.symbols.app.children.length,0);
  assert.equal(Object.values(data.symbols).find(d=>d.title==="Sequence").frames,2);
  await click("undo");
  await page.setInputFiles("#imageFile",[
    {name:"bad1.png",mimeType:"image/png",buffer:Buffer.from(raw[0],"base64")},
    {name:"bad2.png",mimeType:"image/png",buffer:Buffer.from("damaged")},
  ]);
  await submit();
  assert((await page.textContent("#sequenceError")).length>0);
  await page.keyboard.press("Escape");
  assert.equal(Object.keys((await save()).scene.symbols).length,1);
  for(const mode of ["cancel","huge","edit"]) {
    await choose("run2.png","run3.jpg");
    await page.evaluate((mode)=>{
      const original=window.createImageBitmap;
      window.createImageBitmap=async(...args)=>{
        window.createImageBitmap=original;
        if(mode==="cancel")document.getElementById("sequenceDialog").close();
        if(mode==="huge")return {width:20000,height:10000,close(){}};
        if(mode==="edit"){
          const label=document.getElementById("label");
          label.value="changed";label.dispatchEvent(new Event("change"));
        }
        return original(...args);
      };
    },mode);
    await submit();
    if (mode!=="cancel") {
      assert.match(await page.innerText("#sequenceError"),mode==="huge"?/128 megapixels/:/Timeline changed/);
      await page.keyboard.press("Escape");
    }
    assert.equal(Object.keys((await save()).scene.symbols).length,1);
  }
  await page.fill("#frame","2");
  await page.press("#frame","Tab");
  await choose("walk11.png","walk9.jpg");
  await page.uncheck("#sequenceLibrary");
  await page.check("#sequenceFit");
  await page.selectOption("#sequenceGaps","hold");
  await submit();
  const saved=await save();
  data=saved.scene;
  const app=data.symbols.app;
  const clip=data.symbols[app.children[0].symbol];
  assert.equal(app.frames,4);
  assert.deepEqual(app.children[0].show,[2,4]);
  assert.deepEqual(clip.children.map(c=>c.show),[[1,2],[3,3]]);
  assert.deepEqual(clip.children.map(c=>data.symbols[c.symbol].title),["walk9.jpg","walk11.png"]);
  assert.equal(clip.w,160);
  await click("projects");
  await upload(saved);
  const pixel=async(n)=>{
    await page.fill("#frame",String(n));
    await page.press("#frame","Tab");
    return page.locator("#art canvas").last().evaluate(c=>Array.from(c.getContext("2d").getImageData(5,5,1,1).data));
  };
  assert((await pixel(3))[2]>240 && (await pixel(3))[0]<15);
  assert((await pixel(4))[0]>240 && (await pixel(4))[2]<15);
  await choose("draw4.png","draw2.jpg");
  await page.uncheck("#sequenceFit");
  await page.selectOption("#sequenceGaps","blank");
  await submit();
  const blank=Object.values((await save()).scene.symbols).find(d=>d.title==="draw");
  assert.equal(blank.w,32);
  assert.deepEqual(blank.children.map(c=>c.show),[[1,1],[3,3]]);
  await click("projects");
}
