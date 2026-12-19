const ns = "http://ns.adobe.com/xfl/2008/";
function supported(value) {
  if (!value)
    throw Error(
      "Unsupported XFL. Import supports static nested vector symbols or shared rectangular layers. Export requires shared rectangular layers.",
    );
  return value;
}
// Flash uses a full affine matrix. Preserve both columns for rotated,
// mirrored, skewed and collapsed drawings, including the singular case.
export function readMatrix(m) {
  const a = num(m, "a", 1),
    b = num(m, "b");
  const c = num(m, "c"),
    d = num(m, "d", 1);
  const scaleX = Math.hypot(a, b);
  const pos = {
    x: num(m, "tx"),
    y: num(m, "ty"),
    rotation: ((scaleX ? Math.atan2(b, a) : Math.atan2(-c, d)) * 180) / Math.PI,
    scaleX,
    scaleY: scaleX ? (a * d - b * c) / scaleX : Math.hypot(c, d),
  };
  if (
    scaleX &&
    Math.abs(a * c + b * d) > Number.EPSILON * scaleX * Math.hypot(c, d)
  )
    pos.shearX = (a * c + b * d) / (scaleX * scaleX);
  return pos;
}

export function readLayer(layer, p) {
  if (layer.getAttribute("layerType") === "guide") p.guide = true;
  if (p.guide || layer.getAttribute("visible") === "false") p.hidden = true;
  if (layer.getAttribute("locked") === "true") p.locked = true;
}
export function frameMark(frame, marks, index) {
  const text = frame.getAttribute("name");
  const type = frame.getAttribute("labelType");
  if (text && (type === "comment" || type === "anchor")) {
    (marks.frameMarkers ??= {})[index] = { type, text };
    return;
  }
  return text;
}
const identifier = (s) => /^[a-zA-Z_]\w*$/.test(s) && !(s in Object.prototype);
function num(el, name, fallback = 0) {
  const value = Number(el.getAttribute(name) ?? fallback);
  supported(Number.isFinite(value));
  return value;
}

export { ns, supported, identifier, num };
