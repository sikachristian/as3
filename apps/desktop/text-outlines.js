import { traceRegions } from "./bitmap-trace.js";
import { offsetPlacement, simplifyOutline } from "./outline-geometry.js";

export function createTextOutlines(
  session,
  { clone, note, symbol, checkpoint, button, updateArt, refresh },
) {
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
      region.polygons.map((poly) => simplifyOutline(poly, w, h)),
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
          ...offsetPlacement(p, x, y, clone),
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
  return textBreakControls;
}
