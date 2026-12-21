import { number, text } from "./classic-library.js";
import { Matrix } from "../runtime/graphics.js";

const channels = ["ra", "ga", "ba", "aa", "rb", "gb", "bb", "ab"];
const identity = [100, 100, 100, 100, 0, 0, 0, 0];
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
  set(lib.globals, "Color", Color);
  return { beginGradientFill: gradient };
}
