import {pose} from "../../packages/runtime/index.js";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

export async function checkExposures(page,upload,click,download){
  const children=[20,80,140,200].map((x,i)=>({name:"tile"+i,symbol:"tile",x,y:40,pivotX:i+1}));
  children[3].locked=true;
  const project={name:"Exposures",actions:{},scene:{version:1,width:280,height:180,fps:12,root:"app",symbols:{
    app:{frames:3,children},
    tile:{kind:"rect",fill:"#ff0000",frames:1,w:40,h:40,art:[["rect",0,0,40,40,"#ff0000"]]},
  }},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"};
  const select=async()=>{
    await page.getByTitle("tile0 · 2",{exact:true}).click();
    await page.click('[data-tool="marquee"]');
    const b=await page.locator("#surface").boundingBox();
    const move=(x,y)=>page.mouse.move(b.x+x*b.width/280,b.y+y*b.height/180);
    await move(5,10);await page.mouse.down();await move(255,110);await page.mouse.up();
    await click("alignObjects");
    await page.locator("#alignDialog details").evaluate(el=>el.open=true);
  };
  const save=async()=>JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  const run=async n=>{
    await page.fill("#holdDrawing",String(n));
    await click("sequenceDrawings");
  };
  await upload(project);
  await select();
  for(const n of [0,1.5,1000]){
    await run(n);
    assert.match(await page.innerText("#alignMessage"),/whole frames/);
  }
  await run(2);
  const saved=await save();
  const app=saved.scene.symbols.app;
  assert.equal(app.frames,7);
  assert.deepEqual(app.children.map(p=>p.show),[[2,3],[4,5],[6,7],undefined]);
  assert.deepEqual(app.children.map(p=>p.pivotX),[1,2,3,4]);
  await click("undo");
  assert.equal((await save()).scene.symbols.app.frames,3);
  await select();
  await page.check("#reverseDrawings");
  await run(1);
  assert.deepEqual((await save()).scene.symbols.app.children[2].show,[2,2]);
  await click("projects");
  await upload(saved);
  const reopened=(await save()).scene.symbols.app;
  await checkHeldFrames(page);
  for(let i=2;i<=7;i++){
    const visible=reopened.children.filter(p=>!p.locked && pose(p,i).visible);
    assert.deepEqual(visible.map(p=>p.name),["tile"+Math.floor((i-2)/2)]);
  }
  await click("projects");
  children[1].keys={1:{visible:true}};
  await upload(project);
  await select();
  await run(2);
  assert.match(await page.innerText("#alignMessage"),/unkeyed/);
  await page.locator("#alignDialog [data-close]").first().click();
  await click("projects");

  // Virtual rows must pick up the current playhead on mount and keep
  // following it when the user seeks after scrolling.
  project.scene.symbols.app = {
    frames: 410,
    children: Array.from({ length: 100 }, (_, i) => ({
      name: "tile" + i, symbol: "tile", x: i, y: 40,
    })),
  };
  await upload(project);
  const rows = page.locator("#rows");
  const seek = async (frame) => {
    await page.fill("#frame", String(frame));
    await page.press("#frame", "Tab");
  };
  await seek(3);
  await rows.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const last = rows.locator('.track[data-index="99"]');
  await last.locator(":scope > :nth-child(4).active").waitFor({ state: "attached" });
  await seek(6);
  assert.equal(await last.locator(":scope > :nth-child(4).active").count(), 0);
  assert.equal(await last.locator(":scope > :nth-child(7).active").count(), 1);
  await rows.evaluate(el => { el.scrollTop = 0; });
  await rows.locator('.track[data-index="0"] > :nth-child(7).active').waitFor({ state: "attached" });
  await click("projects");

  // Tall projects can be virtualized well below the wide-sheet budget.
  project.scene.symbols.app.frames = 96;
  await upload(project);
  const first = rows.locator('.track[data-index="0"] > button');
  await first.first().waitFor({ state: "attached" });
  assert.equal(await last.locator(":scope > button").count(), 0);
  await rows.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await first.first().waitFor({ state: "detached" });
  await page.getByTitle("tile99 · 8", { exact: true }).click();
  assert.equal(await page.inputValue("#frame"), "8");
  await click("projects");
}

// Advance the real editor timer through held drawings, switches and a wrap.
// The playhead must keep moving even when the canvas needs no new paint.
async function checkHeldFrames(page) {
  await page.fill("#frame", "1");
  await page.press("#frame", "Tab");
  await page.waitForSelector("#art canvas");
  const frames = await page.evaluate(() => {
    const canvas = document.querySelector("#art canvas");
    const ctx = canvas.getContext("2d");
    const play = document.getElementById("play");
    const original = window.setInterval;
    const clear = ctx.clearRect;
    let tick, paints = 0;
    const samples = [];
    ctx.clearRect = function (...args) {
      paints++;
      clear.apply(this, args);
    };
    window.setInterval = (fn) => {
      tick = fn;
      return -1;
    };
    try {
      play.click();
      for (let i = 0; i < 7; i++) {
        tick();
        const visible = [40, 100, 160].map((x) => {
          const [r, g, b, a] = ctx.getImageData(
            x * devicePixelRatio, 60 * devicePixelRatio, 1, 1,
          ).data;
          return r === 255 && g === 0 && b === 0 && a === 255;
        });
        samples.push([Number(document.getElementById("frame").value), paints, ...visible]);
      }
    } finally {
      window.setInterval = original;
      ctx.clearRect = clear;
      play.click();
    }
    return samples;
  });
  assert.deepEqual(frames, [
    [2, 1, true, false, false],
    [3, 1, true, false, false],
    [4, 2, false, true, false],
    [5, 2, false, true, false],
    [6, 3, false, false, true],
    [7, 3, false, false, true],
    [1, 4, false, false, false],
  ]);
}
