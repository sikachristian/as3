// Classic XFL dynamic text. Keep empty fields so instance references survive
// import. Studio has one style per field, so the first run sets the style.
export function readText(element) {
  const runs = [...element.querySelectorAll("textRuns > DOMTextRun")];
  const attrs = element.querySelector("DOMTextRun > textAttrs > DOMTextAttrs");
  const attr = (name) => attrs?.getAttribute(name);
  const size = Number(attr("size") ?? Number(attr("bitmapSize") ?? 240) / 20);
  const w = Number(element.getAttribute("width"));
  const h = Number(element.getAttribute("height"));
  const ink = attr("fillColor") ?? "#000000";
  const alpha = Number(attr("alpha") ?? 1);
  const spacing = Number(attr("letterSpacing") ?? 0);
  if (
    ![w, h, size].every((n) => n > 0 && n <= 8192) ||
    !(alpha >= 0 && alpha <= 1) ||
    !Number.isFinite(spacing) ||
    !/^#[\da-f]{6}$/i.test(ink)
  )
    throw Error("Unsupported XFL text dimensions or styling.");
  const text = runs
    .map((run) => run.querySelector("characters")?.textContent ?? "")
    .join("")
    .replace(/\r\n?/g, "\n");
  const face = attr("face") ?? "_sans";
  const aliases = new Map([
    ["_sans", "sans-serif"],
    ["_serif", "serif"],
    ["_typewriter", "monospace"],
    ["ArialMT", "Arial, sans-serif"],
  ]);
  // Never treat a font name as a URL or request a font from the archive.
  const font =
    aliases.get(face) ??
    (/^[\p{L}\p{N} ._-]{1,128}$/u.test(face)
      ? '"' + face + '", sans-serif'
      : "sans-serif");
  const align = attr("alignment");
  const selectable = element.getAttribute("isSelectable") !== "false";
  return {
    definition: {
      frames: 1,
      field: "output",
      canvasText: !selectable,
      ...(element.getAttribute("fontRenderingMode") === "bitmap"
        ? { bitmapText: true }
        : {}),
      ...(attr("autoKern") === "false" ? { kerning: false } : {}),
      selectable,
      text,
      w,
      h,
      size,
      font,
      spacing,
      ink,
      weight: attr("bold") === "true" || /bold/i.test(face) ? 700 : 400,
      align: align === "right" || align === "center" ? align : "left",
      mode:
        element.getAttribute("lineType") === "multiline"
          ? "multiline"
          : "single",
    },
    placement: { alpha },
  };
}
