import { frameLabels, publishedCues } from "../runtime/index.js";
import { validateScene } from "../scene/validate.js";
import * as fs from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { npm } from "../../tools/npm.js";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { debugProject } from "./debug.js";

const dir = process.argv[2] || "examples/station";
// The editor compiles in a private writable job directory. Read the toolchain
// directly from the installation, even on Windows without symlink privileges.
const studio = process.argv[3] === "--studio";
const installation = resolve(import.meta.dirname, "../..");
const read = (p) => fs.readFileSync(p, "utf8");
const write = fs.writeFileSync;
const scene = JSON.parse(read(dir + "/project.json"));
const root = scene.symbols[scene.root];
validateScene(scene);
// Publish the document tree plus AS3-linked definitions. A guide's art
// can still be needed in another placement or as a deformation texture.
const needed = new Set([scene.root]);
const guideSounds = new Set();
const audible = new Set();
for (const data of Object.values(scene.symbols))
  if (data.cues) data.cues = publishedCues(data, guideSounds);
for (const [id, def] of Object.entries(scene.symbols))
  if (def.linkage) needed.add(id);
for (const id of needed) {
  const def = scene.symbols[id];
  for (const cue of Object.values(def.cues ?? {}).flat()) audible.add(cue.id);
  if (def.bitmapFill) needed.add(def.bitmapFill.source);
  if (!def.children) continue;
  def.labels = frameLabels(def);
  def.children = def.children.filter(
    (layer) => !layer.guide && (!layer.hidden || scene.includeHidden !== false),
  );
  for (const layer of def.children) {
    delete layer.frameMarkers;
    needed.add(layer.symbol);
    const source = layer.ik?.skin?.source;
    if (scene.symbols[source]) needed.add(source);
  }
}
for (const id of Object.keys(scene.symbols))
  if (!needed.has(id)) delete scene.symbols[id];
// A sound can also be used by an ordinary cue in another timeline.
for (const id of guideSounds)
  if (!audible.has(id)) delete scene.sounds[id];
fs.rmSync("build", { recursive: true, force: true });
fs.mkdirSync("build/src", { recursive: true });
fs.cpSync(resolve(import.meta.dirname, "api"), "build/src", { recursive: true });
for (const name of "Object Class String Number Boolean Function int uint".split(
  " ",
))
  write("build/src/" + name + ".as", "package {public class " + name + " {}}");
const debugFile = dir + "/debug.json";
const debug = fs.existsSync(debugFile) && JSON.parse(read(debugFile));
const sources = Object.create(null);
const mappings = [];
const linked = new Map();
for (const [id, def] of Object.entries(scene.symbols)) {
  if (def !== root && (def.linkage || Object.keys(def.actions ?? {}).length)) {
    linked.set(id, def.linkage ?? "StudioSymbol" + linked.size);
  }
}
// Royale drops the type check for a lone catch clause. Restore it before
// emission, preserving newlines so diagnostic mappings stay intact.
function guardCatches(source) {
  const pattern =
    /"(?:(?:\\.)|[^"\\])*"|'(?:(?:\\.)|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\bcatch\s*\(\s*([\w$]+)\s*:\s*([\w$.]+)\s*\)\s*\{/g;
  return source.replace(pattern, (original, variable, type) =>
    variable
      ? original +
        "if (!(" +
        variable +
        " is " +
        type +
        ")) throw " +
        variable +
        ";"
      : original,
  );
}

function emit(className, def, source, actions) {
  const imports = new Set(["import flash.text.TextField;"]);
  source = source.replace(/}\s*}\s*$/, "");
  for (const child of def.children ?? []) {
    const type =
      linked.get(child.symbol) ??
      (scene.symbols[child.symbol].field ? "TextField" : "MovieClip");
    source += "\npublic var " + child.name + ":" + type + ";";
  }
  for (const [frame, { file, text }] of Object.entries(actions)) {
    assert(
      /^[1-9]\d*$/.test(frame) && +frame <= def.frames,
      "Invalid script frame",
    );
    assert(
      typeof text === "string" && !/\binclude\b|\[\s*Embed\b/i.test(text),
      "File inclusion is disabled",
    );
    sources[file] = text;
    const body = text.replace(/^\s*import[ \t]+[\w.]+;/gm, (m) => {
      imports.add(m.trim());
      return m.replace(/[^\n]/g, " ");
    });
    source += "\npublic function frame" + frame + "():void {\n";
    mappings.push({
      className,
      file,
      line: source.split("\n").length,
      count: body.split("\n").length,
    });
    source += body + "\n}\n";
  }
  if (def === root)
    for (const name of linked.values())
      source += "\nprivate var __ref" + name + ":" + name + ";";
  source =
    source.replace(/package\s*\{/, (m) => m + [...imports].join(" ")) + "\n}}";
  write("build/src/" + className + ".as", guardCatches(source));
}
// Default-package helpers are owned by the project, unlike the binding
// stubs. Only classes actually reachable from Main are bundled.
const helpersByName = new Set();
for (const file of fs.readdirSync(dir + "/src").sort()) {
  if (file === "Main.as" || !file.endsWith(".as")) continue;
  const name = file.slice(0, -3);
  assert(
    /^[A-Z]\w*$/.test(name) &&
      !["Map", "Language"].includes(name) &&
      !fs.existsSync("build/src/" + file) &&
      ![...linked.values()].includes(name),
    "Invalid or reserved AS3 helper name " + name,
  );
  const body = read(dir + "/src/" + file);
  assert(!/\binclude\b|\[\s*Embed\b/i.test(body), "File inclusion is disabled");
  sources[file] = body;
  helpersByName.add(name);
  write("build/src/" + file, guardCatches(body));
}
const source = read(dir + "/src/Main.as");
assert(
  /public class Main extends MovieClip\s*\{/.test(source) &&
    /}\s*}\s*$/.test(source),
  "Expected Main extends MovieClip",
);
const frames = {};
for (const [f, file] of Object.entries(root.scripts)) {
  assert(/^\w+\.as$/.test(file), "Invalid script");
  frames[f] = { file, text: read(dir + "/frames/" + file) };
}
sources["Main.as"] = source;
emit("Main", root, source, frames);
for (const [id, name] of linked) {
  const def = scene.symbols[id];
  const actions = {};
  def.scripts = {};
  for (const [f, text] of Object.entries(def.actions ?? {})) {
    const file = id + "/frame" + f + ".as";
    actions[f] = { file, text };
    def.scripts[f] = file;
  }
  delete def.actions;
  emit(
    name,
    def,
    "package { import flash.display.MovieClip; public class " +
      name +
      " extends MovieClip {}}",
    actions,
  );
}
write("build/lines.json", JSON.stringify(mappings));
const out = "build/js/bin/js-debug";
const helpers = out + "/org/apache/royale/utils";
fs.mkdirSync(helpers, { recursive: true });
// Declare a link-time dependency. The player supplies the method closure implementation.
write(
  helpers + "/Language.js",
  "goog.provide('org.apache.royale.utils.Language');\n",
);
const sdk = resolve(installation, ".tools/royale");
const home = process.env.JAVA_HOME || read(resolve(installation, ".tools/java-home")).trim();
const java = resolve(installation, home, "bin/java");
const result = spawnSync(
  java,
  [
    "-Dfile.encoding=UTF-8",
    "-Droyalelib=" + resolve(sdk, "frameworks"),
    "-jar",
    resolve(sdk, "js/lib/mxmlc.jar"),
    "-load-config=" + resolve(import.meta.dirname, "compiler.xml"),
    "-theme=",
    "-compiler.external-library-path=",
    "-compiler.library-path=",
    "-targets=JSRoyale",
    "-debug=true",
    "-source-map=" + Boolean(debug),
    "-output=build/js",
    "build/src/Main.as",
  ],
  { encoding: "utf8", windowsHide: true },
);
if (result.error) throw result.error;
const log = result.stdout + result.stderr;
write("build/compiler.log", log);
if (result.status !== 0 || /Error:|Warning:/.test(log)) {
  console.error(
    log.replace(
      /[^\n]*(Main|StudioSymbol\d+)\.as\((\d+)\)/g,
      (match, className, n) => {
        const m = mappings.find(
          (m) =>
            m.className === className && n >= m.line && n < m.line + m.count,
        );
        return m
          ? dir + "/frames/" + m.file + "(" + (n - m.line + 1) + ")"
          : match;
      },
    ),
  );
  process.exit(1);
}
const classes = [
  ...linked.values(),
  "Main",
  ...[...helpersByName].filter((name) =>
    fs.existsSync(out + "/" + name + ".js"),
  ),
];
const seen = new Set(),
  ordered = [];
function loadClass(name) {
  if (seen.has(name)) return;
  seen.add(name);
  const body = read(out + "/" + name + ".js");
  for (const [, dependency] of body.matchAll(/^goog\.require\('([^']+)'\)/gm))
    if (classes.includes(dependency)) loadClass(dependency);
  ordered.push({
    name,
    js: body,
    map: debug && JSON.parse(read(out + "/" + name + ".js.map")),
  });
}
classes.forEach(loadClass);
const files = ordered;
const { code, suffix } = debug
  ? debugProject(files, mappings, sources, debug)
  : { code: files.map((f) => f.js).join("\n"), suffix: "" };
for (const [, name] of code.matchAll(/goog.require\('([^']+)'\)/g))
  assert(
    [
      "flash.accessibility.AccessibilityProperties",
      "fl.media.MediaDeck",
      "fl.controls.ComboBox",
      "fl.data.DataProvider",
      "flash.events.FocusEvent",
      "flash.display.MovieClip",
      "flash.display.Scene",
      "flash.display.DisplayObject",
      "flash.display.InteractiveObject",
      "flash.display.DisplayObjectContainer",
      "flash.display.SimpleButton",
      "flash.display.Shape",
      "flash.display.BlendMode",
      "flash.display.Sprite",
      "flash.display.Stage",
      "flash.display.Graphics",
      "flash.display.GraphicsPathCommand",
      "flash.display.GraphicsPathWinding",
      "flash.geom.Rectangle",
      "flash.geom.Matrix",
      "flash.display.GradientType",
      "flash.geom.Point",
      "flash.utils.getTimer",
      "flash.utils.Timer",
      "flash.utils.ByteArray",
      "flash.utils.Endian",
      "ArgumentError",
      "flash.errors.EOFError",
      "flash.events.ProgressEvent",
      "flash.events.HTTPStatusEvent",
      "flash.events.ErrorEvent",
      "flash.events.IOErrorEvent",
      "flash.events.SecurityErrorEvent",
      "flash.media.Sound",
      "flash.media.SoundChannel",
      "flash.media.SoundTransform",
      "flash.net.URLRequest",
      "flash.net.URLLoader",
      "flash.net.URLLoaderDataFormat",
      "flash.net.URLVariables",
      "flash.events.TimerEvent",
      "flash.events.EventDispatcher",
      "flash.events.Event",
      "flash.text.TextField",
      "flash.events.MouseEvent",
      "flash.events.AccelerometerEvent",
      "flash.events.GeolocationEvent",
      "flash.events.TouchEvent",
      "flash.sensors.Accelerometer",
      "flash.sensors.Geolocation",
      "flash.ui.Multitouch",
      "flash.ui.MultitouchInputMode",
      "flash.events.KeyboardEvent",
      "org.apache.royale.utils.Language",
    ].includes(name) || classes.includes(name),
    "Unsupported dependency " + name,
  );
for (const [, member] of code.matchAll(/Language\.(\w+)/g))
  assert(
    [
      "closure",
      "is",
      "as",
      "string",
      "_int",
      "_uint",
      "synthVector",
      "CHECK_INDEX",
    ].includes(member),
    "Unsupported Royale helper " + member,
  );
fs.mkdirSync("build/site");
write(
  "build/site/project.js",
  "export default {scene:" +
    JSON.stringify(scene) +
    ",link({goog,flash,fl,org,trace,libraryClass,Error,ArgumentError,RangeError,TypeError}){let " +
    classes.join(",") +
    ";goog.projectTypes(" +
    JSON.stringify(classes.filter((name) => helpersByName.has(name))) +
    ");\n" +
    code +
    "\nMain.symbols=new Map([" +
    [...linked]
      .map(([id, name]) => "[" + JSON.stringify(id) + "," + name + "]")
      .join(",") +
    "]);" +
    [...linked]
      .filter(([id]) => scene.symbols[id].linkage)
      .map(
        ([id, name]) =>
          name + "=libraryClass(" + JSON.stringify(id) + "," + name + ");",
      )
      .join("") +
    "goog.vectorTypes({" +
    classes.join(",") +
    "});return Main;}};\n" +
    suffix,
);
const consumer = resolve("build/consumer");
fs.mkdirSync(consumer);
write(consumer + "/package.json", '{"private":true,"type":"module"}');
// Keep the CLI's package-consumption check. Desktop builds already ship the
// runtime and must work offline on machines with no npm or development tools.
let runtime = resolve(installation, "packages/runtime") + "/";
if (!studio) {
  const archive = npm(
    "pack", "./packages/runtime", "--ignore-scripts", "--silent",
    "--pack-destination", "build",
  );
  npm(
    "install", "--prefix", consumer, "--offline", "--no-audit",
    "--no-fund", "--ignore-scripts", resolve("build", archive),
  );
  runtime = consumer + "/node_modules/@sikahaus/runtime/";
  console.log("Packed build/" + archive);
}
for (const file of fs.readdirSync(runtime).filter(name => name.endsWith(".js")))
  fs.copyFileSync(runtime + file, "build/site/" + (file === "index.js" ? "player.js" : file));
const entry =
  "import {createPlayer} from '@sikahaus/runtime';import project from './project.js';\nexport const player=await createPlayer({container:document.querySelector('main'),project,autoplay:true});";
write("build/site/app.js", entry.replace("@sikahaus/runtime", "./player.js"));
write(
  consumer + "/entry.js",
  entry.replace("./project.js", "../site/project.js")
    .replace("@sikahaus/runtime", studio ? "../site/player.js" : "@sikahaus/runtime"),
);
await build({
  entryPoints: [consumer + "/entry.js"],
  bundle: true,
  sourcemap: debug ? "inline" : false,
  format: "esm",
  outfile: "build/site/bundle.js",
});
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Station • AS3</title><body style="background:#071118;margin:0;display:grid;min-height:100vh;place-items:center"><main style="width:min(100%,1000px)"></main><script type="module" src="./app.js"></script></body></html>';
write("build/site/index.html", html);
write("build/site/bundled.html", html.replace("app.js", "bundle.js"));
fs.rmSync("dist", { recursive: true, force: true });
fs.cpSync("build/site", "dist", { recursive: true });
console.log("Built dist");
