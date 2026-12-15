import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { reveal } from "./inspector.js";

export async function checkVideoControls(page, upload, click, download) {
  const png = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
  const scene = {
    version: 1, width: 320, height: 240, fps: 6, root: "app",
    symbols: {
      app: {frames: 4, art: [["rect",0,0,320,240,"#123456"]],
        children: [{name:"film",symbol:"video",sync:"once"}]},
      video: {title:"Clip",kind:"video",video:[png,png,png,png],w:240,h:120,frames:4},
    },
  };
  await upload({scene, name:"Player", actions:{},
    main:"package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }"});
  await page.locator(".layerHead").getByText("film",{exact:true}).click();
  const set = async (label, value) =>
    (await reveal(page,page.getByLabel(label,{exact:true}))).selectOption(value);
  await set("Video controls","dark");
  await set("Video start","paused");
  await set("Video controls","light");
  await set("Video controls","");
  await set("Video controls","dark");
  await set("Video start","paused");
  const saved = JSON.parse(await readFile(await (await download("save")).path(),"utf8"));
  const placement = saved.scene.symbols.app.children[0];
  assert.deepEqual(placement.player, {skin:"dark", start:"paused"});
  assert(!placement.sync);
  const result = await page.evaluate(async (scene) => {
    const {createPlayer}=await import("/player.js");
    const children=scene.symbols.app.children;
    children.push({name:"second",symbol:"video",player:{skin:"light",start:"once"}});
    children.push({name:"third",symbol:"video",player:{skin:"hidden",start:"loop"}});
    const container=document.createElement("div");
    const player=await createPlayer({container,autoplay:true,
      project:{scene,link:({flash})=>flash.display.MovieClip}});
    try {
      const bar=container.querySelector('[role="group"]');
      const seek=bar.querySelector("input"), button=bar.querySelector("button");
      const {film,second,third}=player.root;
      const states=[film.isPlaying,second.isPlaying,third.isPlaying];
      let done=0;
      second.addEventListener("complete",()=>done++);
      button.click();
      player.step();
      button.click();
      states.push(film.currentFrame,film.isPlaying);
      seek.value=4;
      seek.dispatchEvent(new globalThis.Event("input"));
      button.click();
      states.push(film.currentFrame,film.isPlaying);
      for(let i=0;i<3;i++) player.step();
      states.push(done,second.isPlaying,third.currentFrame,container.querySelectorAll('[role="group"]').length);
      player.root.removeChild(film);
      player.redraw();
      states.push(bar.style.display);
      return states;
    } finally {
      player.destroy();
    }
  }, saved.scene);
  assert.deepEqual(result,[false,true,true,2,false,1,true,1,false,1,2,"none"]);
  const movie=await download("publish");
  await movie.saveAs("coverage/video-controls.html");
  const offline=await page.context().browser().newPage();
  try {
    await offline.goto(pathToFileURL("coverage/video-controls.html").href);
    const seek=offline.getByLabel("Seek video");
    await seek.waitFor({timeout:5000});
    assert.equal(await seek.inputValue(),"1");
    await offline.getByLabel("Play video").click();
    await offline.getByLabel("Play video").waitFor({timeout:5000});
    assert.equal(await seek.inputValue(),"4");
  } finally {await offline.close();}
  await click("projects");
  const still = saved.scene.symbols.video;
  still.frames = 1;
  still.video = [png];
  await upload(saved);
  await page.locator(".layerHead").getByText("film", {exact:true}).click();
  assert.equal(await page.getByLabel("Video controls", {exact:true}).count(), 0);
  await click("projects");
}
