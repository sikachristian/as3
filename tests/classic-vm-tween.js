import assert from "node:assert/strict";
import { Event, EventDispatcher } from "../packages/runtime/events.js";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { classicVM } from "../packages/compiler/classic-vm.js";
import { installTweens } from "../packages/compiler/classic-vm-tween.js";
import { environment } from "../packages/compiler/classic-environment.js";
import { parseClassic } from "../packages/compiler/classic.js";

const root = Object.assign(new EventDispatcher(), { _fps: 24 });
const scope = new Map();
const lib = classicLibrary(2);
const table = (data) => new Map(Object.entries(data));
const vm = classicVM(2, lib);
environment({ lib, vm, table, root, scope, flash: { utils: {} } });
installTweens({ lib, vm, root, table });
const run = (script) => vm.run(parseClassic(script, 2, "Tween"), scope);
const read = (expression) => {
  run("answer=(" + expression + ");");
  return scope.get("answer");
};
const frame = () => root.dispatchEvent(new Event("enterFrame"));
const subscribed = () => root.hasEventListener("enterFrame");

for (const style of [
  "None",
  "Regular",
  "Strong",
  "Back",
  "Bounce",
  "Elastic",
]) {
  const group = lib.get(lib.globals, style);
  const ease = (kind, t, ...args) =>
    lib.get(group, "ease" + kind)(t, 10, 80, 1, ...args);
  for (const kind of ["In", "Out", "InOut"]) {
    for (const t of [0.01, 0.15, 0.3, 0.4, 0.6, 0.99])
      assert(Number.isFinite(ease(kind, t)));
    assert.equal(ease(kind, 0), 10);
    assert.equal(ease(kind, 1), 90);
    assert(Math.abs(ease("In", 0.33) + ease("Out", 0.67) - 100) < 1e-8);
  }
  assert(Math.abs(ease("InOut", 0.5) - 50) < 1e-8);
  assert(Number.isFinite(ease("InOut", 0.37, 90, 0.45)));
}
assert.equal(read("None.easeNone(0,0,1,0)"), 1);
assert.equal(read("None.easeOut(2,5,0,6)"), 5);
assert.equal(read("Strong.easeIn(0.5,0,32,1)"), 1);
assert.equal(read("Regular.easeOut(0.5,0,20,1)"), 15);
run(`
  import mx.transitions.Tween;
  import mx.transitions.easing.*;
  class Slider {
    var reads:Number=0, writes:Number=0, x:Number=0;
    function get value():Number { reads++;return x; }
    function set value(v:Number):Void { writes++;x=v; }
  }
  var knob:Slider=new Slider();
  var anim:Tween=new mx.transitions.Tween(knob,"value",Regular.easeIn,10,110,4,false);
  var log=[];
  anim.onMotionChanged=function(t, pos){log.push(pos);};
  anim.onMotionFinished=function(t){log.push(t==this?"done":"oops");};
  anim.onMotionLooped=function(){log.push("loop");};
  anim.onMotionStopped=function(){log.push("stop");};
  anim.onMotionStarted=function(){log.push("start");};
  var listener={};
  listener.onMotionResumed=function(){log.push("resume");};
  anim.addListener(listener);
`);
assert.deepEqual(read("[knob.reads,knob.writes,knob.x]"), [0, 1, 10]);
assert.deepEqual(
  read("[anim instanceof Tween, anim.isPlaying, anim.time, anim.FPS]"),
  [true, true, 0, 24],
);
assert.deepEqual(
  read("[anim.begin,anim.finish,anim.duration,anim.position]"),
  [10, 110, 4, 10],
);
assert.equal(subscribed(), true);
frame();
frame();
assert.equal(read("knob.value"), 35);
run("anim.stop();anim.stop();");
assert.equal(subscribed(), false);
frame();
assert.deepEqual(read("log"), [16.25, 35, "stop"]);
run("anim.resume();");
frame();
frame();
assert.equal(read("anim.isPlaying"), false);
assert.equal(subscribed(), false);
assert.deepEqual(read("log"), [
  16.25,
  35,
  "stop",
  "resume",
  66.25,
  110,
  "done",
]);
run("log=[];anim.yoyo();anim.nextFrame();anim.prevFrame();");
assert.deepEqual(read("log"), [110, "start", 103.75, 110]);
run("anim.time=2;anim.position=32;anim.stop();anim.fforward();");
assert.equal(read("knob.value"), 10);
run("anim.continueTo(50);anim.looping=true;anim.time=6;");
assert.deepEqual(read("[anim.time,anim.position,log[log.length-1]]"), [
  2,
  20,
  "loop",
]);
run(
  "anim.rewind(1);anim.stop();anim.begin=4;anim.finish=10;anim.duration=2;anim.FPS=12;anim.looping=false;anim.start();",
);
frame();
assert.equal(read("anim.time"), 0);
frame();
assert.equal(read("anim.position"), 5.5);
frame();
frame();
assert.equal(read("anim.position"), 10);
assert.equal(subscribed(), false);
run(`
  var clock={};
  var timer=new Tween(clock,"sec",null,0,100,1,true);
  var sibling=new Tween(clock,"x",None.easeNone,1,2,1);
  timer.onMotionChanged=function(){sibling.stop();};
`);
frame();
assert.equal(read("clock.x"), 1);
for (let i = 1; i < 12; i++) frame();
assert(Math.abs(read("clock.sec") - 50) < 1e-6);
for (let i = 12; i < 24; i++) frame();
assert.deepEqual(read("[timer.isPlaying,timer.time,clock.sec]"), [
  false,
  1,
  100,
]);
assert.equal(subscribed(), false);
run(`
  function custom(t,b,c,d){return b + c*t/d;}
  var script=new Tween(clock,"v",custom,10,40,3);
  script.nextFrame();
`);
assert.equal(read("clock.v"), 20);
run("script.func=function(){return NaN;};");
assert.throws(frame, /Invalid Tween value/);
assert.equal(subscribed(), false);
assert.throws(
  () => run('new Tween(null,"x",null,0,1,2);'),
  /Cannot set property/,
);
assert.equal(subscribed(), false);
run('for(var i=0;i<256;i++){new Tween(clock,"x",null,0,1,1);}');
assert.throws(() => run('new Tween(clock,"x",null,0,1,1);'), /Too many Tweens/);
frame();
assert.equal(subscribed(), false);
console.log(
  "Classic mx.transitions.Tween, six easing families, broadcast events, playback and cleanup passed",
);
