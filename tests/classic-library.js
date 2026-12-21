import assert from "node:assert/strict";
import { parseExpression } from "@babel/parser";
import {
  flash4,
  normalizeLegacy,
} from "../packages/compiler/classic-env-flash4.js";
import {
  classicLibrary,
  normalizeAS1,
  rewriteAS1,
  text,
  nativeHandle,
  nativeInstance,
  nativeText,
} from "../packages/compiler/classic-library.js";

const original =
  "var add = 12; box.add(1); // a eq b\n/* lt */ trace(\"x ne y\" ADD '!' );";
assert.equal(
  normalizeLegacy(
    'tellTarget(eval("box"+i)){stop();} ifFrameLoaded(int(2.5)){play();}',
  ),
  'with(__target(eval("box"+i))){stop();} if(true){play();}',
);
assert.equal(
  normalizeLegacy(
    'on(keyPress "<Space>", release){ stop(); } onClipEvent(load){ play(); }',
  ),
  'on("<Space>", release);{ stop(); } onClipEvent(load);{ play(); }',
);
assert.equal(
  normalizeLegacy('tellTarget /* ignored ) */ ("(") // preserved\n{stop();}'),
  'with(__target /* ignored ) */ ("(")) // preserved\n{stop();}',
);
assert.equal(normalizeLegacy("stop();"), "stop();");
const ordinary =
  'on("literal"); trace("on(load) {"); // tellTarget(x){\n/* ifFrameLoaded(a){ */';
assert.equal(normalizeLegacy(ordinary), ordinary);
assert.equal(
  normalizeLegacy(
    'ifFrameLoaded((function(){tellTarget("a"){play();}})()){stop();}',
  ),
  "if(true){stop();}",
);
assert.equal(
  flash4('Go to and Play (Scene 2, 3)\nGo to and Stop ("Scene 1", 1)'),
  'gotoAndPlay("Scene 2", 3);\ngotoAndStop("Scene 1", 1);',
);
assert.equal(
  normalizeAS1("Add(2); IF (TrUE) { VAR a = FALSE; THIS.Do(a); }"),
  "Add(2); if (true) { var a = false; this.Do(a); }",
);
for (const code of [
  original,
  "/*\nGo to and Stop\n*/\ntrace(5 & 3);",
  "Stop\n\0",
])
  assert.equal(flash4(code), code);
assert.equal(
  flash4(
    [
      "On (Release)",
      "Comment: go",
      'Set Variable: "score" = 3',
      'Set Property ("/box", X Position) = /:score + 1',
      'Set Property ("/box", _alpha) = 80',
      'Begin Tell Target ("/box")',
      "Loop While (n < 3)",
      "n++;",
      "End Loop",
      "If (/:score = 3)",
      'Trace ("A&B" & /:score)',
      "Else If (n <> 2)",
      'Go to and Play ("later")',
      "Else",
      "Stop",
      "End If",
      "End Tell Target",
      "If Frame Is Loaded (2)",
      "Play",
      "End Frame Loaded",
      "End On",
    ].join("\r\n"),
  ),
  [
    "on(Release){",
    "",
    'setVariable("score",3);',
    'setProperty("/box",_x,getVariable("/:score") + 1);',
    'setProperty("/box",_alpha,80);',
    'tellTarget("/box"){',
    "while(n < 3){",
    "n++;",
    "}",
    'if(getVariable("/:score") == 3){',
    'trace("A&B"  add  getVariable("/:score"));',
    "}else if(n != 2){",
    'gotoAndPlay("later");',
    "}else{",
    "stop();",
    "}",
    "}",
    "ifFrameLoaded(2){",
    "play();",
    "}",
    "}",
  ].join("\n"),
);
assert.equal(
  flash4(
    "On Clip Event (Load)\nStop All Sounds\ncustom() // preserve\nEnd On Clip Event",
  ),
  "onClipEvent(Load){\nstopAllSounds();\ncustom()\n}",
);
assert.equal(normalizeAS1(original), original.replace("ADD", "+  "));
assert.equal(
  normalizeAS1("if (NOT foo AND bar OR baz) ok();"),
  "if (!   foo &&  bar || baz) ok();",
);
assert.equal(
  normalizeAS1("a.not(); not = {not: 42};"),
  "a.not(); not = {not: 42};",
);
for (const [name, operator] of Object.entries({
  eq: "==",
  ne: "!=",
  lt: "<",
  le: "<=",
  gt: ">",
  ge: ">=",
  add: "+",
})) {
  const source = "(10) /* remark */ " + name + " (2)";
  const normalized = normalizeAS1(source);
  assert.equal(normalized.length, source.length);
  const result = rewriteAS1(parseExpression(normalized), source);
  assert.equal(result.operator, operator);
  for (const side of [result.left, result.right]) {
    assert.equal(side.operator, "+");
    assert.equal(side.left.value, "");
    assert.equal(rewriteAS1(side, source), side);
  }
}
const normalMath = "1 /* eq */ + 2",
  mathExpression = parseExpression(normalMath);
assert.equal(rewriteAS1(mathExpression, normalMath), mathExpression);

const as1 = classicLibrary(1);
const ctor = as1.globals.get("array");
assert(nativeInstance(nativeHandle(new Map(), ctor), ctor));
assert(!nativeInstance(new Map(), ctor));
const handle = new Map();
nativeText(handle, () => "Point");
assert.equal(text(handle), "Point");
nativeText(handle, () => text(handle));
assert.throws(() => text(handle), /Recursive ActionScript text/);
nativeText(handle, () => "OK");
assert.equal(text(handle), "OK");
const values = as1.globals.get("array")(3);
assert.equal(as1.get(values, "Length"), 3);
as1.set(values, "Label", "test");
assert.equal(as1.get(values, "label"), "test");
assert.equal(as1.has(values, "LABEL"), true);
assert.equal(as1.get(values, "PUSH")("x"), 4);
assert.equal(as1.get(values, 3), "x");
assert.equal(as1.remove(values, "lAbel"), true);
assert.equal(as1.get(as1.globals.get("math"), "Pi"), Math.PI);
const { get, set, has, remove, keys, globals } = classicLibrary(2);
const global = (k) => globals.get(k);
const localError = global("Error")("issue");
assert(nativeInstance(localError, global("Error")));
assert.equal(text(localError), "issue");
assert.equal(global("math"), undefined);
assert.equal(global("Math").get("sqrt")(64), 8);
assert.equal(global("Math").get("atan2")(1, 0), Math.PI / 2);
assert.equal(global("Object")(globals), globals);
const obj = global("Object")();
assert(obj instanceof Map);
assert.equal(has(obj, "constructor"), false);
assert.equal(get(0, "constructor"), undefined);
assert.equal(get("a", "__proto__"), undefined);
assert.equal(get(global("Number"), "constructor"), undefined);
assert.equal(get(null, "alpha"), undefined);
assert.equal(set(obj, "__proto__", 1), 1);
assert.equal(get(obj, "__proto__"), 1);
assert.deepEqual(keys(obj), ["__proto__"]);
assert.deepEqual(keys([1, 2]), ["0", "1"]);
assert.equal(get(obj, "hasOwnProperty")("__proto__"), true);
assert.equal(get(obj, "propertyIsEnumerable")("__proto__"), true);
assert.equal(get(obj, "toString")(), "[object Object]");
assert.equal(remove(obj, "__proto__"), true);
assert.equal(has(obj, "__proto__"), false);
const locked = new Map([
  ["one", 1],
  ["two", 2],
]);
global("ASSetPropFlags")(locked, "one,absent", 7);
assert.deepEqual(keys(locked), ["two"]);
assert(!get(locked, "propertyIsEnumerable")("one"));
assert(get(locked, "hasOwnProperty")("one"));
set(locked, "one", 12);
assert.equal(get(locked, "one"), 1);
assert(!remove(locked, "one"));
global("ASSetPropFlags")(locked, ["two"], 1);
assert.deepEqual(keys(locked), []);
global("ASSetPropFlags")(locked, null, 0, 7);
assert.deepEqual(keys(locked), ["one", "two"]);
assert(remove(locked, "one"));
for (const name of ["Object", "Array", "Error"]) {
  const ctor = global(name);
  const prototype = get(ctor, "prototype");
  assert(prototype instanceof Map);
  assert.equal(prototype.size, 0);
  assert.equal(get(prototype, "constructor"), undefined);
  assert.equal(get(prototype, "__proto__"), undefined);
  assert(!keys(ctor).includes("prototype"));
  assert(!remove(ctor, "prototype"));
  set(prototype, "local", name);
  assert.equal(get(prototype, "local"), name);
  const separate = classicLibrary(2);
  const other = separate.get(separate.globals, name);
  assert.notEqual(ctor, other);
  assert.notEqual(prototype, separate.get(other, "prototype"));
  assert.equal(
    separate.get(separate.get(other, "prototype"), "local"),
    undefined,
  );
  const legacy = as1.get(as1.globals, name);
  assert(as1.get(legacy, "PROTOTYPE") instanceof Map);
}
set(global("Object"), "prototype", obj);
assert.equal(get(global("Object"), "prototype"), obj);
assert.equal(get(global("Number"), "toString")(), "[type Function]");
assert.throws(() => set("x", "a", 0), TypeError);
assert.throws(() => set(null, "a", 0), TypeError);
const fn = function (arg) {
  return get(this, "score") + arg;
};
set(obj, "score", 5);
assert.equal(get(fn, "call")(obj, 3), 8);
assert.equal(get(fn, "apply")(obj, [5]), 10);
assert.equal(get(global("String"), "apply")(obj), "");
assert.throws(() => get(fn, "apply")(obj, obj), TypeError);
const readScore = function () {
  return get(this, "score");
};
assert.equal(get(obj, "addProperty")("", readScore, null), false);
assert.equal(get(obj, "addProperty")("anything", null), false);
assert.equal(get(obj, "addProperty")("anything", readScore, 3), false);
assert.equal(get(obj, "addProperty")("points", readScore, null), true);
set(obj, "points", 10);
assert.equal(get(obj, "points"), 5);
assert.equal(
  get(obj, "addProperty")("points", readScore, function (value) {
    set(this, "score", value);
  }),
  true,
);
set(obj, "points", 10);
assert.equal(get(obj, "points"), 10);
assert.equal(get(obj, "watch")("score", null), false);
assert.equal(
  get(obj, "watch")("score", (key, old, next, add) => old + next + add, 3),
  true,
);
set(obj, "score", 4);
assert.equal(get(obj, "points"), 17);
assert.equal(get(obj, "unwatch")("score"), true);
assert.equal(get(obj, "unwatch")("score"), false);
remove(obj, "points");
assert.equal(get(obj, "points"), undefined);
assert.equal(get(global("Error")("failed"), "toString")(), "failed");
assert.equal(get(global("Error")(), "message"), "");

const make = global("Array");
assert.deepEqual(make(1, 2), [1, 2]);
assert.deepEqual(make("a"), ["a"]);
assert.throws(() => make(2 ** 30), RangeError);
const arr = make();
assert.equal(set(arr, 1, 35), 35);
assert.equal(get(arr, "1"), 35);
assert.equal(has(arr, "1"), true);
assert.equal(has(arr, "0"), false);
assert.equal(has(arr, "length"), true);
assert.equal(remove(arr, 1), true);
assert.equal(set(arr, "length", 0), 0);
assert.throws(() => set(arr, "length", 1e7), RangeError);
assert.throws(() => set(arr, "10000000", 0), RangeError);
set(arr, "Label", null);
set(arr, "Label", 2);
assert.deepEqual(keys(arr), ["Label"]);
assert.equal(has(arr, "label"), false);
assert.equal(get(arr, "push")(1, 2), 2);
assert.equal(get(arr, "unshift")(0), 3);
assert.equal(get(arr, "pop")(), 2);
assert.equal(get(arr, "shift")(), 0);
assert.equal(get(arr, "join")(), "1");
assert.deepEqual(get(arr, "concat")([2, 3], 4), [1, 2, 3, 4]);
assert.deepEqual(get(arr, "splice")(1, 0, 2, 3), []);
assert.deepEqual(get(arr, "slice")(1), [2, 3]);
assert.deepEqual(get(arr, "reverse")(), [3, 2, 1]);
assert.deepEqual(get(arr, "splice")(1), [2, 1]);
assert.deepEqual(arr, [3]);
assert.throws(() => get(make(65536), "push")(1), RangeError);
assert.throws(() => get(arr, "concat")(make(65536)), RangeError);
assert.throws(() => get([1, 2, 3], "join")(".".repeat(600000)), RangeError);
assert.equal(get([1, [2, 3], null, 4], "join")("|"), "1|2,3||4");
const cycle = [1];
cycle.push(cycle);
assert.equal(text(cycle), "1,");
const chain = [];
let tail = chain;
for (let i = 0; i < 70; i++) {
  const next = [];
  tail.push(next);
  tail = next;
}
assert.throws(() => text(chain), RangeError);
const growth = make(400).fill(make(400));
assert.throws(() => text(growth), RangeError);
assert.equal(global("Number")([12]), 12);
const descending = get(make, "DESCENDING");
const numeric = get(make, "NUMERIC");
const letters = ["b", "A", "a"];
assert.deepEqual(
  get(
    letters,
    "sort",
  )(get(make, "CASEINSENSITIVE") | get(make, "RETURNINDEXEDARRAY")),
  [1, 2, 0],
);
assert.deepEqual(letters, ["b", "A", "a"]);
assert.equal(get([1, 2, 2], "sort")(get(make, "UNIQUESORT")), 0);
assert.deepEqual(get(letters, "sort")(), ["A", "a", "b"]);
assert.deepEqual(get([1, 22, 3], "sort")(descending | numeric), [22, 3, 1]);
assert.deepEqual(
  get([2, 31, 12], "sort")((a, b) => a - b),
  [2, 12, 31],
);
const entries = [
  ["Ann", 1],
  ["Ann", 22],
  ["Ben", 4],
].map(
  ([name, rank]) =>
    new Map([
      ["name", name],
      ["rank", rank],
    ]),
);
const [a, b, c] = entries;
assert.deepEqual(
  get(entries, "sortOn")(["name", "rank"], [0, descending | numeric]),
  [b, a, c],
);
assert.deepEqual(get(entries, "sortOn")("rank", numeric), [a, c, b]);

const str = global("String");
assert.equal(str(), "");
assert.equal(str(false), "false");
assert.equal(get(str, "fromCharCode")(65, 66), "AB");
assert.equal(get("abc", 1), "b");
assert.equal(get("abc", "charAt")(1), "b");
assert.equal(get("abc", "charCodeAt")(1), 98);
assert.equal(get("abc", "concat")("de", 1), "abcde1");
assert.equal(get("abcabc", "indexOf")("bc", 2), 4);
assert.equal(get("abcabc", "lastIndexOf")("bc"), 4);
assert.equal(get("abc", "slice")(-1), "c");
assert.equal(get("abcd", "substr")(1, 2), "bc");
assert.equal(get("abcd", "substring")(1, 2), "b");
assert.equal(get("abcd", "toUpperCase")(), "ABCD");
assert.equal(get("ABCD", "toLowerCase")(), "abcd");
assert.deepEqual(get("1,2,3", "split")(",", 2), ["1", "2"]);
assert.deepEqual(get("1,2,3", "split")(), ["1,2,3"]);
assert.deepEqual(get("xy", "split")(""), ["x", "y"]);
assert.throws(() => get("x".repeat(80000), "split")(""), RangeError);
assert.equal(get(255, "toString")(16), "ff");
assert.equal(get(255, "valueOf")(), 255);
assert.equal(global("Number")(), 0);
assert.equal(global("Boolean")(0), false);
assert.equal(global("parseInt")("ff", 16), 255);
assert.equal(global("parseFloat")("2.5px"), 2.5);
assert.equal(global("isNaN")(NaN), true);
assert.equal(global("isFinite")("20"), true);
assert.equal(global("escape")("a b"), "a%20b");
assert.equal(global("unescape")("a%20b"), "a b");
assert.equal(global("int")(-9.9), -9);
assert.equal(global("random")(1), 0);
assert.equal(global("ord")("a"), 97);
assert.equal(global("chr")(97), "a");
assert.equal(global("mblength")("abc"), 3);
assert.equal(global("mbsubstring")("abc", 2, 2), "bc");
const date = global("Date")(get(global("Date"), "UTC")(2026, 0, 1));
assert.equal(get(date, "getUTCFullYear")(), 2026);
assert.equal(get(date, "setUTCDate")(5), Date.UTC(2026, 0, 5));
assert.equal(get(date, "valueOf")(), Date.UTC(2026, 0, 5));
assert.equal(get(date, "constructor"), undefined);
console.log(
  "AS1 operators, classic builtins, object fields, arrays, sort flags and bounded text passed",
);
