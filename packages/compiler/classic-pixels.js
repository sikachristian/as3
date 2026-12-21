import { number, text } from "./classic-library.js";
import { componentIndex } from "./classic-filters.js";

const tests = new Map([
  ["<", (a, b) => a < b],
  ["<=", (a, b) => a <= b],
  [">", (a, b) => a > b],
  [">=", (a, b) => a >= b],
  ["==", (a, b) => a === b],
  ["!=", (a, b) => a !== b],
]);
const byte = (v) => Math.max(0, Math.min(255, v | 0));
const shift = (channel) => [16, 8, 0, 24][componentIndex.get(channel)];

// Keep source sampling separate from destination writes. Self-copies
// snapshot the source before writing, even for overlapping rectangles.
export function pixelMethods({
  get,
  vm,
  record,
  rec,
  rect,
  int,
  handle,
  transparent,
  region,
  rgba,
  sample,
  globals,
}) {
  const { width, height } = rec;
  function point(value) {
    return [int(get(value, "x")), int(get(value, "y"))];
  }
  function transfer(source, r, at, convert) {
    const [x, y, w, h] = rect(r),
      [tx, ty] = point(at);
    const read = sample(source);
    region(tx, ty, w, h, (col, row) =>
      convert(read(x + col, y + row), rgba(tx + col, ty + row)),
    );
  }
  function copyChannel(source, r, at, input, output) {
    const from = shift(int(input)),
      to = shift(int(output));
    if (from === undefined || to === undefined)
      throw Error("Expected one channel mask (1, 2, 4 or 8)");
    transfer(
      source,
      r,
      at,
      (src, dst) => (dst & ~(255 << to)) | (((src >>> from) & 255) << to),
    );
  }
  function merge(source, r, at, red, green, blue, alpha) {
    const factors = [blue, green, red, alpha].map((v) =>
      Math.min(256, Math.max(0, int(v))),
    );
    transfer(source, r, at, (src, dst) => {
      let color = 0;
      for (let i = 0; i < 4; i++) {
        const n = i * 8,
          f = factors[i];
        const c =
          (((src >>> n) & 255) * f + ((dst >>> n) & 255) * (256 - f)) >>> 8;
        color |= c << n;
      }
      return color;
    });
  }
  function paletteMap(source, r, at, red, green, blue, alpha) {
    const palettes = [blue, green, red, alpha];
    transfer(source, r, at, (src) => {
      let color = 0;
      for (let i = 0; i < 4; i++) {
        const n = i * 8,
          index = (src >>> n) & 255;
        color += Array.isArray(palettes[i])
          ? int(palettes[i][index])
          : index << n;
      }
      return color;
    });
  }
  function threshold(
    source,
    r,
    at,
    operation,
    limit,
    color = 0,
    mask = 0xffffffff,
    copySource = false,
  ) {
    const compare = tests.get(text(operation));
    if (!compare) throw Error("Unsupported BitmapData threshold operator");
    const bits = int(mask),
      target = (int(limit) & bits) >>> 0,
      paint = int(color);
    let count = 0;
    transfer(source, r, at, (src, dst) => {
      if (compare((src & bits) >>> 0, target)) {
        count++;
        return paint;
      }
      return copySource ? src : dst;
    });
    return count;
  }
  function getColorBoundsRect(mask, color, findColor = true) {
    record(handle);
    vm.charge(1 + Math.ceil((width * height) / 256));
    const bits = int(mask),
      test = int(color) & bits,
      Rect = get(globals, "Rectangle");
    let left = width,
      top = height,
      right = -1,
      bottom = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (((rgba(x, y) & bits) === test) !== !!findColor) continue;
        left = Math.min(x, left);
        top = Math.min(y, top);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    return right < left
      ? Rect()
      : Rect(left, top, right - left + 1, bottom - top + 1);
  }
  function hitTest(origin, threshold, other, otherPoint, secondThreshold = 1) {
    record(handle);
    const [ax, ay] = point(origin),
      first = byte(number(threshold)),
      second = byte(number(secondThreshold));
    const isBitmap = otherPoint != null;
    const [bx, by] = point(isBitmap ? otherPoint : other);
    const [w, h] = isBitmap
      ? [record(other).width, record(other).height]
      : [int(get(other, "width") ?? 1), int(get(other, "height") ?? 1)];
    const dx = bx - ax,
      dy = by - ay;
    const px = isBitmap ? sample(other) : null;
    const x0 = Math.max(0, dx),
      x1 = Math.min(width, dx + w),
      y0 = Math.max(0, dy),
      y1 = Math.min(height, dy + h);
    if (x1 <= x0 || y1 <= y0) return false;
    vm.charge(1 + Math.ceil(((x1 - x0) * (y1 - y0)) / 256));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++)
        if (
          rgba(x, y) >>> 24 >= first &&
          (!px || px(x - dx, y - dy) >>> 24 >= second)
        )
          return true;
    return false;
  }
  function noise(seed, low = 0, high = 255, options = 7, grayScale = false) {
    let state = int(seed);
    const min = byte(int(low)),
      span = Math.max(1, byte(int(high)) - min + 1),
      channels = int(options);
    const next = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return min + Math.floor((state / 0x100000000) * span);
    };
    region(0, 0, width, height, () => {
      const alpha = channels & 8 ? next() : 255;
      if (grayScale) return (alpha << 24) | (next() * 0x10101);
      const component = (bit) => (channels & bit ? next() : 0);
      return (
        (alpha << 24) |
        (component(1) << 16) |
        (component(2) << 8) |
        component(4)
      );
    });
  }
  function floodFill(x, y, fill) {
    x = int(x);
    y = int(y);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const old = rgba(x, y),
      color = (int(fill) | (transparent ? 0 : 0xff000000)) >>> 0;
    if (color === old) return;
    vm.charge(1 + Math.ceil((width * height) / 128));
    // Every point is marked on enqueue. Even a one-pixel-wide winding
    // region cannot overflow the native stack or queue the same pixel twice.
    const seen = new Uint8Array(width * height),
      queue = new Uint32Array(seen.length);
    let head = 0,
      tail = 0;
    function visit(x, y) {
      const i = y * width + x;
      if (!seen[i] && rgba(x, y) === old) {
        seen[i] = 1;
        queue[tail++] = i;
      }
    }
    visit(x, y);
    while (head < tail) {
      const i = queue[head++],
        cx = i % width,
        cy = Math.floor(i / width);
      if (cx > 0) visit(cx - 1, cy);
      if (cx + 1 < width) visit(cx + 1, cy);
      if (cy > 0) visit(cx, cy - 1);
      if (cy + 1 < height) visit(cx, cy + 1);
    }
    region(0, 0, width, height, (cx, cy) =>
      seen[cy * width + cx] ? color : rgba(cx, cy),
    );
  }
  return {
    copyChannel,
    merge,
    paletteMap,
    threshold,
    getColorBoundsRect,
    hitTest,
    noise,
    floodFill,
  };
}
