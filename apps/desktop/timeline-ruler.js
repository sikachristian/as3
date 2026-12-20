import { createPlayer, pose } from "./player.js";

export function createTimelineRuler(
  session,
  { $, canvasScene, timelineTracks, layerBounds },
) {
  // Use the average pitch for drag distances. Individual fitted cells can
  // differ by one layout unit, which adds up across a long scrub.
  function framePitch(cell) {
    const row = cell.parentElement;
    return (
      (row.lastElementChild.getBoundingClientRect().right -
        row.children[1].getBoundingClientRect().left) /
      (row.children.length - 1)
    );
  }
  let manualZoom = $("frameWidth").value;
  const fittingTimeline = () => $("frameWidth").value === "fit";
  function updateRuler() {
    const rows = $("rows"),
      header = rows.firstElementChild;
    if (!header?.children[1] || !rows.clientWidth) return;
    const width = framePitch(header.children[1]);
    const dense = width < (fittingTimeline() ? 18 : 10);
    rows.classList.toggle("overview", dense);
    const count = header.children.length - 1;
    const gap = 14 + String(count).length * 7;
    // The final label extends left, while intermediate labels extend right.
    const endGap = gap + String(count).length * 7;
    const step =
      [5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find(
        (n) => n * width >= gap,
      ) ?? count;
    for (let n = 1; n <= count; n++) {
      const cell = header.children[n];
      if (
        dense &&
        (n === 1 ||
          n === count ||
          (n % step === 0 && (count - n) * width >= endGap))
      )
        cell.dataset.tick = n;
      else if (cell.hasAttribute("data-tick")) delete cell.dataset.tick;
    }
  }
  const rulerObserver = new ResizeObserver(updateRuler);
  rulerObserver.observe($("rows"));
  function zoomTimeline(value) {
    const rows = $("rows");
    $("frameWidth").value = value;
    const fit = fittingTimeline();
    if (!fit) manualZoom = value;
    $("fitTimeline").setAttribute("aria-pressed", String(fit));
    $("fitTimeline").title = fit ? "Restore previous zoom" : "Fit all frames";
    rows.classList.toggle("fitTimeline", fit);
    rows.style.setProperty("--frame-width", manualZoom + "px");
    rows.classList.toggle("narrow", !fit && Number(value) < 20);
    if (fit || Number(value) < 10) $("framePreview").value = "";
    updatePreviews();
    updateRuler();
    if (fit) rows.scrollLeft = 0;
    else $("centerFrame").click();
  }
  $("fitTimeline").onclick = () =>
    zoomTimeline(fittingTimeline() ? manualZoom : "fit");
  $("frameWidth").onchange = () => zoomTimeline($("frameWidth").value);
  $("shortRows").onchange = () =>
    $("rows").classList.toggle("short", $("shortRows").checked);
  $("tintRows").onchange = () =>
    $("rows").classList.toggle("untinted", !$("tintRows").checked);
  let thumbnails;
  async function previewCell(cell, copy, layer, f, mode) {
    const output = document.createElement("canvas");
    output.width = 64;
    output.height = 40;
    cell.prepend(output);
    const area =
      mode === "stage"
        ? { x: 0, y: 0, w: session.scene.width, h: session.scene.height }
        : layerBounds([layer], {
            [session.items.indexOf(layer)]: pose(layer, f),
          });
    const scale = Math.min(60 / Math.max(1, area.w), 36 / Math.max(1, area.h));
    const container = document.createElement("div");
    const view = {
      ...copy,
      width: 64,
      height: 40,
      symbols: {
        ...copy.symbols,
        [copy.root]: { frames: session.root.frames, children: [layer] },
      },
    };
    const player = await createPlayer({
      container,
      images: session.images,
      project: { scene: view, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const clip = player.root;
      clip.enter(f);
      if (!layer.sync)
        clip.children[0].enter(
          (((layer.start ?? 1) + f - 2) % copy.symbols[layer.symbol].frames) +
            1,
        );
      clip.scaleX = clip.scaleY = scale;
      clip.x = 32 - (area.x + area.w / 2) * scale;
      clip.y = 20 - (area.y + area.h / 2) * scale;
      player.redraw();
      output
        .getContext("2d")
        .drawImage(container.querySelector("canvas"), 0, 0, 64, 40);
    } finally {
      player.destroy();
    }
  }
  function updatePreviews() {
    thumbnails?.disconnect();
    const rows = $("rows"),
      mode = $("framePreview").value;
    rows.classList.toggle("preview", !!mode);
    rows.querySelectorAll("button canvas").forEach((canvas) => canvas.remove());
    if (!mode) return;
    const copy = canvasScene();
    copy.root = session.path.at(-1);
    const cells = new WeakMap(),
      tracks = timelineTracks();
    thumbnails = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          target.querySelector("canvas")?.remove();
          if (isIntersecting)
            previewCell(target, copy, ...cells.get(target), mode);
        }
      },
      { root: rows },
    );
    session.items.forEach((layer, i) => {
      Array.from(tracks[i + 1].children).forEach((cell, f) => {
        if (f && !cell.classList.contains("blank")) {
          cells.set(cell, [layer, f]);
          thumbnails.observe(cell);
        }
      });
    });
  }
  $("framePreview").onchange = () => {
    if (
      $("framePreview").value &&
      (fittingTimeline() || Number(manualZoom) < 10)
    )
      zoomTimeline(Number(manualZoom) < 10 ? "20" : manualZoom);
    else {
      updatePreviews();
      updateRuler();
    }
  };
  return {
    framePitch,
    fittingTimeline,
    updateRuler,
    rulerObserver,
    previewCell,
    updatePreviews,
  };
}
