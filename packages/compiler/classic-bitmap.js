import { number, nativeHandle, text } from "./classic-library.js";
import { drawMethods } from "./classic-draw.js";
import { noiseMethods } from "./classic-noise.js";
import { pixelMethods } from "./classic-pixels.js";

// BitmapData's ARGB words are independent of the browser's premultiplied
// canvas backing store. The canvas is a display surface, never a script value.
export function bitmapData(lib, table, vm, byScope, filters, library) {
  let pixels = 0;
  const { get, set, globals } = lib;
  const records = new WeakMap();
  const int = (value) => number(value) | 0;
  function record(handle) {
    const rec = records.get(handle);
    if (!rec) throw Error("Invalid or disposed BitmapData");
    return rec;
  }
  function BitmapData(w, h, transparent = true, fill = 0xffffffff) {
    const width = int(w),
      height = int(h);
    if (
      width < 1 ||
      height < 1 ||
      width > 2880 ||
      height > 2880 ||
      pixels + width * height > 16777216
    )
      throw RangeError("BitmapData dimensions or movie pixel budget exceeded");
    vm.charge(1 + Math.ceil((width * height) / 512));
    pixels += width * height;
    const surface = new OffscreenCanvas(width, height);
    const ctx = surface.getContext("2d");
    let image = ctx.createImageData(width, height);
    const mask = transparent ? 0 : 0xff000000;
    const rec = { surface, width, height, image };
    function region(x, y, w, h, write) {
      record(handle);
      const x0 = Math.max(x, 0),
        y0 = Math.max(y, 0),
        x1 = Math.min(width, x + w),
        y1 = Math.min(height, y + h);
      if (x1 <= x0 || y1 <= y0) return;
      vm.charge(1 + Math.ceil(((x1 - x0) * (y1 - y0)) / 512));
      for (let row = y0; row < y1; row++)
        for (let col = x0; col < x1; col++) {
          const i = (row * width + col) * 4,
            color = write(col - x, row - y, i) | mask;
          image.data[i] = (color >>> 16) & 255;
          image.data[i + 1] = (color >>> 8) & 255;
          image.data[i + 2] = color & 255;
          image.data[i + 3] = color >>> 24;
        }
      ctx.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0);
    }
    function rgba(x, y) {
      record(handle);
      x = int(x);
      y = int(y);
      if (x < 0 || y < 0 || x >= width || y >= height) return 0;
      const i = (y * width + x) * 4,
        d = image.data;
      return (
        ((d[i + 3] << 24) | (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) >>> 0
      );
    }
    function rect(r) {
      return ["x", "y", "width", "height"].map((k) => int(get(r, k)));
    }
    function sample(source) {
      const src = record(source);
      if (source === handle) vm.charge(1 + Math.ceil((width * height) / 512));
      const pixels =
        source === handle ? src.image.data.slice() : src.image.data;
      return (x, y) => {
        if (x < 0 || y < 0 || x >= src.width || y >= src.height) return 0;
        const i = (y * src.width + x) * 4;
        return (
          ((pixels[i + 3] << 24) |
            (pixels[i] << 16) |
            (pixels[i + 1] << 8) |
            pixels[i + 2]) >>>
          0
        );
      };
    }
    function copyPixels(
      source,
      r,
      point,
      alpha,
      alphaPoint,
      mergeAlpha = false,
    ) {
      const read = sample(source);
      const [sx, sy, w, h] = rect(r);
      const maskAt = alpha && sample(alpha),
        ax = int(get(alphaPoint, "x")),
        ay = int(get(alphaPoint, "y"));
      region(int(get(point, "x")), int(get(point, "y")), w, h, (x, y, i) => {
        const color = read(x + sx, y + sy);
        const a =
          (color >>> 24) * (maskAt ? (maskAt(x + ax, y + ay) >>> 24) / 255 : 1);
        if (!mergeAlpha && transparent)
          return (Math.round(a) << 24) | (color & 0xffffff);
        const data = image.data;
        const weight = data[i + 3] * (1 - a / 255),
          total = a + weight;
        if (!total) return 0;
        const mix = (n, shift) =>
          Math.round(
            (((color >>> shift) & 255) * a + data[i + n] * weight) / total,
          );
        return (
          (Math.round(total) << 24) |
          (mix(0, 16) << 16) |
          (mix(1, 8) << 8) |
          mix(2, 0)
        );
      });
    }
    function paint(r, color) {
      const c = int(color);
      region(...rect(r), () => c);
    }
    const rectangle = get(globals, "Rectangle")(0, 0, width, height);
    const handle = nativeHandle(
      table({
        width,
        height,
        transparent: !!transparent,
        rectangle,
        fillRect: paint,
        getPixel: (x, y) => rgba(x, y) & 0xffffff,
        getPixel32: rgba,
        setPixel32: (x, y, color) =>
          region(int(x), int(y), 1, 1, () => int(color)),
        setPixel: (x, y, color) =>
          region(
            int(x),
            int(y),
            1,
            1,
            (_, __, i) => (image.data[i + 3] << 24) | (int(color) & 0xffffff),
          ),
        copyPixels,
        scroll: (x, y) => copyPixels(handle, rectangle, table({ x, y })),
        clone() {
          const result = BitmapData(width, height, transparent);
          get(result, "copyPixels")(handle, rectangle, table({ x: 0, y: 0 }));
          return result;
        },
        dispose() {
          if (records.delete(handle)) {
            pixels -= width * height;
            surface.width = surface.height = 1;
            rec.image = image = null;
          }
        },
      }),
      BitmapData,
    );
    records.set(handle, rec);
    const api = {
      byScope,
      filters,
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
    };
    const methods = {
      ...drawMethods(api),
      ...pixelMethods(api),
      ...noiseMethods(api),
    };
    for (const [name, method] of Object.entries(methods))
      set(handle, name, method);
    paint(rectangle, fill);
    return handle;
  }
  set(BitmapData, "loadBitmap", (id) => {
    const bitmap = library.get(text(id));
    if (!bitmap) return null;
    const { width, height } = bitmap,
      handle = BitmapData(width, height);
    const rec = record(handle),
      ctx = rec.surface.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    rec.image.data.set(ctx.getImageData(0, 0, width, height).data);
    return handle;
  });
  set(globals, "BitmapData", BitmapData);
  set(get(globals, "flash"), "display", table({ BitmapData }));
  return record;
}
