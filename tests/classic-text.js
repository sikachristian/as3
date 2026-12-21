import assert from "node:assert/strict";
import { classicLibrary } from "../packages/compiler/classic-library.js";
import { classicText } from "../packages/compiler/classic-text.js";

const lib = classicLibrary(2);
const table = (o) => new Map(Object.entries(o)),
  { get, set, globals } = lib;
const { methods, getters, plain, html } = classicText({ lib, table });
const {
  getTextFormat: read,
  setTextFormat: apply,
  replaceText: replace,
  replaceSel,
} = methods;
const Format = get(globals, "TextFormat");
const clip = { def: { font: "Arial", size: 12, ink: "#123456", weight: 400 } };
assert.equal(get(read(clip), "color"), 0x123456);
plain(clip, "abcdefg");
const f = Format("Serif", 18, 0xff1111, true, true, true);
set(f, "align", "right");
set(f, "letterSpacing", 2);
set(f, "leading", 3);
apply(clip, 1, 6, f);
assert.equal(get(read(clip), "color"), null);
assert.equal(get(read(clip), "bold"), null);
assert.equal(get(read(clip, 0), "color"), 0x123456);
assert.equal(get(read(clip, 1, 6), "italic"), true);
apply(clip, 3, Format("Mono", 9));
assert.equal(get(read(clip, 3), "font"), "Mono");
assert.equal(get(read(clip, 4), "font"), "Serif");
apply(clip, 5, 2, f);
apply(clip, 0, 7, Format());
apply(clip, Format(null, null, 0x444444));
assert.equal(get(read(clip), "color"), 0x444444);
replace(clip, 2, 4, "");
assert.equal(clip.text, "abefg");
replaceSel(clip, "x");
assert.equal(clip.text, "abefgx");
let selected;
Object.assign(clip, {
  selectionBeginIndex: 2,
  selectionEndIndex: 4,
  setSelection: (a, b) => (selected = [a, b]),
});
replaceSel(clip, "XY");
assert.deepEqual(selected, [4, 4]);
assert.equal(clip.text, "abXYgx");
plain(clip, "new");
assert.equal(clip._textRuns, undefined);
apply(clip, Format(null, null, null, null, null, true));
assert.equal(clip._textRuns[0].underline, true);
const htmlSource =
  "<p><b>Bold</b><i>It</i><u>U</u></p><p><font color=\"#0099FF\" size=24 face='Serif'>Blue</font><br>line</p>";
html(clip, htmlSource);
assert.equal(getters.htmlText(clip), htmlSource);
assert.equal(clip.text, "BoldItU\nBlue\nline");
assert.equal(get(read(clip, 1), "bold"), true);
assert.equal(get(read(clip, 4), "italic"), true);
assert.equal(get(read(clip, 6), "underline"), true);
assert.equal(get(read(clip, 8), "size"), 24);
assert.equal(get(read(clip, 8), "color"), 0x0099ff);
html(
  clip,
  "</b><img src='local'><font color=abc>one &amp; &#65; &#x42; &#x110000;</font><br><p>two",
);
assert.equal(clip.text, "one & A B &#x110000;\ntwo");
html(clip, "");
assert.equal(clip.text, "");
plain(clip, "fresh");
assert.equal(getters.htmlText(clip), "fresh");
assert.throws(() => html(clip, "<b>".repeat(65) + "x"), /Too many text runs/);
assert.throws(() => html(clip, "<br>".repeat(4097)), /Too many text runs/);
assert.throws(() => html(clip, "<br>".repeat(4098)), /Too many text runs/);
clip._textRuns = [{ start: 2, end: 5, weight: 700 }];
assert.equal(get(read(clip, 0, 2), "bold"), false);
methods.setNewTextFormat(clip, f);
plain(clip, "fresh");
assert.equal(clip.def.size, 18);
const old = globalThis.OffscreenCanvas;
globalThis.OffscreenCanvas = class {
  getContext() {
    return {
      measureText: (s) => ({
        width: 9 * s.length,
        actualBoundingBoxAscent: 7,
        actualBoundingBoxDescent: 2,
      }),
    };
  }
};
try {
  assert.equal(getters.textWidth(clip), 55);
  assert.equal(getters.textHeight(clip), 18);
  const metrics = get(f, "getTextExtent")("abc\nx", 25);
  assert.equal(get(metrics, "height"), 60);
  assert.equal(get(metrics, "textFieldWidth"), 29);
  assert.equal(get(get(Format(), "getTextExtent")("A"), "textFieldHeight"), 16);
} finally {
  if (old === undefined) delete globalThis.OffscreenCanvas;
  else globalThis.OffscreenCanvas = old;
}
console.log(
  "Classic rich text, formatting ranges, inert HTML, selection, measurements and bounds passed",
);
