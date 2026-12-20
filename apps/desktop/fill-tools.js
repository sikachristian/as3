import { gradientAxis, placementMatrix } from "./player.js";

export function createFillTools(
  session,
  {
    $,
    clone,
    note,
    symbol,
    checkpoint,
    choose,
    resolvedPoses,
    field,
    updateArt,
    options,
    refresh,
  },
  hasArtwork,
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
  return { paintControls, usePaintTool };
}
