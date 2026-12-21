import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import assert from "node:assert/strict";
import coverageLib from "istanbul-lib-coverage";
import { createHash } from "node:crypto";

fs.rmSync("coverage", { recursive: true, force: true });
fs.mkdirSync("coverage");
await (await import("./recover-video.js")).checkRecoverVideo();
await import("./export-mp4.js");
await import("./pulse-audio.js");
await import("./compare-movies.js");
await import("./import-video.js");
await import("./flv-cues.js");
const { instrument } = await import("./collect.js");
await import("./classic.js");
await import("./project-files.js");
await import("./media-deck.js");
await import("./air-time.js");
await (await import("./format.js")).checkFormat();
(await import("./binary-text.js")).checkBinaryText();
await import("./binary-actions.js");
await import("./binary-fla.js");
await import("./import-names.js");
(await import("./binary-video.js")).checkBinaryVideo();
(await import("./bytes.js")).checkBytes();
(await import("./movieclip.js")).movieclip();
const { exercise } = await import("./browser/station.js");
const { validateScene } = await import("../packages/scene/validate.js");
const runtime = await import("../packages/runtime/index.js");
const declarations = fs.readFileSync("packages/runtime/index.d.ts", "utf8");
const declared = Array.from(
  declarations.matchAll(
    /^export (?:declare )?(?:class|const|function) (\w+)/gm,
  ),
  (match) => match[1],
);
assert.deepEqual(
  declared.sort(),
  Object.keys(runtime).sort(),
  "Public runtime exports and TypeScript declarations must agree",
);
await import("./bitmap-limits.js");
const { pose, graphicFrame } = runtime;
// Editing one handle at the same frame must affect the next sample.
// The first two curves share an x-axis solution but differ in y.
const handles = [0.25, 0, 0.75, 1];
assert.ok(Math.abs(runtime.easeAt(handles, 0.5) - 0.5) < 1e-8);
handles[1] = 1;
assert.ok(Math.abs(runtime.easeAt(handles, 0.5) - 0.875) < 1e-8);
handles[0] = 0.5;
assert.ok(Math.abs(runtime.easeAt(handles, 0.5) - 0.788214914) < 1e-8);
handles[2] = 0.8;
assert.ok(Math.abs(runtime.easeAt(handles, 0.5) - 0.773358751) < 1e-8);

// A flat key can tween into perspective and back to a flat pose.
const tilted = {
  keys: {
    1: { tween: true, visible: true },
    5: { tween: true, visible: true, tiltY: 30, depth: 60 },
    9: { visible: true },
  },
};
assert.equal(pose(tilted, 3).tiltY, 15);
assert.equal(pose(tilted, 7).depth, 30);
assert.equal(Object.hasOwn(pose(tilted, 9), "depth"), false);
assert.equal(pose({ ...tilted, tiltY: 10 }, 7).tiltY, 20);

// A shared ease and identical per-channel curves must give identical
// results, including fractional seeks, bends and joint rest offsets.
const sharedEase = [0.22, 0.1, 0.35, 1];
const sharedSpan = {
  ik: { translation: {} },
  elbowY: 4,
  keys: {
    1: {
      visible: true, tween: true, ease: sharedEase, bendX: 8, bendY: -3,
      rotation: -12, alpha: 0.6, shoulder: 10, elbowY: 14, shearX: 0.5,
    },
    9: {
      visible: true, x: 14, y: -12, scaleX: 0.8, scaleY: 2,
      rotation: 300, alpha: 1, shoulder: 15, flex: 40, wrist: -15,
    },
  },
};
const separateSpan = structuredClone(sharedSpan);
separateSpan.keys[1].curves = { x: sharedEase, shoulder: sharedEase };
for (const frame of [1, 4.125, 8, 2.25, 9]) {
  const expected = pose(separateSpan, frame);
  delete expected.curves;
  assert.deepEqual(pose(sharedSpan, frame), expected);
}

const trimmedKeys = {
  keys: {
    2: { channels: ["rotation"], rotation: 30, tween: true },
    6: { channels: ["rotation"], rotation: 90, visible: true },
  },
};
assert.equal(pose(trimmedKeys, 4).x, 0);
assert.equal(pose(trimmedKeys, 4).rotation, 60);
// A rotation-only key must not restart the position curves. Re-evaluate
// after an edit and a backward seek to catch stale frame or channel indexes.
const sparseMotion = {
  keys: {
    1: { x: 0, y: 0, rotation: 0, visible: true, tween: true, ease: "in", curves: { y: "out" } },
    5: { rotation: 30, channels: ["rotation"], visible: true, tween: true },
    9: { x: 64, y: 64, rotation: 90, visible: true },
  },
};
const sampleMotion = (frame) => {
  const { x, y, rotation } = pose(sparseMotion, frame);
  return [x, y, rotation];
};
assert.deepEqual(sampleMotion(7), [36, 60, 60]);
assert.deepEqual(sampleMotion(3), [4, 28, 7.5]);
sparseMotion.keys[5].channels.push("x");
sparseMotion.keys[5].x = 40;
assert.deepEqual(sampleMotion(7), [52, 60, 60]);
delete sparseMotion.keys[5];
assert.deepEqual(sampleMotion(3), [4, 28, 5.625]);
assert.equal(pose({ keys: { 3: { x: 45 } } }, 1).x, 0);
assert.equal(
  pose(
    { keys: { 1: { x: 12, tween: true }, 10: { x: 30, visible: false } } },
    6,
  ).x,
  12,
);
assert.equal(pose({ keys: { 1: { x: 12, tween: true } } }, 7).x, 12);
for (const [ease, x] of [
  ["in", 1],
  ["out", 7],
  ["smooth", 2.5],
  ["linear", 4],
]) {
  const state = pose(
    {
      keys: {
        1: { x: 0, y: 0, visible: true, tween: true, ease },
        5: { x: 16, y: 0, visible: true },
      },
    },
    2,
  );
  assert.equal(state.x, x);
}
const { contour } = await import("../packages/runtime/index.js");
const square = { points: contour("rect"), fill: "#010203" },
  oval = { points: contour("ellipse"), fill: "#090a0b" };
const morph = {
  keys: {
    1: { shape: square, tween: true, visible: true },
    9: { shape: oval, visible: true },
  },
};
assert.deepEqual(pose(morph, 1).shape, square);
const middle = pose(morph, 5).shape;
assert.equal(middle.fill, "#050607");
assert(Math.abs(middle.points[12][0] - 0.926777) < 0.00001);
assert.deepEqual(pose(morph, 9).shape, oval);
assert.equal(contour("diamond")[12][0], 0.75);
const oldTween = pose(
  {
    scaleX: 2,
    keys: { 1: { x: 6, y: 4, tween: true }, 3: { x: 10, y: 8, visible: true } },
  },
  2,
);
assert.deepEqual(
  [oldTween.x, oldTween.y, oldTween.scaleX, oldTween.alpha],
  [8, 6, 2, 1],
);
assert.equal(graphicFrame({ sync: "single", start: 7 }, 500, 12), 7);
const scene = JSON.parse(fs.readFileSync("examples/station/project.json"));
for (const starts of [
  { 2: "Scene 1" },
  { 3: "" },
  { 4: 7 },
  { 290: "Outside" },
]) {
  const invalid = structuredClone(scene);
  invalid.symbols.station.sceneStarts = starts;
  assert.throws(() => validateScene(invalid), /duplicate scene/);
}
for (const change of [
  (c) => (c.symbol = "station"),
  (c) => (c.name = "train"),
  (c) => (c.start = 0),
  (c) => (c.sync = "bogus"),
  (c) => (c.track = ["x", 1, 500, 0, 5, "linear"]),
]) {
  const bad = structuredClone(scene);
  change(bad.symbols.station.children[0]);
  assert.throws(() => validateScene(bad));
}
const build = (args = [], env = process.env) => {
  const r = spawnSync(
    process.execPath,
    ["--import", "./tests/collect.js", "packages/compiler/build.js", ...args],
    { encoding: "utf8", env },
  );
  if (
    !args.length ||
    args[0] === "examples/form" ||
    args[0] === "coverage/loader" ||
    args[0] === "coverage/nested"
  )
    assert.equal(r.status, 0, r.stderr);
  else assert.notEqual(r.status, 0);
  return r.stderr;
};
const hash = () =>
  createHash("sha256")
    .update(
      fs
        .readdirSync("dist")
        .sort()
        .map((n) => fs.readFileSync("dist/" + n))
        .join(""),
    )
    .digest("hex");
const map = coverageLib.createCoverageMap({});
await (await import("./browser/url-loader.js")).checkLoader(map, build);
fs.cpSync("examples/station", "coverage/nested", { recursive: true });
const { addHelpers, invalidHelpers } = await import("./interfaces.js");
invalidHelpers(build);
addHelpers("coverage/nested");
fs.appendFileSync(
  "coverage/nested/frames/start.as",
  `
var helper:Named=new Specific("Ada");
trace("dispatch",helper.greet("Hello "),helper is Named,helper is Greeter,helper is Specific,helper is Sprite,(helper as Named)==helper);
import fl.controls.ComboBox;
import fl.data.DataProvider;
import flash.events.FocusEvent;
import flash.events.Event;
var cityList:ComboBox=new ComboBox();
cityList.name="Cities";
cityList.setSize(118,24);
cityList.x=280;
cityList.y=140;
cityList.dataProvider=new DataProvider([{label:"Madrid",data:"MAD"},{label:"Boston",data:"BOS"}]);
cityList.addEventListener(FocusEvent.FOCUS_IN,cityFocus);
cityList.addEventListener(FocusEvent.FOCUS_OUT,cityFocus);
cityList.addEventListener(Event.CHANGE,cityChange);
function cityFocus(e:FocusEvent):void{trace("cities",e.type);}
function cityChange(e:Event):void{trace("cities",cityList.selectedLabel,cityList.value,e.bubbles);}
addChild(cityList);
import flash.utils.ByteArray;
import flash.utils.Endian;
import flash.errors.EOFError;
function raiseIssue(kind:int):void {
  if(kind==1) throw new EOFError("empty",2030);
  if(kind==2) throw new ArgumentError("argument",12);
  if(kind==3) throw new RangeError("range",32);
  if(kind==4) throw new TypeError();
  if(kind==5) throw new ArgumentError();
  throw new Error("unknown",10);
}
function propagate(kind:int):void {
  try {
    raiseIssue(kind);
  } catch(e:EOFError){
    trace("caught eof",e.message,e.errorID);
  } finally {
    trace("cleanup",kind);
  }
}
function handleIssue(kind:int):void{
  try {
    propagate(kind);
  }catch(a:ArgumentError){
    trace("caught arg",a.name,a.errorID);
  }catch(r:RangeError){
    trace("caught range",r.name,r.errorID);
  }catch(other:Error){
    trace("caught other",other.name,other.errorID);
  }finally{
    trace("finished",kind);
  }
}
handleIssue(1);
handleIssue(2);
handleIssue(3);
handleIssue(4);
handleIssue(5);
handleIssue(6);
var packet:ByteArray=new ByteArray();
packet.endian=Endian.LITTLE_ENDIAN;
packet.writeShort(-300);
packet.writeUTF("café");
packet.position=0;
if(packet[0]==212 && packet.readShort()==-300 && packet.readUTF()=="café"){
    try { packet.readInt(); }
    catch (err:EOFError) {
        if(err.errorID==2030) packet[0] = 17;
    }
}
import flash.display.GraphicsPathCommand;
import flash.display.GraphicsPathWinding;
var words:Vector.<String>=new <String>["first",null];
words.push("last");
words.unshift("zero","one");
var oldWords:Vector.<String>=words.splice(1,2,"two");
trace("words",words.join("|"),oldWords.join("|"),words.pop(),words.shift(),words[1]==null);
var flags:Vector.<Boolean>=new Vector.<Boolean>(1);
flags[1]=true;
var objects:Vector.<Object>=new Vector.<Object>();
objects[0]=helper;
var wild:Vector.<*>=new Vector.<*>();
wild.push(42);
trace("flags",flags[0],flags[1],objects[0]==helper,wild[0]);
var fixed:Vector.<int>=new <int>[1,2,3];
fixed.fixed=true;
var errors:int=0;
try {fixed.push(4);} catch(a:RangeError){errors++;}
try {fixed.pop();} catch(b:RangeError){errors++;}
try {fixed.shift();} catch(c:RangeError){errors++;}
try {fixed.unshift(5);} catch(d:RangeError){errors++;}
try {fixed.splice(0,1);} catch(f:RangeError){errors++;}
try {trace(fixed[3]);} catch(g:RangeError){errors++;}
try {trace(fixed[-1]);} catch(h:RangeError){errors++;}
try {fixed[3]=3;} catch(j:RangeError){errors++;}
trace("fixed",errors,fixed.join("|"),fixed.splice(1,1,7).join("|"),fixed.join("|"));
fixed.fixed=false;
var more:Vector.<int>=fixed.slice(1);
var combo:Vector.<int>=fixed.concat(more);
var matrix:Vector.<Vector.<int>>=new Vector.<Vector.<int>>();
matrix.push(combo);
trace("nested",matrix[0].join(","),more.reverse().join(","),combo.indexOf(7),combo.lastIndexOf(7));
var points:Vector.<Point>=new Vector.<Point>(1);
trace("initial",points[0]==null);
points[0]=new Point(8,9);
var people:Vector.<Named>=new Vector.<Named>();
people.push(helper);
var concrete:Vector.<Specific>=new Vector.<Specific>();
concrete.push(new Specific("Sam"));
trace("types",points[0].x,people[0].greet("Hi "),concrete[0].greet("Hi "));
function incrementItem(v:int,i:int,all:Vector.<int>):int {return v+1;}
function above(v:int,i:int,all:Vector.<int>):Boolean {return v>2;}
var mapped:Vector.<int>=fixed.map(incrementItem);
var kept:Vector.<int>=fixed.filter(above);
trace("callbacks",mapped.join(","),kept.join(","),fixed.every(above),fixed.some(above));
var badTypes:int=0;
try {points.push(new Point(), helper);} catch(badPoint:TypeError){badTypes++;}
try {fixed.concat(words);} catch(badVector:TypeError){badTypes++;}
var same:Vector.<int>=Vector.<int>(mapped);
trace("safe",badTypes,points.length,same==mapped,mapped.splice(1).join(","));
var ranking:Vector.<int>=new <int>[11,2,3];
function compareItem(a:int,b:int):Number {return a-b;}
ranking.sort(compareItem);
trace("numeric",ranking.join(","));
var joined:Vector.<Named>=people.concat(concrete);
trace("extended",joined.length,joined[1].greet("Hi "));
var cmds:Vector.<int>=new <int>[GraphicsPathCommand.MOVE_TO,2,2,2];
var coords:Vector.<Number>=new <Number>[0,0,30,0,30,30,0,30];
coords[2]=31;
var pathTest:flash.display.Shape=new flash.display.Shape();
pathTest.graphics.beginFill(0x11ff22);
pathTest.graphics.drawPath(cmds,coords,GraphicsPathWinding.NON_ZERO);
trace("path",pathTest.hitTestPoint(10,10,true));
import flash.utils.Timer;
import flash.events.TimerEvent;
import flash.display.Sprite;
import flash.display.Shape;
import flash.display.BlendMode;
import flash.display.SimpleButton;
var emptyButton:SimpleButton=new SimpleButton();
emptyButton.name="emptyButton";
trace("packet",packet[0]);
addChild(emptyButton);
var emblem:Emblem = new Emblem();
emblem.name = "libraryInstance";
emblem.gotoAndStop(2);
addChild(emblem);
import flash.display.InteractiveObject;
var group:Sprite=new Sprite();
var interactive:InteractiveObject=group as InteractiveObject;
interactive.mouseEnabled=true;
group.buttonMode=true;
group.mouseChildren=false;
group.useHandCursor=false;
group.hitArea=null;
import flash.geom.Point;
import flash.geom.Rectangle;
var geoBox:Rectangle=new Rectangle(0,0,4,8);
geoBox.size=Point.interpolate(new Point(8,4),geoBox.size,0.5);
geoBox.offsetPoint(Point.polar(2,0));
var geoDistance:Number=Point.distance(geoBox.topLeft,geoBox.bottomRight);
var underPointer:Array=group.getObjectsUnderPoint(new Point(0,0));
var restricted:Boolean=group.areInaccessibleObjectsUnderPoint(new Point());
import flash.display.DisplayObject;
var lastDrop:DisplayObject=group.dropTarget;
group.name="badge";
group.blendMode=BlendMode.ADD;
var badge:Shape=new Shape();
badge.graphics.beginFill(0xee5500);
badge.graphics.drawCircle(0,0,10);
badge.graphics.endFill();
group.addChild(badge);
addChild(group);
group.x=stage.stageWidth-40;
group.y=stage.stageHeight-40;
var clockTimer:Timer=new Timer(20,2);
clockTimer.addEventListener(TimerEvent.TIMER, increment);
clockTimer.addEventListener(TimerEvent.TIMER_COMPLETE, finish);
function increment(e:TimerEvent):void { signal.rotation += 10; }
function finish(e:TimerEvent):void { signal.scaleY = 2; }
clockTimer.start();
`,
);
const nestedScene = structuredClone(scene);
nestedScene.symbols.station.scripts[287] = "uncaught.as";
fs.writeFileSync(
  "coverage/nested/frames/uncaught.as",
  'function failDeep():void { throw new TypeError("frame failure",42); } failDeep();',
);
nestedScene.symbols.emblem = {
  frames: 2,
  linkage: "Emblem",
  children: [{ name: "stamp", symbol: "seal" }],
};
nestedScene.symbols.seal = { frames: 1, art: [] };
for (const key of ["bad", "StudioSymbol1", "MovieClip", "Emblem"]) {
  const invalid = structuredClone(nestedScene);
  invalid.symbols.seal.linkage = key;
  assert.throws(() => validateScene(invalid), /linkage class/);
}
const badLibrary = structuredClone(nestedScene);
badLibrary.symbols.seal.field = "input";
assert.throws(() => validateScene(badLibrary), /vector symbol/);
nestedScene.symbols.station.children[1].sync = "loop";
validateScene(nestedScene);
delete nestedScene.symbols.station.children[1].sync;
nestedScene.symbols.clock.labels = { hold: 1 };
nestedScene.symbols.clock.actions = {
  1: `stop(); hand.x = 36; hand.gotoAndStop(3);
    import flash.geom.Point;
    import flash.utils.getTimer;
    trace("clock",getTimer());
    var coord:Point=localToGlobal(new Point(20,20));
    graphics.clear();
    graphics.beginFill(0x113355);
    graphics.drawRect(10,10,20,20);
    if (!hitTestPoint(coord.x,coord.y,true)) graphics.clear();
    graphics.drawCircle(10,50,5);
    graphics.drawRoundRect(0,65,30,20,4);
    graphics.drawEllipse(20,40,9,8);
    graphics.endFill();
    graphics.lineStyle(2,0xff00ff);
    graphics.moveTo(16,40);
    graphics.lineTo(20,48);
    graphics.curveTo(30,60,40,70);
    graphics.cubicCurveTo(42,70,44,76,50,85);
    graphics.lineStyle();
    graphics.beginFill(0xff0000,0.5);
    graphics.drawRect(12,35,5,4);
    graphics.endFill();`,
  7: "stop(); hand.x = 52; hand.gotoAndStop(4);",
};
nestedScene.symbols.needle.actions = { 3: "stop(); tip.x=17;" };
nestedScene.symbols.light.actions = { 1: "alpha = 0.75;" };
nestedScene.includeHidden = false;
nestedScene.symbols.draftArt = { frames: 1, art: [] };
nestedScene.symbols.studioTexture = { frames: 1, w: 10, h: 10, art: [] };
nestedScene.symbols.emblem.children.push(
  { name: "draftOnly", symbol: "draftArt", guide: true },
  { name: "hiddenOnly", symbol: "draftArt", hidden: true },
);
nestedScene.symbols.testArmature = {
  frames: 1,
  linkage: "Armature",
  children: [
    {
      name: "shoulder",
      symbol: "seal",
      ik: {
        lower: "forearm",
        target: "hand",
        a: 20,
        b: 20,
        skin: {
          source: "studioTexture",
          color: "#000000",
          width: 12,
          tip: 10,
          softness: 6,
        },
      },
    },
    { name: "forearm", symbol: "seal" },
    { name: "hand", symbol: "seal", x: 40 },
  ],
};
// The compiler must retain bitmap tiles referenced only by a shape.
nestedScene.symbols.stripes = {
  frames: 1,
  bitmap:
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
};
nestedScene.symbols.tiled = {
  frames: 1,
  w: 1,
  h: 1,
  art: [["rect", 0, 0, 1, 1, "#ffffff"]],
  bitmapFill: {
    source: "stripes",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    skew: 0,
    rotation: 0,
  },
};
nestedScene.symbols[nestedScene.root].children.push({
  name: "tiledFixture",
  symbol: "tiled",
  x: -50,
});
for (const invalid of [
  { source: "missing" },
  { w: 0 },
  { h: -1 },
  { skew: NaN },
]) {
  const bad = structuredClone(nestedScene);
  Object.assign(bad.symbols.tiled.bitmapFill, invalid);
  assert.throws(() => validateScene(bad), /Invalid bitmap fill/);
}
for (const video of [null, [], [null], [""]]) {
  const bad = structuredClone(nestedScene);
  Object.assign(bad.symbols.tiled, { kind: "video", frames: 1, video });
  assert.throws(() => validateScene(bad), /Invalid embedded video/);
}
// A tracing cue must not leak into the output, even as a library asset.
// An independent use of the same source must still work.
const bytes = (await import("./audio.js")).wave().toString("base64");
nestedScene.sounds = {
  shared: { name: "shared.wav", bytes },
  guideOnly: { name: "guide.wav", bytes },
};
Object.assign(nestedScene.symbols.station.cues, {
  280: { id: "guideOnly", mode: "stream", guide: true },
  281: { id: "shared", mode: "stream", guide: true },
  282: { id: "shared", mode: "stop" },
});
fs.writeFileSync("coverage/nested/project.json", JSON.stringify(nestedScene));
fs.writeFileSync(
  "coverage/nested/debug.json",
  JSON.stringify({ file: "start.as", lines: [3] }),
);
build(["coverage/nested"]);
const exportedScene = (await import("../dist/project.js")).default.scene;
assert.equal(exportedScene.symbols.draftArt, undefined);
assert.equal(exportedScene.sounds.guideOnly, undefined);
assert.equal(exportedScene.sounds.shared.bytes, bytes);
assert.deepEqual(Object.keys(exportedScene.symbols.station.cues), ["25", "282"]);
assert.equal(
  exportedScene.symbols.stripes.bitmap,
  nestedScene.symbols.stripes.bitmap,
);
assert.equal(exportedScene.symbols.emblem.children.length, 1);
assert.equal(exportedScene.symbols.studioTexture.w, 10);
await (await import("./browser/nested.js")).nested(map);
build(["examples/form", "--studio"]);
await (await import("./browser/form.js")).form(map);
build();
const digest = hash();
const fixture = "coverage/invalid";
fs.cpSync("examples/station", fixture, { recursive: true });
fs.writeFileSync(fixture + "/frames/start.as", "stop();\nmissingAPI();");
assert.match(build([fixture]), /start\.as\(2\)/);
fs.copyFileSync(
  "examples/station/frames/start.as",
  fixture + "/frames/start.as",
);
const doc = fixture + "/src/Main.as";
fs.writeFileSync(
  doc,
  fs.readFileSync(doc, "utf8").replace("ticks++;", "missingAPI();"),
);
assert.match(build([fixture]), /Main\.as/);
assert.match(
  build([fixture], { ...process.env, JAVA_HOME: "/missing" }),
  /ENOENT/,
);
assert.equal(hash(), digest);
const env = { ...process.env };
delete env.JAVA_HOME;
build([], env);
assert.equal(hash(), digest);
for (const root of ["dist", "build", ".tools/royale"]) {
  for (const f of fs.readdirSync(root, { recursive: true })) {
    assert(!/\.sw[fc]$/i.test(f), f);
    const path = root + "/" + f;
    if (fs.statSync(path).isFile())
      assert(
        !/^[CFZ]WS/.test(fs.readFileSync(path).subarray(0, 3).toString()),
        path,
      );
  }
}
await import("./browser/ui-kit.js");
map.merge((await import("./browser/mac-exports.js")).browserCoverage);
await (await import("./browser/languages.js")).checkLanguages(map, instrument);
await import("./browser/archive.js");
await (await import("./browser/studio.js")).checkStudio(map);
await (
  await import("./swf.js")
).checkMovie(fs.readFileSync("coverage/animation.swf"));
await exercise(map);
map.merge(globalThis.__coverage__);
for (const f of fs
  .readdirSync("coverage")
  .filter((n) => /^[0-9]+\.json$/.test(n)))
  map.merge(JSON.parse(fs.readFileSync("coverage/" + f)));
fs.writeFileSync("coverage/results.json", JSON.stringify(map));
for (const dir of ["apps", "packages"]) {
  for (const f of fs
    .readdirSync(dir, { recursive: true })
    .filter((n) => /\.[cm]?[jt]sx?$/.test(n) && !n.endsWith(".d.ts"))) {
    assert(map.files().includes(dir + "/" + f), "Unmeasured " + dir + "/" + f);
  }
}
for (const file of [...map.files(), "TOTAL"]) {
  const data = file === "TOTAL" ? null : map.fileCoverageFor(file);
  const s = data ? data.toSummary() : map.getCoverageSummary();
  console.log(
    file,
    ...["lines", "statements", "functions", "branches"].map(
      (k) => k + " " + s[k].pct + "%",
    ),
  );
  if (data)
    for (const [type, key] of [
      ["s", "statementMap"],
      ["f", "fnMap"],
      ["b", "branchMap"],
    ]) {
      for (const [n, count] of Object.entries(data[type]))
        if ([count].flat().includes(0)) {
          console.error(
            file,
            type,
            n,
            data[key][n].loc?.start ?? data[key][n].start,
            count,
          );
          process.exitCode = 1;
        }
    }
}
console.log("Export SHA256", digest);
