import { paintPath, probeArtwork, pose, placementMatrix } from "./player.js";

export function createEraserTool(
  session,
  { note, symbol, current, checkpoint, resolvedPoses, field, options, refresh },
  brushSizing,
) {
  function eraserSettings() {
    return {
      size: 24,
      mode: "normal",
      shape: "round",
      pressure: "off",
      angle: 0,
      sizing: "screen",
      ...session.doc.eraser,
    };
  }
  function eraserControls() {
    const settings = eraserSettings();
    const set = (key, value) => {
      settings[key] = value;
      session.doc.eraser = settings;
    };
    options(
      "Eraser mode",
      settings.mode,
      {
        normal: "Erase Normal",
        fills: "Erase Fills",
        lines: "Erase Lines",
        selected: "Erase Selected Fills",
        inside: "Erase Inside",
        faucet: "Faucet",
      },
      (mode) => set("mode", mode),
    );
    if (settings.mode === "faucet") return;
    options(
      "Eraser shape",
      settings.shape,
      { round: "Round", square: "Square" },
      (shape) => set("shape", shape),
    );
    options("Eraser sizing", settings.sizing, brushSizing, (sizing) =>
      set("sizing", sizing),
    );
    options(
      "Pen pressure",
      settings.pressure,
      { off: "Off", on: "On" },
      (pressure) => set("pressure", pressure),
    );
    const size = field(
      "Eraser size",
      settings.size,
      (v) => set("size", Math.max(1, Math.min(200, v))),
      "number",
    );
    size.min = 1;
    size.max = 200;
  }
  function hasArtwork(p, part, x, y, polygons) {
    let d = symbol(p);
    if (session.tool === "bucket" && d.recognized) d = { ...d, fillOpacity: 1 };
    if (part === "fills" && (d.points || d.openPath)) return false;
    if (part === "lines" && !d.points && !d.outline) return false;
    let width = 1,
      height = 1,
      scale = 1;
    if (polygons) {
      // Bound the temporary intersection test, keeping the saved cuts in vector form.
      let l = Infinity,
        t = Infinity,
        r = -Infinity,
        b = -Infinity;
      for (const poly of polygons)
        for (const [u, v] of poly) {
          l = Math.min(l, u);
          t = Math.min(t, v);
          r = Math.max(r, u);
          b = Math.max(b, v);
        }
      const pad = (d.outline ?? d.stroke ?? 0) + 1;
      x = Math.max(l, (d.left ?? 0) - pad);
      y = Math.max(t, (d.top ?? 0) - pad);
      width = Math.min(r, (d.left ?? 0) + d.w + pad) - x;
      height = Math.min(b, (d.top ?? 0) + d.h + pad) - y;
      if (width <= 0 || height <= 0) return false;
      scale = Math.min(1, 1024 / Math.max(width, height));
    } else {
      x -= 0.5;
      y -= 0.5;
    }
    const canvas = new OffscreenCanvas(
        Math.ceil(width * scale),
        Math.ceil(height * scale),
      ),
      ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.translate(-x, -y);
    if (polygons) ctx.clip(paintPath(polygons));
    probeArtwork(ctx, d, { ...p, ...pose(p, session.frame) }, part);
    return ctx
      .getImageData(0, 0, canvas.width, canvas.height)
      .data.some((v, i) => i % 4 === 3 && v > 0);
  }
  function finishErasure({ brush: { mode }, polys, x, y }) {
    const poses = resolvedPoses(),
      changes = [];
    const selection = session.selectedRows.includes(session.selected)
      ? session.selectedRows.map((i) => session.items[i])
      : Array.from(session.selectedLayers);
    for (let i = session.items.length - 1; i >= 0; i--) {
      const p = session.items[i],
        d = symbol(p);
      if (
        p.locked ||
        p.hidden ||
        !poses[i].visible ||
        ![
          "rect",
          "ellipse",
          "circle",
          "paint",
          "polystar",
          "path",
          "pencil",
          "line",
        ].includes(d.kind)
      )
        continue;
      if (
        mode === "selected" &&
        i !== session.selected &&
        !(selection.includes(current()) && selection.includes(p))
      )
        continue;
      const inv = placementMatrix(poses[i], p).inverse();
      if (!Number.isFinite(inv.a)) continue;
      const pt = inv.transformPoint({ x, y });
      let part = mode === "selected" || mode === "inside" ? "fills" : mode;
      if (mode === "faucet")
        part = hasArtwork(p, "lines", pt.x, pt.y) ? "lines" : "fills";
      if (
        (mode === "faucet" || mode === "inside") &&
        !hasArtwork(p, part, pt.x, pt.y)
      )
        continue;
      let polygons = [];
      if (mode !== "faucet") {
        const local = polys.map((poly) =>
          poly.map(([x, y]) => {
            const q = inv.transformPoint({ x, y });
            return [q.x, q.y];
          }),
        );
        if (!hasArtwork(p, part, 0, 0, local)) continue;
        polygons = local.map((poly) =>
          poly.map(([a, b]) => [a / d.w, b / d.h]),
        );
      }
      changes.push({ p, cut: { part, polygons } });
      if (mode === "inside" || mode === "faucet") break;
    }
    if (!changes.length) return note("No editable artwork under the eraser.");
    checkpoint("Erase artwork");
    for (const { p, cut } of changes) (p.erasures ??= []).push(cut);
    refresh();
  }
  return { eraserSettings, eraserControls, hasArtwork, finishErasure };
}
