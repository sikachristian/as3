import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { wave } from "../audio.js";
import { publishAudio } from "../../tools/publish-audio.js";

export async function checkPublishAudio(page,upload,click,download){
  const bytes=wave().toString("base64");
  const event={id:"bell",mode:"event",start:0,end:1,plays:1,volume:1};
  const scene={version:1,width:160,height:90,fps:12,root:"main",
    symbols:{main:{frames:12,children:[],art:[],cues:{
      1:{...event,mode:"stream"},6:event,9:{...event,mode:"stop"},
    }}},
    sounds:{bell:{name:"Bell.wav",bytes,duration:1},other:{name:"Spare.wav",bytes,duration:1}},
  };
  await upload({scene,actions:{},name:"Sound profiles",main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const open=async()=>{
    await page.click("#publish");
    await page.locator("#publishSound").evaluate(el=>el.open=true);
  };
  const set=(name,profile)=>page.getByLabel(name,{exact:true}).selectOption(profile);
  await open();
  await set("Event audio","balanced");
  await set("Stream audio","voice");
  await set("Override Bell.wav","high");
  await set("Override Bell.wav","");
  await set("Override Spare.wav","source");
  const html=await readFile(await(await download("confirmpublish")).path(),"utf8");
  const js=Buffer.from(html.split("data:text/javascript;base64,")[1].split('"')[0],"base64").toString();
  const saved=JSON.parse(await readFile(await(await download("save")).path(),"utf8"));
  assert.equal(saved.scene.sounds.bell.bytes,bytes);
  assert.equal(saved.audioProfiles.stream,"voice");
  const dir=await mkdtemp(join(tmpdir(),"studio-audio-"));
  try{
    await publishAudio(scene,saved.audioProfiles,dir);
    const sound=scene.sounds.bell;
    for (const [data,rate,channels] of [[sound.bytes,44100,2],[sound.streamBytes,22050,1]]){
      assert(js.includes(data));
      const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-of","json","-show_streams","pipe:0"],{input:Buffer.from(data,"base64")}));
      assert.equal(+probe.streams[0].sample_rate,rate);
      assert.equal(probe.streams[0].channels,channels);
    }
    assert.equal(scene.sounds.other.bytes,bytes);
    const streamChannels=await page.evaluate(async scene=>{
      const {createPlayer}=await import("/player.js");
      const channels=[];
      const original=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        channels.push(this.buffer.numberOfChannels);
        return original.apply(this,args);
      };
      const container=document.createElement("div");
      const player=await createPlayer({container,
        project:{scene,link:({flash})=>flash.display.MovieClip}});
      player.setMuted(true);
      player.play();
      container.firstElementChild.click();
      player.root.gotoAndPlay(2);
      player.step();
      player.destroy();
      AudioBufferSourceNode.prototype.start=original;
      return channels;
    },scene);
    assert(streamChannels.includes(1),JSON.stringify(streamChannels));
  }finally{await rm(dir,{recursive:true,force:true});}
  await open();
  assert.equal(await page.getByLabel("Override Spare.wav",{exact:true}).inputValue(),"source");
  await set("Event audio","source");
  await set("Stream audio","source");
  await set("Override Spare.wav","");
  await download("confirmpublish");
  await click("projects");
}
