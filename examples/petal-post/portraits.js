import { Pixels, label, mix } from "./pixels.js";
import { star } from "./garden.js";
const ink = 0x291a43,
  shadow = 0x94536d,
  white = 0xfff9df,
  soft = 0xeabac5,
  coral = 0xed385f,
  pink = 0xff9186,
  amber = 0xffac35,
  gold = 0xffe361,
  sea = 0x15838b,
  mint = 0x51e6b9,
  plum = 0x6a356e,
  ice = 0x9cfeea;
// Sprites face right. Both feet share a baseline even when the ears move.
export function rabbit(princess, pose = 0) {
  const p = new Pixels(36, 40),
    blink = pose === 1,
    kiss = pose === 5,
    jump = pose === 4,
    run = pose === 2 || pose === 3;
  const y = blink ? 1 : 0;
  function box(x, v, w, h, c) {
    p.rect(x, v + y, w, h, c);
  }
  function ball(x, v, a, b, c) {
    p.oval(x, v + y, a, b, c);
  }
  const shoe = princess ? plum : 0x913342;
  ball(8, 31, 4, 4, soft);
  ball(7, 30, 3, 3, white);
  if (run || jump) {
    const up = pose === 3 ? 3 : 0;
    ball(11 + up, 34 - up, 3, 2, shoe);
    box(8 + up, 31 - up, 4, 3, amber);
    ball(23 - up, 35 + up, 4, 2, shoe);
    box(22 - up, 33 + up, 5, 2, pink);
  } else {
    p.rect(12, 36, 6, 3, shoe);
    p.rect(20, 36, 7, 3, shoe);
    p.rect(14, 36, 4, 1, pink);
    p.rect(22, 36, 4, 1, pink);
  }
  if (princess) {
    ball(17, 30, 7, 6, plum);
    ball(17, 34, 10, 3, plum);
    ball(17, 33, 9, 3, 0xd34888);
    ball(18, 32, 7, 3, 0xff7fb5);
    ball(19, 31, 4, 3, 0xffb4bc);
    for (let i = 8; i < 27; i += 4) box(i, 35, 2, 1, gold);
    box(16, 29, 6, 2, coral);
    box(19, 29, 2, 2, gold);
  } else {
    ball(18, 30, 7, 6, sea);
    box(12, 29, 12, 5, mint);
    box(17, 31, 8, 2, ice);
    box(11, 34, 13, 2, plum);
    box(17, 34, 4, 2, amber);
    box(18, 34, 2, 1, gold);
    p.line(21, 26 + y, 13, 33 + y, shoe, 2);
    box(8, 28, 8, 8, shoe);
    box(9, 29, 6, 5, 0xf38e38);
    box(9, 29, 6, 1, gold);
    box(10, 31, 4, 2, white);
    box(11, 31, 2, 1, coral);
    // A scarf streams back on the two running frames.
    p.line(14, 25 + y, run ? 2 : 5, run ? 19 + pose : 26, shoe, 3);
    p.line(14, 24 + y, run ? 2 : 5, run ? 18 + pose : 25, coral, 3);
    box(12, 24, 13, 4, shoe);
    box(12, 24, 14, 3, coral);
    box(18, 25, 6, 1, pink);
  }
  const handX = kiss ? 28 : jump ? 27 : 24,
    handY = kiss ? 29 : jump ? 23 : run ? 30 : 31;
  ball(handX - 1, handY, 3, 3, princess ? 0xff81ad : sea);
  ball(handX, handY, 2, 2, white);
  // Ear silhouettes bend backwards at speed.
  if (princess) {
    ball(11, 18, 4, 11, soft);
    ball(10, 17, 4, 10, white);
    ball(9, 20, 2, 6, pink);
    ball(22, 11, 3, 9, soft);
    ball(22, 10, 2, 8, white);
    box(22, 4, 2, 8, pink);
  } else {
    const left = run ? 4 : jump ? 7 : 11;
    const top = run ? 8 : jump ? 4 : 2;
    for (const i of [0, 1]) {
      const end = left + i * 11;
      p.line(12 + i * 8, 13 + y, end - 2, top + y, soft, 6);
      p.line(12 + i * 8, 12 + y, end - 2, top + y, white, 5);
      p.line(14 + i * 8, 12 + y, end, top + y + 2, pink, 2);
    }
  }
  ball(19, 18, 10, 8, shadow);
  ball(19, 17, 10, 8, soft);
  ball(19, 16, 9, 7, white);
  ball(26, 21, 5, 3, soft);
  ball(26, 20, 5, 3, white);
  ball(20, 21, 6, 3, white);
  box(13, 19, 4, 2, pink);
  box(14, 19, 2, 1, 0xffb599);
  if (kiss || blink) {
    box(18, 17, 2, 1, ink);
    box(20, 18, 3, 1, ink);
    box(23, 17, 1, 1, ink);
  } else {
    box(20, 14, 3, 6, ink);
    box(20, 14, 1, 2, 0xffffff);
    box(21, 18, 1, 1, 0x89526e);
    box(26, 15, 1, 4, ink);
    if (princess) {
      box(18, 14, 5, 1, ink);
      box(17, 13, 2, 1, ink);
    }
  }
  box(28, 18, 3, 2, ink);
  box(28, 18, 1, 1, 0x92405e);
  if (kiss) box(30, 22, 2, 1, coral);
  else {
    box(24, 22, 2, 1, shadow);
    box(26, 21, 1, 1, shadow);
  }
  if (princess) {
    ball(12, 11, 3, 2, coral);
    ball(8, 10, 2, 2, pink);
    box(10, 10, 2, 2, gold);
    p.line(14, 5 + y, 15, 10 + y, amber, 2);
    p.line(23, 5 + y, 22, 9 + y, amber, 2);
    box(16, 7, 8, 4, amber);
    box(17, 7, 5, 2, gold);
    box(19, 3, 2, 5, gold);
    box(16, 9, 8, 1, gold);
    box(19, 8, 2, 2, coral);
    for (const [x, v] of [
      [14, 4],
      [19, 2],
      [24, 4],
    ])
      box(x, v, 2, 2, gold);
  } else {
    ball(15, 10, 8, 3, 0x0f5671);
    ball(14, 9, 7, 3, sea);
    box(10, 8, 10, 2, mint);
    box(16, 11, 12, 2, 0x11455e);
    box(17, 11, 10, 1, mint);
    box(13, 8, 4, 3, amber);
    box(14, 8, 2, 2, gold);
  }
  const tall = new Pixels(36, 48);
  tall.paste(p, 0, 8);
  if (!run && !jump) {
    for (const a of [0, 1]) {
      const x = princess ? (a ? 23 : 11) : 11 + 11 * a;
      const target = x + (a ? 1 : -3);
      const top = 3 + y + (a ? 2 : 0);
      const low = princess && !a ? 18 : 11;
      tall.line(x - 3, low, target - 3, top, soft, 6);
      tall.line(x - 3, low, target - 3, top, white, 5);
      tall.line(x - 1, low, target - 1, top + 2, pink, 2);
    }
    if (princess) {
      // Crown points and heart jewel sit in front of both long ears.
      tall.rect(11, 15, 14, 5, shadow);
      tall.rect(12, 14, 12, 5, amber);
      tall.rect(12, 14, 12, 2, gold);
      for (const x of [11, 17, 23]) {
        const top = x === 17 ? 8 : 11;
        tall.rect(x, top, 2, 6, gold);
        tall.rect(x, top, 2, 2, 0xff9834);
      }
      tall.rect(16, 15, 4, 2, coral);
      tall.rect(17, 17, 2, 1, coral);
      tall.dot(16, 15, white);
    }
  }
  return tall.outline(ink);
}
export function foe(kind, phase) {
  const p = new Pixels(28, 26),
    bee = kind === 1,
    shell = kind === 2,
    thorn = kind === 3,
    spitter = kind === 4;
  const c = [0xf14b74, amber, sea, 0x7541a8, 0xe35b3d][kind];
  const v = [0xff9983, gold, mint, 0xcb73ed, 0xffb11b][kind],
    h = phase ? 1 : 0;
  if (bee) {
    p.oval(11, phase ? 11 : 6, 4, 5, ice);
    p.oval(18, phase ? 11 : 7, 4, 5, white);
    p.line(20, 17, 26, 14, ink, 2);
  } else {
    p.oval(7 + h * 4, 22, 4, 2, plum);
    p.oval(19 - h * 2, 22, 4, 2, plum);
  }
  if (!bee && !shell && !thorn) {
    p.line(14, 12, 16, 3, sea, 2);
    p.oval(19, 4, 4, 2, mint);
    p.oval(11, 5, 3, 2, 0x79b839);
  }
  p.oval(13, 16 + h, 10, 7, plum);
  p.oval(13, 14 + h, 9, 7, c);
  p.oval(11, 11 + h, 5, 3, v);
  if (bee || shell) {
    p.rect(16, 9 + h, 3, 12, shell ? mint : ink);
    p.rect(21, 12 + h, 2, 8, shell ? mint : ink);
  }
  if (thorn)
    for (let i = 5; i <= 23; i += 6)
      for (let j = 0; j < 8; j++)
        p.rect(
          i - Math.floor(j / 3),
          3 + j,
          1 + Math.floor(j / 3) * 2,
          1,
          j < 4 ? white : pink,
        );
  p.rect(6, 14 + h, 3, 5, white);
  p.rect(11, 14 + h, 3, 5, white);
  p.rect(6, 15 + h, 2, 3, ink);
  p.rect(11, 15 + h, 2, 3, ink);
  p.line(5, 12 + h, 9, 14 + h, ink);
  p.line(11, 14 + h, 15, 12 + h, ink);
  if (spitter) {
    p.rect(2, 16, 6, 5, coral);
    p.rect(2, 17, 2, 3, ink);
  }
  return p.outline(ink);
}
export function guardian(k, phase) {
  const p = new Pixels(60, 54),
    c = [0xea4861, 0x1993ac, 0xff8d27, 0xa644bb, 0x57266e][k],
    v = [pink, ice, gold, 0xf783eb, 0xe54475][k],
    y = phase;
  for (const side of [-1, 1]) {
    const x = 29 + side * 19;
    if (k === 1 || k === 3) {
      p.oval(x, 15 + y * 5, 9, 10, sea);
      p.oval(x, 13 + y * 5, 8, 9, ice);
      p.oval(x, 12 + y * 5, 5, 5, white);
    } else {
      for (let j = 0; j < 19; j++)
        p.rect(
          x - Math.floor(j / 3),
          9 + j,
          1 + 2 * Math.floor(j / 3),
          1,
          j < 10 ? gold : amber,
        );
    }
    p.oval(x - side * 7, 48, 8, 4, plum);
    p.rect(x - side * 7 - 4, 48, 9, 2, pink);
  }
  p.oval(29, 32 + y, 22, 16, plum);
  p.oval(29, 29 + y, 21, 16, c);
  p.oval(28, 23 + y, 16, 10, v);
  p.oval(29, 32 + y, 18, 10, ink);
  for (const x of [20, 35]) {
    p.oval(x, 32 + y, 4, 5, gold);
    p.oval(x - 1, 32 + y, 2, 4, coral);
    p.rect(x - 2, 30 + y, 2, 2, white);
  }
  p.line(11, 21 + y, 25, 30 + y, c, 4);
  p.line(40, 21 + y, 29, 30 + y, c, 4);
  p.rect(22, 40 + y, 11, 2, white);
  p.rect(23, 42 + y, 2, 2, white);
  p.rect(30, 42 + y, 2, 2, white);
  if (k < 4) {
    for (let i = 0; i < 6; i++)
      p.oval(
        29 + 8 * Math.cos((i * Math.PI) / 3),
        10 + 5 * Math.sin((i * Math.PI) / 3) + y,
        6,
        4,
        k % 2 ? pink : mint,
      );
    p.oval(29, 10 + y, 5, 5, amber);
    p.oval(28, 9 + y, 4, 3, gold);
  } else {
    p.rect(18, 10 + y, 23, 7, amber);
    p.rect(18, 12 + y, 23, 3, gold);
    for (const x of [18, 28, 38]) {
      p.line(x, 5 + y, x, 14 + y, amber, 3);
      p.oval(x + 1, 4 + y, 2, 2, gold);
    }
    p.oval(29, 12 + y, 3, 3, coral);
  }
  for (const x of [6, 52]) {
    p.oval(x, 36 - y * 7, 5, 6, plum);
    p.oval(x, 34 - y * 7, 4, 4, v);
  }
  return p.outline(ink);
}
export function prop(name) {
  const p = new Pixels(24, 24);
  if (name === "letter" || name === "post") {
    p.rect(2, 6, 20, 13, coral);
    p.rect(3, 7, 18, 10, white);
    p.line(3, 7, 11, 13, shadow);
    p.line(20, 7, 12, 13, shadow);
    p.oval(11, 13, 2, 2, coral);
    p.oval(13, 13, 2, 2, coral);
    p.rect(11, 14, 3, 3, coral);
  } else if (name === "coin") {
    p.oval(12, 12, 6, 8, 0xff8735);
    p.oval(11, 11, 6, 7, gold);
    p.oval(11, 11, 4, 5, amber);
    p.rect(10, 7, 2, 9, gold);
    p.rect(7, 6, 3, 2, white);
  } else if (name === "heart") {
    for (let h = 0; h < 7; h++) p.rect(4 + h, 12 + h, 15 - h * 2, 1, coral);
    p.oval(8, 9, 4, 4, coral);
    p.oval(15, 9, 4, 4, coral);
    p.rect(6, 7, 3, 2, white);
  } else if (name === "box" || name === "brick" || name === "used") {
    const b = name === "brick",
      dark = name === "used";
    p.rect(1, 1, 22, 22, b ? shadow : dark ? plum : 0xb44c35);
    p.rect(2, 2, 20, 19, b ? 0xe87552 : dark ? shadow : amber);
    p.rect(3, 2, 18, 2, dark ? 0xbd737b : b ? 0xfca36a : gold);
    if (b) {
      for (const y of [8, 15]) p.rect(2, y, 20, 1, plum);
      p.rect(10, 2, 1, 6, plum);
      p.rect(6, 9, 1, 6, plum);
      p.rect(16, 9, 1, 6, plum);
      p.rect(10, 16, 1, 6, plum);
    } else if (!dark) {
      star(p, 12, 12, 0xae4545, 7);
      star(p, 11, 11, white, 6);
      for (const x of [4, 19]) for (const y of [5, 18]) p.dot(x, y, ink);
    }
  } else if (name === "spring") {
    p.line(5, 21, 17, 16, white, 2);
    p.line(17, 16, 6, 11, ice, 2);
    p.rect(3, 21, 18, 2, sea);
    p.oval(12, 9, 10, 4, coral);
    p.rect(3, 7, 17, 2, pink);
    p.rect(7, 6, 5, 2, white);
  } else if (name === "spike") {
    for (const x of [5, 17])
      for (let j = 0; j < 14; j++)
        p.rect(
          x - Math.floor(j / 3),
          9 + j,
          1 + 2 * Math.floor(j / 3),
          1,
          j < 4 ? white : j < 10 ? pink : coral,
        );
  } else if (name === "wing") {
    for (let i = 0; i < 3; i++) {
      p.line(6, 17 - i * 3, 17 - i * 2, 15 - i * 5, sea, 4);
      p.line(6, 16 - i * 3, 17 - i * 2, 14 - i * 5, ice, 3);
    }
  } else if (name === "fire") {
    p.oval(12, 15, 7, 6, coral);
    p.line(7, 12, 14, 2, coral, 4);
    p.oval(12, 14, 4, 5, amber);
    p.oval(12, 16, 2, 3, white);
  } else if (name === "shell") {
    p.oval(12, 15, 9, 7, sea);
    p.oval(11, 13, 6, 5, mint);
    p.rect(3, 18, 18, 2, white);
    p.rect(10, 9, 3, 8, sea);
  } else if (name === "bud") {
    for (let i = 0; i < 6; i++)
      p.oval(
        12 + 5 * Math.cos((i * Math.PI) / 3),
        12 + 5 * Math.sin((i * Math.PI) / 3),
        4,
        4,
        pink,
      );
    p.oval(12, 12, 5, 5, coral);
    star(p, 12, 12, gold, 4);
  } else if (name === "star") {
    star(p, 12, 12, gold, 10);
    star(p, 12, 12, white, 5);
  }
  return p.outline(ink);
}
export function mailbox(lit) {
  const p = new Pixels(32, 48);
  p.rect(14, 23, 4, 24, shadow);
  p.rect(14, 25, 2, 20, amber);
  p.rect(5, 12, 20, 15, lit ? sea : 0xc13960);
  p.rect(6, 10, 18, 4, lit ? mint : pink);
  p.rect(9, 15, 12, 2, ink);
  p.rect(8, 22, 14, 2, lit ? mint : pink);
  p.rect(24, 3, 2, 17, gold);
  p.rect(25, 3, 6, 5, lit ? mint : coral);
  if (lit) star(p, 8, 5, gold, 3);
  return p.outline(ink);
}
export function gate() {
  const p = new Pixels(60, 80);
  for (const x of [5, 46]) {
    p.rect(x, 33, 9, 46, shadow);
    p.rect(x, 32, 7, 41, 0xf49c51);
    p.rect(x + 1, 34, 3, 36, gold);
    p.rect(x - 3, 71, 14, 7, coral);
    p.rect(x - 3, 71, 14, 3, pink);
  }
  for (const [r, c] of [
    [27, plum],
    [26, coral],
    [23, pink],
    [20, gold],
    [17, -1],
  ]) {
    for (let i = -r; i <= 0; i++) {
      const u = Math.floor(Math.sqrt(r * r - i * i));
      p.rect(30 - u, 34 + i, u * 2 + 1, 1, c);
    }
  }
  p.paste(prop("letter"), 18, 0);
  for (let j = 0; j < 12; j++) {
    p.oval(j % 2 ? 7 : 49, 32 + Math.floor(j / 2) * 7, 6, 3, mint);
    star(p, j % 2 ? 6 : 49, 32 + Math.floor(j / 2) * 7, white, 1);
  }
  return p.outline(ink);
}
export function title() {
  // Chunky custom capitals, with a warm bevel and a stepped plum extrusion.
  const p = new Pixels(354, 82),
    glyph = {
      P: [
        "111110",
        "111111",
        "110011",
        "110011",
        "111111",
        "111110",
        "110000",
        "110000",
      ],
      E: [
        "111111",
        "111111",
        "110000",
        "111110",
        "111110",
        "110000",
        "111111",
        "111111",
      ],
      T: [
        "111111",
        "111111",
        "001100",
        "001100",
        "001100",
        "001100",
        "001100",
        "001100",
      ],
      A: [
        "011110",
        "111111",
        "110011",
        "110011",
        "111111",
        "111111",
        "110011",
        "110011",
      ],
      L: [
        "110000",
        "110000",
        "110000",
        "110000",
        "110000",
        "110000",
        "111111",
        "111111",
      ],
      O: [
        "011110",
        "111111",
        "110011",
        "110011",
        "110011",
        "110011",
        "111111",
        "011110",
      ],
      S: [
        "011111",
        "111111",
        "110000",
        "111110",
        "011111",
        "000011",
        "111111",
        "111110",
      ],
    };
  const mask = new Pixels(354, 64);
  let x = 12;
  for (const [i, ch] of [..."PETAL POST"].entries()) {
    if (ch === " ") {
      x += 15;
      continue;
    }
    const y = [12, 9, 7, 5, 4, 0, 4, 5, 7, 10][i];
    glyph[ch].forEach((row, j) =>
      [...row].forEach((bit, u) => {
        if (+bit)
          mask.rect(
            x + u * 5 + Math.floor((7 - j) / 3),
            y + j * 5,
            5,
            5,
            white,
          );
      }),
    );
    x += 36;
  }
  for (let j = 0; j < 60; j++)
    for (let i = 0; i < 354; i++) {
      const n = i + j * 354;
      if (mask.p[n] < 0) continue;
      const top = mask.p[n - 354] < 0 || mask.p[n - 708] < 0;
      const bottom = mask.p[n + 354] < 0 || mask.p[n + 708] < 0;
      mask.p[n] = top
        ? 0xffffed
        : bottom
          ? 0xff7951
          : j < 23
            ? 0xfff5a6
            : j < 33
              ? 0xffde68
              : 0xffb641;
    }
  const face = new Pixels(354, 64);
  face.p = mask.p.slice();
  mask.outline(0xb4354b).outline(0xb4354b).outline(0x76234d);
  for (let i = 0; i <= 4; i++) p.paste(mask, 0, i);
  p.paste(face, 0, 0);
  p.outline(ink).outline(ink).outline(0xffe5ba).outline(ink);
  // Folded banner.
  p.rect(70, 63, 214, 17, ink);
  p.rect(72, 64, 210, 14, 0x8b2459);
  p.rect(84, 59, 186, 20, ink);
  p.rect(86, 61, 182, 16, 0xcd2f61);
  p.rect(87, 61, 180, 1, pink);
  label(p, "A LETTER FOR THE PRINCESS", 177, 65, 1, white);
  star(p, 94, 68, gold);
  star(p, 259, 68, gold);
  return p;
}
