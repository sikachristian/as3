import { validateScene } from "../scene/validate.js";
import * as fs from "node:fs";
import { resolve } from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { build } from "esbuild";

const dir = process.argv[2] || "examples/station";
const read = (p) => fs.readFileSync(p, "utf8");
const write = fs.writeFileSync;
const scene = JSON.parse(read(dir + "/project.json"));
const root = scene.symbols[scene.root];
validateScene(scene);
// Publish the document tree plus AS3-linked definitions. A guide's art
// can still be needed in another placement or as a deformation texture.
const needed = new Set([scene.root]);
for (const [id, def] of Object.entries(scene.symbols))
  if (def.linkage) needed.add(id);
for (const id of needed) {
  const def = scene.symbols[id];
  if (!def.children) continue;
  def.children = def.children.filter(
    (layer) => !layer.guide && (!layer.hidden || scene.includeHidden !== false),
  );
  for (const layer of def.children) {
    needed.add(layer.symbol);
    const source = layer.ik?.skin?.source;
    if (scene.symbols[source]) needed.add(source);
  }
}
for (const id of Object.keys(scene.symbols))
  if (!needed.has(id)) delete scene.symbols[id];
fs.rmSync("build", { recursive: true, force: true });
fs.mkdirSync("build/src", { recursive: true });
fs.cpSync("packages/compiler/api", "build/src", { recursive: true });
for (const name of "Object Class String Number Boolean Function int uint Array".split(
  " ",
))
  write("build/src/" + name + ".as", "package {public class " + name + " {}}");
const mappings = [];
const linked = new Map();
for (const [id, def] of Object.entries(scene.symbols)) {
  if (def !== root && (def.linkage || Object.keys(def.actions ?? {}).length)) {
    linked.set(id, def.linkage ?? "StudioSymbol" + linked.size);
  }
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
  write("build/src/" + className + ".as", source);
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
const sdk = resolve(".tools/royale");
const local = ".tools/java-home";
const java = process.env.JAVA_HOME
  ? process.env.JAVA_HOME + "/bin/java"
  : read(local).trim() + "/bin/java";
const result = spawnSync(
  java,
  [
    "-Droyalelib=" + sdk + "/frameworks",
    "-jar",
    sdk + "/js/lib/mxmlc.jar",
    "-load-config=packages/compiler/compiler.xml",
    "-theme=",
    "-compiler.external-library-path=",
    "-compiler.library-path=",
    "-targets=JSRoyale",
    "-debug=true",
    "-output=build/js",
    "build/src/Main.as",
  ],
  { encoding: "utf8" },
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
const classes = [...linked.values(), "Main"];
const code = classes.map((name) => read(out + "/" + name + ".js")).join("\n");
for (const [, name] of code.matchAll(/goog.require\('([^']+)'\)/g))
  assert(
    [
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
      "flash.errors.EOFError",
      "flash.events.TimerEvent",
      "flash.events.EventDispatcher",
      "flash.events.Event",
      "flash.text.TextField",
      "flash.events.MouseEvent",
      "flash.events.KeyboardEvent",
      "org.apache.royale.utils.Language",
    ].includes(name) || classes.includes(name),
    "Unsupported dependency " + name,
  );
for (const [, member] of code.matchAll(/Language\.(\w+)/g))
  assert(
    ["closure", "is", "as", "synthVector", "CHECK_INDEX"].includes(member),
    "Unsupported Royale helper " + member,
  );
fs.mkdirSync("build/site");
write(
  "build/site/project.js",
  "export default {scene:" +
    JSON.stringify(scene) +
    ",link({goog,flash,org,trace,libraryClass}){let " +
    classes.join(",") +
    ";\n" +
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
    "return Main;}};\n",
);
const npm = (...args) => execFileSync("npm", args, { encoding: "utf8" }).trim();
const archive = npm(
  "pack",
  "./packages/runtime",
  "--ignore-scripts",
  "--silent",
  "--pack-destination",
  "build",
);
const consumer = resolve("build/consumer");
fs.mkdirSync(consumer);
write(consumer + "/package.json", '{"private":true,"type":"module"}');
npm(
  "install",
  "--prefix",
  consumer,
  "--offline",
  "--no-audit",
  "--no-fund",
  "--ignore-scripts",
  resolve("build", archive),
);
fs.copyFileSync(
  consumer + "/node_modules/@sikahaus/runtime/index.js",
  "build/site/player.js",
);
const entry =
  "import {createPlayer} from '@sikahaus/runtime';import project from './project.js';\nexport const player=await createPlayer({container:document.querySelector('main'),project,autoplay:true});";
write("build/site/app.js", entry.replace("@sikahaus/runtime", "./player.js"));
write(
  consumer + "/entry.js",
  entry.replace("./project.js", "../site/project.js"),
);
await build({
  entryPoints: [consumer + "/entry.js"],
  bundle: true,
  format: "esm",
  outfile: "build/site/bundle.js",
});
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Station • AS3</title><body style="background:#071118;margin:0;display:grid;min-height:100vh;place-items:center"><main style="width:min(100%,1000px)"></main><script type="module" src="./app.js"></script></body></html>';
write("build/site/index.html", html);
write("build/site/bundled.html", html.replace("app.js", "bundle.js"));
fs.rmSync("dist", { recursive: true, force: true });
fs.cpSync("build/site", "dist", { recursive: true });
console.log("Built dist and build/" + archive);
