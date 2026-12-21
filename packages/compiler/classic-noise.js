import { number } from "./classic-library.js";

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
const wrap = (n, size) => ((n % size) + size) % size;

// Deterministic gradient noise with an independent lattice per octave.
// Wrapping the lattice indices makes the texture tile across both axes.
function gradient(seed, x, y, u, v) {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}
function sample(seed, u, v, columns, rows) {
  const x = Math.floor(u),
    y = Math.floor(v),
    a = u - x,
    b = v - y;
  const corner = (i, j) =>
    gradient(
      seed,
      columns ? wrap(x + i, columns) : x + i,
      rows ? wrap(y + j, rows) : y + j,
      a - i,
      b - j,
    );
  return lerp(
    lerp(corner(0, 0), corner(1, 0), fade(a)),
    lerp(corner(0, 1), corner(1, 1), fade(a)),
    fade(b),
  );
}

export function noiseMethods({
  get,
  vm,
  rec,
  rect,
  int,
  handle,
  region,
  rgba,
  sample: readPixels,
}) {
  const { width, height } = rec;
  function perlinNoise(
    baseX,
    baseY,
    numOctaves,
    randomSeed,
    stitch,
    fractalNoise,
    channelOptions = 7,
    grayScale = false,
    offsets = [],
  ) {
    const bx = Math.abs(number(baseX)),
      by = Math.abs(number(baseY)),
      octaves = int(numOctaves),
      seed = int(randomSeed);
    if (
      !Number.isFinite(bx + by) ||
      bx < 0.001 ||
      by < 0.001 ||
      octaves < 1 ||
      octaves > 16
    )
      throw RangeError("Invalid noise frequency or octave count");
    const channels = int(channelOptions);
    vm.charge(4 + Math.ceil((width * height * octaves) / 32));
    const layers = Array.from({ length: octaves }, (_, i) => {
      const frequency = 2 ** i;
      const cols = stitch
        ? Math.max(1, Math.round((width * frequency) / bx))
        : 0;
      const rows = stitch
        ? Math.max(1, Math.round((height * frequency) / by))
        : 0;
      const offset = get(offsets, i);
      return {
        cols,
        rows,
        dx: cols / width || frequency / bx,
        dy: rows / height || frequency / by,
        x: number(get(offset, "x")) || 0,
        y: number(get(offset, "y")) || 0,
        weight: 1 / frequency,
      };
    });
    region(0, 0, width, height, (x, y) => {
      function component(bit) {
        let total = 0,
          weights = 0;
        for (const layer of layers) {
          const n = sample(
            seed ^ Math.imul(bit, 104729),
            (x + layer.x) * layer.dx,
            (y + layer.y) * layer.dy,
            layer.cols,
            layer.rows,
          );
          total += (fractalNoise ? n : Math.abs(n)) * layer.weight;
          weights += layer.weight;
        }
        const v = total / weights;
        return clamp((fractalNoise ? (v + 1) / 2 : v) * 255);
      }
      const alpha = channels & 8 ? component(8) : 255;
      if (grayScale) return (alpha << 24) | (component(1) * 0x10101);
      const part = (bit) => (channels & bit ? component(bit) : 0);
      return (alpha << 24) | (part(1) << 16) | (part(2) << 8) | part(4);
    });
  }
  function pixelDissolve(
    source,
    r,
    point,
    seed = 0,
    numPixels = 0,
    fillColor = 0,
  ) {
    const [sx, sy, w, h] = rect(r);
    if (w < 1 || h < 1 || w > 2880 || h > 2880)
      throw RangeError("Invalid dissolve rectangle");
    const count = w * h,
      n = Math.min(
        count,
        Math.max(1, int(numPixels) || Math.floor(count / 30)),
      );
    // Step through the power-of-two envelope with an odd increment.
    // Reject holes so continuing from the returned state visits every
    // pixel before beginning another cycle, even for an odd-sized image.
    const mask = 2 ** Math.ceil(Math.log2(count)) - 1;
    const dx = int(get(point, "x")),
      dy = int(get(point, "y")),
      fill = int(fillColor);
    vm.charge(1 + Math.ceil(count / 128));
    const selected = new Uint8Array(count);
    let state = int(seed) & mask;
    for (let i = 0; i < n;) {
      state = (state + 0x9e3779b9) & mask;
      if (state < count) {
        selected[state] = 1;
        i++;
      }
    }
    const sourceAt = source === handle ? () => fill : readPixels(source);
    region(dx, dy, w, h, (x, y) =>
      selected[y * w + x] ? sourceAt(x + sx, y + sy) : rgba(x + dx, y + dy),
    );
    return state;
  }
  return { perlinNoise, pixelDissolve };
}
