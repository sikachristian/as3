// Asset authoring only. The playable version runs the same AS3 through
// flashERAS Test Movie and Publish HTML, with no extra browser game code.
import { readFileSync, writeFileSync } from "node:fs";
import { compile } from "../../apps/desktop/server.js";
import { validateScene } from "../../packages/scene/validate.js";
import { sky, vista, balcony, island } from "./garden.js";
import {
  title,
  rabbit,
  foe,
  guardian,
  prop,
  gate,
  mailbox,
} from "./portraits.js";
import { Pixels, letters, label } from "./pixels.js";
import { sounds } from "./score.js";
const read = (f) => readFileSync(new URL(f + ".as", import.meta.url), "utf8");
function artFont() {
  const rows = {
    ...letters,
    a: "00000e010f110f",
    h: "10101e11111111",
    i: "04000c0404040e",
    n: "00001e11111111",
    r: "00001619101010",
    s: "00000f100e011e",
    t: "00081e08080906",
  };
  return (
    "package { public class Glyphs { public static const bits:* = " +
    JSON.stringify(
      Object.fromEntries(
        Object.entries(rows).map(([key, v]) => [
          key,
          v.match(/../g).map((h) => parseInt(h, 16)),
        ]),
      ),
    ) +
    "; } }"
  );
}
function key() {
  const p = new Pixels(24, 24);
  p.oval(8, 9, 6, 6, 0xe58e39);
  p.oval(8, 8, 5, 5, 0xffda53);
  p.oval(8, 8, 2, 2, -1);
  p.line(10, 10, 18, 18, 0xffdb4f, 3);
  p.line(16, 17, 14, 19, 0xffac3b, 2);
  p.rect(6, 4, 3, 1, 0xffffff);
  return p.outline(0x391940);
}
function intro() {
  const p = new Pixels(480, 270);
  const button = (x, y, w, h, txt, big) => {
    const c = big ? 0xdb3156 : 0x34254d;
    p.rect(x + 3, y, w - 6, h + 3, 0x241739);
    p.rect(x, y + 3, w, h - 3, 0x241739);
    p.rect(x + 2, y + 2, w - 4, h - 4, big ? 0xffdb64 : 0xffedcd);
    p.rect(x + 3, y + 3, w - 6, h - 6, c);
    p.rect(x + 4, y + 4, w - 8, 2, big ? 0xff796b : 0x61436f);
    const v = y + Math.floor((h - (big ? 14 : 7)) / 2);
    label(p, txt, x + w / 2, v + 1, big ? 2 : 1, 0x6b153b);
    label(p, txt, x + w / 2, v, big ? 2 : 1, 0xfff7d6);
  };
  button(167, 141, 146, 32, "PLAY", true);
  button(161, 182, 77, 21, "ROUTE MAP", false);
  button(242, 182, 77, 21, "HOW TO", false);
  p.rect(57, 244, 366, 17, 0x25193e);
  p.rect(55, 246, 370, 13, 0x25193e);
  label(
    p,
    "MOUSE TO STEER   /   CLICK TO JUMP   /   DOUBLE CLICK TO RUN",
    240,
    249,
    1,
    0xfff3d1,
  );
  return p;
}
export function project() {
  const symbols = {};
  const root = (symbols.mailRun = {
    frames: 1,
    children: [],
    labels: { departure: 1 },
  });
  const layer = (symbols.stageCast = {
    frames: 1,
    children: [],
    title: "Island and actor pools",
    libraryPath: "Garden",
  });
  function bitmap(id, p, folder) {
    symbols[id] = {
      frames: 1,
      w: p.w,
      h: p.h,
      bitmap: p.png(),
      smoothing: false,
      libraryPath: folder,
      title: id,
    };
    return id;
  }
  function clip(id, frames, folder) {
    const children = frames.map((pic, i) => ({
      name: "pose" + i,
      symbol: bitmap(id + "Art" + i, pic, folder + "/Art"),
      x: 0,
      y: 0,
      show: [i + 1, i + 1],
    }));
    symbols[id] = {
      frames: frames.length,
      children,
      title: id,
      libraryPath: folder,
    };
    return id;
  }
  const add = (name, symbol, x = 0, y = 0, sx = 1, sy = sx, alpha = 1) =>
    root.children.push({
      name,
      symbol,
      x: x * 2,
      y: y * 2,
      scaleX: 2 * sx,
      scaleY: 2 * sy,
      alpha,
    });
  const five = (draw) => Array.from({ length: 5 }, (_, k) => draw(k));
  add("heavens", clip("Daylight", five(sky), "Sky"));
  add("horizon", clip("HangingPalaces", five(vista), "Sky"));
  add("west", bitmap("CherryBluff", balcony(false), "Postcard"), 0, 104);
  add("east", bitmap("MintBluff", balcony(true), "Postcard"), 316, 104);
  add("ensemble", "stageCast", 0, 0, 1, 1, 0);
  const cast = (id, symbol, n) => {
    for (let i = 0; i < n; i++)
      layer.children.push({ name: id + i, symbol, x: 0, y: 0 });
  };
  const pieces = [64, 96, 128, 160, 192, 224];
  // Place a limited reusable set in the movie. A level can be much wider
  // than the stage without creating a display object for every coin.
  cast(
    "land",
    clip(
      "Isles",
      five((k) => pieces.map((w) => island(k, w))).flat(),
      "Landscape",
    ),
    10,
  );
  cast("door", bitmap("GardenGate", gate(), "Landscape"), 1);
  cast(
    "stamp",
    clip("Waypost", [mailbox(false), mailbox(true)], "Landscape"),
    1,
  );
  cast("coin", bitmap("SunPenny", prop("coin"), "Pickups"), 24);
  for (const [name, count] of Object.entries({
    brick: 4,
    box: 5,
    used: 5,
    spike: 4,
    spring: 4,
    heart: 1,
    letter: 1,
    shell: 3,
  })) {
    cast(name, bitmap("item" + name, prop(name), "Pickups"), count);
  }
  cast("key", bitmap("PalaceKey", key(), "Pickups"), 1);
  cast(
    "bandit",
    clip("Pests", five((k) => [foe(k, 0), foe(k, 1)]).flat(), "Cast"),
    7,
  );
  cast(
    "guard",
    clip(
      "Guardians",
      five((k) => [guardian(k, 0), guardian(k, 1)]).flat(),
      "Cast",
    ),
    1,
  );
  cast(
    "badge",
    clip("Power", ["fire", "wing", "bud", "star"].map(prop), "Pickups"),
    1,
  );
  const poses = (kind) => Array.from({ length: 6 }, (_, i) => rabbit(kind, i));
  add("briar", clip("Courier", poses(false), "Cast"), 66, 131, 2);
  add("poppy", clip("Princess", poses(true), "Cast"), 418, 131, -2, 2);
  add("mast", bitmap("PetalPost", title(), "Postcard"), 63, 32);
  add("choices", bitmap("Menu", intro(), "Postcard"));
  add("mail", bitmap("LoveNote", prop("letter"), "Postcard"), 228, 113);
  for (const name of ["sparkles", "dial", "sheet"]) {
    symbols[name + "Layer"] = {
      frames: 1,
      children: [],
      libraryPath: "Effects",
      w: 480,
      h: 270,
    };
    add(name, name + "Layer");
  }
  symbols.statusText = {
    frames: 1,
    kind: "text",
    canvasText: true,
    field: "output",
    w: 460,
    h: 14,
    font: "monospace",
    size: 10,
    ink: "#ffffff",
    text: "Petal Post",
    libraryPath: "Status",
  };
  add("readout", "statusText", 8, 252, 1, 1, 0);
  root.children.at(-1).accessibleName = "Game status";
  symbols.inputPlane = {
    frames: 1,
    w: 480,
    h: 270,
    art: [["rect", 0, 0, 480, 270, "#ffffff"]],
    libraryPath: "Controls",
  };
  add("pointerPad", "inputPlane", 0, 0, 1, 1, 0);
  const scene = {
    version: 1,
    width: 960,
    height: 540,
    fps: 60,
    root: "mailRun",
    symbols,
    sounds: sounds(),
    touchDrawing: true,
  };
  validateScene(scene);
  return {
    name: "Petal Post",
    scene,
    libraryByType: true,
    actions: { 1: read("PetalPost") },
    sources: {
      Garden: read("Garden"),
      Routes: read("Routes"),
      Ink: read("Ink"),
      Glyphs: artFont(),
    },
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip { public var game:Garden; public function Main() {} } }",
    importNotes: ["Test Movie to play", "Press P for your route code"],
  };
}
if (import.meta.main) {
  const doc = project();
  const file = JSON.stringify(doc, null, 2) + "\n";
  const html = await compile(doc);
  writeFileSync("examples/Petal Post.as3studio", file);
  writeFileSync(
    "demos/Petal-Post.html",
    html.replace("<title>AS3 player", "<title>Petal Post · A letter for Sarah"),
  );
  console.log("Published Petal Post", file.length, html.length);
}
