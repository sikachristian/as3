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
fs.rmSync("build", { recursive: true, force: true });
fs.mkdirSync("build/src", { recursive: true });
fs.cpSync("packages/compiler/api", "build/src", { recursive: true });
for (const name of "Object Class String Number Boolean Function int uint Array".split(
  " ",
))
  write("build/src/" + name + ".as", "package {public class " + name + " {}}");
const imports = new Set(["import flash.text.TextField;"]),
  mappings = [];
let source = read(dir + "/src/Main.as");
assert(
  /public class Main extends MovieClip\s*\{/.test(source) &&
    /}\s*}\s*$/.test(source),
  "Expected Main extends MovieClip",
);
source = source.replace(/}\s*}\s*$/, "");
for (const child of root.children)
  source +=
    "\npublic var " +
    child.name +
    (scene.symbols[child.symbol].field ? ":TextField;" : ":MovieClip;");
for (const [frame, file] of Object.entries(root.scripts)) {
  assert(
    Number.isInteger(+frame) &&
      +frame >= 1 &&
      +frame <= root.frames &&
      /^\w+\.as$/.test(file),
    "Invalid script",
  );
  const body = read(dir + "/frames/" + file).replace(
    /^\s*import[ \t]+[\w.]+;/gm,
    (m) => {
      imports.add(m.trim());
      return m.replace(/[^\n]/g, " ");
    },
  );
  source += "\npublic function frame" + frame + "():void {\n";
  mappings.push({
    file,
    line: source.split("\n").length,
    count: body.split("\n").length,
  });
  source += body + "\n}\n";
}
source =
  source.replace(/package\s*\{/, (m) => m + [...imports].join(" ")) + "\n}}";
write("build/src/Main.as", source);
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
    log.replace(/[^\n]*Main\.as\((\d+)\)/g, (match, n) => {
      const m = mappings.find((m) => n >= m.line && n < m.line + m.count);
      return m
        ? dir + "/frames/" + m.file + "(" + (n - m.line + 1) + ")"
        : match;
    }),
  );
  process.exit(1);
}
const code = read(out + "/Main.js");
for (const [, name] of code.matchAll(/goog.require\('([^']+)'\)/g))
  assert(
    [
      "flash.display.MovieClip",
      "flash.events.Event",
      "flash.text.TextField",
      "flash.events.MouseEvent",
      "org.apache.royale.utils.Language",
    ].includes(name),
    "Unsupported dependency " + name,
  );
for (const [, member] of code.matchAll(/Language\.(\w+)/g))
  assert.equal(member, "closure", "Unsupported Royale helper " + member);
fs.mkdirSync("build/site");
write(
  "build/site/project.js",
  "export default {scene:" +
    JSON.stringify(scene) +
    ",link({goog,flash,org}){let Main;\n" +
    code +
    "\nreturn Main;}};\n",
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
