// Source from the timeline is untrusted data. Parse only the classic grammar
// and package a data-only AST with the interpreter, never JavaScript source.
import { parse } from "@babel/parser";
import { build } from "esbuild";
import { frameLabels, publishedCues } from "../runtime/index.js";
import { normalizeAS1, rewriteAS1 } from "./classic-library.js";
import { parseClassScript } from "./classic-classes.js";

const allowed = new Set(
  (
    "Identifier ThisExpression NumericLiteral BooleanLiteral StringLiteral NullLiteral " +
    "ExpressionStatement MemberExpression ArrayExpression ObjectExpression ObjectProperty " +
    "AssignmentExpression UpdateExpression UnaryExpression ConditionalExpression " +
    "BinaryExpression LogicalExpression SequenceExpression CallExpression NewExpression " +
    "FunctionDeclaration FunctionExpression ReturnStatement VariableDeclaration VariableDeclarator " +
    "BlockStatement IfStatement EmptyStatement ForStatement WhileStatement DoWhileStatement " +
    "ForInStatement SwitchStatement SwitchCase BreakStatement ContinueStatement " +
    "TryStatement CatchClause ThrowStatement WithStatement ClassDeclaration ClassMethod " +
    "ClassProperty ClassBody Super"
  ).split(" "),
);
const ignored = new Set([
  "typeAnnotation",
  "returnType",
  "start",
  "end",
  "loc",
  "extra",
  "directives",
  "comments",
]);
const events = new Map(
  "release press rollOver rollOut releaseOutside dragOver dragOut load unload enterFrame mouseDown mouseMove mouseUp keyDown keyUp keyPress data"
    .split(" ")
    .map((name) => [
      name.toLowerCase(),
      "on" + name[0].toUpperCase() + name.slice(1),
    ]),
);
// Preserve strings and comments even when they contain examples of these
// constructs. Babel can then parse each handler as a call and a separate block.
const legacySyntax =
  /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|\b(on(?:ClipEvent)?)\s*\(([^(){}]+)\)\s*\{|\b(tellTarget|ifFrameLoaded)\s*\(([^()]*)\)\s*\{/gi;
function normalize(token, kind, params, action, argument) {
  if (action)
    return action.toLowerCase() === "telltarget"
      ? "with(__target(" + argument + ")){"
      : "if(true){";
  if (!kind) return token;
  const keys = params.replace(/\bkeyPress\s+(["'])([^"']+)\1/gi, '"$2"');
  return kind + "(" + keys + ");{";
}
function instanceHandlers(body) {
  const handlers = [];
  body = body.filter((node) => node.type !== "EmptyStatement");
  for (let i = 0; i < body.length; i += 2) {
    const head = body[i].expression,
      block = body[i + 1];
    if (
      !/^(on|onClipEvent)$/i.test(head?.callee?.name) ||
      block?.type !== "BlockStatement"
    )
      throw Error("Expected on(event) or onClipEvent(event) block");
    for (const arg of head.arguments) {
      const clip = head.callee.name.toLowerCase() === "onclipevent";
      const key = arg.type === "StringLiteral" ? arg.value : undefined;
      const event = key
        ? "onKeyPress"
        : events.get(String(arg.name).toLowerCase());
      if (!event) throw Error("Unsupported clip event " + arg.name);
      handlers.push({ clip, event, key, body: block.body });
    }
  }
  return handlers;
}
export function parseClassic(source, version, where, instance = false) {
  try {
    if (typeof source !== "string" || source.length > 1048576)
      throw Error("Invalid script or script over 1 MiB");
    const original = source.replace(legacySyntax, normalize);
    const { program } =
      version === 1
        ? parse(normalizeAS1(original), {
            plugins: ["typescript"],
            attachComment: false,
          })
        : parseClassScript(original);
    const body = JSON.parse(
      JSON.stringify(program.body, (key, node) => {
        if (ignored.has(key)) return undefined;
        if (node?.type && !allowed.has(node.type))
          throw Error(
            "Unsupported syntax " +
              node.type +
              " on line " +
              node.loc.start.line,
          );
        // Old authoring tools wrote setProperty(target, _x, 50) where
        // _x is a property token, not an expression on the current timeline.
        if (
          node?.type === "CallExpression" &&
          /^(set|get)Property$/i.test(node.callee.name)
        ) {
          const prop = node.arguments[1];
          if (prop?.type === "Identifier" && prop.name.startsWith("_"))
            node.arguments[1] = { type: "StringLiteral", value: prop.name };
        }
        if (version === 1 && node?.type === "BinaryExpression")
          return rewriteAS1(node, original);
        return node;
      }),
    );
    if (instance) return instanceHandlers(body);
    if (
      body.some((n) => /^(on|onClipEvent)$/i.test(n.expression?.callee?.name))
    )
      throw Error(
        "Put on and onClipEvent blocks on the selected instance, not a frame",
      );
    return body;
  } catch (error) {
    throw Error("AS" + version + " · " + where + " · " + error.message);
  }
}
export function classicScripts(scene, actions, version) {
  const scripts = [];
  function add(source, where, instance) {
    return scripts.push(parseClassic(source, version, where, instance)) - 1;
  }
  for (const [id, def] of Object.entries(scene.symbols)) {
    const frames = id === scene.root ? actions : def.actions;
    const label = def.title || id;
    delete def.classic;
    if (def.cues) def.cues = publishedCues(def);
    if (def.children) {
      def.labels = frameLabels(def);
      def.children = def.children.filter(
        (p) => !p.guide && (!p.hidden || scene.includeHidden !== false),
      );
      for (const p of def.children) {
        delete p.handlers;
        if (p.instanceActions)
          p.handlers = add(p.instanceActions, label + " / " + p.name, true);
        delete p.instanceActions;
      }
    }
    for (const [frame, src] of Object.entries(frames ?? {})) {
      if (!/^[1-9]\d*$/.test(frame) || +frame > def.frames)
        throw Error("Invalid action frame " + frame);
      (def.classic ??= {})[frame] = add(
        src,
        label + " / frame " + frame,
        false,
      );
    }
    delete def.actions;
  }
  return scripts;
}
export function classScripts(sources) {
  const pending = new Map();
  for (const [name, src] of Object.entries(sources)) {
    const [node, ...other] = parseClassic(src, 2, name + ".as");
    if (
      node?.type !== "ClassDeclaration" ||
      node.id.name !== name ||
      other.length
    )
      throw Error("Expected one class named " + name + " in " + name + ".as");
    pending.set(name, node);
  }
  const ordered = [];
  // A text file's Library order need not be inheritance order.
  while (pending.size) {
    const size = pending.size;
    for (const [key, node] of pending)
      if (!pending.has(node.superClass?.name)) {
        ordered.push(node);
        pending.delete(key);
      }
    if (size === pending.size) throw Error("Circular AS2 inheritance");
  }
  return ordered;
}
export async function classicBundle(
  scene,
  actions,
  version,
  classicSources = {},
) {
  const scripts = classicScripts(scene, actions, version);
  const classes = version === 2 ? classScripts(classicSources) : [];
  // Keep property names such as "__proto__" as data, not literal setters.
  const data = JSON.stringify(
    JSON.stringify({ scene, scripts, version, classes }),
  );
  const result = await build({
    stdin: {
      resolveDir: import.meta.dirname,
      contents:
        "import {createPlayer} from '../runtime/index.js';" +
        "import {classicProject} from './classic-player.js';" +
        "export const player=await createPlayer({container:document.querySelector('main')," +
        "project:classicProject(JSON.parse(" +
        data +
        ")),autoplay:true});",
    },
    bundle: true,
    write: false,
    format: "esm",
  });
  return Buffer.from(result.outputFiles[0].contents);
}
