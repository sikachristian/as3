import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pose, easeAt } from "../../packages/runtime/index.js";
import { reveal } from "./inspector.js";

export async function checkMultiEase(page, upload, click, download) {
  const children = ["first", "second"].map((name, i) => ({
    name,
    symbol: "tile",
    keys: {
      1: {
        x: 20,
        y: 30 + 80 * i,
        rotation: 0,
        alpha: 1,
        tween: true,
        visible: true,
      },
      9: { x: 180, y: 30 + 80 * i, rotation: 80, alpha: 0.2, visible: true },
    },
  }));
  const scene = {
    version: 1,
    width: 320,
    height: 220,
    fps: 24,
    root: "app",
    symbols: {
      app: { frames: 9, art: [["rect", 0, 0, 320, 220, "#ffffff"]], children },
      tile: {
        frames: 1,
        w: 16,
        h: 16,
        art: [["rect", 0, 0, 16, 16, "#3f86db"]],
      },
    },
  };
  await upload({
    name: "Easing handles",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const control = (label) => page.getByLabel(label, { exact: true });
  const set = async (label, value) => {
    const field = await reveal(page, control(label));
    await field.fill(String(value));
    await field.press("Tab");
  };
  const select = async (label, value) =>
    (await reveal(page, control(label))).selectOption(value);
  const button = (name) => page.getByRole("button", { name, exact: true, includeHidden: true });
  const cell = (name, f) => page.getByTitle(name + " · " + f, { exact: true });
  const graph = page.locator("#properties canvas.curve");
  await cell("first", 1).click();
  await select("Motion channel", "x");
  await select("Channel curve", "custom");
  const drag = async (x, y, dx, dy, cancel = false) => {
    await graph.scrollIntoViewIfNeeded();
    const b = await graph.boundingBox();
    const at = (u, v) =>
      page.mouse.move(b.x + (u * b.width) / 360, b.y + (v * b.height) / 180);
    await at(x, y);
    await page.mouse.down();
    await at(x + dx, y + dy);
    if (cancel) await graph.dispatchEvent("pointercancel");
    await page.mouse.up();
  };
  const preset = [0.25, 0.1, 0.25, 1];
  const key=async()=> (await save()).scene.symbols.app.children[0].keys[1];
  const curve=async()=> (await key()).curves.x;
  const compare=(actual,expected)=>assert.ok(Math.abs(actual-expected)<0.000001,actual+" != "+expected);
  const action=async name=>(await reveal(page,button(name))).click();
  await action("Split curve 1");
  const split=await curve();
  assert.equal(split.length,10);
  for(let i=0;i<=80;i++) compare(easeAt(split,i/80),easeAt(preset,i/80));
  await set("Curve point 1 time",0.45);
  await set("Curve point 1 value",0.75);
  await set("Time 3",0.15);
  const edited=await curve();
  compare(edited[6],0.45);
  compare(easeAt(edited,0.45),0.75);
  await action("Split curve 2");
  await set("Curve point 2 time",0.85);
  await set("Curve point 2 value",0.2);
  const triple=await curve();
  compare(easeAt(triple,0.85),0.2);
  assert.equal(triple.length,16);
  await drag(10+340*0.85,170-160*0.2,-30,-20);
  const changed=await curve();
  assert.ok(changed[10]<0.81 && changed[11]>0.26);
  await action("Reverse curve");
  const reverse=await curve();
  for(let i=0;i<=80;i++) compare(easeAt(reverse,i/80),1-easeAt(changed,1-i/80));
  await action("Apply curve to all");
  assert.deepEqual((await key()).ease,reverse);
  const panel=page.locator('details[aria-label="Motion presets"]');
  await reveal(page,panel);
  if (!await panel.evaluate(el=>el.open)) await panel.locator("summary").click();
  await panel.getByLabel("Motion preset name").fill("Double bend");
  await panel.getByRole("button",{name:"Save preset"}).click();
  assert.equal(await panel.getByLabel("Motion preset",{exact:true}).inputValue(),"Double bend");
  const file=page.waitForEvent("download");
  await panel.getByRole("button",{name:"Export XML"}).click();
  const xml=await readFile(await (await file).path(),"utf8");
  const [picker]=await Promise.all([page.waitForEvent("filechooser"),panel.getByRole("button",{name:"Import XML"}).click()]);
  await picker.setFiles({name:"curve.xml",mimeType:"text/xml",buffer:Buffer.from(xml.replace("Double bend","Recovered"))});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll("option")).some(o=>o.value==="Recovered"));
  await action("Remove curve point 1");
  assert.equal((await key()).ease.length,10);
  await click("undo");
  const restored=await save();
  await click("projects");
  await upload(restored);
  await cell("first",5).click();
  const sample=pose(restored.scene.symbols.app.children[0],5);
  compare(sample.x,20+160*easeAt(reverse,0.5));
  assert.ok(Math.abs(Number(await control("X").inputValue())-sample.x)<0.01);
  await click("projects");
}
