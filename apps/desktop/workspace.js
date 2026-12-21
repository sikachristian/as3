// Lucide icons, bundled for offline use. See Lucide-LICENSE.txt.
const paths = {
  "grid-2x2":
    '<path d="M12 3v18" /> <path d="M3 12h18" /> <rect x="3" y="3" width="18" height="18" rx="2" />',
  magnet:
    '<path d="m12 15 4 4" /> <path d="M2.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.029-6.029a1 1 0 1 1 3 3l-6.029 6.029a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.365-6.367A1 1 0 0 0 8.716 4.282z" /> <path d="m5 8 4 4" />',
  layers:
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /> <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /> <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />',
  "arrow-up": '<path d="m5 12 7-7 7 7" /> <path d="M12 19V5" />',
  search: '<path d="m21 21-4.34-4.34" /> <circle cx="11" cy="11" r="8" />',
  "panel-right-close":
    '<rect width="18" height="18" x="3" y="3" rx="2" /> <path d="M15 3v18" /> <path d="m8 9 3 3-3 3" />',
  "panel-right-open":
    '<rect width="18" height="18" x="3" y="3" rx="2" /> <path d="M15 3v18" /> <path d="m10 15-3-3 3-3" />',
  "panel-bottom-close":
    '<rect width="18" height="18" x="3" y="3" rx="2" /> <path d="M3 15h18" /> <path d="m15 8-3 3-3-3" />',
  "settings-2":
    '<path d="M14 17H5" /> <path d="M19 7h-9" /> <circle cx="17" cy="17" r="3" /> <circle cx="7" cy="7" r="3" />',
  library:
    '<path d="m16 6 4 14" /> <path d="M12 6v14" /> <path d="M8 8v12" /> <path d="M4 4v16" />',
  marquee: '<rect x="3" y="4" width="18" height="16" stroke-dasharray="3 3"/>',
  lasso: '<ellipse cx="12" cy="10" rx="9" ry="7"/><path d="M10 17q-3 4 3 5M10 17c-6-5-7 3 0 0"/>',
  "mouse-pointer-2":
    '<path d="M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z" />',
  pen: '<path d="M3 3 17 7 20 14 14 20 7 17Z M3 3 10 10 M14 20 20 14"/><circle cx="11.5" cy="11.5" r="2"/>',
  inkBottle: '<path d="M8 3h8v4H8zM9 7v3l-4 3v7h14v-7l-4-3V7M5 15h14"/>',
  bucket: '<path d="m3 12 9-9 8 8-9 9a2 2 0 0 1-3 0L3 15a2 2 0 0 1 0-3ZM3 13h15M5 3l8 8M20 16c-5 6 5 6 0 0Z"/>',
  eyedropper: '<path d="M14 7 18 3a2.2 2.2 0 0 1 3 3l-4 4M12 5l7 7M13 8 4 17l-1 4 4-1 9-9"/>',
  eraser: '<path d="m4 13 10-10 7 7-11 11H8l-5-5a2 2 0 0 1 1-3ZM8 9l7 7M10 21h11"/>',
  brush: '<path d="M7 14 17 3a3 3 0 0 1 4 4L10 17M7 14c-5-1-2 5-6 6 5 3 11 1 9-3ZM13 8l3 3"/>',
  pencil:
    '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /> <path d="m15 5 4 4" />',
  slash: '<path d="M22 2 2 22" />',
  square: '<rect width="18" height="18" x="3" y="3" rx="2" />',
  polystar: '<path d="M12 2 15 8.5 22 9.4 17 14.4 18.2 21.5 12 18 5.8 21.5 7 14.4 2 9.4 9 8.5Z" />',
  oval: '<ellipse cx="12" cy="12" rx="10" ry="7" />',
  circle: '<circle cx="12" cy="12" r="10" />',
  type: '<path d="M12 4v16" /> <path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" /> <path d="M9 20h6" />',
  "text-cursor-input":
    '<path d="M12 20h-1a2 2 0 0 1-2-2 2 2 0 0 1-2 2H6" /> <path d="M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7" /> <path d="M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1" /> <path d="M6 4h1a2 2 0 0 1 2 2 2 2 0 0 1 2-2h1" /> <path d="M9 6v12" />',
  "rectangle-horizontal": '<rect x="2" y="5" width="20" height="14" rx="2" />',
  save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /> <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /> <path d="M7 3v4a1 1 0 0 0 1 1h7" />',
  "undo-2":
    '<path d="M9 14 4 9l5-5" /> <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />',
  "redo-2":
    '<path d="m15 14 5-5-5-5" /> <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" />',
  upload:
    '<path d="M12 3v12" /> <path d="m17 8-5-5-5 5" /> <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />',
  sparkles:
    '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /> <path d="M20 2v4" /> <path d="M22 4h-4" /> <circle cx="4" cy="20" r="2" />',
  "code-xml":
    '<path d="m18 16 4-4-4-4" /> <path d="m6 8-4 4 4 4" /> <path d="m14.5 4-5 16" />',
  play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />',
  "arrow-up-right": '<path d="M7 7h10v10" /> <path d="M7 17 17 7" />',
  x: '<path d="M18 6 6 18" /> <path d="m6 6 12 12" />',
  plus: '<path d="M5 12h14" /> <path d="M12 5v14" />',
  "folder-open":
    '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />',
  clock: '<circle cx="12" cy="12" r="10" /> <path d="M12 6v6l4 2" />',
  bone: '<path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z" />',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /> <path d="m3.3 7 8.7 5 8.7-5" /> <path d="M12 22V12" />',
  crosshair:
    '<circle cx="12" cy="12" r="10" /> <line x1="22" x2="18" y1="12" y2="12" /> <line x1="6" x2="2" y1="12" y2="12" /> <line x1="12" x2="12" y1="6" y2="2" /> <line x1="12" x2="12" y1="22" y2="18" />',
  "rotate-cw":
    '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /> <path d="M21 3v5h-5" />',
  "volume-2":
    '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" /> <path d="M16 9a5 5 0 0 1 0 6" /> <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />',
  "chevron-down": '<path d="m6 9 6 6 6-6" />',
  check: '<path d="M20 6 9 17l-5-5" />',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /> <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
};
const $ = (id) => document.getElementById(id);
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("uiIcon");
  svg.innerHTML = paths[name];
  return svg;
}
for (const [id, name] of Object.entries({
  propertiesTab: "settings-2",
  libraryTab: "library",
  save: "save",
  undo: "undo-2",
  redo: "redo-2",
  kit: "upload",
  ask: "sparkles",
  actions: "code-xml",
  test: "play",
  publish: "arrow-up-right",
  aiCancel: "x",
  blank: "plus",
  folderOpen: "folder-open",
  open: "folder-open",
  restore: "rotate-cw",
  archiveToggle: "library",
  timing: "clock",
  posing: "bone",
  reach: "crosshair",
  workshop: "box",
  audio: "volume-2",
  aiTitle: "sparkles",
  departExample: "mouse-pointer-2",
  rigExample: "bone",
  orbExample: "sparkles",
})) {
  const el = $(id);

  el.textContent = el.textContent
    .replace(/^([＋↗↺◷◇◉✦▷]|ƒx)\s*/, "")
    .replace(/ ↗$/, "")
    .trim();
  if (!["blank", "open", "folderOpen", "archiveToggle", "restore", "save"].includes(id))
    el.title ||= el.textContent;
  el.setAttribute("aria-label", el.textContent);
  el.replaceChildren(
    icon(name),
    Object.assign(document.createElement("span"), {
      textContent: el.textContent,
    }),
  );
}
for (const b of document.querySelectorAll("nav [data-tool]")) {
  const key = {
    select: "mouse-pointer-2",
    marquee: "marquee",
    lasso: "lasso",
    pen: "pen",
    pencil: "pencil",
    bone: "bone",
    inkBottle: "inkBottle",
    bucket: "bucket",
    eyedropper: "eyedropper",
    eraser: "eraser",
    brush: "brush",
    line: "slash",
    rect: "square",
    circle: "circle",
    ellipse: "oval",
    polystar: "polystar",
    output: "type",
    input: "text-cursor-input",
    button: "rectangle-horizontal",
  }[b.dataset.tool];
  b.setAttribute("aria-label", b.title + " tool");
  b.replaceChildren(icon(key));
}
function stageTooltips() {
  const descriptions = {
    bone: "Drag between two objects on frame 1. Drag from the elbow to extend or Shift-drag to branch. Escape cancels.",
    alignObjects: "Align selected layers to the stage or space them evenly.",
    marquee: "Drag a rectangle across objects. Shift adds to the selection.",
    lasso: "Drag freely or Alt-click corners and press Enter. Shift adds to the selection.",
    select: "Click an object to select it. Drag to move it.",
    pen: "Click to add a corner or drag for a curve. Click the first point to close or press Enter to finish.",
    inkBottle: "Click a line or shape to apply a stroke color, width and style.",
    bucket: "Click to fill a shape. Set a gap size to fill nearly closed paths.",
    eyedropper: "Sample a stroke or fill, then click another object to apply its style.",
    eraser: "Erase fills or strokes, or use Faucet to clear one region. Restore erased areas in Properties.",
    brush: "Paint with a round or angled brush. Set tip size, pressure and paint mode in Properties.",
    pencil: "Draw freehand with Ink, Smooth or Straighten in Properties. Shift locks the stroke horizontally or vertically.",
    line: "Drag to draw a line. Shift constrains the angle to 45° increments.",
    rect: "Drag to draw a rectangle. Shift makes a square. Alt draws from the center.",
    polystar: "Choose Polygon or Star in Properties. Drag from the center to a point to set size and angle.",
    ellipse: "Drag to draw an oval. Shift constrains to a circle. Alt draws from the center.",
    circle: "Drag horizontally to set the diameter of a filled circle.",
    output: "Click for text that grows as you type, or drag to set a fixed text box.",
    input: "Draw a field where viewers can type when the movie runs.",
    button: "Drag to create a button. Use Actions to define what a click does.",
    mergeDrawing: "On frame 1, overlapping rectangles and circles join if their colors match. Other colors cut into the earlier shape.",
    gradientTool: "Apply a gradient to a shape or draw a gradient rectangle. Drag the center, radius and angle on stage.",
    swatchButton: "Set fill and stroke opacity, swap colors or save document swatches.",
    paint: "Choose the color for new shapes, strokes and buttons.",
  };
  const bar = document.querySelector("#work > nav");
  let timer, active;
  function dismiss() {
    clearTimeout(timer);
    active?.hidePopover();
    active = null;
  }
  for (const control of bar.querySelectorAll("button, input")) {
    const key = control.dataset.tool || control.id;
    const tip = document.createElement("div");
    tip.id = "stageTip-" + key;
    tip.className = "stageTip";
    tip.popover = "manual";
    tip.setAttribute("role", "tooltip");
    const heading = document.createElement("strong");
    heading.textContent = key === "mergeDrawing" ? "Merge Drawing (J)" :
      key === "paint" ? "Drawing color" : control.title;
    tip.append(heading, descriptions[key]);
    document.body.append(tip);
    control.removeAttribute("title");
    if (key === "paint") control.setAttribute("aria-label", heading.textContent);
    control.setAttribute("aria-describedby", tip.id);

    function show(delay) {
      dismiss();
      timer = setTimeout(() => {
        const rect = control.getBoundingClientRect();
        if (!rect.width) return;
        active = tip;
        tip.showPopover();
        const right = Math.max(bar.getBoundingClientRect().right, rect.right) + 8;
        tip.style.left = (right + tip.offsetWidth > innerWidth ? rect.left - tip.offsetWidth - 8 : right) + "px";
        const top = rect.top + (rect.height - tip.offsetHeight) / 2;
        tip.style.top = Math.max(8, Math.min(top, innerHeight - tip.offsetHeight - 8)) + "px";
      }, delay);
    }
    control.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch" && !event.buttons) show(350);
    });
    control.addEventListener("focus", () => {
      if (control.matches(":focus-visible")) show(120);
    });
    control.addEventListener("pointerleave", dismiss);
    control.addEventListener("blur", dismiss);
  }
  // Scrolling a tool into view can post a scroll event after pointerenter.
  // Keep a pending tooltip, measured at its final position, until pointerleave.
  bar.addEventListener("scroll", () => {
    if (active) dismiss();
  });
  document.addEventListener("keydown", dismiss, true);
  document.addEventListener("pointerdown", dismiss, true);
  window.addEventListener("resize", dismiss);
  window.addEventListener("blur", dismiss);
}
stageTooltips();
function stagePalettes() {
  const bar = document.querySelector("#work > nav");
  const original = [...bar.children];
  const toggle = document.createElement("button");
  toggle.id = "allStageTools";
  toggle.append(icon("grid-2x2"));
  const groups = [];
  let level = 50;
  for (const [label, glyph, keys] of [
    ["Select", "mouse-pointer-2", ["select", "marquee", "lasso", "alignObjects"]],
    ["Draw", "pen", ["pen", "pencil", "brush", "eraser", "mergeDrawing"]],
    ["Shapes", "square", ["line", "rect", "ellipse", "circle", "polystar"]],
    ["Color", "bucket", ["bucket", "inkBottle", "eyedropper", "gradientTool", "swatchButton", "paint"]],
    ["Insert", "type", ["output", "input", "button", "bone"]],
  ]) {
    const trigger = document.createElement("button");
    trigger.className = "toolGroup";
    trigger.append(icon(glyph), label);
    const panel = document.createElement("div");
    panel.id = "palette-" + label;
    panel.className = "toolPalette";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", label + " tools");
    trigger.setAttribute("aria-controls", panel.id);
    const grip = document.createElement("strong");
    grip.title = "Drag to keep this palette open";
    grip.textContent = label;
    const close = document.createElement("button");
    close.setAttribute("aria-label", "Close " + label + " tools");
    close.append(icon("x"));
    panel.append(grip, close);
    const items = keys.map(key => $(key) || bar.querySelector('[data-tool="' + key + '"]'));
    for (const item of items) {
      const tip = $(item.getAttribute("aria-describedby"));
      item.dataset.caption = tip.querySelector("strong").textContent;
    }
    function hide() {
      panel.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }
    function place(x, y) {
      panel.style.left = Math.max(0, Math.min(x, innerWidth - panel.offsetWidth)) + "px";
      panel.style.top = Math.max(0, Math.min(y, innerHeight - panel.offsetHeight)) + "px";
    }
    hide();
    trigger.onclick = () => {
      if (!panel.hidden) return hide();
      panel.hidden = false;
      panel.classList.remove("floating");
      panel.style.zIndex = ++level;
      trigger.setAttribute("aria-expanded", "true");
      const rect = trigger.getBoundingClientRect();
      place(rect.right + 10, rect.top);
    };
    close.onclick = () => {
      hide();
      trigger.focus();
    };
    panel.onpointerdown = () => { panel.style.zIndex = ++level; };
    grip.onpointerdown = e => {
      grip.setPointerCapture(e.pointerId);
      const dx = e.clientX - panel.offsetLeft, dy = e.clientY - panel.offsetTop;
      grip.onpointermove = move => {
        panel.classList.add("floating");
        place(move.clientX - dx, move.clientY - dy);
      };
    };
    grip.onlostpointercapture = () => { grip.onpointermove = null; };
    const transient = () => !panel.hidden && !panel.classList.contains("floating");
    panel.onclick = e => {
      if (transient() && e.target.closest("button")) hide();
    };
    document.addEventListener("pointerdown", e => {
      if (transient() && !trigger.contains(e.target) && !panel.contains(e.target)) hide();
    }, true);
    window.addEventListener("resize", () => place(panel.offsetLeft, panel.offsetTop));
    groups.push({panel, items, hide});
    bar.append(trigger, panel);
  }
  bar.append(toggle);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      for (const group of groups) group.hide();
    }
  });
  function display(expanded) {
    toggle.title = expanded ? "Group tools" : "All tools";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.setAttribute("aria-pressed", String(expanded));
    bar.classList.toggle("allTools", expanded);
    for (const {panel, items, hide} of groups) {
      hide();
      if (!expanded) panel.append(...items);
    }
    if (expanded) toggle.after(...original);
  }
  toggle.onclick = () => {
    display(!bar.classList.contains("allTools"));
    sessionStorage.setItem("allStageTools", toggle.getAttribute("aria-pressed"));
  };
  display(sessionStorage.getItem("allStageTools") === "true");
}
stagePalettes();
for (const [id, shape] of [
  ["bones", "bone"],
  ["snap", "magnet"],
  ["grid", "grid-2x2"],
])
  $(id).after(icon(shape));
$("onion").prepend(icon("layers"));
$("aiGenerate").replaceChildren(icon("arrow-up"));
$("newChat").replaceChildren(icon("plus"));
for (const el of document.querySelectorAll(".closeWindow"))
  el.replaceChildren(icon("x"));
const work = $("work"),
  grip = $("dockGrip"),
  dock = $("dockToggle"),
  time = $("timeToggle");
function tab(library) {
  $("assets").hidden = !library;
  $("properties").hidden = library;
  $("propertiesTab").setAttribute("aria-pressed", String(!library));
  $("libraryTab").setAttribute("aria-pressed", String(library));
  if (work.classList.contains("rail")) collapse(false);
}
$("propertiesTab").onclick = () => tab(false);
$("libraryTab").onclick = () => tab(true);
function collapse(closed) {
  work.classList.toggle("rail", closed);
  dock.setAttribute("aria-expanded", String(!closed));
  dock.title = (closed ? "Expand" : "Collapse") + " side dock";
  dock.setAttribute("aria-label", dock.title);
  dock.replaceChildren(icon(closed ? "panel-right-open" : "panel-right-close"));
}
collapse(false);
dock.onclick = () => collapse(!work.classList.contains("rail"));
time.append(icon("panel-bottom-close"));
time.onclick = () => {
  const compact = work.classList.toggle("compactTime");
  time.setAttribute("aria-expanded", String(!compact));
  time.title = (compact ? "Expand" : "Collapse") + " timeline";
  time.setAttribute("aria-label", time.title);
};
function resize(width) {
  const size = Math.max(272, Math.min(480, innerWidth * 0.42, width));
  work.style.setProperty("--dock", size + "px");
  grip.setAttribute("aria-valuenow", Math.round(size));
}
grip.onpointerdown = (e) => {
  grip.setPointerCapture(e.pointerId);
  work.classList.add("sizing");
  grip.onpointermove = (move) =>
    resize(work.getBoundingClientRect().right - move.clientX);
};
grip.onlostpointercapture = () => {
  grip.onpointermove = null;
  work.classList.remove("sizing");
};
grip.onkeydown = (e) => {
  if (["ArrowRight", "ArrowLeft"].includes(e.key)) {
    e.preventDefault();
    resize(grip.parentElement.clientWidth + (e.key == "ArrowLeft" ? 16 : -16));
  }
};
grip.ondblclick = () => resize(328);
$("timelineGrip").addEventListener("pointerdown", () =>
  work.classList.add("sizing"),
);
$("timelineGrip").addEventListener("lostpointercapture", () =>
  work.classList.remove("sizing"),
);
const groups = [
  ["Pen", /^(Edit anchors|Finish Pen|Continue path|Continue from start|Close Pen path|Reopen path|Convert to corner|Convert to smooth|Split handles|Add anchor|Delete anchor|Fill path|Remove path fill)$/],
  ["Paint Bucket", /^(Bucket |Gap size|Lock sampled fill)/],
  ["Ink Bottle", /^Ink Bottle /],
  ["Eraser", /^(Eraser |Restore erased areas)/],
  ["Brush", /^(Brush |Paint mode|Tip shape|Tip angle|Tip thickness|Pen pressure|Pen tilt|Save brush|Remove brush|Rename brush)/],
  ["Pencil", /^(Pencil mode|Stroke color|Smoothing|Straightening)$/],
  ["Drawing preferences", /^(Recognize lines|Recognize shapes|Connect lines|Click accuracy)$/],
  ["PolyStar", /^(PolyStar style|Number of sides|Star point size|First point angle)$/],
  ["Transform", /^(X|Y|Rotation|Opacity %|Scale [XY] %|Free transform|Finish transform|Skew [XY] °|Transform point [XY]|Flip horizontal|Flip vertical|Reset transform|3D rotation|Rotate [XY] °|3D pivot [XY]|Translate Z|3D axes|Focal length|Distort|Envelope|Reset envelope)$/],
  ["Nine-slice", /nine-slice|^(Left|Top|Right|Bottom) slice$/i],
  ["Document", /^(Go to scene|Scene start|Duplicate scene|Move scene earlier|Move scene later|Frames|FPS|Background|Symbol name)$/],
  ["Instance", /^(Instance|Library name|Linkage ID|AS[23] class|Swap symbol)$/],

  [
    "Pivot & motion",
    /pivot|tween rotation|extra turns|pose\b|easing|motion|curve|time [0-9]+|value [0-9]+|bend [XY]|clear key/i,
  ],
  [
    "Bitmap fill",
    /^(Trace Bitmap|Trace contour|Edit outline|Finish outline|Magic Wand|Bitmap fill|Tile |Lock fill|Unlock fill|Reset bitmap fill)/,
  ],
  [
    "Geometry",
    /^(Width|Height|Corner radius|Top left|Top right|Bottom left|Bottom right|Lock corners|Unlock corners|Start angle|End angle|Inner radius %|Open path|Close path|Reset primitive|Convert to path|Stroke width|Width profile|Edit path|Finish path|Path strength|Smooth|Straighten|Optimize)$/,
  ],
  ["Variable width", /^(Width tool|Finish widths|Width position|Width point|Point width|Start cap|End cap|Add width point|Duplicate width point|Delete width point|Reverse stroke)/],
  ["Gradient", /^(Paint style$|End color$|Angle$|Gradient |Add stop|Remove stop|Stop (color|alpha|position)|Focal point|Transform gradient|Finish gradient|Reset gradient)/],
  [
    "Appearance",
    /^(Instance color|Tint color|Color amount %|.+ multiplier %|.+ offset|Blend mode|Mask layer|Outline|Outline color|Line style|Stroke cap|Stroke join|Miter limit|Stroke scaling|Convert stroke to fill|Fill)$/,
  ],
  ["Shadow & glow", /effect|softness|offset/i],
  ["Color effects", /brightness|contrast|saturation|hue/i],
  [
    "Deformation",
    /deformation|root width|tip width|bend radius|skin color|bind points|finish binding|mesh point|bound bones/i,
  ],
  [
    "Rig",
    /branch parent|branch joint|select (parent|branch|sibling) ·|create armature folder|bone|kinematics|shoulder|elbow|wrist|IK target|length|upper angle|bend angle/i,
  ],
  [
    "Typography",
    /^(Text|Type size|Weight|Typeface|Text color|Tracking|Alignment|Direction|Field sizing|Text selection)$/,
  ],
  ["Input", /entry mode|max characters/i],
  ["Button", /caption|^over$|^down$|hit padding/i],
  ["Shape keys", /shape key|key shape|key fill|contour|shape hint/i],
  ["Playback", /playback|pick frame|key drawing|remove drawing key|first frame|poses|video in|video out|reset video trim|source range|source soundtrack|video \+ soundtrack/i],
  ["Symbol", /edit symbol|edit in place|unique|break apart/i],
  ["Export", /SVG|PNG|Sprite sheet|CreateJS|WebM|MP4|Export WAV|Video export|SWF|XFL|FLA|publish hidden/i],
  [
    "Accessibility",
    /^(Screen reader|Accessible name|Description|Keyboard focus|Tab children|Tab index)$/,
  ],
  ["Layer", /.*/],
];
let active, context;
export function organizeInspector(name, depth, def) {
  const box = $("properties"),
    buckets = new Map();
  for (const el of [...box.children]) {
    const label =
      el.firstChild?.nodeType === 3
        ? el.firstChild.textContent
        : el.getAttribute("aria-label") || el.className;
    let group = groups.find(([, pattern]) => pattern.test(label))[0];
    if (!name && group === "Geometry") group = "Document";
    if (!buckets.has(group)) buckets.set(group, []);
    buckets.get(group).push(el);
  }
  const order = groups
    .map(([title]) => title)
    .filter((title) => buckets.has(title));
  const next = depth + ":" + Boolean(name);
  if (context !== next || (active !== null && !buckets.has(active)))
    active = order[0];
  context = next;
  const title = document.createElement("div");
  title.className = "selectionName";
  title.textContent = name || (depth === 1 ? "Stage" : "Symbol timeline");
  title.title = title.textContent;
  title.dataset.kind = def ? (def.button ? "Button" : "MovieClip") : "Document";
  box.replaceChildren(title);
  for (const key of order) {
    const section = document.createElement("details"),
      summary = document.createElement("summary"),
      fields = document.createElement("div");
    section.name = "inspector";
    section.open = active === key;
    summary.append(icon("chevron-down"), key);
    fields.className = "fields";
    fields.append(...buckets.get(key));
    section.append(summary, fields);
    box.append(section);
    summary.onclick = () => {
      active = section.open ? null : key;
      if (active)
        requestAnimationFrame(() => {
          box.scrollTop = section.offsetTop - title.offsetHeight;
        });
    };
  }
}
export function addMessage(text, kind) {
  $("aiWelcome").hidden = true;
  const message = document.createElement("div");
  message.className = "message " + kind;
  message.textContent = text;
  $("chatHistory").append(message);
  const area = message.closest(".chatScroll");
  requestAnimationFrame(() => {
    area.scrollTop = area.scrollHeight;
  });
}
$("copyDraft").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("aiCode").value);
    $("copyDraft").textContent = "Copied";
  } catch {
    $("aiCode").select();
    $("copyDraft").textContent = "Select all";
  }
  setTimeout(() => ($("copyDraft").textContent = "Copy"), 1500);
};
$("aiPrompt").onkeydown = (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing) {
    e.preventDefault();
    $("aiGenerate").click();
  }
};
