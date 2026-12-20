import { pose, contour } from "./player.js";

export function createAppearanceControls(
  session,
  {
    typefaces,
    loadTypeface,
    clone,
    note,
    symbol,
    current,
    checkpoint,
    choose,
    keySilhouette,
    shapeControls,
    shapeHintControls,
    penControls,
    gradientShapes,
    gradientControls,
    gradientGeometry,
    setGradientAxis,
    enableWidths,
    widthInspector,
    anchoredTransform,
    freeSettings,
    bounds,
    paint,
    button,
    field,
    polyControls,
    primitiveControls,
    updateArt,
    move,
    options,
    customEase,
    graphSpan,
    propertyGraph,
    spinControls,
    motionChannel,
    curveEditor,
    motionTransfer,
    builtInMotion,
    textBreakControls,
    strokeOptions,
    refresh,
    clearKey,
    pathCommands,
  },
) {
  function transformControls(box, p, d, v) {
    field("X", Number(v.x.toFixed(3)), (x) => move(p, x, v.y), "number");
    field("Y", Number(v.y.toFixed(3)), (y) => move(p, v.x, y), "number");
    for (const [k, label] of Object.entries({
      scaleX: "Scale X %",
      scaleY: "Scale Y %",
      rotation: "Rotation",
      alpha: "Opacity %",
    })) {
      const factor = k === "rotation" ? 1 : 100;
      field(
        label,
        Number((v[k] * factor).toFixed(3)),
        (n) => {
          const value = n / factor;
          if (session.freeOwner === p && k !== "alpha")
            return anchoredTransform(p, v, { [k]: value });
          if (p.track?.[0] === k) delete p.track;
          const target = p.keys ? (p.keys[session.frame] = { ...v }) : p;
          if (target.channels && !target.channels.includes(k))
            target.channels.push(k);
          target[k] = k === "alpha" ? Math.max(0, Math.min(1, value)) : value;
        },
        "number",
      );
    }
    freeSettings(box, p, v);
    field("Pivot X", p.pivotX ?? 0, (n) => (p.pivotX = n), "number");
    field("Pivot Y", p.pivotY ?? 0, (n) => (p.pivotY = n), "number");
    button(box, "Center pivot", () => {
      checkpoint("Center pivot");
      const b = bounds(p);
      p.pivotX = (d.left ?? 0) + b.w / 2;
      p.pivotY = (d.top ?? 0) + b.h / 2;
      refresh();
    });
    button(box, "Reset pivot", () => {
      checkpoint("Reset pivot");
      delete p.pivotX;
      delete p.pivotY;
      refresh();
    });
    builtInMotion(box, p);
    motionTransfer(box, p);
    button(box, "Copy pose", () => {
      session.copiedPose = clone(v);
      refresh();
    });
    button(box, "Paste pose", () => {
      checkpoint("Paste pose");
      p.keys ??= { 1: pose(p, 1) };
      delete p.track;
      p.keys[session.frame] = clone(session.copiedPose);
      refresh();
    }).disabled = !session.copiedPose;
    if (p.keys?.[session.frame])
      button(box, "Clear key · ⇧F6", clearKey).className = "wide";
    const span = graphSpan(p);
    if (span || p.keys?.[session.frame]?.tween) motionChannel();
    if (span) propertyGraph(box, p, span);
    if (p.keys?.[session.frame]?.tween) {
      const key = p.keys[session.frame];
      spinControls(box, p, key, span);
      options(
        "Easing",
        Array.isArray(key.ease) ? "custom" : (key.ease ?? "linear"),
        {
          linear: "Linear",
          in: "Ease in",
          out: "Ease out",
          smooth: "Ease in and out",
          custom: "Custom Bézier",
        },
        (mode) => {
          if (mode === "custom") session.property = "all";
          key.ease = mode === "custom" ? customEase() : mode;
        },
      );
      curveEditor(box, key);
      field("Bend X", key.bendX ?? 0, (n) => (key.bendX = n), "number");
      field("Bend Y", key.bendY ?? 0, (n) => (key.bendY = n), "number");
    }
  }

  function geometryControls(box, p, d, v) {
    if (d.anchors) penControls(box, p, d);
    if (d.w && !d.children && d.kind !== "path") {
      const rememberSize = () => {
        if (["rect", "ellipse", "circle"].includes(d.kind))
          d.primitiveSize ??= [d.w, d.h];
      };
      field(
        "Width",
        d.w,
        (w) => {
          rememberSize();
          d.w = Math.max(1, w);
          if (d.field) d.extending = false;
          if (d.kind === "circle") d.h = d.w;
          updateArt(d);
        },
        "number",
      );
      if (d.kind !== "circle")
        field(
          "Height",
          d.h,
          (h) => {
            rememberSize();
            d.h = Math.max(1, h);
            updateArt(d);
          },
          "number",
        );
    }
    if (d.points) {
      button(
        box,
        session.editingStroke === p ? "Finish path" : "Edit path",
        () => {
          choose("select");
          session.widthOwner = undefined;
          session.editingStroke = session.editingStroke === p ? null : p;
          refresh();
        },
      ).className = "wide";
      if (session.editingStroke === p && d.kind === "pencil" && !d.quadratic)
        pathCommands(box, d);
      widthInspector(box, p, d);
      const choices = { "": "Uniform", custom: "Custom" };
      if (!d.quadratic)
        Object.assign(choices, { taper: "Taper", brush: "Thin ends" });
      if (d.samples)
        Object.assign(choices, {
          pressure: "Pen pressure",
          tilt: "Pressure and tilt",
        });
      options("Width profile", d.profile ?? "", choices, (v) => {
        if (v === "custom") return enableWidths(d);
        d.profile = v;
        delete d.pattern;
        updateArt(d);
      });
    }
    if (d.points)
      field(
        "Stroke width",
        d.stroke,
        (n) => {
          d.stroke = Math.max(0.1, n);
          updateArt(d);
        },
        "number",
      );
  }

  function textControls(box, p, d) {
    if (d.field) {
      textBreakControls(box, p, d);
      field("Text", d.text, (t) => (d.text = t));
      options(
        "Field sizing",
        d.extending ? "extend" : "fixed",
        { fixed: "Fixed width", extend: "Extending" },
        (value) => (d.extending = value === "extend"),
      );
      if (d.field === "output")
        options(
          "Text selection",
          d.selectable === false ? "off" : "on",
          { on: "Selectable", off: "Disabled" },
          (value) => (d.selectable = value === "on"),
        );
      options(
        "Alignment",
        d.align ?? "start",
        { start: "Start", center: "Center", end: "End" },
        (v) => (d.align = v),
      );
      options(
        "Direction",
        d.direction ?? "auto",
        { auto: "Automatic", ltr: "Left to right", rtl: "Right to left" },
        (v) => (d.direction = v),
      );
      field("Tracking", d.spacing ?? 0, (v) => (d.spacing = v), "number");
      if (d.field === "input") {
        options(
          "Entry mode",
          d.mode ?? "single",
          {
            single: "Single line",
            multiline: "Multiline",
            nowrap: "Multiline · no wrap",
            password: "Password",
          },
          (v) => (d.mode = v),
        );
        field(
          "Max characters",
          d.maxChars ?? 0,
          (v) => (d.maxChars = Math.max(0, Math.floor(v))),
          "number",
        );
      }
    }
    if (d.button) {
      field("Caption", d.button, (t) => (d.button = t || "Button"));
      field("Over", d.over ?? "#ffcc77", (c) => (d.over = c), "color");
      field("Down", d.down ?? "#d68d22", (c) => (d.down = c), "color");
      field(
        "Hit padding",
        d.hit ?? 0,
        (n) => (d.hit = Math.max(0, n)),
        "number",
      );
    }
    if (d.field || d.button) {
      const typography = (key) => (value) => {
        d[key] = value;
        if (typefaces.has(d.font))
          loadTypeface(d).then(() => {
            if (current() && symbol(current()) === d) paint();
          });
      };
      options(
        "Typeface",
        d.font ?? "system-ui",
        {
          "system-ui": "System",
          serif: "Serif",
          "sans-serif": "Sans serif",
          monospace: "Monospace",
        },
        typography("font"),
      );
      options(
        "Weight",
        d.weight ?? "600",
        { 400: "Regular", 600: "Semibold", 700: "Bold" },
        typography("weight"),
      );
      field("Type size", d.size ?? 18, (t) => (d.size = t), "number");
      field("Text color", d.ink ?? "#122633", (c) => (d.ink = c), "color");
    }
  }

  function artControls(box, p, d, v) {
    if (["rect", "ellipse", "circle", "path", "polystar"].includes(d.kind)) {
      button(box, "Shape key", () => {
        const silhouette = keySilhouette(d);
        if (!silhouette) return note("Choose one closed vector shape.");
        checkpoint("Key shape");
        p.keys ??= { 1: pose(p, 1) };
        p.keys[session.frame] = {
          ...v,
          visible: true,
          shape: v.shape ?? { ...silhouette, fill: d.fill },
        };
        refresh();
      }).className = "wide";
      const shape = p.keys?.[session.frame]?.shape;
      if (shape) {
        const choices = {
          rect: "Rectangle",
          ellipse: "Ellipse",
          diamond: "Diamond",
        };
        button(
          box,
          session.editingStroke === p ? "Finish contour" : "Edit contour",
          () => {
            choose("select");
            session.editingStroke = session.editingStroke === p ? null : p;
            refresh();
          },
        ).className = "wide";
        if (shape.kind === "custom") choices.custom = "Custom";
        options("Key shape", shape.kind, choices, (kind) => {
          shape.kind = kind;
          shape.points = contour(kind);
        });
        shapeControls(box, p, d, shape);
        shapeHintControls(box, p);
        field("Key fill", shape.fill, (c) => (shape.fill = c), "color");
      }
    }
    if (d.points || gradientShapes.includes(d.kind)) {
      options(
        "Paint style",
        d.bitmapFill ? "bitmap" : (d.gradient ?? ""),
        {
          "": "Solid",
          linear: "Linear gradient",
          radial: "Radial gradient",
          ...(d.bitmapFill ? { bitmap: "Bitmap" } : {}),
        },
        (kind) => {
          const previous = d.gradient && gradientGeometry(d);
          delete d.bitmapFill;
          delete d.gradientAxis;
          if (previous && kind) {
            // A linear span covers the full diameter. A radial span is one radius.
            setGradientAxis(d, {
              ...previous,
              radial: kind === "radial",
              size: previous.size * (previous.radial ? 2 : 0.5),
            });
          }
          if (!kind) {
            delete d.gradientStops;
            delete d.gradientFocal;
          }
          d.gradient = kind;
        },
      );
      if (d.gradient) {
        gradientControls(box, p, d);
        field(
          "End color",
          d.endColor ?? "#ffffff",
          (c) => {
            d.endColor = c;
            if (d.gradientStops) d.gradientStops.at(-1).color = c;
          },
          "color",
        );
      }
      if (!d.points) {
        field(
          "Outline",
          d.outline ?? 0,
          (n) => (d.outline = Math.max(0, n)),
          "number",
        );
        if (d.outline)
          field(
            "Outline color",
            d.lineColor ?? "#000000",
            (c) => (d.lineColor = c),
            "color",
          );
      }
      if (d.points || d.outline) strokeOptions(box, p, d);
      if ((d.points && !d.profile) || d.outline)
        options(
          "Line style",
          d.pattern ?? "",
          { "": "Solid", dash: "Dashed", dot: "Dotted" },
          (v) => (d.pattern = v),
        );
      if (d.kind === "polystar") polyControls(d, p);
      else if (!d.points && d.kind !== "path") primitiveControls(box, d);
    }
    if (d.fill && !d.bitmapFill)
      field(
        "Fill",
        d.fill,
        (c) => {
          d.fill = c;
          if (d.gradientStops) d.gradientStops[0].color = c;
          if (d.combined)
            for (const face of d.combined) face.fill = c + face.fill.slice(7);
          updateArt(d);
        },
        "color",
      );
  }

  return { transformControls, geometryControls, textControls, artControls };
}
