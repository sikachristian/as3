import { traceRegions } from "./bitmap-trace.js";
import { probeArtwork, gradientAxis, pose, placementMatrix } from "./player.js";

export function createBitmapTools(
  session,
  {
    $,
    clone,
    note,
    symbol,
    checkpoint,
    choose,
    button,
    field,
    updateArt,
    options,
    refresh,
  },
) {
  function initialBitmapFill(source) {
    const { w, h } = session.scene.symbols[source];
    return { source, w, h, x: 0, y: 0, rotation: 0, skew: 0, locked: false };
  }
  function traceBitmap(p, d, wand) {
    const dialog = $("traceOptions"),
      canvas = $("traceImage"),
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    const image = session.images.get(
      wand ? session.scene.symbols[d.bitmapFill.source].bitmap : d.bitmap,
    );
    const w = wand ? Math.ceil(d.w) : image.width,
      h = wand ? Math.ceil(d.h) : image.height;
    if (w * h > 4194304)
      return note(
        "Trace images up to 4 megapixels. Resize the source bitmap first.",
      );
    canvas.width = w;
    canvas.height = h;
    if (wand) {
      const f = d.bitmapFill,
        pattern = ctx.createPattern(image, "repeat");
      const m = f.locked
        ? placementMatrix(pose(p, session.frame), p).inverse()
        : new DOMMatrix();
      pattern.setTransform(
        m
          .translateSelf(f.x, f.y)
          .rotateSelf(f.rotation)
          .skewXSelf(f.skew)
          .scaleSelf(f.w / image.width, f.h / image.height),
      );
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    } else ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h),
      seeds = wand ? [] : null;
    $("traceTitle").textContent = wand ? "Magic Wand" : "Trace Bitmap";
    $("traceSubmit").textContent = wand ? "Select colors" : "Trace";
    $("traceThreshold").max = wand ? 200 : 500;
    $("traceThreshold").value = Math.min(
      Number($("traceThreshold").max),
      Number($("traceThreshold").value),
    );
    $("traceHelp").textContent = wand
      ? "Click colors to add adjacent pixels to the selection."
      : "Each connected color becomes an editable vector shape.";
    $("traceMinimum").parentElement.hidden = wand;
    $("traceReset").hidden = !wand;
    canvas.classList.toggle("picking", wand);
    function reset() {
      seeds.length = 0;
      ctx.putImageData(pixels, 0, 0);
    }
    $("traceReset").onclick = reset;
    canvas.onclick = wand
      ? (e) => {
          const r = canvas.getBoundingClientRect(),
            x = Math.floor(((e.clientX - r.left) * w) / r.width),
            y = Math.floor(((e.clientY - r.top) * h) / r.height);
          seeds.push(x + y * w);
          ctx.fillStyle = "white";
          ctx.fillRect(x - 2, y - 2, 5, 5);
          ctx.fillStyle = "black";
          ctx.fillRect(x - 1, y - 1, 3, 3);
        }
      : null;
    $("traceForm").onreset = () => dialog.close();
    $("traceForm").onsubmit = (e) => {
      e.preventDefault();
      let regions;
      try {
        regions = traceRegions(
          pixels,
          seeds,
          Number($("traceThreshold").value),
          wand ? 1 : Number($("traceMinimum").value),
          Number($("traceFit").value),
          Number($("traceCorners").value),
        );
      } catch (error) {
        $("traceHelp").textContent = error.message;
        return;
      }
      if (!regions.length) {
        $("traceHelp").textContent =
          "No visible regions. Select a color or adjust the settings.";
        return;
      }
      checkpoint("Trace bitmap");
      const parts = [];
      function piece(fields) {
        const id = "trace" + crypto.randomUUID().slice(0, 8);
        const def = (session.scene.symbols[id] = {
          kind: "paint",
          frames: 1,
          w: d.w,
          h: d.h,
          traced: true,
          ...fields,
        });
        updateArt(def);
        parts.push({
          ...clone(p),
          symbol: id,
          name: parts.length ? id : p.name,
        });
      }
      if (wand) {
        const polygons = regions.flatMap((r) => r.polygons);
        const remaining = [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          ...polygons.map((poly) => poly.slice().reverse()),
        ];
        for (const loops of [remaining, polygons])
          piece({
            polygons: loops,
            fill: d.fill,
            bitmapFill: clone(d.bitmapFill),
          });
      } else regions.forEach(piece);
      session.items.splice(session.selected, 1, ...parts);
      if (wand) session.selected++;
      dialog.close();
      refresh();
    };
    dialog.onclose = () => {
      canvas.onclick = $("traceReset").onclick = null;
      $("traceForm").onsubmit = $("traceForm").onreset = null;
      dialog.onclose = null;
      canvas.width = canvas.height = 1;
    };
    dialog.showModal();
  }
  let traceLoop = 0;
  function traceControls(box, p, d) {
    if (session.editingStroke === p) {
      traceLoop = Math.min(traceLoop, d.polygons.length - 1);
      options(
        "Trace contour",
        String(traceLoop),
        Object.fromEntries(d.polygons.map((_, i) => [i, "Contour " + (i + 1)])),
        (i) => (traceLoop = Number(i)),
      );
      if (d.combined) {
        let end = 0;
        const face = d.combined.find((f) => (end += f.count) > traceLoop);
        field(
          "Contour fill",
          face.fill.slice(0, 7),
          (color) => {
            face.fill = color + face.fill.slice(7);
            updateArt(d);
          },
          "color",
        );
      }
    }
    button(
      box,
      session.editingStroke === p ? "Finish outline" : "Edit outline",
      () => {
        choose("select");
        traceLoop = 0;
        session.editingStroke = session.editingStroke === p ? null : p;
        refresh();
      },
    ).className = "wide";
  }
  // Measure complete graphemes so combining marks stay with their letters.
  const characterSegments = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  });
  function characterFont(d) {
    return (
      (d.weight ?? "600") +
      " " +
      (d.size ?? 18) +
      "px " +
      (d.font ?? "system-ui")
    );
  }
  function characterContext(d, canvas) {
    const ctx = canvas.getContext("2d");
    ctx.font = characterFont(d);
    ctx.fontKerning = d.kerning === false ? "none" : "auto";
    ctx.letterSpacing = (d.spacing ?? 0) + "px";
    return ctx;
  }
  function characterBoxes(d) {
    const boxes = [];
    if (d.canvasText) {
      const ctx = characterContext(d, new OffscreenCanvas(1, 1));
      const lines = d.text.split("\n");
      for (const [row, line] of lines.entries()) {
        const width = ctx.measureText(line).width;
        const scale = Math.min(1, d.w / width);
        const extra = d.w - width * scale;
        const left =
          d.align === "center" ? extra / 2 : d.align === "right" ? extra : 0;
        for (const { segment, index } of characterSegments.segment(line)) {
          if (!segment.trim()) continue;
          const w = ctx.measureText(segment).width;
          // Measuring the prefix through this glyph includes the preceding kerning pair.
          const end = ctx.measureText(
            line.slice(0, index + segment.length),
          ).width;
          boxes.push({
            text: segment,
            x: left + (end - w) * scale,
            y: (row * d.h) / lines.length,
            w: w * scale,
            h: d.h / lines.length,
          });
        }
      }
      return boxes;
    }
    // Match the player's output field, including wrapping and bidi ordering,
    // in unzoomed stage coordinates. One range per grapheme preserves advances.
    const el = document.createElement("output");
    Object.assign(el.style, {
      position: "fixed",
      visibility: "hidden",
      display: "flex",
      alignItems: "center",
      margin: "0",
      padding: "0",
      border: "0",
      width: d.w + "px",
      height: d.h + "px",
      font: characterFont(d),
      letterSpacing: (d.spacing ?? 0) + "px",
      fontKerning: d.kerning === false ? "none" : "auto",
      whiteSpace: d.extending || d.mode === "nowrap" ? "pre" : "pre-wrap",
      overflowWrap: "anywhere",
      justifyContent: d.align ?? "start",
      textAlign: d.align ?? "start",
    });
    el.dir = d.direction ?? "auto";
    el.value = d.text;
    document.body.append(el);
    const base = el.getBoundingClientRect(),
      r = document.createRange();
    for (const { segment, index } of characterSegments.segment(d.text)) {
      if (!segment.trim()) continue;
      r.setStart(el.firstChild, index);
      r.setEnd(el.firstChild, index + segment.length);
      const b = r.getBoundingClientRect();
      boxes.push({
        text: segment,
        x: b.left - base.left,
        y: b.top - base.top,
        w: b.width,
        h: b.height,
      });
    }
    el.remove();
    return boxes;
  }
  function offsetCharacter(p, x, y) {
    // Moving registration opposite the local offset preserves the transform
    // around the old pivot, including animated scale and rotation.
    const layer = clone(p);
    layer.pivotX = (p.pivotX ?? 0) - x;
    layer.pivotY = (p.pivotY ?? 0) - y;
    const delta = { x, y };
    for (const k of ["x", "y"]) {
      layer[k] = (p[k] ?? 0) + delta[k];
      for (const key of Object.values(layer.keys ?? {}))
        if (key[k] != null) key[k] += delta[k];
      if (layer.track?.[0] === k) {
        layer.track[3] += delta[k];
        layer.track[4] += delta[k];
      }
    }
    return layer;
  }
  // Remove the pixel stair steps from the supersampled contours while keeping
  // each counter as a separate loop with the winding returned by Trace Bitmap.
  function simplifyGlyph(poly, width, height) {
    const points = poly.map(([x, y]) => [x * width, y * height]);
    const keep = new Set([0]);
    const ranges = [[0, points.length]];
    while (ranges.length) {
      const [a, b] = ranges.pop();
      const [x, y] = points[a],
        [u, v] = points[b % points.length];
      const dx = u - x,
        dy = v - y;
      // Keep three noncollinear points even on a subpixel dot.
      let error = keep.size < 3 ? 0 : 1,
        split = -1;
      for (let i = a + 1; i < b; i++) {
        const [px, py] = points[i];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1),
          ),
        );
        const distance = (px - x - dx * t) ** 2 + (py - y - dy * t) ** 2;
        if (distance > error) {
          error = distance;
          split = i;
        }
      }
      if (split < 0) continue;
      keep.add(split);
      ranges.push([a, split], [split, b]);
    }
    return poly.filter((_, i) => keep.has(i));
  }
  function characterOutline(d) {
    const scale = Math.min(6, 1024 / Math.max(d.w, d.h));
    const w = Math.max(1, Math.ceil(d.w * scale)),
      h = Math.max(1, Math.ceil(d.h * scale));
    const ctx = characterContext(d, new OffscreenCanvas(w, h));
    ctx.scale(w / d.w, h / d.h);
    ctx.textBaseline = "middle";
    ctx.textAlign = d.align ?? "start";
    const x =
      ctx.textAlign === "center"
        ? d.w / 2
        : ["right", "end"].includes(ctx.textAlign)
          ? d.w
          : 0;
    ctx.fillText(d.text, x, d.h / 2, d.w);
    const pixels = ctx.getImageData(0, 0, w, h);
    for (let i = 3; i < pixels.data.length; i += 4)
      pixels.data[i] = pixels.data[i] >= 128 ? 255 : 0;
    const polygons = traceRegions(pixels, null, 0, 1, 0, 1).flatMap((region) =>
      region.polygons.map((poly) => simplifyGlyph(poly, w, h)),
    );
    if (!polygons.length) throw new Error("No visible glyph to outline.");
    const result = {
      kind: "paint",
      frames: 1,
      w: d.w,
      h: d.h,
      traced: true,
      polygons,
      fill: d.ink ?? "#ffffff",
    };
    updateArt(result);
    return result;
  }
  function breakText(p, d, group) {
    const boxes = characterBoxes(d);
    if (!boxes.length)
      return note("Choose text containing a visible character.");
    if (boxes.length > 256)
      return note("Break apart up to 256 characters at a time.");
    if (boxes.length === 1 || group) {
      const layers = group
        ? session.items.filter((q) => q.textRun === p.textRun)
        : [p];
      let shapes;
      try {
        shapes = layers.map((q) => characterOutline(symbol(q)));
      } catch (error) {
        return note(error.message);
      }
      checkpoint("Convert text to shapes");
      layers.forEach((q, i) => {
        q.symbol = "glyph" + crypto.randomUUID().slice(0, 8);
        session.scene.symbols[q.symbol] = shapes[i];
        delete q.textRun;
      });
    } else {
      checkpoint("Split text into characters");
      const run = crypto.randomUUID();
      const letters = boxes.map(({ text, x, y, w, h }, i) => {
        const id = "letter" + crypto.randomUUID().slice(0, 8);
        const def = {
          ...clone(d),
          text,
          w,
          h,
          align: "start",
          extending: false,
          mode: "nowrap",
        };
        delete def.fill;
        session.scene.symbols[id] = def;
        return {
          ...offsetCharacter(p, x, y),
          name: i ? id : p.name,
          symbol: id,
          textRun: run,
        };
      });
      session.items.splice(session.selected, 1, ...letters);
    }
    refresh();
  }
  function textBreakControls(box, p, d) {
    if (d.field !== "output" || d.bitmapText) return;
    button(box, "Break apart", () => breakText(p, d, false)).className = "wide";
    if (p.textRun)
      button(box, "Outline remaining characters", () =>
        breakText(p, d, true),
      ).className = "wide";
  }
  function bitmapTools(box, p, d) {
    if (d.traced) traceControls(box, p, d);
    if (d.bitmap)
      button(box, "Trace Bitmap", () => traceBitmap(p, d, false)).className =
        "wide";
    if (d.bitmapFill && d.kind === "rect")
      button(box, "Magic Wand", () => traceBitmap(p, d, true)).className =
        "wide";

    if (d.bitmap) {
      button(box, "Break apart", () => {
        checkpoint("Break apart bitmap");
        // Keep the library bitmap and its other placements intact.
        const id = "shape" + crypto.randomUUID().slice(0, 8);
        const shape = {
          kind: "rect",
          w: d.w,
          h: d.h,
          fill: "#ffffff",
          frames: 1,
          bitmapFill: initialBitmapFill(p.symbol),
        };
        updateArt(shape);
        session.scene.symbols[id] = shape;
        p.symbol = id;
        refresh();
      }).className = "wide";
      return;
    }
    if (d.linkage || !["rect", "ellipse", "circle", "paint"].includes(d.kind))
      return;
    const choices = { "": "None" };
    for (const [id, source] of Object.entries(session.scene.symbols))
      if (source.bitmap) choices[id] = source.title ?? id;
    if (Object.keys(choices).length === 1) return;
    const fill = d.bitmapFill;
    options("Bitmap fill", fill?.source ?? "", choices, (id) => {
      if (id) {
        d.bitmapFill = initialBitmapFill(id);
        delete d.gradientStops;
        delete d.gradientFocal;
        delete d.gradient;
      } else delete d.bitmapFill;
    });
    if (!fill) return;
    for (const [key, label, min, max] of [
      ["x", "Tile X", -1e6, 1e6],
      ["y", "Tile Y", -1e6, 1e6],
      ["w", "Tile width", 0.01, 1e6],
      ["h", "Tile height", 0.01, 1e6],
      ["rotation", "Tile rotation", -360, 360],
      ["skew", "Tile skew", -89, 89],
    ])
      field(
        label,
        fill[key],
        (v) => (fill[key] = Math.max(min, Math.min(max, v))),
        "number",
      );
    button(
      box,
      fill.locked ? "Unlock fill" : "Lock fill",
      () => {
        checkpoint("Toggle bitmap fill lock");
        fill.locked = !fill.locked;
        refresh();
      },
      fill.locked,
    );
    button(box, "Reset bitmap fill", () => {
      checkpoint("Reset bitmap fill");
      d.bitmapFill = initialBitmapFill(fill.source);
      refresh();
    });
  }
  function strokeOptions(box, p, d) {
    if (!d.profile) {
      options(
        "Stroke cap",
        d.lineCap ?? "round",
        { round: "Round", butt: "None", square: "Square" },
        (v) => (d.lineCap = v),
      );
      options(
        "Stroke join",
        d.lineJoin ?? "round",
        { round: "Round", bevel: "Bevel", miter: "Miter" },
        (v) => (d.lineJoin = v),
      );
      if (d.lineJoin === "miter")
        field(
          "Miter limit",
          d.miterLimit ?? 3,
          (v) => (d.miterLimit = Math.max(1, Math.min(255, v))),
          "number",
        );
      options(
        "Stroke scaling",
        d.lineScaleMode ?? "normal",
        {
          normal: "Normal",
          none: "None",
          horizontal: "Horizontal",
          vertical: "Vertical",
        },
        (v) => (d.lineScaleMode = v),
      );
    }
    button(box, "Convert stroke to fill", () => convertStroke(p, d)).className =
      "wide";
  }
  // Probe just the stroke, preserving its caps, joins, dashes and erased areas.
  // Trace at up to six samples per stage unit, then trim to the painted bounds.
  function strokeFill(p, d) {
    const v = pose(p, session.frame),
      sx = Math.abs(v.scaleX),
      sy = Math.abs(v.scaleY);
    if (!sx || !sy)
      throw Error("Restore both scale axes before converting a stroke.");
    const factor =
      d.lineScaleMode === "horizontal"
        ? sx
        : d.lineScaleMode === "vertical"
          ? sy
          : 1;
    const fixed = d.lineScaleMode && d.lineScaleMode !== "normal";
    const width = d.points ? d.stroke : d.outline;
    const join = d.lineJoin === "miter" ? (d.miterLimit ?? 3) : 2;
    const pad = 2 + width * join * (fixed ? factor / Math.min(sx, sy) : 1);
    const left = (d.left ?? 0) - pad,
      top = (d.top ?? 0) - pad;
    const rate = Math.min(6, 2048 / (Math.max(d.w, d.h) + pad * 2));
    const w = Math.ceil((d.w + pad * 2) * rate),
      h = Math.ceil((d.h + pad * 2) * rate);
    const ctx = new OffscreenCanvas(w, h).getContext("2d");
    ctx.scale(rate, rate);
    ctx.translate(-left, -top);
    probeArtwork(
      ctx,
      { ...d, gradient: "", fillOpacity: 1, lineOpacity: 1 },
      { ...p, ...v },
      "lines",
    );
    const pixels = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0;
      pixels.data[i + 3] = pixels.data[i + 3] >= 128 ? 255 : 0;
    }
    let x = Infinity,
      y = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    const loops = traceRegions(pixels, null, 0, 1, 0, 1).flatMap((region) =>
      region.polygons.map((poly) =>
        simplifyGlyph(poly, w, h).map(([a, b]) => {
          const u = left + (a * w) / rate,
            v = top + (b * h) / rate;
          x = Math.min(x, u);
          y = Math.min(y, v);
          right = Math.max(right, u);
          bottom = Math.max(bottom, v);
          return [u, v];
        }),
      ),
    );
    if (!loops.length) throw Error("No visible stroke to convert.");
    const def = {
      kind: "paint",
      traced: true,
      frames: 1,
      w: right - x,
      h: bottom - y,
      fill: d.points ? d.fill : (d.lineColor ?? "#000000"),
      fillOpacity: d.points ? d.fillOpacity : d.lineOpacity,
    };
    def.polygons = loops.map((poly) =>
      poly.map(([u, v]) => [(u - x) / def.w, (v - y) / def.h]),
    );
    if (d.points && d.gradient) {
      def.gradient = d.gradient;
      def.gradientStops = clone(d.gradientStops);
      def.gradientFocal = d.gradientFocal;
      def.endColor = d.endColor;
      def.gradientAxis = gradientAxis(d).map(([a, b]) => [a - x, b - y]);
    }
    updateArt(def);
    return { def, x, y };
  }
  function convertStroke(p, d) {
    let result;
    try {
      result = strokeFill(p, d);
    } catch (error) {
      return note(error.message);
    }
    checkpoint("Convert stroke to fill");
    const { def, x, y } = result;
    const stroke = offsetCharacter(p, x, y);
    delete stroke.erasures;
    stroke.symbol = "outline" + crypto.randomUUID().slice(0, 8);
    session.scene.symbols[stroke.symbol] = def;
    if (d.points || d.openPath) session.items[session.selected] = stroke;
    else {
      // Keep the original interior independently editable and avoid mutating
      // the shared Library definition used by other instances.
      const fill = clone(d);
      delete fill.outline;
      p.symbol = "interior" + crypto.randomUUID().slice(0, 8);
      session.scene.symbols[p.symbol] = fill;
      stroke.name = stroke.symbol;
      session.items.splice(++session.selected, 0, stroke);
    }
    refresh();
  }
  function traceVertices(d) {
    return d.polygons[traceLoop];
  }
  return { traceVertices, textBreakControls, bitmapTools, strokeOptions };
}
