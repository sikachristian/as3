import { traceRegions } from "./bitmap-trace.js";
import { pose, placementMatrix } from "./player.js";
import { createTextOutlines } from "./text-outlines.js";
import { createStrokeTools } from "./stroke-tools.js";

export function createBitmapTools(session, controls) {
  const {
    $,
    clone,
    note,
    checkpoint,
    choose,
    button,
    field,
    updateArt,
    options,
    refresh,
  } = controls;
  const textBreakControls = createTextOutlines(session, controls);
  const strokeOptions = createStrokeTools(session, controls);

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
  function traceVertices(d) {
    return d.polygons[traceLoop];
  }
  return { traceVertices, textBreakControls, bitmapTools, strokeOptions };
}
