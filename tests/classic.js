import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  classicScripts,
  classicBundle,
  parseClassic,
  classScripts,
} from "../packages/compiler/classic.js";
import { classicProject } from "../packages/compiler/classic-player.js";
import {
  MovieClip,
  Graphics,
  Event,
  Point,
  Rectangle,
} from "../packages/runtime/index.js";
import { applyFrame } from "../packages/runtime/clip-timeline.js";
import "./classic-storage.js";
import "./classic-filters.js";
import "./classic-bitmap.js";
import "./classic-video.js";
import "./classic-text.js";
import "./classic-vm.js";
import "./classic-vm-tween.js";
import "./classic-library.js";
import "./classic-environment.js";

const shape = {
  frames: 1,
  w: 40,
  h: 20,
  art: [["rect", 0, 0, 40, 20, "#ff0000", 0]],
};
const child = { name: "box", symbol: "b", x: 10, y: 20 };
function fixture(children, defs = {}) {
  return {
    root: "s",
    width: 400,
    height: 200,
    fps: 24,
    version: 1,
    symbols: {
      s: {
        title: "Stage",
        frames: 4,
        labels: { home: 1, next: 2, last: 4 },
        children,
      },
      b: { ...shape },
      ...defs,
    },
  };
}
for (const ver of [1, 2]) {
  const bundle = await classicBundle(
    fixture([child]),
    { 1: "stop(); trace('ok');" },
    ver,
  );
  assert.match(bundle.toString(), /createPlayer/);
  assert.equal(bundle.toString().includes("eval("), false);
}
assert.throws(
  () => parseClassic(null, 1, "sample"),
  /AS1 · sample · Invalid script/,
);
assert.throws(
  () => parseClassic("() => stop()", 2, "sample"),
  /Unsupported syntax ArrowFunctionExpression/,
);
assert.throws(() => parseClassic("stop();", 1, "sample", true), /Expected on/);
assert.throws(
  () => parseClassic("on(click);stop();", 1, "sample", true),
  /Expected on/,
);
assert.throws(
  () => parseClassic("on(noSuchEvent){ stop(); }", 2, "sample", true),
  /Unsupported clip event/,
);
assert.throws(
  () => classScripts({ X: "class Y {}" }),
  /Expected one class named X/,
);
assert.throws(
  () => classScripts({ X: "class X {} stop();" }),
  /Expected one class/,
);
assert.throws(
  () => classScripts({ X: "class X extends Y {}", Y: "class Y extends X {}" }),
  /Circular/,
);
assert.throws(
  () => classicScripts(fixture([]), { 0: "stop();" }, 2),
  /Invalid action frame/,
);
assert.throws(
  () => classicScripts(fixture([]), { 8: "stop();" }, 2),
  /Invalid action frame/,
);
{
  const scene = fixture([
    { ...child, guide: true },
    { ...child, name: "omit", hidden: true },
    { ...child, name: "keep" },
  ]);
  scene.includeHidden = false;
  scene.symbols.s.cues = {
    1: { id: "s", layer: "box" },
    2: { id: "t", layer: "keep" },
  };
  classicScripts(scene, {}, 2);
  assert.deepEqual(
    scene.symbols.s.children.map((p) => p.name),
    ["keep"],
  );
  assert.deepEqual(Object.keys(scene.symbols.s.cues), ["2"]);
}

// Exercise the interpreter with the actual runtime's timeline and events.
// Stub only the DOM-dependent geometry and drawing surfaces in Node.
function movie(
  actions,
  children = [{ ...child }],
  defs = {},
  version = 2,
  sources,
  assets,
  images,
) {
  const scene = fixture(children, defs),
    logs = [],
    draw = [];
  scene.classicAssets = assets;
  const scripts = classicScripts(scene, actions, version);
  const project = classicProject({
    scene,
    scripts,
    version,
    classes: sources && classScripts(sources),
  });
  const clips = [];
  function mount(placement) {
    const { symbol } = placement;
    const clip = new MovieClip();
    const def = scene.symbols[symbol];
    Object.assign(clip, {
      def,
      _fps: scene.fps,
      placement,
      name: placement.name,
      x: placement.x ?? 0,
      y: placement.y ?? 0,
      globalToLocal: (p) => new Point(p.x - clip.x, p.y - clip.y),
      localToGlobal: (p) => new Point(p.x + clip.x, p.y + clip.y),
      hitTestPoint: (x, y, shape) => x === 6 && y === 8 && shape,
      graphics: {
        beginFill: (...args) => draw.push(args),
        clear: () => draw.push("clear"),
        beginGradientFill: (...args) => draw.push(args),
      },
    });
    clips.push(clip);
    for (const p of def.children ?? []) {
      const sub = mount(p);
      clip[p.name] = sub;
      clip.addChild(sub);
    }
    clip.enter = (f) => {
      clip._frame = f;
      applyFrame(clip);
      project.runFrame(clip);
    };
    return clip;
  }
  const root = mount({ symbol: scene.root });
  root._stage = root;
  root._pointer = new Point(25, 30);
  project.link({
    fl: {
      controls: {
        ComboBox: class extends MovieClip {
          button = {};
          selectedIndex = 0;
          get length() {
            return this.dataProvider.items.length;
          }
          get selectedLabel() {
            return this.dataProvider.items[this.selectedIndex].label;
          }
          setSize(w, h) {
            this.def.w = w;
            this.def.h = h;
          }
        },
      },
      data: {
        DataProvider: class {
          constructor(items) {
            this.items = items;
          }
        },
      },
    },
    trace: (...args) => logs.push(args.join(" ")),
    flash: {
      display: { MovieClip },
      geom: { Rectangle },
      utils: { getTimer: () => 61 },
    },
    libraryClass: (symbol) =>
      class {
        constructor() {
          const clip = mount({ symbol });
          clip.enter(1);
          return clip;
        }
      },
  });
  project.initialize(root, clips, images);
  for (const clip of clips.slice().reverse()) clip.enter(1);
  return { root, logs, draw };
}
function fire(c, type, fields = {}) {
  c.dispatchEvent(Object.assign(new Event(type, true), fields));
}

// Exercise the exact snippets readers copy from the guide.
{
  const guide = readFileSync(
    new URL("../docs/classic-actionscript.md", import.meta.url),
    "utf8",
  );
  const [as1, Counter, as2] = Array.from(
    guide.matchAll(/\x60{3}actionscript\n([\s\S]*?)\x60{3}/g),
    (block) => block[1],
  );
  assert.deepEqual(movie({ 1: as1 }, [], {}, 1).logs, ["Hello, Flash"]);
  const { root, logs } = movie({ 1: as2 }, [{ ...child, name: "pad" }], {}, 2, {
    Counter,
  });
  fire(root.pad, "click");
  fire(root.pad, "click");
  assert.deepEqual(logs, ["1", "2"]);
  assert.equal(root.pad.rotation, 30);
}
{
  const { root, logs } = movie(
    {
      1: 'stop();Trace(1 add 2,"add eq not",BOX._X); tellTarget("/box"){_x=7; stop();} ifFrameLoaded(3){TRACE(Box._X);}',
    },
    [{ ...child, instanceActions: 'on(release){ gotoAndPlay("next"); }' }],
    {},
    1,
  );
  assert.deepEqual(logs, ["12 add eq not 10", "7"]);
  assert.equal(root.playing, false);
  assert.equal(root.box.playing, false);
  fire(root.box, "click");
  assert.equal(root.playing, true);
  assert.equal(root.currentFrame, 2);
}
{
  const { root, logs } = movie({
    1: 'stop();trace(_currentframe, _totalframes, _framesloaded, _target); box._x+=3; box._y+=5; box._rotation=30; box._xscale=130; box._yscale=110; box._alpha=50; box._visible=false; box._visible=true; box.text="Hi"; box._name="b";',
    2: "trace(_root.b._x,b._y,b._rotation,b._alpha,b.text,b._name,b._target,b._parent===this, _level0.b===b);",
    3: "b._width=60;b._height=40;trace(b._xscale,b._yscale,b._width,b._height,_width,_height);_width=50;_height=50;",
    4: "b.mask=this;trace(b.mask===this, b._xmouse,b._ymouse, b._droptarget);b.mask=null; b.setMask(this); b.setMask(null);",
  });
  const c = root.box;
  assert.deepEqual(
    [c.x, c.y, c.rotation, c.alpha, c.scaleX, c.scaleY, c.visible],
    [13, 25, 30, 0.5, 1.3, 1.1, true],
  );
  for (let i = 2; i <= 4; i++) root.enter(i);
  c._dropTarget = root;
  root.enter(4);
  assert.deepEqual(logs, [
    "1 4 4 /",
    "13 25 30 50 Hi b /b true true",
    "150 200 60 40 0 0",
    "true 12 5 ",
    "true 12 5 /",
  ]);
}
{
  const { root, logs } = movie({
    1: "var count:Number=0; box.onRelease=function(){count++;this._x+=20;trace(count, this._x);}; box.onEnterFrame=function(){this._rotation+=4;};",
    2: 'box.onRelease=function(){ trace("changed"); };',
    3: "delete box.onRelease;",
  });
  const c = root.box;
  fire(c, "click");
  fire(c, "enterFrame");
  fire(c, "click");
  assert.equal(c.rotation, 4);
  root.enter(2);
  fire(c, "click");
  root.enter(3);
  fire(c, "click");
  assert.deepEqual(logs, ["1 30", "2 50", "changed"]);
}
{
  const { root, logs } = movie(
    {
      1: "stop();",
      2: "trace('second');",
      3: "stop();",
      4: "stop();",
    },
    [
      {
        ...child,
        show: [2, 3],
        instanceActions:
          'onClipEvent(load){trace("load",_name);} onClipEvent(unload){trace("unload");} onClipEvent(enterFrame){_x++;} ' +
          'on(keyPress "<Space>"){ trace("space"); } on(keyPress "f"){ trace("F"); } on(press){trace("press");} ' +
          'on(rollOver,rollOut){trace("roll");} on(dragOver,dragOut){trace("drag");} on(release){gotoAndStop("last");}',
      },
    ],
    {
      b: {
        ...shape,
        frames: 3,
        actions: { 1: "trace('first');", 2: "trace('hidden');" },
      },
    },
  );
  const c = root.box;
  c.enter(2);
  fire(c, "click");
  fire(c, "enterFrame");
  assert.deepEqual(logs, []);
  root.enter(2);
  fire(c, "mouseDown");
  fire(c, "rollOver");
  fire(c, "rollOut", { buttonDown: true });
  fire(c, "enterFrame");
  fire(root, "keyDown", { keyCode: 32 });
  fire(root, "keyDown", { keyCode: 70 });
  fire(c, "click");
  assert.equal(root.currentFrame, 4);
  assert.equal(c.x, 11);
  fire(root, "keyDown", { keyCode: 32 });
  c.enter(2);
  fire(c, "enterFrame");
  assert.equal(c.x, 11);
  assert.deepEqual(logs, [
    "load box",
    "first",
    "second",
    "press",
    "roll",
    "drag",
    "space",
    "F",
    "unload",
  ]);
}
{
  const { logs } = movie(
    {
      1: 'trace(box._x,oldName._x,exact._x); setProperty("/box","_x",14); trace(getProperty(box,"_x"), getProperty("missing.foo","_x"),targetPath(box)); trace(eval("_root.box")==box, eval("_level0.box._parent.this")==this);',
    },
    [{ ...child, originalName: "oldName", asName: "exact" }],
  );
  assert.deepEqual(logs, ["10 10 10", "14 undefined /box", "true true"]);
}

{
  const { root, logs } = movie({
    1: 'gotoAndStop(1);trace("first");',
    2: 'gotoAndPlay("next");trace("second");',
    3: 'gotoAndStop("Scene 1","last");',
    4: 'stop();trace("forth");',
  });
  root.enter(2);
  root.enter(3);
  assert.deepEqual(logs, ["first", "second", "forth"]);
  assert.equal(root.playing, false);
}
{
  const { logs } = movie(
    {
      1: "box.nextFrame();box.prevFrame();box.nextScene();box.prevScene();box.play(); trace(box._currentframe,getBytesLoaded(),getBytesTotal());",
    },
    [{ ...child }],
    { b: { ...shape, frames: 3, sceneStarts: { 1: "One", 3: "Two" } } },
  );
  assert.deepEqual(logs, ["1 1 1"]);
}
{
  const { root, logs, draw } = movie({
    1:
      "var pt={x:1,y:2};box.localToGlobal(pt);trace(pt.x,pt.y);box.globalToLocal(pt);trace(pt.x,pt.y);" +
      "trace(box.getBounds().xMax,box.getBounds(_root).xMin,getBounds().yMax);" +
      "trace(box.hitTest(6,8,true),box.hitTest(box));box.beginFill(15,50);box.clear();" +
      "startDrag(box,true,0,0,100,100);box.stopDrag();box.startDrag(false);stopDrag();",
  });
  assert.deepEqual(logs, ["11 22", "1 2", "40 10 0", "true true"]);
  assert.deepEqual(draw, [[15, 0.5], "clear"]);
  assert.equal(root._drag, null);
}
{
  const { logs, root } = movie(
    {
      1:
        'trace(box.getDepth(),getDepth(),getNextHighestDepth());var txt=createTextField("caption",3,10,12,34,20);txt.text="title";' +
        "trace(caption.text,caption._x,caption._y,caption._height,caption._width);" +
        'createEmptyMovieClip("ink",1);trace(getInstanceAtDepth(1)._name,getNextHighestDepth());' +
        "ink.swapDepths(caption);trace(ink.getDepth(),caption.getDepth());ink.swapDepths(9);trace(getNextHighestDepth());" +
        'caption.removeTextField();createEmptyMovieClip("more",4);createEmptyMovieClip("fresh",4);' +
        'box.duplicateMovieClip("copy",2,{_x:80});duplicateMovieClip(box,"copy2",6);trace(copy._x,copy2._y);removeMovieClip(copy);copy2.removeMovieClip();' +
        'var leader=attachMovie("Start","leader",5,{_name:"intro"});trace(leader._name,attachMovie("None","none",6));',
    },
    [{ ...child }],
    {
      b: {
        ...shape,
        frames: 2,
        linkage: "Start",
        children: [
          { name: "first", symbol: "tiny", x: 0, y: 0 },
          { name: "last", symbol: "tiny", x: 0, y: 0, show: [2, 2] },
        ],
      },
      tiny: { ...shape },
    },
  );
  assert.deepEqual(logs, [
    "-16384 0 0",
    "title 10 12 20 34",
    "ink 4",
    "3 1",
    "10",
    "80 20",
    "intro undefined",
  ]);
  assert.deepEqual(
    root.children.map((c) => c.name),
    ["box", "fresh", "intro", "ink"],
  );
  assert.throws(
    () =>
      movie({ 1: 'for(var i=0;i<4100;i++){createEmptyMovieClip("next",1);}' }),
    /Too many dynamic/,
  );
  assert.throws(
    () =>
      movie({ 1: 'attachMovie("Loop","loop",1);' }, [], {
        b: {
          ...shape,
          classicLinkage: "Loop",
          children: [{ name: "sub", symbol: "b" }],
        },
      }),
    /Too many dynamic/,
  );
  const clones = movie({
    1: 'var mc=createEmptyMovieClip("empty",2);mc._x=12;mc.duplicateMovieClip("twin",3);trace(twin._x,_root.duplicateMovieClip("no",4));',
  });
  assert.deepEqual(clones.logs, ["12 undefined"]);
}
{
  const { root, logs } = movie(
    { 1: "stop();trace(box._x,typeof box);" },
    [{ ...child }],
    { b: { ...shape, classicClass: "game.Player" } },
    2,
    {
      Player:
        'class game.Player extends game.Actor { function Player(){super();} function onEnterFrame():Void{_x+=5;} function onRelease(){trace("released",_x);} }',
      Actor:
        'class game.Actor extends MovieClip { function Actor(){_x=35;} function onLoad(){trace("linked");} }',
    },
  );
  fire(root.box, "enterFrame");
  fire(root.box, "click");
  assert.deepEqual(logs, ["linked", "35 movieclip", "released 40"]);
}

{
  assert.throws(
    () => parseClassic("on(release){play();}", 2, "frame"),
    /selected instance/,
  );
  assert.throws(
    () => movie({ 1: "gotoAndPlay(2)", 2: "notImplemented()" }),
    /AS2 .*Stage.*frame 2.*Unsupported.*notImplemented/,
  );
  const { logs } = movie(
    {
      1: 'setProperty("box",_x,77);trace(getProperty("box",_x));box._alpha=20;',
    },
    [{ ...child, keys: { 1: { x: 10, alpha: 1 }, 2: { x: 50, alpha: 1 } } }],
  );
  assert.deepEqual(logs, ["77"]);
}
{
  const { root, logs } = movie(
    {
      1: 'box.gotoAndPlay("Second","1");trace(box._currentframe);box.gotoAndStop("Second", "end");',
    },
    [{ ...child }],
    {
      b: {
        ...shape,
        frames: 4,
        sceneStarts: { 1: "First", 3: "Second" },
        labels: { end: 4 },
        actions: {
          3: 'gotoAndPlay("Second",1);',
          4: 'gotoAndStop("Second","end");',
        },
      },
    },
  );
  assert.deepEqual(logs, ["1"]);
  assert.equal(root.box.playing, false);
  assert.equal(root.box._frame, 4);
}
{
  const { logs } = movie(
    { 1: 'score=5;score+=4;trace(box.text);box.text="hello";trace(score);' },
    [
      { ...child, asVariable: "_root.score" },
      { ...child, name: "foo", asVariable: "level.unknown" },
    ],
  );
  assert.deepEqual(logs, ["9", "hello"]);
}
{
  const { root, logs } = movie({ 1: 'box._y=90; box._name="renamed";' }, [
    { ...child, keys: { 1: { y: 12 }, 2: { y: 5 } } },
  ]);
  root.enter(2);
  assert.equal(root.box.y, 90);
  assert.deepEqual(logs, []);
}
{
  const { logs } = movie(
    {
      1:
        'trace(Object.registerClass("orb",123),Object.registerClass("orb",Player));' +
        'var orb=attachMovie("orb","hero",10);trace(orb._x,Object.registerClass("orb",null));',
    },
    [],
    { b: { ...shape, classicLinkage: "orb" } },
    2,
    { Player: "class Player extends MovieClip{function Player(){_x=84;}}" },
  );
  assert.deepEqual(logs, ["false true", "84 true"]);
}
{
  const { root, logs, draw } = movie({
    1:
      "var c=new Color(box);trace(c.getTransform().ra); c.setRGB(0xACCA);" +
      "c.setTransform({ra:3,ga:4});trace(c.getRGB(),c.getTransform().ra);" +
      'var t=createTextField("myText",9,0,0,80,35);t.text="abcdef";t.replaceText(1,5,1234);' +
      't.textColor=0xffffff; var f=new TextFormat("Arial",16,0x00ff00,true);' +
      'f.align="center";f.letterSpacing=2;t.setTextFormat(f);trace(t.text,t.textColor,t.getTextFormat().font,t.length);' +
      't.setNewTextFormat(new TextFormat("Arial",19,null,false));trace(t.getNewTextFormat().bold);' +
      'box.beginGradientFill("linear",[0,255],[50,100],[0,255],{matrixType:"box",x:1,w:35,h:22,r:0});' +
      'box.beginGradientFill("radial",[0,255],[50,100],[0,255],new Matrix());' +
      'box.beginGradientFill("linear",[0,255],[50,100],[0,255]);',
    2: "box.textColor=0xabcdef;",
  });
  assert.deepEqual(logs, ["100", "44234 3", "a1234f 65280 Arial 6", "false"]);
  assert.equal(draw[0][4].tx, 18.5);
  assert.equal(draw[1][4].a, 1);
  root.box.button = { style: {} };
  root.enter(2);
  assert.equal(root.box.button.style.color, "#abcdef");
  assert.throws(() => movie({ 1: "new Color({});" }), /requires a MovieClip/);
  assert.throws(
    () => movie({ 1: "box.beginGradientFill('radial',[1],2,[3]);" }),
    /Invalid gradient/,
  );
}
{
  const { root, logs } = movie({
    1:
      'trace(box.transform.matrix.tx);box.blendMode="multiply";' +
      "var f=new flash.filters.BlurFilter(10,12);box.filters=[f];" +
      "trace(box.blendMode,box.filters[0].blurX, f instanceof BitmapFilter);",
  });
  assert.deepEqual(logs, ["10", "multiply 10 true"]);
  assert.equal(root.box.placement.effect[0].radiusY, 6);
}
{
  const previous = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
        createPattern: (image, mode) => ({
          mode,
          setTransform(m) {
            this.matrix = m;
          },
        }),
      };
    }
  };
  try {
    const { root, logs } = movie({
      1:
        "var b=new flash.display.BitmapData(3,2,true,0);" +
        "b.setPixel32(0,0,0x88776655);b.setPixel(0,0,0x112233);b.setPixel(5,0,255);" +
        "trace(b.getPixel32(0,0).toString(16),b.getPixel(0,0).toString(16),b.getPixel(7,0));" +
        "var copy=b.clone();copy.scroll(1,0);trace(copy.getPixel(1,0).toString(16));" +
        "var o=new BitmapData(1,1,false,0);o.fillRect(new Rectangle(0,0,1,1),123);trace(o.getPixel(0,0));" +
        "var p=new Point(0,0);o.copyPixels(copy,new Rectangle(-1,-1,2,2),p);trace(o.getPixel(0,0));" +
        "box.beginBitmapFill(b);box.beginBitmapFill(b,new Matrix(1,0,0,1,6,0),false);" +
        'box.filters=[new DisplacementMapFilter(b)];o.dispose();o.dispose();attachBitmap(b,10,"auto",true);',
    });
    assert.deepEqual(logs, ["88112233 112233 0", "112233", "123", "123"]);
    assert.equal(root.children[1].def.w, 3);
    assert.equal(root.box.graphics.fill.mode, "no-repeat");
    assert.equal(root.box.graphics.fill.matrix.e, 6);
    assert.throws(
      () =>
        movie({ 1: "var b=new BitmapData(1,1);b.dispose();b.getPixel(0,0);" }),
      /disposed/,
    );
    assert.throws(
      () => movie({ 1: "new BitmapData(3000,2);" }),
      /pixel budget/,
    );
  } finally {
    if (previous === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = previous;
  }
}
{
  const data = btoa("photo"),
    images = new Map([[data, { width: 12, height: 6 }]]);
  const assets = {
    "sprite.png": { mime: "image/png", data },
    "status.txt": { mime: "text/plain", data: btoa("score=7&label=Level+2") },
    "bad.txt": { mime: "text/plain", data: btoa("v=x&".repeat(4100)) },
  };
  const build = (actions, version = 2) =>
    movie(
      actions,
      [{ ...child }],
      {
        b: { ...shape, children: [{ symbol: "i", name: "icon" }] },
        i: { ...shape, bitmap: data, classicLinkage: "Icon" },
      },
      version,
      undefined,
      assets,
      images,
    );
  const { root, logs } = build({
    1:
      "var loader=new MovieClipLoader();var listener={};" +
      'listener.onLoadStart=function(mc){trace("start",mc._name);};' +
      "listener.onLoadProgress=function(mc,a,b){trace(a,b);};" +
      'listener.onLoadComplete=function(mc){trace("done",mc._width);};' +
      'listener.onLoadInit=function(mc){trace("init",mc._height);};' +
      "listener.onLoadError=function(mc,error){trace(error);};" +
      'box.onData=function(){trace("data");};box.onUnload=function(){trace("unloaded");};' +
      'loader.addListener(listener);trace(loader.getProgress(box).bytesTotal,loader.loadClip("sprite.png",box));',
    2:
      'trace(loader.getProgress("box").bytesLoaded,box.getBytesTotal(),box.getBytesLoaded());' +
      'trace(loader.unloadClip(box),loader.unloadClip(box));loader.loadClip("https://remote",box);',
    3: 'box.loadVariables("status.txt");loadVariablesNum("status.txt",0);',
    4: "trace(score,label,box.score,box.label);",
  });
  const tick = () => fire(root, "enterFrame");
  assert.deepEqual(logs, ["0 true"]);
  tick();
  assert.deepEqual(logs.splice(0), [
    "0 true",
    "start box",
    "5 5",
    "done 12",
    "data",
    "init 6",
  ]);
  assert.equal(root.box.bitmap, images.get(data));
  assert.equal(root.box.children.length, 0);
  root.enter(2);
  tick();
  assert.deepEqual(logs.splice(0), [
    "5 5 5",
    "unloaded",
    "true false",
    "start box",
    "URLNotFound",
  ]);
  root.enter(3);
  tick();
  root.enter(4);
  assert.deepEqual(logs, ["data", "7 Level 2 7 Level 2"]);
  const legacy = build(
    {
      1:
        'trace(loadMovie("sprite.png","box"),unloadMovie("box"),unloadMovieNum(7));' +
        'trace(loadMovieNum("sprite.png",0),loadMovie("sprite.png","none"));' +
        'loadMovieNum("sprite.png",2);box.loadMovie("sprite.png");',
      2:
        "trace(_level2._width,box._height,unloadMovieNum(2));" +
        'var loader=new MovieClipLoader();loader.loadClip("sprite.png",2);box.loadVariables("missing");',
      3: "trace(loader.unloadClip(2),unloadMovieNum(0));",
    },
    1,
  );
  fire(legacy.root, "enterFrame");
  legacy.root.enter(2);
  fire(legacy.root, "enterFrame");
  legacy.root.enter(3);
  assert.deepEqual(legacy.logs, [
    "true true false",
    "false false",
    "12 6 true",
    "true false",
  ]);
  const cancel = build({
    1:
      'box.onData=function(){unloadMovieNum(2);};box.loadMovie("sprite.png");loadMovieNum("sprite.png",2);' +
      'var gone=createEmptyMovieClip("gone",8);gone.loadMovie("sprite.png");gone.removeMovieClip();',
  });
  fire(cancel.root, "enterFrame");
  assert.equal(cancel.root.children[1].bitmap, undefined);
  const huge = build({ 1: 'box.loadVariables("bad.txt");' });
  assert.throws(
    () => fire(huge.root, "enterFrame"),
    /Too many loaded variables/,
  );
  assert.throws(
    () => build({ 1: 'for(var i=1;i<131;i++)loadMovieNum("sprite.png",i);' }),
    /Too many pending/,
  );
}

{
  const { root, logs } = movie(
    {
      1: 'Set Variable: "score" = 12\nSet Property ("/box", X Position) = /:score + 1\nStop',
      2:
        'trace(box._x,eval("score"));setVariable("/box:hp",3);trace(getVariable("box.hp"));' +
        'setVariable("none:hp",1);setProperty("box",1,11);trace(getProperty("box",1));' +
        'call("/box:bonus");call("last");call("missing:2");call(3);trace(_currentframe);',
      4: 'trace("called");',
    },
    [{ ...child }],
    {
      b: {
        ...shape,
        labels: { bonus: 1 },
        actions: { 1: "if(hp) trace(hp+4);" },
      },
    },
    1,
  );
  assert.equal(root.playing, false);
  root.enter(2);
  assert.deepEqual(logs, ["13 12", "3", "11", "7", "called", "2"]);
}
{
  const { root } = movie({
    1: 'var t=new mx.transitions.Tween(box,"_x",mx.transitions.easing.Regular.easeIn,0,100,2,false);',
  });
  fire(root, "enterFrame");
  assert.equal(root.box.x, 25);
  fire(root, "enterFrame");
  assert.equal(root.box.x, 100);
}

{
  const images = new Map([
    ["YQ==", { pixel: 1 }],
    ["Yg==", { pixel: 2 }],
  ]);
  const { root, logs } = movie(
    {
      1:
        "var c=new NetConnection();c.connect(null);var ns=new NetStream(c);" +
        'var video=createEmptyMovieClip("screen",9);video.attachVideo(ns);ns.play("movie.flv");trace(video._width,ns.currentFps);',
    },
    [],
    {
      movie: {
        frames: 2,
        w: 20,
        h: 10,
        video: ["YQ==", "Yg=="],
        title: "movie.flv",
      },
    },
    2,
    undefined,
    undefined,
    images,
  );
  assert.deepEqual(logs, ["20 24"]);
  fire(root, "enterFrame");
  assert.equal(root.children[0].bitmap.pixel, 2);
}

{
  const { root, logs } = movie(
    {
      1:
        'var t=createTextField("caption",5,0,0,200,24);t.htmlText="<b>Title</b><i>note</i>";' +
        "trace(t.text,t.getTextFormat(0,5).bold,t.getTextFormat(5,9).italic);" +
        't.variable="_root.note";note="Result";trace(t.variable,t.text,t.htmlText);',
    },
    [],
  );
  assert.deepEqual(logs, ["Titlenote true true", "_root.note Result Result"]);
  assert.equal(root.children[0]._textRuns, undefined);
}

{
  const { logs } = movie(
    {
      1:
        'var a=createTextField("f1",1,0,0,40,20);var b=createTextField("f2",2,0,0,40,20);' +
        'total=3;a.variable="_root.total";b.variable="/:total";trace(a.text,b.text);a.text="four";trace(total,b.text);' +
        'a.variable="other";total=5;trace(a.text,b.text);b.variable="";a.removeTextField();trace(total,other);',
    },
    [],
  );
  assert.deepEqual(logs, ["3 3", "four four", "four 5", "5 four"]);
}

{
  const { root, logs } = movie({
    1:
      "MovieClip.prototype.shift=function(dx){this._x+=dx;};box.shift(7);trace(box._x);" +
      'var b=createClassObject(mx.controls.Button,"save",4,{label:"Save",toggle:true});' +
      "b.move(5,10);b.setSize(80,40);trace(b._x,b.width,b.height,b.label,b.toggle,b instanceof Button);" +
      'b.addEventListener("click",function(e){trace(e.target.selected,e.type);});' +
      'attachMovie("CheckBox","check",5,{label:"Yes",selected:true});' +
      'createClassObject(Label,"title",6,{label:"Name"});',
    2: "save.enabled=false;",
  });
  fire(root.children[1], "click");
  fire(root.children[2], "click");
  assert.equal(root.children[2].text, "☐ Yes");
  root.enter(2);
  fire(root.children[1], "click");
  assert.deepEqual(logs, ["17", "5 80 40 Save true true", "true click"]);
  assert.throws(() => movie({ 1: "new Button();" }), /createClassObject/);
  assert.throws(
    () => movie({ 1: 'createClassObject(Object,"item",3);' }),
    /Unknown component/,
  );
}
{
  const { root, logs } = movie({
    1:
      'var a=createClassObject(ComboBox,"names",2);var b=createClassObject(mx.controls.List,"labels",3);' +
      'a.dataProvider=[{label:"one",data:1}];a.addItem({label:"two",data:2});a.addItemAt(0,"start");' +
      "a.selectedIndex=2;trace(a.selectedItem.label,a.value,a.selectedLabel,a.length,a.dataProvider.length);" +
      "a.selectedItem=a.getItemAt(1);trace(a.selectedIndex,a.getItemIndex(a.selectedItem));" +
      'a.replaceItemAt(0,{title:"first"});a.labelField="title";trace(a.removeItemAt(1).data,a.labelField);' +
      'a.removeAll();trace(a.length);b.addEventListener("change",function(e){trace(e.type);});',
  });
  fire(root.children[2], "change");
  assert.deepEqual(logs, ["two 2 two 3 3", "1 1", "1 title", "0", "change"]);
  for (const action of [
    "a.dataProvider=2;",
    "a.dataProvider=new Array(1025);",
    "a.getItemAt(-1);",
    "a.getItemAt(9);",
    "a.dataProvider=new Array(1024);a.addItem(1);",
  ]) {
    assert.throws(
      () => movie({ 1: 'var a=createClassObject(List,"items",2);' + action }),
      /list items|component index/,
    );
  }
}

{
  const { root, logs } = movie(
    {
      1:
        "MovieClip.prototype.onRelease=function(){trace(this._name);};" +
        'var f=createTextField("field",1,2,3,80,20);trace(f instanceof TextField,TextField(f)===f,TextField(box));' +
        'f.onChanged=function(mc){trace("field",mc.text);};' +
        'f.addListener({onChanged:function(mc){trace("listener",mc._name);}});',
      2: 'MovieClip.prototype.onRelease=function(){trace("new",this._name);};',
    },
    [{ ...child }, { ...child, name: "second", show: [2, 2] }],
  );
  fire(root.box, "click");
  root.children[2].text = "Edited";
  fire(root.children[2], "change");
  root.enter(2);
  fire(root.second, "click");
  assert.deepEqual(logs, [
    "true true null",
    "box",
    "listener field",
    "field Edited",
    "new second",
  ]);
  const repeated = movie({ 1: "stop();" }, [{ ...child, show: [1, 1] }], {
    b: { ...shape, canvasText: true },
  });
  repeated.root.enter(2);
  repeated.root.enter(1);
}

{
  const { root } = movie(
    { 1: 'stop();username="first";' },
    [
      { ...child, name: "one", asVariable: "_root.username" },
      { ...child, name: "two", asVariable: "/:username" },
    ],
    { b: { ...shape, field: "input" } },
    1,
  );
  root.one.text = "second";
  fire(root.one, "change");
  assert.equal(root.two.text, "second");
}

{
  const previous = globalThis.Path2D;
  globalThis.Path2D = class {
    moveTo() {}
    lineTo() {}
    quadraticCurveTo() {}
  };
  try {
    const { root, logs } = movie(
      {
        1: "stop();",
        2:
          "box.beginFill(0xff0000);box.moveTo(0,0);box.lineTo(18,0);box.lineTo(18,12);box.lineTo(0,12);box.endFill();" +
          "var area=box.getBounds(_root);trace(area.xMin,area.yMin,area.xMax,area.yMax,box._width,box._height,box.hitTest(overlap));" +
          "box.clear();box.lineStyle(2,0xff0000);box.moveTo(2,2);box.curveTo(12,22,22,2);trace(box._width,box._height);" +
          "box._width=44;trace(box._xscale);box.clear();trace(box._width,box._height);",
      },
      [
        { ...child },
        { ...child, name: "overlap", symbol: "small", x: 14, y: 22 },
      ],
      { b: { frames: 1 }, small: shape },
    );
    root.box.graphics = new Graphics();
    root.enter(2);
    assert.deepEqual(logs, ["10 20 28 32 18 12 true", "22 12", "200", "0 0"]);
  } finally {
    if (previous === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previous;
  }
}
{
  const payload = btoa("pic"),
    photo = { width: 4, height: 7 },
    images = new Map([[payload, photo]]);
  const { root, logs } = movie(
    {
      1:
        'var h=attachMovie("Photo","hero",2);createEmptyMovieClip("layer",3);h.swapDepths(5);' +
        'trace(getInstanceAtDepth(5)._name);layer.loadMovie("img.png","GET");' +
        'attachMovie("Composite","set",8);',
    },
    [],
    {
      art: { frames: 1, w: 4, h: 7, bitmap: payload, classicLinkage: "Photo" },
      group: {
        frames: 1,
        classicLinkage: "Composite",
        children: [
          { symbol: "texture", name: "tile" },
          { symbol: "film", name: "reel" },
        ],
      },
      texture: { frames: 1, bitmapFill: { source: "art" } },
      film: { frames: 1, video: [payload] },
    },
    2,
    undefined,
    { "img.png": { mime: "image/png", data: payload } },
    images,
  );
  fire(root, "enterFrame");
  assert.deepEqual(logs, ["hero"]);
  assert.deepEqual(
    root.children.map((c) => c.name),
    ["layer", "hero", "set"],
  );
  assert.equal(root.children[0].bitmap, photo);
  assert.equal(root.children[1].bitmap, photo);
  assert.equal(root.children[2].tile._tile, photo);
  assert.equal(root.children[2].reel.bitmap, photo);
}
{
  const { root, logs } = movie({
    1:
      'var a=createTextField("one",3,0,0,40,20);var b=createTextField("two",4,0,0,40,20);' +
      'score="A";a.variable="score";b.variable="score";a.replaceText(0,1,"B");a.replaceSel("!");trace(b.text);' +
      "MovieClip.prototype={onRelease:function(){trace(this._name);}};",
  });
  fire(root.box, "click");
  assert.deepEqual(logs, ["B!", "box"]);
}
{
  const { root } = movie(
    {
      1: 'tellTarget(eval("bo"+"x")){stop();} ifFrameLoaded(int(2.5)){stop();}',
    },
    [{ ...child }],
    {},
    1,
  );
  assert(!root.playing && !root.box.playing);
}
console.log(
  "Classic AS1/AS2 parser, Library linkage, timeline control, handlers, nested clips, drawing and depth tests passed",
);
