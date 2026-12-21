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
run(`
 var shadow=1, age=2, color=3, shade=4, flavor=5;
 function checkLocals(age){
   var before=shadow;
   shadow=7;
   if(false){var shadow;}else{var age;}
   for(var c in {}){var color;}
   for(var k=0;k<1;k++){continue;}
   switch(age){ case 0: var shade; }
   try{}catch(e){var flavor;}finally{}
   function nested(){var secret=6;}
   for(var cb=function(){var hidden;};false;){}
   return [before,shadow,age,color,shade,flavor];
 }
 function outerCaller(){return currentCaller();}
 function currentCaller(){return arguments.caller;}
`);
assert.deepEqual(read("checkLocals(8)"), [
  undefined,
  7,
  8,
  undefined,
  undefined,
  undefined,
]);
assert.deepEqual(read("[shadow,age,color,shade,flavor]"), [1, 2, 3, 4, 5]);
assert.equal(read("outerCaller()===outerCaller"), true);
assert.equal(read("currentCaller()"), null);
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
  var visits=[];
  search: outer: for(var r=0;r<5;r++) {
    inner: for(var col=0;col<3;col++){
      try {
        if(r==1) continue search;
        switch(col) {
          case 1: break inner;
          case 0: if (r==3) break outer;
        }
        visits.push(r);
      } finally { visits.push("f"); }
    }
  }
  check: for (var shade in bag) {
    do { if(shade=="red") continue check; } while(false);
    visits.push(shade);
  }
  skip: {visits.push("ok");break skip;visits.push("oops");}
`);
assert.deepEqual(value("visits"), [
  0,
  "f",
  "f",
  "f",
  2,
  "f",
  "f",
  "f",
  "blue",
  "green",
  "ok",
]);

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
run(`
  class demo.Signal {}
  class Warning extends demo.Signal {}
  var attempts=0;
  function handle(item) {
    try { throw item; }
    catch (msg:String) { return "text "+msg; }
    /* preserve these comments */ catch (e:Error) { return "error "+e.message; }
    catch (code:Number) { return "number "+code; }
    catch (flag:Boolean) { return "flag "+flag; }
    catch (signal:demo.Signal) { return "signal"; }
    catch (other:Object) { return "object"; }
    catch (fallback) { return "catch{}"; }
    finally {attempts++;}
  }
  function nested(){
    try{try {throw 4;} catch(e:String) {}}
    catch(y:Number){try{throw y+1;}catch(z){return z;}}
    catch(e:Error){return 0;}
  }
  try{throw null;}catch{attempts++;}
  var sparseCatch=[,,];
`);
assert.deepEqual(
  read(
    '[handle("x"),handle(new Error("fail")),handle(5),handle(true),handle(new Warning()),handle({}),handle(null)]',
  ),
  [
    "text x",
    "error fail",
    "number 5",
    "flag true",
    "signal",
    "object",
    "catch{}",
  ],
);
assert.equal(value("attempts"), 8);
assert.equal(read("nested()"), 5);
assert.throws(
  () => run("try{throw 1;}catch(a:String){;} catch(e:Error){}"),
  /1/,
);
assert.throws(
  () => run("try{throw 1;}catch(a:Number){throw 7;}catch(e){throw 5;}"),
  /7/,
);
early.run("try{throw 4;}catch(Code){caught=code;}");
assert.equal(early.read("caught"), 4);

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
run(`
  function Item() {}
  Item.prototype.kind="tool";
  Item.prototype.size=6;
  Item.prototype.hidden=true;
  var item=new Item();
  item.size=8;
  item.hidden=false;
  ASSetPropFlags(item,"hidden",1);
  var visible=[];
  for(var property in item){visible.push(property);}
`);
assert.deepEqual(value("visible").sort(), ["kind", "size"]);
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
    var caption:MovieClip;
    public function onEnterFrame():Void { value++; }
  }
`,
  lib.globals,
);
const caption = new Map();
const sprite = new Map([["caption", caption]]);
vm.construct(lib.globals.get("Sprite"), sprite);
assert.equal(sprite.get("caption"), caption);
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
clip.run(
  "MovieClip.prototype={move:function(dx){this.x+=dx;}};art.x=7;art.move(3);",
);
assert.equal(clip.read("art.x"), 10);
assert.equal(clip.read("MovieClip.prototype.isPrototypeOf(art)"), true);
assert.equal(clip.read("MovieClip.prototype.isPrototypeOf(this)"), false);
clip.scope.set(
  "other",
  nativeHandle(new Map(), clip.lib.globals.get("MovieClip")),
);
clip.run("other.x=1; other.move(2);");
assert.equal(clip.read("other.x"), 3);
for (const invalid of ["other", "art", "null"]) {
  clip.run("MovieClip.prototype=" + invalid + ";");
  assert.equal(clip.read("art.move"), undefined);
}
assert.equal(read("Counter.prototype.isPrototypeOf(q)"), true);
assert.equal(read("Label.prototype.isPrototypeOf(q)"), false);
assert.equal(read("({isPrototypeOf:5}).isPrototypeOf"), 5);
clip.scope.set("__target", (target) => target);
clip.run("tellTarget(art){saved=(this===art);this.x+=3;}");
assert.deepEqual(clip.read("[art.saved,art.x]"), [true, 13]);
clip.run("with(art){x+=1; this.flag=1;}");
assert.deepEqual(clip.read("[flag,art.flag,art.x]"), [1, undefined, 14]);

// Builtin extensions live in each movie's private tables. Neither the host
// nor a second player sees them. In particular they cannot create globals.
const builtins = movie(2);
builtins.run(`
  Object.prototype.avmDouble=function(){return this.v*2;};
  Array.prototype.avmLast=function(){return this[this.length-1];};
  Error.prototype.alertText=function(){return this.name+" "+this.message;};
  function P(){this.v=6;}
  var p=new P();
  var o=new Object();o.v=4;
  class Bag extends Array {
    function Bag(a,b){super(a,b);}
    function add(x){return super.push(x);}
    function get last(){return this.avmLast();}
  }
  class ChildBag extends Bag {}
  class SparseList extends Array {}
  class StatusError extends Error {
    function StatusError(code){super("status "+code);this.name="Status";}
  }
  class SubError extends StatusError {}
  class EmptyError extends Error {}
  var items=new ChildBag(3,8);
  var err=new SubError(404);
  var caught=false;
  try{throw err;}catch(e:Error){caught=e===err;}
`);
assert.deepEqual(
  builtins.read(
    "[p.avmDouble(),({v:2}).avmDouble(),o.avmDouble(),[7,8].avmLast()]",
  ),
  [12, 4, 8, 8],
);
assert.deepEqual(
  builtins.read(
    "[items instanceof Array,items instanceof Bag,items instanceof ChildBag]",
  ),
  [true, true, true],
);
assert.deepEqual(
  builtins.read("[items.length,items[0],items.last,items.add(5),items.last]"),
  [2, 3, 8, 3, 5],
);
assert.deepEqual(
  builtins.read("[new SparseList(9).length,new SparseList(3,4).join('-')]"),
  [9, "3-4"],
);
assert.throws(() => builtins.run("new SparseList(65537);"), /value too large/);
assert.deepEqual(
  builtins.read(
    "[caught,err instanceof SubError,err instanceof StatusError,err.message,err.alertText(),err.toString(),new EmptyError().message]",
  ),
  [true, true, true, "status 404", "Status status 404", "status 404", ""],
);
assert.deepEqual(
  builtins.read(
    "[p.__proto__===P.prototype,items.__proto__===ChildBag.prototype,ChildBag.prototype.__proto__===Bag.prototype,ChildBag.__proto__,[].__proto__,({}).__proto__]",
  ),
  [true, true, true, undefined, undefined, undefined],
);
assert.deepEqual(
  builtins.read(
    "[typeof avmDouble,Boolean.avmDouble,Number.avmDouble,Math.avmDouble,Number.NaN,({}).constructor,Array.prototype.constructor]",
  ),
  ["undefined", undefined, undefined, undefined, NaN, undefined, undefined],
);
assert.equal(builtins.read("Object.prototype.isPrototypeOf(o)"), true);
assert.equal(builtins.read("new Error('halt').alertText()"), "Error halt");
assert.equal(builtins.read("Array.prototype.isPrototypeOf(items)"), true);
builtins.run("p.__proto__='data';");
assert.deepEqual(builtins.read("[p.__proto__,p.avmDouble()]"), ["data", 12]);
assert.equal(read("({v:3}).avmDouble"), undefined);
assert.equal(read("[3].avmLast"), undefined);
assert.equal(Object.hasOwn(Object.prototype, "avmDouble"), false);
assert.equal(Object.hasOwn(Array.prototype, "avmLast"), false);
assert.equal(Object.hasOwn(Error.prototype, "alertText"), false);
builtins.run("Object.prototype=p;Array.prototype=null;");
assert.deepEqual(builtins.read("[({}).v,[1].avmLast,[2].join('')]"), [
  undefined,
  undefined,
  "2",
]);
early.run("Array.prototype.LAST=function(){return this[this.length-1];};");
assert.equal(early.read("[3,7].last()"), 7);

const project = movie(2);
const linked = movie(2);
linked.vm.run(
  classScripts({
    Team: `import demo.Util;
    class app.Team {
      static var count:Number=Util.one();
      static var mark:Number=demo.Util.value;
      static var member:Object=new demo.Worker();
    }`,
    Util: `class demo.Util {
      static var value:Number=demo.Numbers.first+1;
      static function one():Number{return 1;}
    }`,
    Base: `class demo.Base {static var level:Number=4;}`,
    Worker: `class demo.Worker extends demo.Base {
      static var score=level+1;
      var n=score;
    }`,
    Numbers: `class demo.Numbers { static var first:Number=3; }`,
    Left: `class Left { static var right=Right.getLeft(); static function id(){return 9;} }`,
    Right: `class Right { static var left=Left.id(); static function getLeft(){return left;} }`,
  }),
  linked.lib.globals,
);
assert.deepEqual(
  linked.read("[app.Team.count,Team.mark,Team.member.n,Left.right,Right.left]"),
  [1, 4, 5, 9, 9],
);
const staticChain = {};
for (let i = 0; i < 70; i++)
  staticChain["C" + i] =
    "class C" + i + " { static var n=C" + (i + 1) + ".n; }";
assert.throws(
  () => linked.vm.run(classScripts(staticChain), linked.lib.globals),
  /call depth/,
);
project.vm.run(
  classScripts({
    Worker:
      "import demo.*; class app.Worker extends demo.Agent implements demo.IMove { function go():Void { x++; } }",
    Agent:
      "dynamic class demo.Agent { var x:Number=0; public function stop():void { x=0; } }",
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
for (const operation of ["bag[large]=i;", "var converted=+large;"]) {
  assert.throws(
    () =>
      run(
        'var large="1"; while(large.length<65536)large+=large;for(var i=0;i<500;i++){' +
          operation +
          "}",
      ),
    /instruction limit/,
  );
}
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

// Resolve class contracts against the source collection, including inherited
// definitions, unrelated classes with the same field names and accessors.
const signatures = {
  Walker:
    "interface Walker { function move(n:Number, point:flash.geom.Point):Void; function get speed():Number; }",
  Base: "class Base { function get speed():Number {return 2;} }",
  Mover:
    "class Mover extends Base implements Walker { public function move(n:Number, point:Point):void{} }",
  Child: "class Child extends Mover {}",
};
assert.equal(classScripts(signatures).length, 4);
assert.equal(
  classScripts({
    View: "interface View { function set title(v:String):Void; }",
    Panel: `[Event(name="close",type="Object")]
    [InspectableList("title")] class Panel implements View {
      [Inspectable(defaultValue="title ]", type="String")]
      public var label:String;
      public function set title(v:String):Void {label=v;}
    }`,
  }).length,
  2,
);
assert.throws(
  () => run("class Bad {function set x(v):Number {}}"),
  /setters must return Void/,
);
for (const bad of [
  "private function move(n:Number, point:Point):Void{}",
  "public static function move(n:Number, point:Point):Void{}",
  "public function move(n:Number):Void{}",
  "public function move(n:Number, point:Point):Boolean{}",
  "public function move(n:String, point:Point):Void{}",
  "",
]) {
  assert.throws(
    () =>
      classScripts({
        ...signatures,
        Mover: "class Mover extends Base implements Walker {" + bad + "}",
      }),
    /Mover must implement public move\(Number,Point\):Void/,
  );
}
assert.throws(
  () =>
    classScripts({
      ...signatures,
      Child:
        "class Child extends Mover {function get speed():String{return 'high';}}",
    }),
  /Child must implement public get speed/,
);
assert.throws(
  () =>
    classScripts({ ...signatures, Invalid: "class Invalid extends Walker {}" }),
  /must implement interface Walker/,
);
assert.throws(
  () => classScripts({ Invalid: "class Invalid implements Missing {}" }),
  /Expected AS2 interface Missing/,
);
assert.throws(
  () =>
    classScripts({
      I: "interface I extends J {}",
      J: "interface J extends I {}",
    }),
  /Circular AS2 interface/,
);
assert.throws(
  () =>
    classScripts({
      I: "interface I {function index(k:Point):Object;}",
      J: "interface J extends I {function index(k:Number):Object;}",
    }),
  /Conflicting AS2 interface/,
);
assert.throws(
  () => classScripts({ Invalid: 'class Invalid { function ["name"]() {} }' }),
  /Expected a named member/,
);
assert.throws(
  () => classScripts({ Invalid: 'class Invalid { "key"() {} }' }),
  /Expected a named member/,
);
assert.throws(
  () =>
    classScripts({ Invalid: "class Invalid { var x:Number; function x(){} }" }),
  /Duplicate member/,
);
const chain = {};
for (let i = 0; i <= 130; i++)
  chain["I" + i] = "interface I" + i + " extends I" + (i + 1) + " {}";
assert.throws(() => classScripts(chain), /class graph too complex/);
assert.equal(
  classScripts({
    A: "interface A {function data(v, k:any):Array;}",
    B: "interface B extends A {}",
    C: "class C implements A,B {function data(v,k):String[] {return [];}}",
  }).length,
  3,
);

run(`
  class Reading {
    public static var offset:Number = initial();
    public static function initial():Number { return 8; }
    public var value:Number;
    function Reading(n:Number) { value=n || offset; }
    function get count():Number { return value; }
    function set count(n:Number):Void { value=n; }
  }
  class Calibrated extends Reading {
    var start:Number=value + 2;
    function Calibrated(n:Number) { super(n+1); start++; }
    function get count():Number { return super.count*2; }
    function set count(n:Number):Void { super.count=n/2; }
    function step():Number { super.count+=1; return ++super.count; }
    function raw():Number { return super.value; }
  }
  class Defaulted extends Reading { function Defaulted(n:Number){} }
  var cal=new Calibrated(4);
`);
assert.deepEqual(
  read("[Reading.offset,cal.start,cal.count,cal.raw()]"),
  [8, 8, 10, 5],
);
assert.equal(read("cal.hasOwnProperty('value')"), true);
assert.equal(read("cal.count=40"), 40);
assert.deepEqual(read("[cal.step(),cal.count,cal.raw()]"), [22, 44, 22]);
vm.assign(value("cal"), "count", 10);
assert.equal(read("cal.count"), 10);
assert.equal(read("new Defaulted(12).count"), 8);
assert.throws(
  () =>
    run(
      "class Late extends Reading { function Late() { value=0; super(); }} new Late();",
    ),
  /first constructor statement/,
);
run(`
  class Layout {
    public static var cols:Number=2, rows:Number=Math.max(3,4);
    private var palette:Array=[7,8], bounds:Object={x:4,y:5};
    var offset:Number
    public var apply:Function=function(a,b){return a+b;};
    var unused:Number
    function at(x:Number,y:Number):Number { return palette[x]+bounds.y+y; }
  }
  var grid = new Layout();
`);
assert.deepEqual(
  read("[Layout.cols,Layout.rows,grid.apply(4,2),grid.at(1,2)]"),
  [2, 4, 6, 15],
);
assert.throws(
  () => run("class Bad { public private static var x; }"),
  /Too many AS2 member modifiers/,
);
console.log(
  "Classic ActionScript scope, loops, closures, classes, inheritance, exceptions and bounded execution passed",
);
