import { nativeHandle, number, text } from "./classic-library.js";
import { BlendMode } from "../runtime/display-list.js";

const identity = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const definitions = {
  BlurFilter: { blurX: 4, blurY: 4, quality: 1 },
  GlowFilter: {
    color: 0xff0000,
    alpha: 1,
    blurX: 6,
    blurY: 6,
    strength: 2,
    quality: 1,
    inner: false,
    knockout: false,
  },
  DropShadowFilter: {
    distance: 4,
    angle: 45,
    color: 0,
    alpha: 1,
    blurX: 4,
    blurY: 4,
    strength: 1,
    quality: 1,
    inner: false,
    knockout: false,
    hideObject: false,
  },
  BevelFilter: {
    distance: 4,
    angle: 45,
    highlightColor: 0xffffff,
    highlightAlpha: 1,
    shadowColor: 0,
    shadowAlpha: 1,
    blurX: 4,
    blurY: 4,
    strength: 1,
    quality: 1,
    type: "inner",
    knockout: false,
  },
  GradientBevelFilter: {
    distance: 4,
    angle: 45,
    colors: [],
    alphas: [],
    ratios: [],
    blurX: 4,
    blurY: 4,
    strength: 1,
    quality: 1,
    type: "inner",
    knockout: false,
  },
  GradientGlowFilter: {
    distance: 4,
    angle: 45,
    colors: [],
    alphas: [],
    ratios: [],
    blurX: 4,
    blurY: 4,
    strength: 1,
    quality: 1,
    type: "inner",
    knockout: false,
  },
  ColorMatrixFilter: { matrix: identity },
  ConvolutionFilter: {
    matrixX: 0,
    matrixY: 0,
    matrix: [],
    divisor: 1,
    bias: 0,
    preserveAlpha: true,
    clamp: true,
    color: 0,
    alpha: 0,
  },
  DisplacementMapFilter: {
    mapBitmap: null,
    mapPoint: null,
    componentX: 0,
    componentY: 0,
    scaleX: 0,
    scaleY: 0,
    mode: "wrap",
    color: 0,
    alpha: 0,
  },
};
const hex = (n) => "#" + (number(n) & 0xffffff).toString(16).padStart(6, "0");
const bound = (value, min, max) =>
  Math.min(max, Math.max(min, number(value) || 0));
const byte = (v) => bound(v, 0, 1);
export const componentIndex = new Map([
  [1, 0],
  [2, 1],
  [4, 2],
  [8, 3],
]);
export function blend(value) {
  const mode = text(value).toLowerCase();
  if (!Object.values(BlendMode).includes(mode))
    throw Error("Unsupported blend mode " + mode);
  return mode;
}

// Filter handles are script-owned Maps. Snapshot their values when the
// filters array is assigned so subsequent mutations cannot change a render.
export function classicFilters(lib, table, getBitmap) {
  const { set, get, globals } = lib;
  const handles = new WeakMap(),
    assigned = new WeakMap();
  function BitmapFilter() {
    return nativeHandle(new Map(), BitmapFilter);
  }
  const classes = { BitmapFilter };
  for (const [name, defaults] of Object.entries(definitions)) {
    const fields = Object.keys(defaults);
    function Filter(...args) {
      const handle = nativeHandle(new Map(), Filter, BitmapFilter);
      handles.set(handle, name);
      fields.forEach((k, i) => {
        const v = args[i] ?? defaults[k];
        if (Array.isArray(v) && v.length > 256)
          throw RangeError("Filter array exceeds 256 values");
        set(handle, k, Array.isArray(v) ? v.slice() : v);
      });
      set(handle, "clone", () => Filter(...fields.map((k) => get(handle, k))));
      return handle;
    }
    classes[name] = Filter;
  }
  for (const [name, ctor] of Object.entries(classes)) set(globals, name, ctor);
  set(get(globals, "flash"), "filters", table(classes));

  function effect(handle) {
    const name = handles.get(handle);
    if (!name) throw TypeError("Expected a BitmapFilter");
    const val = (k) => get(handle, k);
    const num = (k) => number(val(k));
    const array = (k, n) => {
      const arr = val(k);
      if (!Array.isArray(arr) || arr.length !== n || n > 256)
        throw RangeError("Invalid " + name + " " + k + " length");
      return Array.from(arr, number);
    };
    // Custom effects are pure pixel operations. Never retain script
    // callbacks in the player's render loop.
    if (name === "ColorMatrixFilter") {
      const m = array("matrix", 20);
      return custom((pixels, w, h) => {
        for (let i = 0; i < w * h * 4; i += 4) {
          const r = pixels[i],
            g = pixels[i + 1],
            b = pixels[i + 2],
            a = pixels[i + 3];
          for (let c = 0; c < 4; c++) {
            const j = c * 5;
            pixels[i + c] =
              r * m[j] + g * m[j + 1] + b * m[j + 2] + a * m[j + 3] + m[j + 4];
          }
        }
      });
    }
    const rgb = num("color");
    const background = [
      (rgb >> 16) & 255,
      (rgb >> 8) & 255,
      rgb & 255,
      byte(val("alpha")) * 255,
    ];
    if (name === "ConvolutionFilter") {
      const columns = num("matrixX") | 0,
        rows = num("matrixY") | 0;
      if (columns < 1 || rows < 1 || columns * rows > 225)
        throw RangeError("Invalid convolution kernel");
      const kernel = array("matrix", columns * rows);
      const divisor = num("divisor") || kernel.reduce((a, b) => a + b, 0) || 1;
      const bias = num("bias"),
        preserve = !!val("preserveAlpha"),
        clamp = !!val("clamp");
      return custom((pixels, w, h) => {
        if (w * h * kernel.length > 64000000)
          throw RangeError("Convolution exceeds pixel budget");
        const original = pixels.slice();
        for (let row = 0; row < h; row++)
          for (let col = 0; col < w; col++) {
            for (let c = 0; c < (preserve ? 3 : 4); c++) {
              let total = 0;
              for (let i = 0; i < kernel.length; i++) {
                let x = col + (i % columns) - (columns >> 1),
                  y = row + Math.floor(i / columns) - (rows >> 1);
                if (clamp) {
                  x = bound(x, 0, w - 1);
                  y = bound(y, 0, h - 1);
                }
                const v =
                  x < 0 || x >= w || y < 0 || y >= h
                    ? background[c]
                    : original[(y * w + x) * 4 + c];
                total += kernel[i] * v;
              }
              pixels[(row * w + col) * 4 + c] = total / divisor + bias;
            }
          }
      });
    }
    if (name === "DisplacementMapFilter") {
      const map = getBitmap(val("mapBitmap"));
      const ox = number(get(val("mapPoint"), "x")) | 0,
        oy = number(get(val("mapPoint"), "y")) | 0;
      const cx = componentIndex.get(num("componentX")),
        cy = componentIndex.get(num("componentY"));
      const sx = num("scaleX"),
        sy = num("scaleY"),
        mode = text(val("mode"));
      return custom((pixels, w, h) => {
        if (!map.image) return;
        const original = pixels.slice();
        for (
          let row = Math.max(oy, 0);
          row < Math.min(h, oy + map.height);
          row++
        )
          for (
            let col = Math.max(ox, 0);
            col < Math.min(w, ox + map.width);
            col++
          ) {
            const i = ((row - oy) * map.width + col - ox) * 4;
            const offset = (channel, scale) =>
              channel === undefined
                ? 0
                : Math.round(
                    ((map.image.data[i + channel] - 128) * scale) / 256,
                  );
            let x = col + offset(cx, sx),
              y = row + offset(cy, sy);
            const at = (row * w + col) * 4;
            if (x < 0 || x >= w || y < 0 || y >= h) {
              if (mode === "ignore") continue;
              if (mode === "color") {
                pixels.set(background, at);
                continue;
              }
              if (mode === "clamp") {
                x = bound(x, 0, w - 1);
                y = bound(y, 0, h - 1);
              } else {
                x = ((x % w) + w) % w;
                y = ((y % h) + h) % h;
              }
            }
            const from = (y * w + x) * 4;
            for (let c = 0; c < 4; c++) pixels[at + c] = original[from + c];
          }
      });
    }
    const base = {
      radius: bound(val("blurX"), 0, 255) / 2,
      radiusY: bound(val("blurY"), 0, 255) / 2,
      quality: bound(val("quality"), 1, 3),
    };
    if (name === "BlurFilter") return { type: "blur", ...base };
    const distance = bound(val("distance"), -4096, 4096);
    const angle = bound(val("angle"), -360, 360),
      radians = (angle * Math.PI) / 180;
    base.strength = bound(val("strength"), 0, 255) * 100;
    base.knockout = !!val("knockout");
    if (name === "DropShadowFilter" || name === "GlowFilter")
      return {
        ...base,
        type: name === "GlowFilter" ? "glow" : "shadow",
        color: hex(rgb),
        opacity: byte(val("alpha")) * 100,
        x: distance * Math.cos(radians),
        y: distance * Math.sin(radians),
        region: val("inner") ? "inner" : "outer",
        hideObject: !!val("hideObject"),
      };
    const stop = (color, alpha, offset) => ({
      color: hex(color),
      alpha: byte(alpha),
      offset: bound(offset, 0, 1),
    });
    const edge = { ...base, distance, angle, region: text(val("type")) };
    if (name === "BevelFilter")
      return {
        ...edge,
        type: "bevel",
        gradientStops: [
          stop(val("shadowColor"), val("shadowAlpha"), 0),
          stop(val("highlightColor"), val("highlightAlpha"), 1),
        ],
      };
    const n = val("colors").length;
    if (n < 2 || n > 15)
      throw RangeError("A gradient filter requires 2 to 15 stops");
    const colors = array("colors", n),
      alphas = array("alphas", n),
      ratios = array("ratios", n);
    return {
      ...edge,
      type: name === "GradientGlowFilter" ? "gradientGlow" : "gradientBevel",
      gradientStops: colors.map((color, i) =>
        stop(color, alphas[i], ratios[i] / 255),
      ),
    };
  }
  function custom(run) {
    return {
      type: "pixels",
      processPixels(ctx) {
        const { width: w, height: h } = ctx.canvas;
        const image = ctx.getImageData(0, 0, w, h);
        run(image.data, w, h);
        ctx.putImageData(image, 0, 0);
      },
    };
  }
  function clone(handle) {
    const name = handles.get(handle);
    if (!name) throw TypeError("Expected a BitmapFilter");
    return classes[name](
      ...Object.keys(definitions[name]).map((k) => get(handle, k)),
    );
  }
  function read(c) {
    return (assigned.get(c) ?? []).map(clone);
  }
  function write(c, filters) {
    if (!Array.isArray(filters) || filters.length > 8)
      throw TypeError("Expected up to 8 bitmap filters");
    const copy = filters.map(clone);
    c.placement = {
      ...c.placement,
      effect: copy.length ? copy.map(effect) : undefined,
    };
    assigned.set(c, copy);
  }
  return { read, write, effect };
}
