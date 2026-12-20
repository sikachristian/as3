import { Pixels, mix, random } from "./pixels.js";

// Sky, horizon, cloud shadow, cloud light, far hills, nearer hills, roof, stucco, grass, turf, soil, rock.
const palettes = [
  [
    0x508bf4, 0xffeca8, 0xeea5ab, 0xfffbe3, 0x98b6e7, 0x588dcc, 0xc44b91,
    0xffefc7, 0xc9f555, 0x38b05a, 0x98504f, 0x492c52,
  ],
  [
    0x15559e, 0x8dffde, 0x70cadb, 0xe2fff2, 0x55b1cb, 0x298aa6, 0x4673bb,
    0xc0fff9, 0xb3fa97, 0x18c395, 0x35648a, 0x242c5c,
  ],
  [
    0xbc537f, 0xffdf78, 0xef766d, 0xffefaf, 0xce717d, 0x994877, 0xa03b68,
    0xffc57a, 0xffe759, 0xfb8d38, 0xab4361, 0x5b2d57,
  ],
  [
    0x343caa, 0xe7bafc, 0x976ccf, 0xffeaff, 0x866ccd, 0x5441ae, 0x6146b2,
    0xffd7ff, 0xffbfea, 0xae63df, 0x52439a, 0x302359,
  ],
  [
    0x100e46, 0xff8594, 0x6f499a, 0xfda7d2, 0x4c3886, 0x302063, 0x7b327b,
    0xf896a1, 0x8de8ff, 0x4c88cc, 0x4b3a84, 0x211639,
  ],
];
export function star(p, x, y, c, r = 2) {
  p.rect(x - r, y, r * 2 + 1, 1, c);
  p.rect(x, y - r, 1, r * 2 + 1, c);
  if (r > 2) p.rect(x - 1, y - 1, 3, 3, c);
}
function cloud(p, x, y, s, colors, rng) {
  for (let i = 0; i < 10; i++) {
    const r = 3 + rng(s),
      cx = x + rng(s * 5),
      cy = y - rng(s);
    for (const [j, c] of colors.entries())
      p.oval(cx, cy - j * 2, r, Math.ceil(r * 0.72), c);
  }
}
export function sky(k) {
  const p = new Pixels(480, 270),
    [top, bot, shade, light, hill] = palettes[k],
    r = random(932 + k);
  const mid = [0x67dafa, 0x24cbec, 0xff915c, 0xc983f6, 0x593d9f][k];
  for (let i = 0; i < 270; i++) {
    const n = Math.floor(i / 3) * 3;
    p.rect(
      0,
      i,
      480,
      1,
      n < 96
        ? mix(top, mid, n / 96)
        : mix(mid, bot, Math.min(1, (n - 96) / 120)),
    );
  }
  const sun = [95, 360, 186, 88, 361][k],
    h = k === 4 ? 59 : 84;
  for (let rad = 49; rad >= 17; rad -= 8)
    for (let i = -rad; i <= rad; i++) {
      const l = Math.floor(Math.sqrt(rad * rad - i * i));
      p.rect(
        sun - l,
        h + i,
        2 * l + 1,
        1,
        mix(p.p[(h + i) * 480 + sun], light, rad === 17 ? 1 : 0.14),
      );
    }
  if (k >= 3) p.oval(sun + 7, h - 5, 14, 14, k === 4 ? 0x47328c : 0x9c6bdb);
  for (let j = 0; j < k * 33 + 35; j++) {
    const x = r(480),
      y = r(135);
    if (j % 8) p.dot(x, y, light);
    else star(p, x, y, light, 1 + r(2));
  }
  for (let i = 0; i < 24; i++) {
    const x = r(530) - 40,
      y = 38 + r(113);
    p.rect(x, y, 15 + r(54), 1, mix(p.p[480 * y + 140], light, 0.42));
    if (i % 3 === 0)
      cloud(p, x, y, 6 + r(7), [mix(shade, light, 0.52), light], r);
  }
  for (let i = 0; i < 20; i++)
    cloud(
      p,
      i * 30 - 60,
      164 + r(50),
      15 + r(15),
      [shade, mix(shade, light, 0.6), light],
      r,
    );
  for (let i = 0; i < 19; i++) {
    const x = i * 29 - 20,
      y = 146 + r(63),
      radius = 15 + r(40);
    for (let j = 0; j < 115; j += 2) {
      const w = Math.floor(radius * Math.sqrt(j / 65)) + r(3);
      p.rect(x - w, y + j, w * 2, 2, mix(hill, mid, 0.25));
    }
  }
  for (let i = 0; i < 22; i++)
    cloud(
      p,
      i * 26 - 60,
      240 + r(44),
      18 + r(13),
      [shade, mix(light, hill, 0.4), light],
      r,
    );
  return p;
}
function castle(p, x, y, roof, wall, dark) {
  const half = mix(roof, wall, 0.4),
    win = mix(roof, dark, 0.65),
    pale = mix(0xffffff, wall, 0.48);
  function tower(u, v, w, ht) {
    p.rect(u - w, v, 2 * w, y - v + 1, wall);
    p.rect(u + w - 5, v, 6, y - v + 1, half);
    p.rect(u - w - 1, v, 2 * w + 3, 3, win);
    p.rect(u - w, v + 3, w * 2, 1, half);
    for (let a = v + 8; a < y - 3; a += 12) {
      p.rect(u - 2, a, 4, 6, half);
      p.rect(u - 1, a - 1, 2, 5, win);
      p.dot(u - 1, a + 3, 0xffe984);
    }
    p.rect(u, v - ht - 7, 1, 9, win);
    p.rect(u + 1, v - ht - 6, 7, 3, 0xff465e);
    p.rect(u + 6, v - ht - 5, 5, 2, 0xffbd6a);
    p.dot(u, v - ht - 8, pale);
    for (let i = 0; i < ht; i++) {
      const a = 1 + Math.floor((w + 2) * Math.pow(i / ht, 1.4));
      p.rect(u - a, v - ht + i, 2 * a + 1, 1, roof);
      p.rect(u - a, v - ht + i, Math.ceil(0.55 * a), 1, mix(roof, wall, 0.5));
      p.rect(u + Math.ceil(a / 2), v - ht + i, Math.floor(a / 2) + 1, 1, win);
      if (i % 6 === 4) p.rect(u - a, v - ht + i, 2 * a + 1, 1, half);
    }
    p.rect(u - w - 2, v - 1, 2 * w + 5, 1, pale);
  }
  tower(x - 17, y - 29, 6, 21);
  tower(x + 14, y - 34, 5, 16);
  tower(x + 2, y - 46, 8, 23);
  p.rect(x - 21, y - 15, 43, 15, wall);
  p.rect(x - 20, y - 14, 43, 1, half);
  for (let i = -19; i <= 19; i += 5) p.rect(x + i, y - 18, 3, 4, wall);
  tower(x - 25, y - 18, 4, 15);
  tower(x + 24, y - 23, 5, 14);
  p.oval(x, y - 7, 5, 6, half);
  p.rect(x - 5, y - 7, 11, 8, half);
  p.oval(x, y - 6, 4, 5, win);
  p.rect(x - 4, y - 6, 9, 7, win);
}
export function vista(k) {
  const p = new Pixels(860, 270),
    [, , shade, light, hill, near, roof, wall, grass, turf] = palettes[k],
    r = random(512 + k);
  const leaf = mix(turf, near, 0.59),
    mint = mix(grass, light, 0.55);
  for (const [x, y, w] of [
    [-2, 127, 53],
    [158, 139, 21],
    [283, 101, 21],
    [413, 131, 62],
    [596, 97, 42],
    [712, 140, 24],
    [795, 116, 54],
  ]) {
    p.oval(x, y, w, 8, hill);
    for (let i = -w + 3; i < w - 3; i += 4) {
      const n = Math.floor(Math.sqrt(1 - (i / w) ** 2) * (r(25) + w * 0.37));
      p.rect(x + i, y, 5, n, near);
      p.rect(x + i, y, 2, n - 1, hill);
      p.rect(x + i, y + n, 2, 2, near);
      if (r(3) === 0) p.rect(x + i, y + n + 3, 1, r(4), near);
    }
    if (w > 50) {
      const u = x - 15;
      p.rect(u, y, 11, 187, mix(0x66ffff, near, 0.45));
      for (let i = 0; i < 11; i += 3)
        p.rect(u + i, y + 3, 1, 172, mix(0xecffff, hill, 0.35));
      for (let i = 0; i < 35; i++) p.rect(u + r(12), y + r(90), 1, r(8), light);
      castle(p, x + 5, y - 5, roof, wall, near);
    } else {
      for (let i = 0; i < 4; i++) {
        const u = x - w + 6 + r(w * 2 - 8);
        const v = y - 12 - r(26);
        p.rect(u, v, 2, y - v, near);
        p.oval(u, v, 4 + r(6), 8, near);
        p.oval(u - 1, v - 3, 6, 6, leaf);
        p.oval(u - 2, v - 5, 4, 3, mint);
      }
    }
    for (let i = -w; i < w; i += 4) {
      const a = r(5) + 2;
      p.oval(x + i, y - 2, 6, a, leaf);
      p.oval(x + i - 1, y - 4, 5, a - 1, mint);
      p.oval(x + i, y - 1, 3, 2, mix(leaf, grass, 0.3));
      p.dot(x + i - 1, y - 6, light);
      if (i % 3 === 0) p.rect(x + i, y, 1, 4 + r(14), leaf);
    }
  }
  // The far bed of clouds scrolls more slowly than the platforms.
  for (let i = 0; i < 35; i++)
    cloud(
      p,
      i * 27 - 50,
      253 + r(30),
      22,
      [near, mix(hill, light, 0.24), mix(light, shade, 0.29)],
      r,
    );
  return p;
}
function flower(p, x, y, r, c, center) {
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - 0.4;
    p.oval(
      Math.round(x + r * Math.cos(a)),
      Math.round(y + r * Math.sin(a)),
      Math.ceil(0.68 * r),
      Math.ceil(0.68 * r),
      c,
    );
  }
  p.oval(x, y, Math.floor(r / 2), Math.floor(r / 2), center);
}
function bush(p, x, y, r, colors, rng) {
  for (let i = 0; i < r; i++) {
    const a = rng(626) * 0.01,
      b = rng(r),
      u = Math.round(x + b * Math.cos(a)),
      v = Math.round(y + 0.73 * b * Math.sin(a));
    const size = 3 + rng(6);
    p.oval(u, v, size + 1, size, colors[0]);
    p.oval(u - 1, v - 2, size, size - 1, colors[1]);
    p.oval(u - 2, v - 5, size - 2, Math.max(1, size - 4), colors[2]);
    p.rect(u - 3, v - 5, 2, 1, colors[3]);
    p.dot(u + 1, v - 6, colors[3]);
  }
}
export function island(k, w, id = 0) {
  const p = new Pixels(w, 99),
    r = random(300 + w + k + id * 77);
  const [, , , , , , , wall, grass, turf, soil, rock] = palettes[k],
    earth = mix(soil, rock, 0.44),
    moss = mix(turf, rock, 0.58);
  const bloom = [0xff6389, 0x80ebff, 0xffeb88, 0xff93eb, 0xb096ff][k];
  // Registration point for collisions is 24 pixels below the bitmap's top.
  for (let j = 0; j < Math.min(60, w * 0.44); j += 4) {
    const off = Math.round(j * 0.88) + r(3);
    p.rect(off, 28 + j, w - 2 * off, 6, rock);
    for (let i = off + 2; i < w - off - 4; i += 6) {
      const c = r(3) ? earth : soil;
      p.rect(i, j + 28, 5, 3, c);
      p.rect(i + 2, j + 29, 4, 3, c);
      p.dot(i + 2, j + 28, mix(c, wall, 0.22));
    }
  }
  for (let i = 3; i < w - 3; i += 3) {
    const h = 3 + r(8);
    p.rect(i, 26, 3, h + 3, rock);
    p.rect(i, 25, 3, h + 2, moss);
    p.rect(i, 25, 3, h - 1, turf);
    p.rect(i, 25, 2, r(5), grass);
    if (r(7) === 0) {
      const len = 5 + r(23);
      p.rect(i, 32, 1, len, moss);
      for (let j = 34; j < 32 + len; j += 4)
        p.rect(i + (j % 8 ? -2 : 0), j, 3, 2, turf);
      p.rect(i - 1, 32 + len, 3, 2, grass);
    }
  }
  p.rect(0, 26, w, 3, moss);
  p.rect(2, 24, w - 4, 3, grass);
  p.rect(1, 26, w - 2, 2, turf);
  p.rect(3, 24, w - 6, 1, mix(grass, 0xffffcf, 0.65));
  for (let i = 4; i < w - 6; i += 3) {
    if (r(3)) p.line(i, 25, i - 1, 23 - r(3), turf);
    if (!r(2)) p.rect(i + 1, 24 - r(2), 2, 2, grass);
    p.rect(i, 29 + r(3), 2, 1, moss);
  }
  const n = Math.floor(w / 48);
  for (let i = 0; i < n; i++) {
    const x = 10 + r(w - 20);
    if (r(2)) bush(p, x, 22, 6, [moss, turf, grass, wall], r);
    const v = 13 + r(9);
    p.rect(x, v, 1, 24 - v, moss);
    p.rect(x - 3, v + 3, 3, 2, turf);
    flower(p, x, v, 2, r(2) ? bloom : 0xffffcf, 0xffa53f);
  }
  return p;
}
export function balcony(right) {
  const p = new Pixels(164, 166),
    r = random(right ? 201 : 456);
  const cherry = [0x8d3363, 0xe8587b, 0xff93a0, 0xffecb2],
    mint = [0x194469, 0x138274, 0x43cb7c, 0xb0f28a];
  const x = right ? 153 : 9;
  for (let i = 0; i < 9; i++) {
    const a = x + (right ? -1 : 1) * r(43),
      b = 43 + r(40);
    p.line(x, 120, a, b, 0x58284f, 5);
    p.line(x + 1, 113, a + 1, b, 0xa55654, 2);
    bush(p, a, b, 15 + r(10), right ? mint : cherry, r);
  }
  for (let i = 0; i < 16; i++) {
    const u = x + (right ? -1 : 1) * r(48),
      v = 52 + r(61);
    p.rect(u, v - 8, 1, 9, mint[1]);
    flower(p, u, v, 2, 0xffdf96, 0xf67065);
  }
  for (let i = 0; i < 9; i++)
    bush(p, x + (right ? -1 : 1) * r(65), 107 + r(16), 13, mint, r);
  p.paste(island(right ? 1 : 0, 156), right ? 12 : -5, 98);
  for (let i = 0; i < 12; i++) {
    const u = right ? 159 - r(54) : r(54),
      v = 110 + r(28);
    bush(p, u, v, 9, mint, r);
    flower(p, u, v - 5, 3, r(2) ? cherry[2] : 0xffffdc, 0xffa226);
  }
  return p;
}
