// No browser globals are supplied in this test. The same scripts are compiled
// into the standalone player in classic.js.
import assert from "node:assert/strict";
import { classicVM } from "../packages/compiler/classic-vm.js";
import {
  classicLibrary,
  nativeHandle,
} from "../packages/compiler/classic-library.js";
import { parseClassic, classScripts } from "../packages/compiler/classic.js";
import { normalizeClasses } from "../packages/compiler/classic-classes.js";

function movie(version, options) {
  const lib = classicLibrary(version),
    vm = classicVM(version, { ...lib, ...options }),
    scope = new Map();
  const run = (source, context = scope) =>
    vm.run(parseClassic(source, version, "Timeline"), context);
  const value = (name) => vm.lookup(scope, name);
  const read = (expression) => {
    run("answer = (" + expression + ");");
    return value("answer");
  };
  return { scope, lib, vm, run, read, value };
}

const early = movie(1);
early.run(
  "var Score=12; var tile={Speed:2}; function BOOST(V){scOre+=v;} boost(Tile.SPEED);",
);
assert.equal(early.read('SCORE add " pts"'), "14 pts");
assert.equal(early.read("10 lt 2 AND NOT false"), true);
assert.equal(early.read('score eq "14"'), true);
const { vm, scope, lib, run, read, value } = movie(2);
run(`
  var SCORE:Number=5, score=3;
  score += before(6);
  function before(arg:Number):Number { return arg * 2; }
  var typed:String = "hello";
  function sum(a,b) { return arguments[0]+b; }
  var c = {key:"a", "key2":3, 2:4, [typed]:"there"};
  c.callMe=function(){ return this.key+this.key2; };
  var n = 7; var n;
  var sparse=[1,,3], nothing;
`);
assert.equal(value("SCORE"), 5);
assert.equal(value("score"), 15);
assert.equal(read("c.callMe()"), "a3");
assert.equal(read("c.hello+c[2]"), "there4");
assert.equal(read("sum(3,4)"), 7);
assert.equal(read("sum.call(null,4,5)"), 9);
assert.equal(
  read("(function(a){return a>0?arguments.callee(a-1)+1:0;})(5)"),
  5,
);
assert.deepEqual(value("sparse"), [1, undefined, 3]);
assert.equal(read("sparse[10]=4"), 4);
assert.equal(read("sparse[10]++"), 4);
assert.equal(value("n"), 7);
assert.equal(value("nothing"), undefined);
assert.equal(read("this.score"), 15);
assert.equal(read("c['key'+'2'] += 2"), 5);
assert.equal(read("delete c.key2"), true);
assert.equal(read("'key2' in c"), false);
assert.equal(read("typeof c.callMe"), "function");
assert.equal(read("typeof null"), "null");
assert.equal(read("void 3"), undefined);
assert.equal(read("new Number('3')"), 3);
assert.deepEqual(read("new Array(2,4)"), [2, 4]);
assert.equal(read("new Date(0) instanceof Date"), true);
assert.equal(read("new Object() instanceof Object"), true);
assert.equal(read("sparse instanceof Array"), true);
assert.deepEqual(read("[n++, --n, n--, ++n]"), [7, 7, 7, 7]);
assert.equal(read("(n+=2,n*=5,n)"), 45);
assert.equal(read("true ? false ? 0 : 2 : missing()"), 2);
assert.equal(read("false && missing() || 4"), 4);
assert.equal(read("true && 5 || missing()"), 5);
assert.equal(read("null ?? 6"), 6);
assert.equal(read("4 ?? missing()"), 4);

for (const [script, result] of [
  ["+('3')", 3],
  ["-2", -2],
  ["~1", -2],
  ["!true", false],
  ["4+5", 9],
  ["7-1", 6],
  ["7/2", 3.5],
  ["7%3", 1],
  ["4<5", true],
  ["4>5", false],
  ["4<=5", true],
  ["4>=5", false],
  ["5 & 3", 1],
  ["5 | 3", 7],
  ["5 ^ 3", 6],
  ["2 << 3", 16],
  ["4 >> 1", 2],
  ["-1 >>> 31", 1],
  ["3==='3'", false],
  ["3!=='3'", true],
  ["3=='3'", true],
  ["3!=3", false],
  ["null==undefined", true],
  ["c==c", true],
  ["{}=={}", false],
  ["[4,5]+''", "4,5"],
  ["c+''", "[object Object]"],
  ["sum+''", "[type Function]"],
])
  assert.equal(read(script), result, script);

run(`
  function outer(x) {
    var count = x;
    return function inner(delta) {
      if(delta < 0) return inner(-delta);
      return count += delta;
    };
  }
  var inc = outer(2);
  var a=inc(3), b=inc(-4);
  function guard(x){ if(x<1) return; else return x; }
  var all=0;
  for(var i=0; i<5; ++i) {
    if(i===2) continue;
    all+=i;
  }
  var j; for(j=0;;j++) { if(j===4) break; }
  var k=0; while(k<2) k++;
  do { k--; } while(k>0);
  function first(){ for(;;)return 4; }
  var bag={red:1,blue:2,green:4}, total=0;
  for(var label in bag) {if(label==="red")continue; total+=bag[label];}
  var l; for(l in bag) break;
  function choose(bag) { for(var name in bag) return bag[name]; }
  function rating(n) {
    var rank=0;
    switch(n) {
      case 0:rank+=1;
      case 1:rank+=2;break;
      default:return -1;
    }
    return rank;
  }
  switch(10){case 4:break;}
  with(bag){ green=red+blue; }
`);
assert.equal(value("a"), 5);
assert.equal(value("b"), 9);
assert.equal(read("guard(0)"), undefined);
assert.equal(read("guard(8)"), 8);
assert.equal(value("all"), 8);
assert.equal(value("j"), 4);
assert.equal(value("k"), 0);
assert.equal(read("first()"), 4);
assert.equal(value("total"), 6);
assert.equal(value("l"), "red");
assert.equal(read("choose(bag)"), 1);
assert.equal(read("bag.green"), 3);
assert.deepEqual(read("[rating(0), rating(1), rating(9)]"), [3, 2, -1]);

run(`
  var cleaned=false, caught="",ok=0;
  function fine(){try { return 4; } finally {return 7;}}
  try { throw {error:"bad"}; } catch (ex) {caught=ex.error;} finally {cleaned=true;}
  try {ok++;} catch(ex){ok=0;}
`);
assert.equal(value("cleaned"), true);
assert.equal(value("caught"), "bad");
assert.equal(value("ok"), 1);
assert.equal(read("fine()"), 7);
assert.throws(() => run('try { throw "fail"; } finally {ok++;}'), /fail/);
assert.equal(value("ok"), 2);

assert.equal(
  normalizeClasses(
    'class /* ignored */ Ball { function Ball(){ var x="class { }"; } } var y;',
  ),
  'class /* ignored */ Ball {  constructor(){ var x="class { }"; } } var y;',
);
run(`
  class Counter {
    public static var initial:Number = 2;
    private var next:Number=initial+1;
    public function Counter(n:Number){ this.next+=n; }
    public function step():Number { return ++next; }
    public function advance():Number { return step(); }
    public function get count():Number { return next; }
    public function set count(n:Number):Void { next=n; }
    public static function one() {return 1;}
  }
  class Child extends Counter {
    function Child() { super(4); }
    function step() { return super.step()+10; }
  }
  class Grand extends Counter {}
  var q = new Child();
  var g = new Grand(6);
  function Label(x) { this.x=x; }
  Label.prototype.inc = function() {return ++this.x;};
  var label=new Label(2);
  function Factory() { return {ready:true}; }
  function Solo() {}
  Solo.prototype=null;
`);
assert.equal(read("q.step()"), 18);
assert.equal(read("q.count"), 8);
assert.equal(read("q.count=5"), 5);
assert.equal(read("q.step()"), 16);
assert.equal(read("q.advance()"), 17);
assert.equal(read("Child.one()"), 1);
assert.equal(read("g.count"), 9);
assert.equal(read("q instanceof Child"), true);
assert.equal(read("q instanceof Counter"), true);
assert.equal(read("q instanceof Label"), false);
assert.equal(read("q instanceof Missing"), false);
assert.equal(read("'count' in q"), true);
assert.equal(read("label.inc()"), 3);
assert.equal(read("new Solo() instanceof Label"), false);
assert.equal(read("new Factory().ready"), true);
assert.throws(() => run("class Fail extends Absent {}"), /Unknown base class/);
assert.throws(
  () => vm.call(undefined, scope, []),
  /Expected an ActionScript function/,
);

lib.globals.set("MovieClip", () => {});
run(
  `
  class Sprite extends MovieClip {
    var value:Number=1;
    public function onEnterFrame():Void { value++; }
  }
`,
  lib.globals,
);
const sprite = new Map();
vm.construct(lib.globals.get("Sprite"), sprite);
vm.call(vm.lookup(sprite, "onEnterFrame"), sprite, []);
assert.equal(sprite.get("value"), 2);
const clip = movie(2, { isClip: (obj) => obj === sprite });
clip.lib.globals.set("MovieClip", () => {});
clip.scope.set("art", sprite);
assert.equal(clip.read("typeof art"), "movieclip");
assert.equal(clip.read("art instanceof MovieClip"), true);
assert.equal(clip.read("this instanceof MovieClip"), false);
assert.equal(clip.read("MovieClip(art)"), sprite);
assert.equal(clip.read("MovieClip(this)"), null);

const project = movie(2);
project.vm.run(
  classScripts({
    Worker:
      "import demo.*; class app.Worker extends demo.Agent implements demo.IMove { function go():Void { x++; } }",
    Agent: "dynamic class demo.Agent { var x:Number=0; }",
    IMove: "interface demo.IMove extends IStop { function go():Void; }",
    IStop: "interface demo.IStop { function stop():Void; }",
  }),
  project.lib.globals,
);
project.run("import app.Worker; var w=new app.Worker(); w.go();");
assert.equal(project.read("w.x"), 1);
assert.equal(project.read("w instanceof Worker"), true);
assert.equal(project.read("w instanceof demo.Agent"), true);
assert.equal(project.read("w instanceof demo.IMove"), true);
assert.equal(project.read("w instanceof IStop"), true);
assert.equal(project.read("demo.Agent(w)"), project.value("w"));
assert.equal(project.read("w instanceof MovieClip"), false);
assert.throws(() => project.run("new IStop()"), /Cannot instantiate interface/);
assert.throws(
  () => project.run("interface Bad { label:String; }"),
  /Expected interface method/,
);
assert.throws(
  () => project.run("var num=2; class num.Name {}"),
  /Invalid package/,
);
project.run("class Local implements IStop {} var local=new Local();");
assert.equal(project.read("local instanceof Worker"), false);
project.lib.globals.set("Custom", function Custom() {});
project.scope.set(
  "native",
  nativeHandle(new Map(), project.lib.globals.get("Custom")),
);
assert.equal(project.read("native instanceof Custom"), true);

// Treat host object names solely as opaque keys. Recursive closures and
// programs that try to hide runaway loops in try/catch must stop promptly.
assert.equal(read("this.constructor"), undefined);
assert.equal(read("c.__proto__"), undefined);
assert.equal(read("({}).constructor"), undefined);
assert.equal(read("typeof globalThis"), "undefined");
assert.equal(read("typeof Function"), "undefined");
assert.throws(() => run("missing();"), /Unsupported ActionScript call missing/);
assert.throws(
  () => run("c.missing();"),
  /Unsupported ActionScript call missing/,
);
assert.throws(
  () => run("c['absent']();"),
  /Unsupported ActionScript call expression/,
);
assert.throws(() => run("try{ while(true); } catch(e){}"), /instruction limit/);
assert.equal(vm.lookup(value("q"), "count"), 7);
assert.throws(
  () => run("var buffers=[]; while(true) buffers.push(new Array(65536));"),
  /instruction limit/,
);
assert.throws(
  () => run("function recurse(){recurse();} recurse();"),
  /call depth/,
);
assert.throws(() => run('var s="x"; while(true) {s+=s;}'), /value too large/);
assert.throws(
  () => run("var tooBig=[" + ",".repeat(65537) + "];"),
  /Array literal too large/,
);
assert.throws(
  () => run("var invalid=1**2;"),
  /Unsupported ActionScript operator/,
);
assert.throws(
  () => vm.run([{ type: "Unknown" }], scope),
  /Unsupported ActionScript expression/,
);
assert.equal(read("3+4"), 7);
console.log(
  "Classic ActionScript scope, loops, closures, classes, inheritance, exceptions and bounded execution passed",
);
