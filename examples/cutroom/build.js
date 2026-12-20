// Emit ordinary flashERAS symbols. All editing behavior lives in the AS3 files.
import { readFileSync, writeFileSync } from "node:fs";
import { validateScene } from "../../packages/scene/validate.js";
const source = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const symbols = {};
const scene = {
  version: 1,
  width: 1440,
  height: 900,
  fps: 30,
  root: "studio",
  mediaWorkspace: true,
  touchDrawing: true,
  symbols,
};
const root = (symbols.studio = {
  frames: 1,
  children: [],
  art: [["rect", 0, 0, 1440, 900, "#0b0d11"]],
  labels: { edit: 1 },
});
const fg = "#eef1f6",
  dim = "#a2abbb",
  warm = "#ffb06c",
  aqua = "#72e2cf",
  panel = "#191d24",
  line = "#2e343f",
  ink = "#101319";
const rect = (x, y, w, h, c, r = 0) => ["rect", x, y, w, h, c, r];
const art = [];
const backdrop = [];
const labels = [];
const media = [];
function layer(list, name, definition, x = 0, y = 0, label = name) {
  const id = typeof definition === "string" ? definition : name;
  if (typeof definition !== "string")
    symbols[id] = {
      frames: 1,
      title: label,
      libraryPath: "Cutroom",
      ...definition,
    };
  list.push({ name, symbol: id, x, y, accessibleName: label });
}
function text(
  name,
  value,
  x,
  y,
  w,
  size = 14,
  color = fg,
  weight = 550,
  align = "left",
  font = "system-ui",
  list = labels,
) {
  const h = Math.ceil(size * 1.6);
  const def = {
    field: "output",
    kind: "text",
    canvasText: true,
    w,
    h,
    text: value,
    font,
    size,
    weight: String(weight),
    align,
    ink: color,
    spacing: 0,
    libraryPath: "Cutroom/Labels",
  };
  layer(list, name, def, x, y - h / 2, name);
}
function button(id, title, x, y, w, h = 32, color = line, txt = fg, size = 14) {
  art.push(rect(x, y, w, h, color, 6));
  text(id, title, x, y + h / 2, w, size, txt, 600, "center");
}
function path(d, c) {
  art.push(["vector", 0, 0, 1440, 900, c, d]);
}
const mono = (id, value, x, y, w, color = aqua, size = 14, align = "left") =>
  text(id, value, x, y, w, size, color, 550, align, "monospace");
art.push(rect(0, 0, 1440, 56, "#14171d"), rect(16, 12, 32, 32, "#e53146", 8));
path("M26 19H42L40 24H30L29 27H37L35 32H28L26 38H21Z", "#fff");
text("productName", "Cutroom", 59, 28, 125, 23, fg, 750);
art.push(rect(176, 16, 1, 24, line));
text("studioName", "flashERAS   /   Video editor", 196, 28, 260, 14, dim);
text("projectTitle", "Sequence 01", 475, 28, 390, 16, fg, 600, "center");
button("openFiles", "Open / Import", 876, 10, 128, 36);
button("saveProject", "Save project", 1012, 10, 124, 36);
button("outputSize", "720p", 1156, 10, 64, 36, "#212631", dim);
button("exportMP4", "↓  MP4", 1228, 10, 92, 36, aqua, ink, 15);
button("exportWebM", "↓  WebM", 1328, 10, 96, 36, aqua, ink, 15);
for (const [x, w] of [
  [8, 284],
  [300, 446],
  [754, 446],
  [1208, 224],
])
  art.push(rect(x, 64, w, 424, panel, 8), rect(x, 108, w, 1, line));
text("mediaHeading", "Media", 24, 86, 84, 17, fg, 650);
mono("assetCount", "00", 90, 86, 46, dim, 13);
button("addMedia", "+  Import", 184, 72, 94, 28, "#303843", fg, 13);
for (const [i, label] of ["All", "Video", "Audio"].entries())
  button(
    "filter" + i,
    label,
    20 + i * 87,
    117,
    82,
    26,
    "#242934",
    i === 0 ? aqua : dim,
    13,
  );
text("emptyBin", "Drop footage or music", 15, 265, 270, 17, fg, 600, "center");
text(
  "emptyBinHint",
  "or use Import to browse",
  15,
  291,
  270,
  14,
  dim,
  450,
  "center",
);
text(
  "fileHint",
  "MP4   ·   WebM   ·   WAV   ·   MP3",
  15,
  324,
  270,
  12,
  dim,
  500,
  "center",
);
text("mediaPage", "Media library", 23, 463, 155, 13, dim);
button("mediaBack", "‹", 205, 449, 32, 27);
button("mediaNext", "›", 244, 449, 32, 27);
symbols.poster = {
  title: "Media poster",
  libraryPath: "Cutroom/Video",
  w: 80,
  h: 45,
  frames: 1,
};
for (let i = 0; i < 5; i++) {
  const y = 150 + i * 59;
  layer(media, "poster" + i, "poster", 25, y + 6);
  text("mediaName" + i, "", 115, y + 18, 160, 14);
  mono("mediaInfo" + i, "", 115, y + 40, 160, dim, 12);
}
symbols.monitor = {
  title: "Monitor surface",
  libraryPath: "Cutroom/Video",
  w: 416,
  h: 234,
  frames: 1,
};
for (const [prefix, x, number, name, accent] of [
  ["src", 315, "A", "Source", "#99b7ff"],
  ["pgm", 769, "B", "Program", aqua],
]) {
  art.push(
    rect(x, 77, 22, 20, accent, 4),
    rect(x, 117, 416, 234, "#080a0e", 2),
  );
  text(prefix + "Index", number, x, 87, 22, 13, ink, 750, "center");
  text(prefix + "Heading", name, x + 32, 86, 96, 16, fg, 650);
  text(
    prefix + "Name",
    prefix === "src" ? "No clip selected" : "Sequence 01",
    x + 126,
    86,
    290,
    13,
    dim,
    500,
    "right",
  );
  layer(media, prefix + "Monitor", "monitor", x, 117);
  text(
    prefix + "Empty",
    prefix === "src"
      ? "Select media to preview"
      : "Drag a clip to the timeline",
    x,
    235,
    416,
    16,
    "#8491a4",
    500,
    "center",
  );
  mono(prefix + "Clock", "00:00:00:00", x, 371, 146, accent, 16);
  mono(prefix + "Length", "00:00:00:00", x + 266, 371, 150, dim, 14, "right");
  art.push(rect(x, 393, 416, 4, "#404755", 2));
}
button("markIn", "[  In", 315, 416, 66);
button("markOut", "Out  ]", 388, 416, 66);
button("sourcePlay", "▶", 461, 416, 61);
button("clearRange", "Reset", 529, 416, 70);
button("appendClip", "+  Append", 606, 416, 125, 32, "#2d4459", "#aedbff");
text(
  "sourceHint",
  "Set In and Out before adding a clip",
  315,
  468,
  416,
  13,
  dim,
  450,
  "center",
);
for (const [i, title] of ["|◀", "‹", "▶", "›", "▶|"].entries())
  button(
    "transport" + i,
    title,
    769 + i * 59,
    416,
    52,
    32,
    i === 2 ? aqua : line,
    i === 2 ? ink : fg,
    16,
  );
button("loopButton", "Loop", 1073, 416, 112);
text(
  "programHint",
  "30 fps     /     16:9",
  769,
  468,
  416,
  13,
  dim,
  450,
  "center",
);
text("mixHeading", "Audio mixer", 1224, 86, 152, 17, fg, 650);
text("mixStereo", "L / R", 1370, 86, 45, 12, dim, 600, "right");
const tracks = ["V2", "V1", "A1", "A2"],
  colors = ["#c29aff", "#7faeff", "#61d9be", "#eaae65"];
for (let i = 0; i < 4; i++) {
  const x = 1220 + 51 * i;
  mono("mixTrack" + i, tracks[i], x, 132, 47, colors[i], 15, "center");
  art.push(
    rect(x + 14, 161, 4, 149, "#090c11", 2),
    rect(x + 32, 158, 6, 155, "#080b0e", 3),
  );
  mono("volume" + i, "100", x, 332, 47, dim, 13, "center");
  mono("balance" + i, "C", x, 392, 47, dim, 12, "center");
  button("mute" + i, "M", x, 411, 22, 28, line, dim, 12);
  button("solo" + i, "S", x + 24, 411, 22, 28, line, dim, 12);
}
text(
  "mixHelp",
  "Level   /   Pan   /   Mute   /   Solo",
  1214,
  464,
  212,
  13,
  dim,
  450,
  "center",
);
art.push(rect(8, 496, 1424, 396, panel, 8), rect(8, 551, 1424, 1, line));
text("sequenceLabel", "Timeline", 24, 524, 116, 17, fg, 650);
const tools = [
  ["moveTool", "Select", 72],
  ["bladeTool", "Blade", 69],
  ["splitClip", "Split", 62],
  ["removeClip", "Delete", 72],
  ["rippleCut", "Ripple", 70],
  ["copyClip", "Duplicate", 94],
  ["addMarker", "+ Marker", 90],
  ["previousMark", "‹", 32],
  ["nextMark", "›", 32],
  ["snapToggle", "Snap", 64],
  ["undoEdit", "Undo", 63],
  ["redoEdit", "Redo", 63],
  ["zoomLess", "−", 38],
  ["fitView", "Fit", 48],
  ["zoomMore", "+", 38],
];
let px = 152;
for (const [id, name, w] of tools) {
  button(id, name, px, 508, w, 32, line, dim, 14);
  px += w + 6;
}
mono("playheadClock", "00:00:00:00", px, 524, 1416 - px, aqua, 17, "right");
mono("fpsLabel", "30 FPS", 25, 578, 112, dim, 13);
art.push(rect(152, 561, 1264, 279, "#13161c", 4));
for (let i = 0; i < 4; i++) {
  const y = 600 + i * 60;
  art.push(
    rect(20, y, 125, 56, "#242934", 4),
    rect(20, y, 4, 56, colors[i], 2),
    rect(152, y, 1264, 56, i < 2 ? "#1e232d" : "#1c2529"),
  );
  mono("lane" + i, tracks[i], 34, y + 28, 37, colors[i], 16);
  button("lock" + i, "Lock", 75, y + 14, 60, 28, line, dim, 12);
}
for (let i = 0; i < 16; i++)
  mono("tick" + i, "", 152 + i * 84, 579, 82, dim, 12);
for (let i = 0; i < 48; i++)
  text("clip" + i, "", 0, 0, 260, 13, "#0d1723", 650);
text(
  "dropHint",
  "Drag from Media to V1 or V2. Music goes on A1 or A2.",
  180,
  687,
  1120,
  15,
  dim,
  450,
  "center",
);
text("fxTitle", "Transition", 23, 866, 95, 13, dim);
button("transition", "Cut", 117, 850, 125);
button("duration", "12 frames", 250, 850, 109);
button("fadeAudio", "Audio fade", 367, 850, 113);
text(
  "statusLine",
  "Import media or open a .cutroom project to begin",
  495,
  866,
  820,
  14,
  fg,
  500,
);
button("keyGuide", "Shortcuts", 1318, 850, 98);
layer(backdrop, "workspace", {
  w: 1440,
  h: 900,
  art,
  libraryPath: "Cutroom/Panels",
});
layer(backdrop, "lanes", {
  w: 1440,
  h: 900,
  libraryPath: "Cutroom/Panels",
  children: [],
});
root.children.push(...backdrop, ...media, ...labels);
layer(root.children, "playheadLayer", {
  w: 1440,
  h: 900,
  libraryPath: "Cutroom/Panels",
  children: [],
});
const doc = {
  name: "Cutroom",
  scene,
  libraryByType: true,
  actions: { 1: source("Cutroom.as") },
  sources: { Sequence: source("Sequence.as") },
  main: "package { import flash.display.MovieClip; public class Main extends MovieClip { public var initialized:Boolean = false; public function Main() {} } }",
  rulers: {
    rulers: false,
    units: "px",
    snap: true,
    grid: false,
    gridX: 8,
    gridY: 8,
    visible: true,
    lock: false,
    magnet: true,
    accuracy: "5",
    color: "#b2efff33",
  },
  importNotes: [
    "Test Movie to edit video",
    "Publish HTML for the offline editor",
  ],
};
validateScene(scene);
writeFileSync(
  new URL("../Cutroom.as3studio", import.meta.url),
  JSON.stringify(doc, null, 2) + "\n",
);
