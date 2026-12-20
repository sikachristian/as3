const $ = (id) => document.getElementById(id);
export async function requestArchive(request) {
  const response = await fetch("/archive", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const text = await response.text();
  if (!response.ok) throw Error(text.startsWith('"') ? JSON.parse(text) : text);
  return JSON.parse(text);
}

export function gallery(openProject) {
  const grid = $("archiveGrid"),
    status = $("archiveStatus"),
    more = $("moreProjects");
  const dates = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  let generation = 0;
  function show(active) {
    $("examplesPane").hidden = active;
    $("archivePane").hidden = !active;
    $("archiveToggle").setAttribute("aria-pressed", String(active));
  }
  function card(entry) {
    const button = document.createElement("button");
    const preview = document.createElement(entry.preview ? "img" : "span");
    if (entry.preview) {
      preview.src = entry.preview;
      preview.alt = "";
      preview.loading = "lazy";
    } else {
      preview.className = "noPreview";
      preview.textContent = "Preview unavailable";
    }
    const name = document.createElement("b"),
      time = document.createElement("time");
    name.textContent = entry.name || "Untitled";
    time.dateTime = new Date(entry.saved).toISOString();
    time.textContent =
      "Frame " + entry.frame + " · " + dates.format(entry.saved);
    button.append(preview, name, time);
    button.onclick = async () => {
      const current = ++generation;
      button.disabled = true;
      try {
        const { project, id, revision } = await requestArchive({
          action: "open",
          id: entry.id,
        });
        if (current === generation && !$("home").hidden)
          await openProject(project, { id, revision });
      } catch (error) {
        status.textContent = "Open failed. " + error.message;
      } finally {
        button.disabled = false;
      }
    };
    return button;
  }
  async function load(automatic = false, append = false) {
    const current = ++generation;
    if (!append) grid.replaceChildren();
    if (!automatic) show(true);
    status.textContent = "Loading projects…";
    more.hidden = true;
    try {
      const { entries, more: hasMore } = await requestArchive({
        action: "list",
        offset: grid.childElementCount,
      });
      if (current !== generation) return;
      if (automatic) show(entries.length > 0);
      grid.append(...entries.map(card));
      status.textContent = grid.childElementCount
        ? ""
        : "Choose Save in the editor to add your first project.";
      more.hidden = !hasMore;
    } catch (error) {
      if (current === generation)
        status.textContent = "Couldn’t load projects. " + error.message;
    }
  }
  $("examplesToggle").onclick = () => {
    generation++;
    show(false);
  };
  $("archiveToggle").onclick = () => load();
  more.onclick = () => load(false, true);
  return () => load(true);
}

// The runtime places native form fields above the artwork canvas.
// Repaint their authored labels and fills at thumbnail resolution.
function drawControls(ctx, canvas, width, height) {
  const host = canvas.parentElement;
  if (!host?.clientWidth) return;
  for (const node of host.querySelectorAll(
    "button[data-as3-button],output,input,textarea",
  )) {
    if (node.hidden || !node.offsetWidth) continue;
    const style = getComputedStyle(node);
    const w = node.offsetWidth,
      h = node.offsetHeight;
    ctx.save();
    ctx.scale(width / host.clientWidth, height / host.clientHeight);
    ctx.translate(node.offsetLeft, node.offsetTop);
    const { a, b, c, d, e, f } = new DOMMatrix(style.transform);
    ctx.transform(a, b, c, d, e, f);
    ctx.globalAlpha = Number(style.opacity);
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, parseFloat(style.borderRadius) || 0);
    ctx.clip();
    ctx.fillStyle = style.backgroundColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = style.color;
    ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    ctx.textBaseline = "middle";
    const centered = style.justifyContent === "center";
    ctx.textAlign = centered
      ? "center"
      : style.textAlign === "right"
        ? "right"
        : "left";
    const x = centered
      ? w / 2
      : ctx.textAlign === "right"
        ? w
        : parseFloat(style.paddingLeft);
    const label =
      node.type === "password"
        ? ""
        : node.matches("button")
          ? node.textContent
          : node.value;
    ctx.fillText(label, x, h / 2, w);
    ctx.restore();
  }
}

export function thumbnail(canvas) {
  try {
    if (!canvas?.width || !canvas.height) return null;
    const image = document.createElement("canvas");
    const scale = Math.min(480 / canvas.width, 300 / canvas.height, 1);
    image.width = Math.max(1, Math.round(canvas.width * scale));
    image.height = Math.max(1, Math.round(canvas.height * scale));
    const ctx = image.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, image.width, image.height);
    drawControls(ctx, canvas, image.width, image.height);
    let url = image.toDataURL("image/webp", 0.84);
    // WebKit can return a lossless PNG instead. A half-size preview fits
    // the archive limit even with four uncompressed channels per pixel.
    if (url.length > 240000) {
      const small = document.createElement("canvas");
      small.width = Math.ceil(image.width / 2);
      small.height = Math.ceil(image.height / 2);
      small.getContext("2d").drawImage(image, 0, 0, small.width, small.height);
      url = small.toDataURL("image/png");
    }
    return /^data:image\/(?:webp;base64,|png;base64,iVBORw0KGgo)/.test(url) && url.length <= 240000
      ? url
      : null;
  } catch {
    return null;
  }
}
