// Convert the older Actions panel's line-oriented export to AS1 before
// parsing. Leave ordinary source, including its bitwise operators, unchanged.
const calls = new Map(
  Object.entries({
    play: "play",
    stop: "stop",
    "stop all sounds": "stopAllSounds",
    "go to": "gotoAndStop",
    "go to and play": "gotoAndPlay",
    "go to and stop": "gotoAndStop",
    "go to next frame": "nextFrame",
    "go to previous frame": "prevFrame",
    "go to next scene": "nextScene",
    "go to previous scene": "prevScene",
    "next frame": "nextFrame",
    "previous frame": "prevFrame",
    "stop drag": "stopDrag",
    "start drag": "startDrag",
    "duplicate movie clip": "duplicateMovieClip",
    "remove movie clip": "removeMovieClip",
    "load variables": "loadVariables",
    "load movie": "loadMovie",
    "unload movie": "unloadMovie",
    call: "call",
    trace: "trace",
  }),
);
const blocks = new Map(
  Object.entries({
    if: "if",
    "else if": "}else if",
    "loop while": "while",
    "begin tell target": "tellTarget",
    "if frame is loaded": "ifFrameLoaded",
    on: "on",
    "on clip event": "onClipEvent",
  }),
);
const properties = new Map(
  Object.entries({
    "x position": "_x",
    "y position": "_y",
    "x scale": "_xscale",
    "y scale": "_yscale",
    alpha: "_alpha",
    visibility: "_visible",
    rotation: "_rotation",
    width: "_width",
    height: "_height",
    name: "_name",
  }),
);
const quoted =
  /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\/[^\n\r]*|\/\*[\s\S]*?(?:\*\/|$)/g;
const tokens = new RegExp(quoted.source + "|[a-zA-Z_$][\\w$]*|[^\\s]", "g");
const keyPress = new RegExp(
  quoted.source + "|(\\bkeyPress\\s+)(?=[\"'])",
  "gi",
);

// Legacy block headers may themselves contain expressions, e.g.
// tellTarget(eval("bird" + i)). Count only unquoted parentheses and wait for
// an opening brace before rewriting a header. Ordinary calls stay unchanged.
export function normalizeLegacy(source) {
  if (!/\b(?:on(?:ClipEvent)?|tellTarget|ifFrameLoaded)\b/i.test(source))
    return source;
  const headers = new Map();
  const edits = [];
  let depth = 0,
    word,
    closed;
  for (const part of source.matchAll(tokens)) {
    const token = part[0];
    if (token.startsWith("//") || token.startsWith("/*")) continue;
    if (token === "{" && closed) {
      const { kind, start, args, end } = closed;
      if (kind === "telltarget") {
        edits.push(
          [start, start + kind.length, "with(__target"],
          [end, end + 1, "))"],
        );
      } else if (kind === "ifframeloaded") {
        edits.push([start, end + 1, "if(true)"]);
      } else {
        const params = source
          .slice(args, end)
          .replace(keyPress, (raw, keyword) => (keyword ? "" : raw));
        edits.push([args, end + 1, params + ");"]);
      }
    }
    closed = null;
    if (token === "(") {
      depth++;
      if (word) headers.set(depth, { ...word, args: part.index + 1 });
    } else if (token === ")") {
      if (headers.has(depth)) {
        closed = { ...headers.get(depth), end: part.index };
        headers.delete(depth);
      }
      depth--;
    }
    word = /^(?:on(?:ClipEvent)?|tellTarget|ifFrameLoaded)$/i.test(token)
      ? { kind: token.toLowerCase(), start: part.index }
      : null;
  }
  let output = "",
    cursor = 0;
  for (const [start, end, replacement] of edits.sort((a, b) => a[0] - b[0])) {
    if (start < cursor) continue;
    output += source.slice(cursor, start) + replacement;
    cursor = end;
  }
  return output + source.slice(cursor);
}
const oldFormat =
  /^[ \t]*(?:(?:set variable|set property|go to|end (?:if|loop|tell target|on|frame loaded)|begin tell target|loop while|if frame is loaded|stop all sounds|start drag|stop drag|duplicate movie clip|remove movie clip|load variables|load movie|unload movie|(?:next|previous) frame)\b|comment:|(?:play|stop)[ \t]*$)/im;

function line(source) {
  const raw = source.trim();
  if (/^comment:/i.test(raw)) return "";
  if (/^end (?:if|loop|tell target|frame loaded|on|on clip event)$/i.test(raw))
    return "}";
  if (/^else$/i.test(raw)) return "}else{";
  const code = raw
    .replace(/(?<!&)&(?!&)/g, " add ")
    .replace(/(^|[\s(,+*=\-])(\/[\w./]*:[\w$]+)/g, '$1getVariable("$2")');
  const variable = /^set variable\s*:([^=]+)=(.+)$/i.exec(code);
  if (variable)
    return (
      "setVariable(" + variable[1].trim() + "," + variable[2].trim() + ");"
    );
  const prop = /^set property\s*\((.+),([^,)]+)\)\s*=(.+)$/i.exec(code);
  if (prop) {
    const field = prop[2].trim();
    return (
      "setProperty(" +
      prop[1] +
      "," +
      (properties.get(field.toLowerCase()) ?? field) +
      "," +
      prop[3].trim() +
      ");"
    );
  }
  const match = /^([a-z]+(?: [a-z]+)*)(?:\s*\((.*)\))?$/i.exec(code);
  if (!match) return code;
  const command = match[1].toLowerCase(),
    args = match[2] ?? "";
  if (blocks.has(command)) {
    const condition = args
      .replaceAll("<>", "!=")
      .replace(/(?<![!<>=])=(?!=)/g, "==");
    return blocks.get(command) + "(" + condition + "){";
  }
  if (calls.has(command)) {
    // Some panel exports omitted quotes around a generated scene name.
    const params = command.startsWith("go to")
      ? args.replace(/^\s*(Scene [\w.-]+(?: [\w.-]+)*),/i, '"$1",')
      : args;
    return calls.get(command) + "(" + params + ");";
  }
  return code;
}

export function flash4(source) {
  if (!oldFormat.test(source) || source.includes("\0")) return source;
  const strings = [];
  const masked = source.replace(quoted, (token) =>
    token.startsWith("/")
      ? token.replace(/[^\n\r]/g, " ")
      : "\0" + strings.push(token) + "\0",
  );
  if (!oldFormat.test(masked)) return source;
  return masked
    .split(/\r\n?|\n/)
    .map(line)
    .join("\n")
    .replace(/\0(\d+)\0/g, (_, n) => strings[n - 1]);
}
