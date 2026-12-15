import assert from "node:assert/strict";
export async function checkRealtime(page,upload,click){
  await upload({name:"Transport clock",actions:{},scene:{
    version:1,width:160,height:100,fps:24,root:"main",symbols:{
      main:{frames:12,children:[{name:"box",symbol:"tile"}]},
      tile:{frames:1,art:[["rect",0,0,20,20,"#00ff00"]]},
    },
  },main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"});
  const control=async name=>{
    await page.click("#play",{button:"right"});
    await page.getByRole("button",{name,exact:true}).click();
  };
  await control("Keep real time");
  const cell=n=>page.getByTitle("box · "+n,{exact:true});
  await cell(3).click();
  await cell(7).click({modifiers:["Shift"]});
  await click("loopFrames");
  const run=async (once,delays)=>page.evaluate(({once,delays})=>{
    const original = window.setInterval;
    let now=0, pulse;
    performance.now=()=>now;
    window.setInterval=fn=>{pulse=fn;return -1;};
    const button=document.getElementById("play");
    try{
      if(once) {
        button.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true}));
        document.querySelector('[aria-label="Playback controls"] button').click();
      } else button.click();
      const frames=delays.map(t=>{
        now=t;
        pulse();
        return +document.getElementById("frame").value;
      });
      return [frames, button.textContent];
    }finally{
      if (button.textContent.includes("Pause")) button.click();
      window.setInterval=original;
      delete performance.now;
    }
  },{once,delays});
  await cell(3).click();
  assert.deepEqual((await run(false,[12,42,167,292,1000]))[0],[3,4,7,5,7]);
  await cell(3).click();
  const [frames,label]=await run(true,[84,500]);
  assert.deepEqual(frames,[5,7]);
  assert.match(label,/Play/);
  await control("Show every frame");
  await cell(3).click();
  assert.deepEqual((await run(false,[84,500]))[0],[4,5]);
  await click("projects");
}
