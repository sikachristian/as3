import { checkFiles, format } from "./project-files.js";

// Skip quoted literals and comments before recognizing directives. The shared
// budget counts every expansion, including repeated and recursive includes.
const tokens =
  /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n\r]*|\/\*[\s\S]*?(?:\*\/|$)|#include[ \t]+(["'])([^'"\r\n]+)\1[ \t]*;?/gi;
const clean = (text) => text.replace(tokens, " ");
function resolvePath(files, from, name) {
  const parts = from.split("/").slice(0, -1);
  for (const part of name.replaceAll("\\", "/").split("/")) {
    if (part === ".") continue;
    if (part === ".." && parts.length) parts.pop();
    else parts.push(part);
  }
  const key = parts.join("/");
  if (format(key) !== "source") throw Error("Invalid local include " + name);
  if (files.has(key)) return key;
  const matches = [...files.keys()].filter(
    (file) => file.toLowerCase() === key.toLowerCase(),
  );
  if (matches.length !== 1)
    throw Error("Missing or ambiguous local include " + key);
  return matches[0];
}

export function prepareClassic({
  scene,
  actions,
  actionScriptVersion,
  classicFiles = {},
  classicSources = {},
}) {
  const files = new Map(Object.entries(classicFiles));
  checkFiles(files);
  let budget = 8 * 1024 * 1024,
    remaining = 4096;
  const active = new Set();
  function expand(source, path = "") {
    budget -= source.length;
    if (budget < 0 || active.size > 32)
      throw Error("ActionScript includes exceed the expansion limit.");
    return source.replace(tokens, (token, quote, name) => {
      if (!quote) return token;
      const key = resolvePath(files, path, name);
      if (active.has(key)) throw Error("Circular include " + key);
      if (--remaining < 0) throw Error("Too many include directives.");
      active.add(key);
      const code = expand(files.get(key), key);
      active.delete(key);
      return "\n" + code + "\n";
    });
  }
  function scripts(entries) {
    return Object.fromEntries(
      Object.entries(entries).map(([key, text]) => [key, expand(text)]),
    );
  }
  for (const def of Object.values(scene.symbols)) {
    if (def.actions) def.actions = scripts(def.actions);
    for (const clip of def.children ?? [])
      if (clip.instanceActions)
        clip.instanceActions = expand(clip.instanceActions);
  }

  const classes = scripts(classicSources);
  const assets = Object.create(null);
  for (const [path, data] of files) {
    const mime = format(path);
    if (mime === "source") {
      if (actionScriptVersion === 2) {
        const type = /\b(?:class|interface)\s+([\w$.]+)/.exec(clean(data));
        if (!type) continue;
        const name = type[1].split(".").pop();
        if (Object.hasOwn(classes, name) || name === "__proto__")
          throw Error("Duplicate or reserved AS2 type " + name + " in " + path);
        classes[name] = expand(data, path);
      }
    } else if (mime.startsWith("audio/")) {
      const sounds = (scene.sounds ??= {});
      if (
        Object.hasOwn(sounds, path) ||
        Object.values(sounds).some((sound) => sound.name === path)
      )
        throw Error("Library already has a sound named " + path);
      sounds[path] = { name: path, bytes: data };
    } else assets[path] = { mime, data };
  }
  scene.classicAssets = assets;
  return { actions: scripts(actions), classes };
}
