import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
export async function checkGIF(page,upload,click,download) {
  const scene={version:1,width:81,height:41,root:"app",fps:12,symbols:{
    app:{frames:2,art:[["rect",0,0,81,41,"#ffffff"]],cues:{1:440},children:[
      {name:"square",symbol:"tile",keys:{1:{visible:true,x:0,y:0},2:{visible:true,x:40,y:0}}},
    ]},
    tile:{frames:1,w:20,h:20,art:[["rect",0,0,20,20,"#ff0000"]]},
  }};
  const project={scene,name:"GIF",actions:{},main:"package {import flash.display.MovieClip;public class Main extends MovieClip{public function Main(){}}}"};
  await upload(project);
  const open=async()=>{
    await page.click("#exportMp4",{button:"right"});
    await page.selectOption("#movieFormat","gif");
    assert(await page.locator("#movieSound").isHidden());
    assert(await page.locator("#gifLoop").isChecked());
    await page.fill("#movieFirst","2");
    await page.fill("#movieCount","4");
  };
  for(const transparent of [true,false]){
    await open();
    if(transparent)await page.check("#gifAlpha");
    else await page.uncheck("#gifLoop");
    const file=await download("movieRender");
    assert.match(file.suggestedFilename(),/\.gif$/);
    const dest=await file.path(),bytes=await readFile(dest);
    assert.equal(bytes.subarray(0,6).toString(),"GIF89a");
    assert.equal(bytes.includes("NETSCAPE2.0"),transparent);
    const result=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",dest]));
    assert.equal(result.streams.length,1);
    const [video]=result.streams;
    assert.equal(video.nb_frames,"4");
    assert.ok(Math.abs(Number(video.duration)-4/12)<0.02);
    const raw=execFileSync("ffmpeg",["-v","error","-i",dest,"-fps_mode","passthrough","-pix_fmt","rgba","-f","rawvideo","-"]);
    assert.equal(raw.length,4*81*41*4);
    for(let n=0;n<4;n++){
      const sample=x=>raw.subarray((81*41*n+81*5+x)*4,(81*41*n+81*5+x)*4+4);
      const box=sample(n%2?5:45),blank=sample(n%2?45:5);
      assert.deepEqual([...box],[255,0,0,255]);
      if(transparent)assert.equal(blank[3],0);
      else assert.deepEqual([...blank],[255,255,255,255]);
    }
  }
  await click("projects");
  scene.fps=60;
  await upload(project);
  await open();
  await click("movieRender");
  assert.match(await page.innerText("#note"),/Reduce the GIF/);
  await click("projects");
}
