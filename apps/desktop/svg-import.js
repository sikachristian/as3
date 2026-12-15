import { instanceName } from "./import-names.js";

const ns = "http://www.w3.org/2000/svg";
const number = /[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?/g;
const parts = (s) => s.match(number).map(Number);
const limit = (n) => Math.min(1, Math.max(0, n));
function unit(s) {
  return parseFloat(s) / (String(s).endsWith("%") ? 100 : 1);
}
function transform(s) {
  const g = document.createElementNS(ns, "g");
  if (!s) return new DOMMatrix();
  g.setAttribute("transform", s);
  const m = g.transform.baseVal.consolidate();
  if (!m) throw Error("Invalid SVG transform.");
  return DOMMatrix.fromMatrix(m.matrix);
}
function bounds(points) {
  const x = points.map((p) => p.x),
    y = points.map((p) => p.y);
  const left = Math.min(...x),
    top = Math.min(...y);
  return {
    left,
    top,
    w: Math.max(1, Math.max(...x) - left),
    h: Math.max(1, Math.max(...y) - top),
  };
}
// Keep the original numeric geometry for playback. A single non-arc
// contour can also be edited with Studio's cubic Pen handles.
function anchors(source) {
  const tokens = source.match(new RegExp(number.source + "|[a-z]", "ig"));
  let i = 0,
    command,
    last = "",
    pos = [0, 0],
    control;
  const nodes = [];
  while (i < tokens.length) {
    if (isNaN(tokens[i])) command = tokens[i++];
    const op = command.toUpperCase();
    if (op === "Z") break;
    const relative = op !== command;
    function scalar(k) {
      const n = Number(tokens[i++]);
      if (!Number.isFinite(n)) throw Error("Invalid SVG path.");
      return n + (relative ? pos[k] : 0);
    }
    const point = () => [scalar(0), scalar(1)];
    const reflected = () => pos.map((x, j) => 2 * x - control[j]);
    let left, right;
    if (op === "C" || op === "S") {
      right = op === "C" ? point() : /[CS]/.test(last) ? reflected() : pos;
      control = left = point();
    }
    let end;
    if (op === "Q" || op === "T") {
      control = op === "Q" ? point() : /[QT]/.test(last) ? reflected() : pos;
      end = point();
      const handle = (p) => p.map((x, j) => (x + 2 * control[j]) / 3);
      right = handle(pos);
      left = handle(end);
    } else if (op === "H") end = [scalar(0), pos[1]];
    else if (op === "V") end = [pos[0], scalar(1)];
    else end = point();
    if (right) nodes.at(-1).right = right;
    nodes.push({ at: end, left: left ?? end, right: end, smooth: false });
    pos = end;
    last = op;
    if (op === "M") command = relative ? "l" : "L";
  }
  return nodes;
}
function vector(source, warnings) {
  if (
    !/^\s*[Mm]/.test(source) ||
    /[^\s,0-9.+eEMmLlHhVvCcSsQqTtAaZz-]/.test(source) ||
    source.length > 65536
  )
    throw Error("Invalid or oversized SVG path.");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", source);
  const length = path.getTotalLength();
  if (!(length > 0)) throw Error("Empty SVG path.");
  const d = {
    kind: "path",
    ...bounds(
      Array.from({ length: 129 }, (_, i) =>
        path.getPointAtLength((length * i) / 128),
      ),
    ),
  };
  if (/[Aa]|[Zz]\s*\S/.test(source) || source.match(/[Mm]/g).length > 1)
    warnings.add("compound or arc paths retain geometry without Pen handles");
  else {
    d.anchors = anchors(source);
    d.penClosed = /[Zz]\s*$/.test(source);
  }
  d.art = [["vector", 0, 0, d.w, d.h, "", source]];
  return d;
}
const properties = [
  "fill",
  "stroke",
  "fill-opacity",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "display",
  "visibility",
  "stop-color",
  "stop-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "clip-path",
  "mask",
  "filter",
  "stroke-dasharray",
  "fill-rule",
];
function declarations(text) {
  const out = {};
  for (const pair of text.split(";")) {
    const [k, v] = pair.split(":");
    if (properties.includes(k.trim())) out[k.trim()] = v.trim();
  }
  return out;
}
export function readSvg(text, title) {
  // Accept Illustrator's external SVG doctype but never resolve it or
  // permit internal subsets. Parse as inert XML, without SVG bindings.
  text = text.replace(/<!DOCTYPE\s+svg\s+PUBLIC\s+"[^"]*"\s+"[^"]*"\s*>/i, "");
  if (
    /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|<(?:[\w.-]+:)?(?:script|foreignObject|iframe|object|embed)\b|\son\w+\s*=|(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)[^)]*\)/i.test(
      text,
    )
  )
    throw Error("Remove active content and external references from the SVG.");
  const xml = new DOMParser().parseFromString(
    text.replace(
      /(\sxmlns(?:[:][\w.-]+)?\s*=\s*)(["'])[^"']*\2/g,
      '$1"urn:studio:vector"',
    ),
    "application/xml",
  );
  const svg = xml.documentElement;
  if (svg.localName !== "svg" || xml.querySelector("parsererror"))
    throw Error("Invalid SVG document.");
  if (xml.getElementsByTagName("*").length > 1200)
    throw Error("SVG exceeds 1,200 elements.");
  const styles = new Map(),
    warnings = new Set(),
    defs = {};
  for (const style of xml.querySelectorAll("style"))
    for (const rule of style.textContent.split("}")) {
      const [selector, body] = rule.split("{");
      if (!body) continue;
      const values = declarations(body);
      for (const name of selector.split(",")) styles.set(name.trim(), values);
    }
  function appearance(el, parent = {}) {
    const result = { ...parent, opacity: "1" };
    delete result["clip-path"];
    for (const key of properties)
      if (el.hasAttribute(key)) result[key] = el.getAttribute(key);
    for (const name of el.classList)
      Object.assign(result, styles.get("." + name));
    Object.assign(
      result,
      styles.get("#" + el.id),
      declarations(el.getAttribute("style") ?? ""),
    );
    return result;
  }
  const pixel = new OffscreenCanvas(1, 1).getContext("2d");
  function paint(color, opacity) {
    if (!CSS.supports("color", color)) throw Error("Unsupported SVG color.");
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    const data = pixel.getImageData(0, 0, 1, 1).data;
    return {
      color:
        "#" +
        Array.from(data.slice(0, 3), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join(""),
      alpha: (limit(unit(opacity ?? 1)) * data[3]) / 255,
    };
  }
  function gradient(id, d, x, y) {
    const el = xml.getElementById(id);
    if (!el || !["linearGradient", "radialGradient"].includes(el.localName))
      throw Error("Unsupported SVG paint server.");
    const stops = Array.from(el.querySelectorAll("stop"), (stop) => {
      const style = appearance(stop);
      return {
        offset: limit(unit(stop.getAttribute("offset") ?? 0)),
        ...paint(style["stop-color"] ?? "black", style["stop-opacity"]),
      };
    }).sort((a, b) => a.offset - b.offset);
    if (stops.length < 2 || stops.length > 15)
      throw Error("SVG gradients need 2 to 15 stops.");
    const radial = el.localName === "radialGradient";
    const m =
      el.getAttribute("gradientUnits") === "userSpaceOnUse"
        ? new DOMMatrix().translate(-x, -y)
        : new DOMMatrix().translate(d.left, d.top).scale(d.w, d.h);
    m.multiplySelf(transform(el.getAttribute("gradientTransform")));
    const coord = (k, v) => unit(el.getAttribute(k) ?? v);
    const at = (x, y) => {
      const p = m.transformPoint({ x, y });
      return [p.x, p.y];
    };
    const cx = coord("cx", 0.5),
      cy = coord("cy", 0.5);
    d.gradientAxis = radial
      ? [at(cx, cy), at(cx + coord("r", 0.5), cy)]
      : [
          at(coord("x1", 0), coord("y1", 0)),
          at(coord("x2", 1), coord("y2", 0)),
        ];
    d.gradient = radial ? "radial" : "linear";
    d.gradientStops = stops;
    d.fill = stops[0].color;
    d.endColor = stops.at(-1).color;
  }
  let count = 0;
  const masks = new Map();
  function group(parent, style, folder, depth, masking = false) {
    if (depth > 32) throw Error("SVG nesting exceeds 32 groups.");
    const children = [],
      points = [];
    function add(d, name, m, alpha) {
      const scaleX = Math.hypot(m.a, m.b);
      const id = "svg" + crypto.randomUUID().slice(0, 10);
      defs[id] = { ...d, frames: 1, title: name, libraryPath: folder };
      const p = {
        name: instanceName(name, children),
        layerName: name,
        symbol: id,
        x: m.e,
        y: m.f,
        rotation: (Math.atan2(m.b, m.a) * 180) / Math.PI,
        scaleX,
        scaleY: (m.a * m.d - m.b * m.c) / scaleX,
        shearX: (m.a * m.c + m.b * m.d) / (scaleX * scaleX),
        alpha,
      };
      children.push(p);
      return p;
    }
    for (const el of parent.children) {
      const tag = el.localName;
      if (
        [
          "defs",
          "metadata",
          "title",
          "desc",
          "style",
          "clipPath",
          "linearGradient",
          "radialGradient",
        ].includes(tag)
      )
        continue;
      const s = appearance(el, style);
      if (s.display === "none" || s.visibility === "hidden") continue;
      if (
        s.mask ||
        s.filter ||
        s["stroke-dasharray"] ||
        s["fill-rule"] === "evenodd"
      )
        warnings.add("masks, filters, dash or fill rules simplified");
      const name = (el.getAttribute("data-name") || el.id || tag).slice(0, 80);
      const n = (key) => parseFloat(el.getAttribute(key) ?? 0);
      let x = 0,
        y = 0,
        d;
      if (tag === "g") {
        d = group(el, s, folder + "/" + name, depth + 1, masking);
        if (!d) continue;
      } else {
        if (["rect", "circle", "ellipse"].includes(tag)) {
          const rect = tag === "rect";
          const w = rect ? n("width") : 2 * n(tag === "circle" ? "r" : "rx");
          const h = rect ? n("height") : 2 * n(tag === "circle" ? "r" : "ry");
          if (!(w > 0 && h > 0)) continue;
          x = rect ? n("x") : n("cx") - w / 2;
          y = rect ? n("y") : n("cy") - h / 2;
          const kind = rect ? "rect" : "ellipse",
            radius = rect ? n("rx") : 0;
          d = {
            kind,
            w,
            h,
            radius,
            left: 0,
            top: 0,
            art: [[kind, 0, 0, w, h, "", radius]],
          };
        } else if (tag === "path") d = vector(el.getAttribute("d"), warnings);
        else if (tag === "line")
          d = vector(
            "M" + n("x1") + "," + n("y1") + "L" + n("x2") + "," + n("y2"),
            warnings,
          );
        else if (tag === "polygon" || tag === "polyline")
          d = vector(
            "M" + el.getAttribute("points") + (tag === "polygon" ? "Z" : ""),
            warnings,
          );
        else if (tag === "text") {
          x = n("x");
          const size = parseFloat(s["font-size"] ?? 16);
          const text = el.textContent;
          y = n("y") - size;
          d = {
            field: "output",
            canvasText: true,
            text,
            mode: "multiline",
            font: JSON.stringify(s["font-family"] ?? "Arial") + ", sans-serif",
            size,
            weight: s["font-weight"] ?? "400",
            align: "left",
            w: Math.max(size, size * text.length),
            h: 1.5 * size,
            left: 0,
            top: 0,
          };
          warnings.add("text metrics approximated");
        } else {
          warnings.add("skipped " + tag);
          continue;
        }
        if (!masking) count++;
        const fill = s.fill ?? "black";
        const ref = fill.match(/^url\(#([\w.:-]+)\)$/);
        if (ref) {
          gradient(ref[1], d, x, y);
          d.fillOpacity = limit(unit(s["fill-opacity"] ?? 1));
        } else {
          const solid = paint(
            fill === "none" ? "transparent" : fill,
            s["fill-opacity"],
          );
          d.fill = solid.color;
          d.fillOpacity = solid.alpha;
        }
        if (d.canvasText) d.ink = d.fill;
        else d.art[0][5] = d.fill;
        if (s.stroke && s.stroke !== "none") {
          const ink = paint(s.stroke, s["stroke-opacity"]);
          d.lineColor = ink.color;
          d.lineOpacity = ink.alpha;
          d.outline = parseFloat(s["stroke-width"] ?? 1);
          d.lineCap = s["stroke-linecap"] ?? "butt";
          d.lineJoin = s["stroke-linejoin"] ?? "miter";
        }
      }
      const local = transform(el.getAttribute("transform"));
      const m = local.translate(x, y);
      const p = add(d, name, m, limit(unit(s.opacity)));
      // SVG clip paths live in the user space of the referencing element.
      // They become editable sibling masks. Never expand recursive uses.
      if (s["clip-path"] && !masking) {
        const key = s["clip-path"].slice(5, -1);
        const cut = xml.getElementById(key);
        if (
          cut?.localName === "clipPath" &&
          cut.getAttribute("clipPathUnits") !== "objectBoundingBox"
        ) {
          if (!masks.has(key)) {
            let geometry = cut;
            const use = cut.firstElementChild;
            if (use?.localName === "use") {
              const ref = xml.getElementById(
                (
                  use.getAttribute("href") ?? use.getAttribute("xlink:href")
                ).slice(1),
              );
              if (
                ref &&
                ["path", "rect", "circle", "ellipse", "polygon"].includes(
                  ref.localName,
                )
              )
                geometry = { children: [ref] };
            }
            masks.set(
              key,
              group(geometry, {}, folder + "/Masks", depth + 1, true),
            );
          }
          const mask = masks.get(key);
          if (mask)
            p.mask = add(
              mask,
              key,
              local.multiply(transform(cut.getAttribute("transform"))),
              1,
            ).name;
        }
        if (!p.mask) warnings.add("unsupported clipping path");
      }
      for (const x of [d.left, d.left + d.w])
        for (const y of [d.top, d.top + d.h])
          points.push(m.transformPoint({ x, y }));
    }
    if (children.length) return { children, ...bounds(points) };
  }
  const root = group(svg, appearance(svg), title, 0);
  if (!root) throw Error("No supported artwork in the SVG.");
  const box = svg.getAttribute("viewBox");
  if (box) {
    const [left, top, w, h] = parts(box);
    const extent = (key, v) => {
      const attr = svg.getAttribute(key);
      return attr && !attr.endsWith("%") ? parseFloat(attr) : v;
    };
    const width = extent("width", w),
      height = extent("height", h);
    const scale = Math.min(width / w, height / h);
    for (const p of root.children) {
      p.x = (p.x - left) * scale + (width - w * scale) / 2;
      p.y = (p.y - top) * scale + (height - h * scale) / 2;
      p.scaleX *= scale;
      p.scaleY *= scale;
    }
    Object.assign(root, { w: width, h: height, left: 0, top: 0 });
  }
  const id = "drawing" + crypto.randomUUID().slice(0, 10);
  defs[id] = { ...root, frames: 1, title };
  JSON.stringify(defs, (_, v) => {
    if (typeof v === "number" && (!Number.isFinite(v) || Math.abs(v) > 1e7))
      throw Error("Invalid SVG dimensions.");
    return v;
  });
  return { id, defs, count, warnings: [...warnings] };
}
