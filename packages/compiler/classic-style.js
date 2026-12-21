import { number, text } from "./classic-library.js";
import { Matrix } from "../runtime/graphics.js";

const channels = ["ra", "ga", "ba", "aa", "rb", "gb", "bb", "ab"];
const identity = [100, 100, 100, 100, 0, 0, 0, 0];
const hex = (n) => "#" + (number(n) & 0xffffff).toString(16).padStart(6, "0");

// A style mutation applies to this instance only. A second placement of the
// same symbol keeps its authored format and transform.
export function classicStyle({ lib, table, byScope }) {
  const { get, set } = lib;
  function Color(target) {
    const c = byScope.get(target);
    if (!c) throw TypeError("Color requires a MovieClip");
    const values = () => c._colorEffect?.values ?? identity;
    function update(values) {
      c._colorEffect = { values };
      c.placement = { ...c.placement, colorEffect: c._colorEffect };
    }
    return table({
      getTransform: () =>
        table(Object.fromEntries(channels.map((key, i) => [key, values()[i]]))),
      setTransform(transform) {
        update(
          channels.map((key, i) => number(get(transform, key) ?? values()[i])),
        );
      },
      setRGB(value) {
        const rgb = number(value);
        update([
          0,
          0,
          0,
          values()[3],
          (rgb >> 16) & 255,
          (rgb >> 8) & 255,
          rgb & 255,
          values()[7],
        ]);
      },
      getRGB: () =>
        ((values()[4] << 16) | (values()[5] << 8) | values()[6]) & 0xffffff,
    });
  }
  function TextFormat(...args) {
    const out = new Map();
    const fields =
      "font size color bold italic underline url target align leftMargin rightMargin indent leading".split(
        " ",
      );
    fields.forEach((key, i) => set(out, key, args[i]));
    return out;
  }
  function readFormat(c) {
    return table({
      font: c.def.font,
      size: c.def.size,
      color: parseInt(c.def.ink?.slice(1), 16),
      bold: +c.def.weight >= 600,
      align: c.def.align,
      letterSpacing: c.def.spacing,
    });
  }
  function applyFormat(c, ...args) {
    const fmt = args.at(-1);
    const def = (c.def = { ...c.def });
    const value = (k) => get(fmt, k);
    if (value("color") != null) {
      def.ink = hex(value("color"));
      if (c.button) c.button.style.color = def.ink;
    }
    if (value("font") != null) def.font = text(value("font"));
    if (value("bold") != null) def.weight = value("bold") ? 700 : 400;
    if (value("size") != null)
      def.size = Math.min(8192, Math.max(1, number(value("size"))));
    if (value("letterSpacing") != null)
      def.spacing = number(value("letterSpacing"));
    if (["left", "center", "right"].includes(value("align")))
      def.align = value("align");
  }
  function gradient(
    c,
    type,
    colors,
    alphas,
    ratios,
    transform,
    spread,
    interpolation,
    focus,
  ) {
    const mat = new Matrix();
    const value = (k) => number(get(transform, k) ?? 0);
    if (get(transform, "matrixType") === "box") {
      mat.createGradientBox(
        value("w"),
        value("h"),
        value("r"),
        value("x"),
        value("y"),
      );
    } else if (transform) {
      mat.setTo(...["a", "b", "c", "d", "tx", "ty"].map(value));
    }
    if (![colors, alphas, ratios].every(Array.isArray) || colors.length > 256)
      throw Error("Invalid gradient arrays");
    c.graphics.beginGradientFill(
      text(type),
      colors.map(number),
      alphas.map((a) => number(a) / 100),
      ratios.map(number),
      mat,
      spread,
      interpolation,
      number(focus ?? 0),
    );
  }
  function replaceText(c, start, end, value) {
    c.text = text(
      c.text.slice(0, number(start)) + text(value) + c.text.slice(number(end)),
    );
  }
  set(lib.globals, "Color", Color);
  set(lib.globals, "TextFormat", TextFormat);
  return {
    getTextFormat: readFormat,
    setTextFormat: applyFormat,
    getNewTextFormat: readFormat,
    setNewTextFormat: applyFormat,
    replaceText,
    beginGradientFill: gradient,
  };
}
