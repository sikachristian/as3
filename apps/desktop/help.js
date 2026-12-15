const $ = (id) => document.getElementById(id);

export function setupHelp(icon, stop) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = mac ? "⌘" : "Ctrl";
  const alt = mac ? "Option" : "Alt";
  const groups = [
    [
      "Project",
      ["Save", mod, "S"],
      ["Save As", mod, "Shift", "S"],
      ["Find and replace", mod, "F"],
      ["Keyboard shortcuts", "?"],
    ],
    [
      "Stage tools",
      ["Select", "V"],
      ["Lasso", "L"],
      ["Free transform", "Q"],
      ["Pen", "P"],
      ["Brush", "B"],
      ["Eraser", "E"],
      ["Eyedropper", "I"],
      ["Paint Bucket", "K"],
      ["Ink Bottle", "S"],
      ["Pencil", "Y"],
      ["Toggle Merge Drawing", "J"],
    ],
    [
      "Symbols",
      ["Convert selection to symbol", "F8"],
      ["Create an empty symbol", mod, "F8"],
    ],
    [
      "Timeline",
      ["Play once or pause", "Enter"],
      ["Rewind", "Home"],
      ["Go to end", "End"],
      ["Previous frame", ","],
      ["Next frame", "."],
      ["Insert frame", "F5"],
      ["Remove frame", "Shift", "F5"],
      ["Insert keyframe", "F6"],
      ["Clear keyframe", "Shift", "F6"],
      ["Insert blank keyframe", "F7"],
    ],
    [
      "Layers and frames",
      ["Select a range", "Shift", "Click"],
      ["Toggle a layer in the selection", mod, "Click"],
      ["Copy keyframes", alt, "Drag"],
    ],
    [
      "Workspace",
      ["Send assistant prompt", mod, "Enter"],
      ["Resize focused inspector divider", "←", "→"],
      ["Move through context menu", "↑", "↓"],
      ["Close a dialog", "Esc"],
    ],
  ];
  const shortcuts = $("shortcutWindow"),
    search = $("shortcutSearch");
  $("keySearch").prepend(icon("search"));
  const sections = groups.map(([title, ...items]) => {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = title;
    section.append(heading);
    for (const [action, ...keys] of items) {
      const row = document.createElement("div");
      row.append(action);
      row.dataset.search = [title, action, ...keys]
        .join(" ")
        .replace("⌘", "⌘ command cmd")
        .toLowerCase();
      for (const key of keys) {
        const cap = document.createElement("kbd");
        cap.textContent = key;
        row.append(cap);
      }
      section.append(row);
    }
    $("shortcutGroups").append(section);
    return section;
  });
  search.oninput = () => {
    const terms = search.value
      .trim()
      .toLowerCase()
      .split(/[+\s]+/);
    let matches = 0;
    for (const section of sections) {
      const start = matches;
      for (const row of section.querySelectorAll("[data-search]")) {
        row.hidden = !terms.every((term) => row.dataset.search.includes(term));
        if (!row.hidden) matches++;
      }
      section.hidden = start === matches;
    }
    $("noShortcuts").hidden = matches > 0;
  };
  $("shortcuts").onclick = () => {
    search.value = "";
    search.oninput();
    shortcuts.showModal();
    $("shortcutGroups").scrollTop = 0;
  };
  document.addEventListener("keydown", (event) => {
    if (
      event.key !== "?" ||
      event.repeat ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      $("work").hidden ||
      document.querySelector("dialog[open]") ||
      event.target.matches("input,textarea,select") ||
      event.target.isContentEditable
    )
      return;
    event.preventDefault();
    $("shortcuts").click();
  });
  $("tourFromKeys").onclick = () => {
    shortcuts.close();
    $("tourStart").click();
  };
  setupTour(stop);
}

// The illustrations run in their own canvas. No editor tools, timeline or
// project data are used to play the examples.
const steps = [
  [
    "#work > nav",
    "Draw on the stage",
    "Choose Circle and drag sideways to size it. Use the swatch for the next shape’s color. Press V to select and move an object.",
  ],
  [
    ".dockHead",
    "Fine-tune an object",
    "Select a shape and open Properties. Change X and Y to position it precisely, or adjust its scale and rotation.",
  ],
  [
    ".timeline",
    "Animate between frames",
    "Select the first cell on a layer and click Tween. Move to frame 24, press F6 and move the shape. Press Play to see the frames in between.",
  ],
  [
    ".desk > .bar",
    "Compare nearby frames",
    "Turn on Onion skin to see earlier and later positions together. Increase the range for more context or use Outlines to keep the current pose clear.",
  ],
  [
    ".dockHead",
    "Reuse a symbol",
    "Select artwork and press F8 to turn it into a symbol. Place another copy from Library. Double-click a copy to edit the artwork shared by both.",
  ],
  [
    "#actions",
    "Make a frame interactive",
    "Open Actions on a frame, enter stop(); and click Apply. Run Test Movie to see it stop. Timeline playback previews motion without running scripts.",
  ],
  [
    "#save",
    "Keep an editable project",
    "Save captures the current frame for the gallery. Click the Studio logo to reopen a project. Use the arrow beside Save for Save As or a local download.",
  ],
  [
    "#publish",
    "Share your movie",
    "Use Test Movie to check the animation and interactions. Choose Publish to export an HTML file that plays in a browser. Keep the editable project for future changes.",
  ],
];

function setupTour(stop) {
  const dialog = $("tour"),
    card = $("tourCard"),
    light = $("tourLight");
  const canvas = $("tourArt"),
    ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let index = 0,
    paused,
    elapsed,
    last,
    raf;
  function position() {
    if (!dialog.open) return;
    const rect = document
      .querySelector(steps[index][0])
      .getBoundingClientRect();
    const { width: w, height: h } = card.getBoundingClientRect();
    const clamp = (n, max) => Math.max(12, Math.min(n, max - 12));
    const x = rect.left + rect.width / 2,
      y = rect.top + rect.height / 2;
    Object.assign(light.style, {
      left: rect.left + "px",
      top: rect.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
    });
    let left = x - w / 2,
      top = y - h / 2;
    if (rect.bottom + h + 32 <= innerHeight) top = rect.bottom + 16;
    else if (rect.top >= h + 32) top = rect.top - h - 16;
    else if (x > innerWidth / 2) left = rect.left - w - 16;
    else left = rect.right + 16;
    card.style.left = clamp(left, innerWidth - w) + "px";
    card.style.top = clamp(top, innerHeight - h) + "px";
  }
  function animate(now) {
    elapsed += now - last;
    last = now;
    illustrate(ctx, index, (elapsed % 4200) / 4200);
    raf = requestAnimationFrame(animate);
  }
  function playback() {
    cancelAnimationFrame(raf);
    const label = paused ? "Play" : "Pause";
    $("tourMotion").textContent = label;
    $("tourMotion").setAttribute("aria-label", label + " animation");
    last = performance.now();
    if (!paused) animate(last);
    else illustrate(ctx, index, (elapsed % 4200) / 4200);
  }
  function show(n) {
    if (n < 0) return;
    if (n >= steps.length) return dialog.close();
    index = n;
    $("tourCount").textContent =
      "Editor tour  ·  " + (n + 1) + " / " + steps.length;
    $("tourTitle").textContent = steps[n][1];
    $("tourText").textContent = steps[n][2];
    $("tourNext").textContent = n === steps.length - 1 ? "Finish" : "Next";
    $("tourBack").disabled = n === 0;
    $("tourProgress").style.setProperty(
      "--progress",
      (100 * (n + 1)) / steps.length + "%",
    );
    elapsed = paused ? 2800 : 0;
    playback();
    position();
  }
  $("tourStart").onclick = () => {
    stop();
    paused = motion.matches;
    dialog.showModal();
    show(0);
  };
  $("tourNext").onclick = () => show(index + 1);
  $("tourBack").onclick = () => show(index - 1);
  $("tourMotion").onclick = () => {
    paused = !paused;
    playback();
  };
  dialog.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      show(index + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
  dialog.onclose = () => cancelAnimationFrame(raf);
  window.addEventListener("resize", position);
  new ResizeObserver(position).observe(card);
  motion.onchange = () => {
    if (dialog.open) {
      paused = motion.matches;
      playback();
    }
  };
}

function illustrate(c, step, time) {
  const teal = "#75e4d6",
    gold = "#ffc567",
    ink = "#142e32",
    gray = "#91adae";
  const ease = (start, end) => {
    const t = Math.max(0, Math.min(1, (time - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  const p = ease(0.09, 0.76);
  const box = (x, y, w, h, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const label = (str, x, y, color = "#f5ffff", size = 12) => {
    c.fillStyle = color;
    c.font = "550 " + size + "px Inter, sans-serif";
    c.fillText(str, x, y);
  };
  const dot = (x, y, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  const ball = (x, y, r = 20, color = teal) => {
    dot(x, y, r, color);
    dot(x - r * 0.34, y - r * 0.36, r * 0.19, "#ffffff90");
  };
  const pointer = (x, y) => {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(5, 19);
    c.lineTo(9, 11);
    c.lineTo(18, 9);
    c.closePath();
    c.strokeStyle = "#102020";
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = "white";
    c.fill();
    c.restore();
  };
  c.save();
  c.fillStyle = ink;
  c.fillRect(0, 0, 360, 128);
  for (let x = 4; x < 360; x += 12)
    for (let y = 4; y < 128; y += 12) dot(x, y, 0.85, "#315155");
  if (step === 0) {
    const size = 12 + 60 * ease(0.08, 0.56),
      x = 100 + 80 * ease(0.58, 0.87),
      y = 25;
    ball(x + size / 2, y + size / 2, size / 2);
    c.strokeStyle = "#fff9";
    c.strokeRect(x, y, size, size);
    for (const a of [x, x + size])
      for (const b of [y, y + size]) box(a - 2, b - 2, 4, 4, 1, "white");
    pointer(x + size - 24 * ease(0.55, 0.62), y + size - 24 * ease(0.55, 0.62));
  } else if (step === 1) {
    const x = 52 + 110 * p;
    box(222, 12, 124, 104, 10, "#0e2226");
    label("Properties", 238, 35);
    for (const [i, name, value] of [
      [0, "X", Math.round(x)],
      [1, "Y", 64],
    ]) {
      label(name, 238, 64 + i * 31, gray);
      box(258, 47 + i * 31, 70, 24, 6, "#264247");
      label(value, 270, 64 + i * 31, i ? gray : teal);
    }
    ball(x, 64, 25);
  } else if (step === 2 || step === 3) {
    const u = step === 2 ? p : 0.25 + 0.5 * p;
    if (step === 3)
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        c.globalAlpha = 0.65 - 0.15 * Math.abs(i);
        ball(46 + 268 * u + i * 24, 64, 18, i < 0 ? gold : teal);
      }
    c.globalAlpha = 1;
    ball(46 + 268 * u, step === 2 ? 44 : 64, 20);
    if (step === 2) {
      box(40, 85, 280, 15, 4, "#426167");
      for (let i = 0; i < 24; i++)
        box(46 + (i * 268) / 23, 86, 1, 13, 0, "#18383b");
      dot(46, 93, 4, "white");
      dot(314, 93, 4, "white");
      box(45 + 268 * u, 78, 2, 28, 1, gold);
      label("1", 43, 117, gray, 10);
      label("24", 307, 117, gray, 10);
      label("Frame " + Math.round(1 + 23 * u), 150, 117, gold, 11);
    }
  } else if (step === 4) {
    const blend = ease(0.48, 0.68);
    const color =
      "rgb(" +
      [117 + 138 * blend, 228 - 31 * blend, 214 - 111 * blend]
        .map(Math.round)
        .join(",") +
      ")";
    ball(85, 62, 26, color);
    c.globalAlpha = ease(0.05, 0.35);
    ball(85 + 92 * p, 62, 26, color);
    c.globalAlpha = 1;
    box(238, 14, 108, 100, 10, "#0e2226");
    label("Library", 253, 39);
    ball(264, 72, 12, color);
    label("Orb", 286, 76, gray);
    pointer(280 - 170 * ease(0.15, 0.51), 79);
  } else if (step === 5) {
    box(14, 16, 142, 96, 10, "#0e2226");
    label("Actions", 28, 40, gray);
    label("stop();".slice(0, Math.floor(ease(0, 0.43) * 7)), 30, 77, gold, 18);
    const travel = ease(0.15, 0.62);
    ball(196 + 106 * travel, 58);
    label(travel === 1 ? "Stopped" : "Playing", 244, 102, teal);
  } else if (step === 6) {
    const shrink = ease(0.08, 0.64);
    const w = 260 - 116 * shrink,
      x = 180 - w / 2;
    box(x, 12, w, 104, 10, "#0e2226");
    box(x + 6, 18, w - 12, 92 - 30 * shrink, 6, "#24464b");
    ball(180, 64 - 15 * shrink, 29 - 10 * shrink);
    c.globalAlpha = ease(0.53, 0.74);
    label("Orbit", x + 13, 101);
    label("Frame 24", x + 75, 101, gray, 10);
    dot(x + w - 11, 21, 9, teal);
    label("✓", x + w - 16, 25, ink);
  } else {
    box(46, 10, 268, 108, 10, "#0e2226");
    for (let i = 0; i < 3; i++)
      dot(60 + i * 10, 21, 2.6, [gold, teal, gray][i]);
    label("movie.html", 150, 25, gray, 10);
    box(51, 32, 258, 81, 6, "#24464b");
    ball(85 + 190 * p, 90 - 42 * 4 * p * (1 - p), 16);
    box(66, 105, 228 * p, 2, 1, teal);
  }
  c.restore();
}
