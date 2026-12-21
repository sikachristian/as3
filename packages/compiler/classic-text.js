import {
  number,
  text,
  nativeHandle,
  nativeInstance,
} from "./classic-library.js";

const names =
  "font size color bold italic underline url target align leftMargin rightMargin indent leading".split(
    " ",
  );
const keys = [
  "font",
  "size",
  "ink",
  "weight",
  "italic",
  "underline",
  "align",
  "spacing",
  "leading",
];
const entities = new Map(
  Object.entries({
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: "\u00a0",
  }),
);
const size = (v) => Math.max(1, Math.min(8192, number(v) || 12));
const hex = (n) => "#" + (number(n) & 0xffffff).toString(16).padStart(6, "0");
const pos = (n, max) => Math.max(0, Math.min(max, number(n) | 0));
function decode(value) {
  return value.replace(
    /&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi,
    (raw, key) => {
      key = key.toLowerCase();
      if (entities.has(key)) return entities.get(key);
      const n = key.startsWith("#x")
        ? parseInt(key.slice(2), 16)
        : Number(key.slice(1));
      return n > 0x10ffff ? raw : String.fromCodePoint(n);
    },
  );
}
function segments(c) {
  const length = c.text?.length ?? 0;
  const out = [];
  let cursor = 0;
  for (const run of c._textRuns ?? []) {
    if (cursor < run.start) out.push({ start: cursor, end: run.start });
    out.push(run);
    cursor = run.end;
  }
  if (cursor < length) out.push({ start: cursor, end: length });
  return out;
}
function runs(c, ranges) {
  if (ranges.length > 4096) throw RangeError("Too many text runs");
  c._textRuns = ranges.length ? ranges : undefined;
  c._classicHtml = undefined;
}
function plain(c, value) {
  const contents = text(value);
  if (c._newTextFormat) c.def = { ...c.def, ...c._newTextFormat };
  c.text = contents;
  runs(c, []);
}

// Treat HTML as text with a small formatting vocabulary. No HTML element,
// style declaration, resource request or script is created by the parser.
function html(c, value) {
  const source = text(value),
    stack = [{}],
    ranges = [];
  let contents = "";
  function append(token) {
    const start = contents.length;
    contents += token;
    ranges.push({ ...stack.at(-1), start, end: contents.length });
  }
  for (const token of source.match(/<[^>]{1,2048}>|[^<]+|</g) ?? []) {
    if (ranges.length > 4096 || stack.length > 64)
      throw RangeError("Too many text runs");
    const tag = /^<\s*(\/?)\s*([a-z]+)\b/i.exec(token);
    if (!tag) {
      append(decode(token));
      continue;
    }
    const name = tag[2].toLowerCase();
    if (name === "br") {
      append("\n");
      continue;
    }
    if (!["font", "b", "i", "u", "p"].includes(name)) continue;
    if (tag[1]) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const style = { ...stack.at(-1) };
    if (name === "b") style.weight = 700;
    if (name === "i") style.italic = true;
    if (name === "u") style.underline = true;
    if (name === "p" && contents && !contents.endsWith("\n")) append("\n");
    if (name === "font") {
      for (const [, field, a, b, d] of token.matchAll(
        /\b(face|size|color)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      )) {
        const v = a ?? b ?? d;
        switch (field.toLowerCase()) {
          case "face":
            style.font = v;
            break;
          case "size":
            style.size = size(v);
            break;
          case "color":
            if (/^#[\da-f]{6}$/i.test(v)) style.ink = v;
        }
      }
    }
    stack.push(style);
  }
  plain(c, contents);
  runs(c, ranges);
  c._classicHtml = source;
}

export function classicText({ lib, table }) {
  const { get, set, globals } = lib;
  function TextFormat(...args) {
    const fmt = nativeHandle(new Map(), TextFormat);
    names.forEach((field, i) => set(fmt, field, args[i]));
    set(fmt, "getTextExtent", (value, wrap) =>
      extent(changes(fmt), value, wrap),
    );
    return fmt;
  }
  function changes(fmt) {
    const patch = {};
    const read = (k) => get(fmt, k);
    if (read("color") != null) patch.ink = hex(read("color"));
    if (read("font") != null) patch.font = text(read("font"));
    if (read("bold") != null) patch.weight = read("bold") ? 700 : 400;
    if (read("size") != null) patch.size = size(read("size"));
    for (const flag of ["italic", "underline"])
      if (read(flag) != null) patch[flag] = !!read(flag);
    if (read("letterSpacing") != null)
      patch.spacing = number(read("letterSpacing"));
    if (read("leading") != null) patch.leading = number(read("leading"));
    if (["left", "center", "right"].includes(read("align")))
      patch.align = read("align");
    return patch;
  }
  function format(def) {
    const out = TextFormat();
    for (const [name, key] of Object.entries({
      font: "font",
      size: "size",
      align: "align",
      italic: "italic",
      underline: "underline",
      letterSpacing: "spacing",
      leading: "leading",
    }))
      set(out, name, def[key]);
    set(
      out,
      "color",
      def.ink == null ? def.ink : parseInt(def.ink.slice(1), 16),
    );
    set(out, "bold", def.weight === null ? null : +def.weight >= 600);
    return out;
  }
  function extent(def, value, wrap) {
    const ctx = new OffscreenCanvas(1, 1).getContext("2d");
    const height = size(def.size),
      max = number(wrap);
    ctx.font =
      (def.italic ? "italic " : "") +
      (def.weight ?? 400) +
      " " +
      height +
      "px " +
      (def.font ?? "sans-serif");
    let width = 0,
      lines = 0;
    for (const line of text(value).split(/\r\n?|\n/)) {
      const w = ctx.measureText(line).width + line.length * (def.spacing ?? 0);
      lines += max > 0 ? Math.max(1, Math.ceil(w / max)) : 1;
      width = Math.max(width, max > 0 ? Math.min(max, w) : w);
    }
    const measure = ctx.measureText("Mg"),
      ascent = measure.actualBoundingBoxAscent,
      descent = measure.actualBoundingBoxDescent;
    const total = height * lines + (def.leading ?? 0) * (lines - 1);
    return table({
      width,
      height: total,
      textFieldWidth: width + 4,
      textFieldHeight: total + 4,
      ascent,
      descent,
    });
  }
  function read(c, start, end) {
    const begin = start ?? 0,
      finish = end ?? (start === undefined ? Infinity : begin + 1);
    let first;
    for (const span of segments(c)) {
      if (span.end <= begin || span.start >= finish) continue;
      const def = { ...c.def, ...span };
      if (!first) first = def;
      else for (const k of keys) if (def[k] !== first[k]) first[k] = null;
    }
    return format(first ?? c.def);
  }
  function apply(c, ...args) {
    const patch = changes(args.pop());
    if (!args.length) {
      c.def = { ...c.def, ...patch };
      if (c.button && patch.ink) c.button.style.color = patch.ink;
      if (c._textRuns)
        runs(
          c,
          c._textRuns.map((v) => ({ ...v, ...patch })),
        );
      else if ((patch.italic || patch.underline) && c.text)
        runs(c, [{ ...patch, start: 0, end: c.text.length }]);
      return;
    }
    const begin = pos(args[0], c.text.length),
      end = pos(args[1] ?? begin + 1, c.text.length);
    if (end <= begin) return;
    const out = [];
    for (const span of segments(c)) {
      if (span.end <= begin || span.start >= end) {
        out.push(span);
        continue;
      }
      if (span.start < begin) out.push({ ...span, end: begin });
      out.push({
        ...span,
        ...patch,
        start: Math.max(span.start, begin),
        end: Math.min(span.end, end),
      });
      if (span.end > end) out.push({ ...span, start: end });
    }
    runs(c, out);
  }
  function replace(c, start, end, value) {
    const begin = pos(start, c.text.length),
      finish = Math.max(begin, pos(end, c.text.length));
    const insert = text(value),
      delta = insert.length - (finish - begin);
    const contents = text(
      c.text.slice(0, begin) + insert + c.text.slice(finish),
    );
    const before = [],
      after = [];
    for (const span of segments(c)) {
      if (span.start < begin)
        before.push({ ...span, end: Math.min(begin, span.end) });
      if (span.end > finish)
        after.push({
          ...span,
          start: Math.max(finish, span.start) + delta,
          end: span.end + delta,
        });
    }
    if (insert.length)
      before.push({
        ...c._newTextFormat,
        start: begin,
        end: begin + insert.length,
      });
    runs(c, before.concat(after));
    c.text = contents;
  }
  function replaceSel(c, value) {
    const begin = c.selectionBeginIndex ?? c.text.length,
      end = c.selectionEndIndex ?? begin;
    replace(c, begin, end, value);
    const caret = begin + text(value).length;
    c.setSelection?.(caret, caret);
  }
  function TextField(value) {
    return nativeInstance(value, TextField) ? value : null;
  }
  function connect(clip, scope) {
    if (nativeInstance(scope, TextField)) return;
    nativeHandle(scope, TextField);
    get(get(globals, "AsBroadcaster"), "initialize")(scope);
    const broadcast = get(scope, "broadcastMessage");
    clip.addEventListener("change", () => broadcast("onChanged", scope));
  }
  set(globals, "TextField", TextField);
  set(globals, "TextFormat", TextFormat);
  return {
    html,
    plain,
    connect,
    getters: {
      htmlText: (c) => c._classicHtml ?? c.text,
      textWidth: (c) => get(extent(c.def, c.text), "width"),
      textHeight: (c) => get(extent(c.def, c.text), "height"),
    },
    methods: {
      getTextFormat: read,
      setTextFormat: apply,
      getNewTextFormat: (c) => format({ ...c.def, ...c._newTextFormat }),
      setNewTextFormat(c, fmt) {
        c._newTextFormat = changes(fmt);
      },
      replaceSel,
      replaceText: replace,
    },
  };
}
