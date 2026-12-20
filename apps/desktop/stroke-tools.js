import { traceRegions } from "./bitmap-trace.js";
import { offsetPlacement, simplifyOutline } from "./outline-geometry.js";
import { probeArtwork, gradientAxis, pose } from "./player.js";

export function createStrokeTools(
  session,
  { clone, note, checkpoint, button, field, updateArt, options, refresh },
) {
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
        simplifyOutline(poly, w, h).map(([a, b]) => {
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
    const stroke = offsetPlacement(p, x, y, clone);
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
  return strokeOptions;
}
