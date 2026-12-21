// A tiny integer-pixel brush for the embedded flashERAS library bitmaps.
import { crc32, deflateSync } from "node:zlib";

function word(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(id, bytes) {
  const data = Buffer.concat([Buffer.from(id), bytes]);
  return Buffer.concat([word(bytes.length), data, word(crc32(data))]);
}
export function mix(a, b, k) {
  const v = 1 - k;
  return [16, 8, 0].reduce(
    (c, s) =>
      c | (Math.round(((a >> s) & 255) * v + ((b >> s) & 255) * k) << s),
    0,
  );
}
export function random(seed) {
  return (n) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 4294967296);
  };
}
export class Pixels {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.p = new Int32Array(w * h).fill(-1);
  }
  rect(x, y, w, h, c) {
    x = Math.round(x);
    y = Math.round(y);
    const l = Math.max(0, x),
      r = Math.min(this.w, x + Math.round(w));
    if (l >= r) return;
    for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++)
      this.p.fill(c, j * this.w + l, j * this.w + r);
  }
  dot(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < this.w && y >= 0 && y < this.h)
      this.p[x + y * this.w] = c;
  }
  oval(x, y, a, b, c) {
    for (let i = -b; i <= b; i++) {
      const r = Math.round(a * Math.sqrt(1 - (i / (b + 0.3)) ** 2));
      this.rect(x - r, y + i, 2 * r + 1, 1, c);
    }
  }
  line(x, y, u, v, c, s = 1) {
    const n = Math.max(1, Math.abs(x - u), Math.abs(y - v));
    for (let i = 0; i <= n; i++)
      this.rect(x + ((u - x) * i) / n, y + ((v - y) * i) / n, s, s, c);
  }
  paste(img, dx, dy, zoom = 1, flip = false) {
    for (let i = 0; i < img.p.length; i++) {
      if (img.p[i] < 0) continue;
      const col = i % img.w;
      this.rect(
        dx + (flip ? img.w - 1 - col : col) * zoom,
        dy + Math.floor(i / img.w) * zoom,
        zoom,
        zoom,
        img.p[i],
      );
    }
  }
  outline(c) {
    const src = this.p.slice();
    for (let i = 0; i < src.length; i++)
      if (
        src[i] < 0 &&
        (src[i - this.w] >= 0 ||
          src[i + this.w] >= 0 ||
          (i % this.w && src[i - 1] >= 0) ||
          (i % this.w < this.w - 1 && src[i + 1] >= 0))
      )
        this.p[i] = c;
    return this;
  }
  png() {
    const stride = 4 * this.w + 1;
    const raw = Buffer.alloc(stride * this.h);
    for (let i = 0; i < this.p.length; i++)
      if (this.p[i] >= 0)
        raw.writeUInt32BE(
          this.p[i] * 256 + 255,
          1 + Math.floor(i / this.w) * stride + (i % this.w) * 4,
        );
    return Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk(
        "IHDR",
        Buffer.concat([
          word(this.w),
          word(this.h),
          Buffer.from([8, 6, 0, 0, 0]),
        ]),
      ),
      chunk("IDAT", deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]).toString("base64");
  }
}

// Seven scanlines per character. Also used for the AS3 status display.
export const letters = {
  A: "0e11111f111111",
  B: "1e11111e11111e",
  C: "0f10101010100f",
  D: "1e11111111111e",
  E: "1f10101e10101f",
  F: "1f10101e101010",
  G: "0f10101311110f",
  H: "1111111f111111",
  I: "0e04040404040e",
  J: "0702020202120c",
  K: "11121418141211",
  L: "1010101010101f",
  M: "111b1515111111",
  N: "11191915131311",
  O: "0e11111111110e",
  P: "1e11111e101010",
  Q: "0e11111115120d",
  R: "1e11111e141211",
  S: "0f10100e01011e",
  T: "1f040404040404",
  U: "1111111111110e",
  V: "11111111110a04",
  W: "11111115151b11",
  X: "11110a040a1111",
  Y: "11110a04040404",
  Z: "1f01020408101f",
  0: "0e11131519110e",
  1: "040c040404040e",
  2: "0e11010204081f",
  3: "1e01010e01011e",
  4: "02060a121f0202",
  5: "1f101e0101110e",
  6: "0e10101e11110e",
  7: "1f010204080808",
  8: "0e11110e11110e",
  9: "0e11110f01010e",
  "!": "04040404040004",
  "?": "0e110102040004",
  "-": "0000000e000000",
  "/": "01010204081010",
  ".": "00000000000606",
  ":": "00040000000400",
  ",": "00000000000408",
  "'": "04040800000000",
  "+": "0004041f040400",
  "<": "02040810080402",
  ">": "08040201020408",
  "*": "000a1f1f0e0400",
};
export function label(p, text, x, y, scale, c) {
  x -= Math.floor(((text.length * 6 - 1) * scale) / 2);
  for (const ch of text) {
    const rows = letters[ch];
    if (rows)
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 5; i++)
          if (parseInt(rows.slice(j * 2, j * 2 + 2), 16) & (16 >> i))
            p.rect(x + i * scale, y + j * scale, scale, scale, c);
    x += 6 * scale;
  }
}
