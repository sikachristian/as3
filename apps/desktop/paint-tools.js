import {
  paintPath,
  shapePolygons,
  probeArtwork,
  gradientAxis,
  pose,
  placementMatrix,
} from "./player.js";

export function createPaintTools(
  session,
  {
    $,
    clone,
    note,
    symbol,
    current,
    checkpoint,
    choose,
    autosave,
    resolvedPoses,
    contextMatrix,
    offset,
    button,
    field,
    paintShape,
    updateArt,
    options,
    showInspector,
    refresh,
    stageIndex,
  },
) {
  function inkSettings() {
    return { width: 2, pattern: "", ...session.doc.inkBottle };
  }
  function bucketSettings() {
    return {
      gap: "0",
      gradient: "",
      endColor: "#ffffff",
      angle: 0,
      lock: "off",
      ...session.doc.bucket,
    };
  }
  function paintControls() {
    const inkTool = session.tool === "inkBottle";
    const s = inkTool ? inkSettings() : bucketSettings();
    const set = (k, v) => {
      s[k] = v;
      session.doc[session.tool] = s;
    };
    field(
      inkTool ? "Ink Bottle color" : "Bucket color",
      $("paint").value,
      (v) => ($("paint").value = v),
      "color",
    );
    if (inkTool) {
      field(
        "Ink Bottle width",
        s.width,
        (v) => set("width", Math.max(0.1, Math.min(v, 200))),
        "number",
      );
      options(
        "Ink Bottle style",
        s.pattern,
        { "": "Solid", dash: "Dashed", dot: "Dotted" },
        (v) => set("pattern", v),
      );
      return;
    }
    options(
      "Gap size",
      s.gap,
      {
        0: "Don’t close gaps",
        2: "Small · 2 px",
        4: "Medium · 4 px",
        8: "Large · 8 px",
      },
      (v) => set("gap", v),
    );
    options(
      "Bucket style",
      s.gradient,
      {
        "": "Solid",
        linear: "Linear gradient",
        radial: "Radial gradient",
        ...(s.bitmapFill ? { bitmap: "Sampled bitmap" } : {}),
      },
      (v) => {
        delete s.axis;
        set("gradient", v);
      },
    );
    if (s.gradient) {
      options("Lock sampled fill", s.lock, { off: "Off", on: "On" }, (v) =>
        set("lock", v),
      );
      if (s.gradient !== "bitmap")
        field(
          "Bucket end color",
          s.endColor,
          (v) => set("endColor", v),
          "color",
        );
      if (s.gradient === "linear")
        field(
          "Bucket angle",
          s.angle,
          (v) => {
            delete s.axis;
            set("angle", v);
          },
          "number",
        );
    }
  }
  function mapAxis(axis, m) {
    return axis.map(([x, y]) => {
      const p = m.transformPoint({ x, y });
      return [p.x, p.y];
    });
  }
  function samplePaint(d, m, line) {
    if (line) {
      $("paint").value = d.points ? d.fill : (d.lineColor ?? "#000000");
      session.doc.inkBottle = {
        width: d.points ? d.stroke : d.outline,
        pattern: d.pattern ?? "",
        lineCap: d.lineCap,
        lineJoin: d.lineJoin,
        miterLimit: d.miterLimit,
        lineScaleMode: d.lineScaleMode,
      };
      return choose("inkBottle");
    }
    $("paint").value = d.fill;
    const s = { gap: bucketSettings().gap, lock: "on" };
    if (d.bitmapFill) {
      s.gradient = "bitmap";
      const f = (s.bitmapFill = clone(d.bitmapFill));
      if (!f.locked) {
        const pos = m.transformPoint(f);
        f.x = pos.x;
        f.y = pos.y;
        f.rotation += (Math.atan2(m.b, m.a) * 180) / Math.PI;
        f.w *= Math.hypot(m.a, m.b);
        f.h *= Math.hypot(m.c, m.d);
      }
    } else if (d.gradient) {
      s.gradient = d.gradient;
      s.stops = clone(d.gradientStops);
      s.focal = d.gradientFocal;
      s.axis = mapAxis(gradientAxis(d), m);
      s.endColor = d.endColor ?? "#ffffff";
      s.angle = d.angle ?? 0;
    }
    session.doc.bucket = s;
    choose("bucket");
  }
  function applyBucket(d, m) {
    const s = bucketSettings();
    d.fill = $("paint").value;
    delete d.gradient;
    delete d.gradientStops;
    delete d.gradientFocal;
    delete d.gradientAxis;
    delete d.bitmapFill;
    if (s.gradient === "bitmap") {
      d.bitmapFill = { ...s.bitmapFill, locked: s.lock === "on" };
    } else if (s.gradient) {
      d.gradient = s.gradient;
      d.gradientFocal = s.focal;
      if (s.stops) {
        d.gradientStops = clone(s.stops);
        d.gradientStops[0].color = d.fill;
        d.gradientStops.at(-1).color = s.endColor;
      }
      d.angle = s.angle;
      d.endColor = s.endColor;
      if (s.lock === "on") {
        if (!s.axis) {
          s.axis = mapAxis(gradientAxis(d), m);
          session.doc.bucket = s;
        }
        d.gradientAxis = mapAxis(s.axis, m.inverse());
      }
    }
  }
  function applyInk(d) {
    const s = inkSettings();
    d.pattern = s.pattern;
    for (const key of ["lineCap", "lineJoin", "miterLimit", "lineScaleMode"])
      d[key] = s[key];
    if (d.points) {
      d.stroke = s.width;
      d.fill = $("paint").value;
      delete d.gradient;
      delete d.profile;
    } else {
      d.outline = s.width;
      d.lineColor = $("paint").value;
    }
  }
  // Filling a nearly closed Pen path uses SVG's implicit fill closure, leaving
  // the original open stroke and its editable anchors unchanged.
  function bucketGap(d, m, local) {
    const pencil = d.pencilMode;
    if (!pencil && !(d.anchors && d.openPath)) return false;
    const vertices = pencil
      ? d.points.map(([x, y]) => [x * d.w, y * d.h])
      : d.anchors.map((n) => n.at);
    const svg = pencil ? "M" + vertices.join("L") + "Z" : d.art[0][6];
    const probe = document.createElement("canvas").getContext("2d");
    if (!probe.isPointInPath(new Path2D(svg), local.x, local.y)) return false;
    const [a, b] = mapAxis([vertices[0], vertices.at(-1)], m);
    if (
      !d.penClosed &&
      Math.hypot(a[0] - b[0], a[1] - b[1]) > Number(bucketSettings().gap)
    )
      return "wide";
    return svg;
  }
  function usePaintTool({ x, y }) {
    const poses = resolvedPoses();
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
      const m = placementMatrix(poses[i], p);
      const local = m.inverse().transformPoint({ x, y });
      if (!Number.isFinite(local.x)) continue;
      const gap = session.tool === "bucket" && bucketGap(d, m, local);
      if (gap === "wide") return note("Opening exceeds the selected gap size.");
      const line =
        session.tool !== "bucket" && hasArtwork(p, "lines", local.x, local.y);
      if (!line && !gap && !hasArtwork(p, "fills", local.x, local.y)) continue;
      if (session.tool === "eyedropper") return samplePaint(d, m, line);
      checkpoint("Apply paint");
      session.selected = i;
      let target = d;
      if (gap && d.points) {
        const id = "fill" + crypto.randomUUID().slice(0, 6);
        target = session.scene.symbols[id] = {
          kind: "path",
          frames: 1,
          w: d.w,
          h: d.h,
          art: [["vector", 0, 0, d.w, d.h, "", gap]],
        };
        session.items.splice(i, 0, { ...clone(p), symbol: id, name: id });
      } else if (session.items.some((q) => q !== p && q.symbol === p.symbol)) {
        p.symbol = "shape" + crypto.randomUUID().slice(0, 6);
        target = session.scene.symbols[p.symbol] = clone(d);
      }
      if (session.tool === "inkBottle") applyInk(target);
      else {
        if (gap) target.openPath = false;
        if (target.recognized) target.fillOpacity = 1;
        applyBucket(target, m);
      }
      updateArt(target);
      refresh();
      return;
    }
    note("Click an editable fill or stroke.");
  }
  const brushSizing = {
    screen: "Fixed screen size",
    stage: "Zoom size with Stage",
  };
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
  function brushSettings() {
    return {
      size: 16,
      sizing: "screen",
      shape: "round",
      angle: 30,
      thickness: 30,
      pressure: "off",
      tilt: "off",
      mode: "normal",
      name: "",
      ...session.doc.brush,
    };
  }
  function brushControls(box) {
    const s = brushSettings(),
      presets = session.doc.brushes ?? [];
    const change = (key, value) => {
      s[key] = value;
      session.doc.brush = s;
    };
    const adjust = (title, key, min, max) => {
      const input = field(
        title,
        s[key],
        (value) => change(key, Math.min(max, Math.max(min, value))),
        "number",
      );
      input.min = min;
      input.max = max;
    };
    const select = (title, key, labels) =>
      options(title, s[key], labels, (value) => change(key, value));
    if (presets.length)
      options(
        "Brush preset",
        session.doc.brushPreset ?? "",
        {
          ...Object.fromEntries(presets.map((preset, i) => [i, preset.name])),
          "": "Custom",
        },
        (key) => {
          session.doc.brushPreset = key;
          session.doc.brush = { ...presets[key] };
        },
      );
    select("Paint mode", "mode", {
      normal: "Paint Normal",
      fills: "Paint Fills",
      behind: "Paint Behind",
      selection: "Paint Selection",
      inside: "Paint Inside",
    });
    field(
      "Brush color",
      $("paint").value,
      (value) => ($("paint").value = value),
      "color",
    );
    adjust("Brush size", "size", 1, 200);
    select("Brush sizing", "sizing", brushSizing);
    select("Tip shape", "shape", { round: "Round", angled: "Angled" });
    if (s.shape === "angled") {
      adjust("Tip angle", "angle", -180, 180);
      adjust("Tip thickness", "thickness", 1, 100);
    }
    select("Pen pressure", "pressure", { off: "Off", on: "On" });
    select("Pen tilt", "tilt", { off: "Off", on: "On" });
    field("Brush name", s.name, (v) => change("name", v.trim()));
    const save = () => {
      session.doc.brushes = presets;
      autosave();
      showInspector();
    };
    button(box, "Save brush", () => {
      session.doc.brushPreset = String(presets.length);
      presets.push({ ...s });
      save();
    }).disabled = !s.name;
    if (presets[session.doc.brushPreset]) {
      button(box, "Rename brush", () => {
        presets[session.doc.brushPreset].name = s.name;
        save();
      }).disabled = !s.name;
      button(box, "Remove brush", () => {
        presets.splice(Number(session.doc.brushPreset), 1);
        session.doc.brushPreset = "";
        save();
      });
    }
  }
  // The convex hull of two consecutive elliptical stamps covers the sweep,
  // including abrupt pressure or tilt changes between pointer samples.
  function brushSweep(a, b) {
    const sorted = [...a, ...b].sort(([x, y], [u, v]) => x - u || y - v);
    function half(vertices) {
      const chain = [];
      for (const pt of vertices) {
        while (chain.length > 1) {
          const [x, y] = chain.at(-2),
            [u, v] = chain.at(-1);
          if ((u - x) * (pt[1] - y) > (v - y) * (pt[0] - x)) break;
          chain.pop();
        }
        chain.push(pt);
      }
      chain.pop();
      return chain;
    }
    return [...half(sorted), ...half(sorted.reverse())];
  }
  function brushMove(event) {
    const s =
      session.drag?.brush ??
      (session.tool === "eraser" ? eraserSettings() : brushSettings());
    const m = contextMatrix(),
      inverse = m.inverse();
    const rect = $("surface").getBoundingClientRect(),
      scale = session.scene.width / rect.width;
    // A stylus can report several positions, pressure peaks and changes of
    // direction per display frame. Update the SVG just once for the batch.
    const samples =
      session.drag &&
      event.pointerType === "pen" &&
      event.getCoalescedEvents?.();
    let stamp;
    for (const e of samples?.length ? samples : [event]) {
      const local = inverse.transformPoint({
        x: (e.clientX - rect.left) * scale,
        y: ((e.clientY - rect.top) * session.scene.height) / rect.height,
      });
      let x = local.x - offset("width"),
        y = local.y - offset("height");
      if (session.drag && !session.drag.last)
        Object.assign(session.drag, { x, y });
      if (session.drag && e.shiftKey) {
        if (Math.abs(x - session.drag.x) > Math.abs(y - session.drag.y))
          y = session.drag.y;
        else x = session.drag.x;
      }
      let radius = s.size / 2,
        angle = s.shape === "angled" ? (s.angle * Math.PI) / 180 : 0;
      if (s.sizing === "screen") radius *= scale;
      let aspect = s.shape === "angled" ? s.thickness / 100 : 1;
      if (e.pointerType === "pen") {
        if (s.pressure === "on") radius *= Math.max(0.05, e.pressure);
        if (s.tilt === "on") {
          angle += Math.atan2(e.tiltY, e.tiltX);
          if (s.shape === "round")
            aspect = Math.max(
              0.1,
              Math.cos(
                (Math.min(90, Math.hypot(e.tiltX, e.tiltY)) * Math.PI) / 180,
              ),
            );
        }
        if (session.drag)
          (session.drag.samples ??= []).push([
            x,
            y,
            e.pressure,
            e.tiltX,
            e.tiltY,
          ]);
      }
      // Construct the tip in stage coordinates, then map its axes back into
      // the edited instance. A reflected or stretched parent must not distort it.
      const tip = (u, v) => [
        x + inverse.a * u + inverse.c * v,
        y + inverse.b * u + inverse.d * v,
      ];
      stamp =
        s.shape === "square"
          ? [
              tip(-radius, -radius),
              tip(radius, -radius),
              tip(radius, radius),
              tip(-radius, radius),
            ]
          : Array.from({ length: 24 }, (_, i) => {
              const a = (i * Math.PI) / 12,
                u = radius * Math.cos(a),
                v = radius * Math.sin(a) * aspect;
              return tip(
                u * Math.cos(angle) - v * Math.sin(angle),
                u * Math.sin(angle) + v * Math.cos(angle),
              );
            });
      if (m.a * m.d < m.b * m.c) stamp.reverse();
      if (session.drag) {
        const poly = session.drag.last
          ? brushSweep(session.drag.last, stamp)
          : stamp;
        session.drag.last = stamp;
        session.drag.polys.push(poly);
        session.drag.preview += "M" + poly.join("L") + "Z";
      }
    }
    const ghost = $("brushGhost");
    ghost.removeAttribute("hidden");
    ghost.setAttribute(
      "viewBox",
      [
        -offset("width"),
        -offset("height"),
        session.scene.width,
        session.scene.height,
      ].join(" "),
    );
    $("brushCursor").setAttribute("points", stamp.join(" "));
    if (session.drag) $("brushPreview").setAttribute("d", session.drag.preview);
  }
  $("surface").addEventListener("pointerleave", () =>
    $("brushGhost").setAttribute("hidden", ""),
  );
  function finishBrush() {
    const { brush, polys, x, y, samples } = session.drag;
    session.drag = null;
    $("brushPreview").removeAttribute("d");
    if (session.tool === "eraser") return finishErasure({ brush, polys, x, y });
    let index = session.items.length,
      target = -1;
    if (brush.mode === "behind") index = 0;
    if (brush.mode === "fills") {
      while (index > 0) {
        const d = symbol(session.items[index - 1]);
        if (!d.openPath && !d.points) break;
        index--;
      }
    }
    if (brush.mode === "selection" || brush.mode === "inside") {
      target = brush.mode === "selection" ? session.selected : stageIndex(x, y);
      const layer = session.items[target];
      if (!layer && brush.mode === "inside") index = 0;
      else {
        if (
          !layer ||
          layer.locked ||
          layer.hidden ||
          !pose(layer, session.frame).visible ||
          !symbol(layer).fill ||
          symbol(layer).openPath ||
          symbol(layer).points
        )
          return note("Select a visible, unlocked fill to paint.");
        index = target + 1;
      }
    }
    checkpoint("Brush stroke");
    const p = { name: "brush" + crypto.randomUUID().slice(0, 6) };
    paintShape(p, polys, $("paint").value);
    const d = symbol(p);
    d.brush = brush;
    if (samples)
      d.penSamples = samples.map(([u, v, ...pen]) => [
        (u - p.x) / d.w,
        (v - p.y) / d.h,
        ...pen,
      ]);
    if (target >= 0) {
      const layer = session.items[target],
        source = symbol(layer),
        v = resolvedPoses()[target],
        m = new DOMMatrix()
          .translate(-p.x, -p.y)
          .multiply(placementMatrix(v, layer));
      // Freeze the visible contour in stroke coordinates, including any
      // boundaries inherited from earlier Paint Inside strokes.
      const clip = (art, t) => ({
        art: clone(art),
        matrix: [t.a, t.b, t.c, t.d, t.e, t.f],
      });
      d.brushClip = clip(
        v.shape
          ? [["paint", 0, 0, shapePolygons(v.shape, source), 0, v.shape.fill]]
          : source.art,
        m,
      );
      const previous = source.brushClip;
      if (previous)
        d.brushClip.parents = [previous, ...(previous.parents ?? [])].map((c) =>
          clip(c.art, m.multiply(new DOMMatrix(c.matrix))),
        );
      // Eraser polygons use normalized local coordinates on each placement.
      for (const cut of layer.erasures ?? []) {
        if (cut.part === "lines") continue;
        const polygons = cut.polygons.map((poly) =>
          poly.map(([u, v]) => {
            const pt = m.transformPoint({ x: u * source.w, y: v * source.h });
            return [pt.x / d.w, pt.y / d.h];
          }),
        );
        (p.erasures ??= []).push({ part: "fills", polygons });
      }
    }
    if (session.frame > 1) p.show = [session.frame, session.root.frames];
    session.items.splice(index, 0, p);
    session.selected = brush.mode === "selection" ? target : index;
    refresh();
  }
  return {
    paintControls,
    usePaintTool,
    eraserSettings,
    eraserControls,
    hasArtwork,
    brushSettings,
    brushControls,
    brushMove,
    finishBrush,
  };
}
