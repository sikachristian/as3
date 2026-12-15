import assert from "node:assert/strict";

// Independent clips continue through a blank exposure. A synchronized
// Graphic reappears at the offset dictated by its parent frame.
export async function checkLinearExport(page) {
  const results = await page.evaluate(async () => {
    const { createPlayer } = await import("/player.js");
    const colors = ["#ff1100", "#0000ff", "#00ffaa", "#997700"];
    const scene = { version:1, width:60, height:24, fps:24, root:"stage", symbols:{
      stage:{ frames:7, children:[
        {symbol:"clock", name:"run", show:[2,6]},
        {symbol:"clock", name:"held", x:20, sync:"loop", start:2, show:[3,7]},
        {symbol:"box", name:"box", x:40, sync:"once", show:[4,7]},
      ] },
      box:{frames:4, children:[{symbol:"clock",name:"turn",sync:"loop",start:3}]},
      clock:{frames:4, children:colors.map((_,i) => ({
        symbol:"swatch"+i,name:"paint"+i,show:[i+1,i+1],
      }))},
      ...Object.fromEntries(colors.map((ink,i) => ["swatch"+i,{
        frames:1, w:20, h:20, art:[["rect",0,0,20,20,ink]],
      }])),
    }};
    async function play(linearExport) {
      const container = document.createElement("div");
      const player = await createPlayer({
        linearExport, container,
        project:{scene,link:({flash})=>flash.display.MovieClip},
      });
      try {
        const canvas=container.querySelector("canvas");
        const ctx=canvas.getContext("2d");
        const frames=[];
        for (let i=0;i<28;i++) {
          if (i) player.step();
          frames.push(ctx.getImageData(0,0,canvas.width,canvas.height).data);
        }
        return frames;
      } finally { player.destroy(); }
    }
    const standard=await play(false), fast=await play(true);
    return {
      different:fast.flatMap((pixels,i)=>pixels.some((n,j)=>n!==standard[i][j])?[i+1]:[]),
      unique:new Set(fast.map(data=>data.join())).size,
    };
  });
  assert.deepEqual(results.different,[]);
  assert(results.unique >= 14);
}
