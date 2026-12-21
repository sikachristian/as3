// Compare actual canvas pixels and input callbacks in offline AS1 and AS2 builds.
import { compile } from "../../apps/desktop/server.js";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const code = `
stop();
function square(shape,color) {
    shape.beginFill(color,100);
    shape.moveTo(0,0);
    shape.lineTo(18,0);
    shape.lineTo(18,12);
    shape.lineTo(0,12);
    shape.lineTo(0,0);
    shape.endFill();
}
var fg=createEmptyMovieClip("fgShape",30);
var bg=createEmptyMovieClip("bgShape",31);
fg._x=100;
bg._x=110;
square(fg,0xff0000);
square(bg,0x0000ff);
var bounds=fg.getBounds(_root);
trace("bounds",fg._width,fg._height,bounds.xMax,fg.hitTest(bg));
fg.swapDepths(35);
attachMovie("Badge","badgeClip",36,{_x:150});
var still=createEmptyMovieClip("still",37);
still._x=170;
still.loadMovie("demo.png","GET");
var bmp=new BitmapData(20,20,true,0);
bmp.draw(box,new Matrix(1,0,0,1,2,2),new ColorTransform(0,0,1,1,0,255,0));
trace('sample',bmp.getPixel32(3,3).toString(16));
var dst=new BitmapData(20,20,true,0);
var filter=new ColorMatrixFilter();
filter.matrix[9]=-255;filter.matrix[14]=255;
dst.applyFilter(bmp,bmp.rectangle,new Point(0,0),filter);
trace('blue',dst.getPixel32(3,3).toString(16));
attachBitmap(dst,7);
var clip=createEmptyMovieClip("pic",8);
clip._x=25;
var loader=new MovieClipLoader();
var response={};
response.onLoadInit=function(mc){trace("loaded",mc._width,mc._height);};
loader.addListener(response);
loader.loadClip("demo.png",clip);
var copy=BitmapData.loadBitmap("Badge");
trace("embedded",copy.getPixel32(0,0).toString(16));
var data=new LoadVars();
data.onLoad=function(ok){trace("vars",ok,this.name);};
data.load("fields.txt");
var cap=createTextField("caption",11,2,28,180,34);
cap.htmlText="<font color='#ff0000' size='24'><b>ABC</b></font> <i>DE</i>";
var fmt=new TextFormat("Arial",24,0x00ff00,true,false,true);
cap.setTextFormat(4,6,fmt);
trace("rich",cap.text,cap.getTextFormat(0).bold,cap.getTextFormat(4).underline);
var btn=createClassObject(mx.controls.Button,"save",12,{label:"Click",_x:2,_y:75,toggle:true});
btn.addEventListener("click",function(e){trace("clicked",e.target.selected);});
var list=createClassObject(ComboBox,"choices",13,{_x:132,_y:75});
list.addItem({label:"Two",data:2});
list.addItem({label:"One",data:1});
list.addEventListener("change",function(e){trace("choice",e.target.selectedLabel);});
var con=new NetConnection();
con.connect(null);
var stream=new NetStream(con);
var screen=createEmptyMovieClip("screen",14);
screen._x=65;
screen.attachVideo(stream);
stream.onMetaData=function(meta){trace("video",meta.width,meta.height,meta.framerate);};
stream.play("reel.flv");
box.filters=[new ColorMatrixFilter([0,0,0,0,255,0,0,0,0,255,0,0,0,0,0,0,0,0,1,0])];
`;

export async function checkCompiledClassic(browser, folder) {
  for (const v of [1, 2]) {
    const page = await browser.newPage({
      viewport: { width: 320, height: 200 },
    });
    try {
      page.setDefaultTimeout(15000);
      await page.context().setOffline(true);
      const data = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 4;
        c.height = 6;
        const g = c.getContext("2d");
        g.fillStyle = "#ff00ff";
        g.fillRect(0, 0, 4, 6);
        return c.toDataURL().split(",")[1];
      });
      const project = {
        classicFiles: { "demo.png": data, "fields.txt": btoa("name=test") },
        actionScriptVersion: v,
        actions: { 1: code },
        scene: {
          version: 1,
          width: 320,
          height: 200,
          root: "s",
          fps: 24,
          symbols: {
            film: {
              kind: "video",
              title: "reel.flv",
              frames: 2,
              video: [data, data],
              w: 4,
              h: 6,
            },
            s: {
              title: "Preview",
              frames: 1,
              children: [{ symbol: "b", name: "box", x: 40, y: 0 }],
              art: [],
            },
            b: {
              frames: 1,
              w: 8,
              h: 8,
              art: [["rect", 0, 0, 8, 8, "#ff0000", 0]],
            },
            i: { frames: 1, w: 4, h: 6, bitmap: data, classicLinkage: "Badge" },
          },
        },
      };

      const file = join(folder, "classic-" + v + ".html");
      writeFileSync(file, await compile(project));
      const messages = [],
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
      page.on("console", (m) => messages.push(m.text().slice(0, 160)));
      const loaded = page.waitForEvent("console", {
        predicate: (m) => m.text() === "loaded 4 6",
      });
      await Promise.all([loaded, page.goto(pathToFileURL(file).href)]);
      await page.mouse.click(34, 86);
      await page.locator("select").selectOption({ index: 1 });
      const colors = await page
        .locator("canvas")
        .first()
        .evaluate((el) => {
          const data = el.getContext("2d").getImageData(0, 28, 180, 34).data;
          let red = 0,
            green = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 220 && data[i + 1] < 20) red++;
            if (data[i + 1] > 220 && data[i] < 20) green++;
          }
          return { red, green };
        });
      assert(colors.red > 50 && colors.green > 50);
      const rgba = await page
        .locator("canvas")
        .first()
        .evaluate((el) =>
          [3, 26, 42, 66, 114, 151, 171].map((x) =>
            Array.from(el.getContext("2d").getImageData(x, 3, 1, 1).data),
          ),
        );
      assert.deepEqual(errors, []);
      assert.deepEqual(rgba, [
        [0, 0, 255, 255],
        [255, 0, 255, 255],
        [255, 255, 0, 255],
        [255, 0, 255, 255],
        [255, 0, 0, 255],
        [255, 0, 255, 255],
        [255, 0, 255, 255],
      ]);
      for (const expect of [
        "bounds 18 12 118 true",
        "sample ff00ff00",
        "blue ff0000ff",
        "embedded ffff00ff",
        "loaded 4 6",
        "vars true test",
        "rich ABC DE true true",
        "clicked true",
        "choice One",
        "video 4 6 24",
      ])
        assert(messages.includes(expect), expect);
    } finally {
      await page.close();
    }
  }
  console.log(
    "Offline AS1 and AS2 rich text, MX controls, movie loading, embedded video and pixel filters passed",
  );
}
