import {
  createPlayer,
  draw,
  gradientAxis,
  placementMatrix,
  shapePolygons,
  sliceRegions,
} from "./player.js";

const ns = "http://www.w3.org/2000/svg";
const matrix = ({ a, b, c, d, e, f }) =>
  "matrix(" + [a, b, c, d, e, f].map((n) => +n.toFixed(7)).join(" ") + ")";
const local = (clip) => placementMatrix(clip, clip.placement);
const polygons = (parts) =>
  parts.map((points) => "M" + points.join("L") + "Z").join("");
const oval = (x, y, w, h) => {
  const arc = "a" + w + "," + h + " 0 1 1 ";
  return "M" + (x + w) + "," + y + arc + -2 * w + ",0" + arc + 2 * w + ",0Z";
};

// Reuse the runtime's exact quadratic interpolation and pressure outlines.
function strokePath(op) {
  let path = "";
  // Canvas style changes don't alter the captured geometry.
  const ignoreStyle = () => {};
  const pen = {
    beginPath() {
      path = "";
    },
    moveTo(x, y) {
      path += "M" + x + "," + y;
    },
    lineTo(x, y) {
      path += "L" + x + "," + y;
    },
    quadraticCurveTo(...args) {
      path += "Q" + args.join(" ");
    },
    arc(x, y, r) {
      path += oval(x, y, r, r);
    },
    closePath() {
      path += "Z";
    },
    save: ignoreStyle,
    restore: ignoreStyle,
    stroke: ignoreStyle,
    fill: ignoreStyle,
  };
  draw(pen, op);
  return path;
}
function pathData(op) {
  const [kind, x, y, w, h, , value = 0] = op;
  if (kind === "vector") return value;
  if (kind === "paint") return polygons(w);
  if (kind === "stroke") return strokePath(op);
  if (kind === "circle") return oval(x, y, w, w);
  if (kind === "ellipse") return oval(x + w / 2, y + h / 2, w / 2, h / 2);
  const r = Math.min(value, w / 2, h / 2);
  if (!r) return `M${x} ${y}h${w}v${h}h${-w}Z`;
  const corner = `a${r},${r} 0 0 1 `;
  return [
    `M${x + r},${y}H${x + w - r}`,
    `${corner}${r},${r}V${y + h - r}`,
    `${corner}${-r},${r}H${x + r}`,
    `${corner}${-r},${-r}V${y + r}`,
    `${corner}${r},${-r}Z`,
  ].join("");
}
function operations(clip) {
  if (clip._shape)
    return [
      [
        "paint",
        0,
        0,
        shapePolygons(clip._shape, clip.def),
        0,
        clip._shape.fill,
      ],
    ];
  return clip.def.art ?? [];
}
function imageData(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  return canvas.toDataURL();
}

// The supplied scene is a disposable, script-free publication copy.
export async function svgFrame(scene, frame, images) {
  const player = await createPlayer({
    container: document.createElement("div"),
    images,
    project: { scene, link: ({ flash }) => flash.display.MovieClip },
  });
  try {
    // Seek independent nested instances by elapsed ticks, not by a wrapped parent frame.
    player.root.enter(frame);
    function seek(parent) {
      for (const child of parent.children) {
        const p = child.placement;
        if (!p.sync && !child.def.stateButton)
          child.enter(1 + (((p.start ?? 1) + frame - 2) % child.totalFrames));
        seek(child);
      }
    }
    seek(player.root);
    player.redraw();
    return serializeFrame(player.root, scene, frame);
  } finally {
    player.destroy();
  }
}
function serializeFrame(root, scene, frame) {
  const xml = document.implementation.createDocument(ns, "svg");
  const svg = xml.documentElement;
  const warnings = new Set();
  let serial = 0;
  const fresh = () => "art-" + ++serial;
  const attr = (node, attrs) => {
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  };
  const add = (parent, tag, attrs = {}) => {
    const node = xml.createElementNS(ns, tag);
    attr(node, attrs);
    parent.append(node);
    return node;
  };
  // Resolve colors through Canvas. Never put a user-supplied paint URL,
  // style sheet or external resource reference into the downloaded document.
  const palette = document.createElement("canvas").getContext("2d");
  function color(value) {
    palette.fillStyle = "#000000";
    palette.fillStyle = value;
    return palette.fillStyle;
  }
  attr(svg, {
    width: scene.width,
    height: scene.height,
    viewBox: [0, 0, scene.width, scene.height].join(" "),
  });
  add(svg, "title").textContent = "Frame " + frame;
  const desc = add(svg, "desc");
  const defs = add(svg, "defs");

  function gradient(radial, start, end, focal, stops, transform) {
    const id = fresh();
    const [x, y] = start,
      [u, v] = end;
    const node = add(defs, radial ? "radialGradient" : "linearGradient", {
      id,
      gradientUnits: "userSpaceOnUse",
      ...(radial
        ? {
            cx: x,
            cy: y,
            r: Math.hypot(u - x, v - y),
            fx: x + (u - x) * focal,
            fy: y + (v - y) * focal,
          }
        : { x1: x, y1: y, x2: u, y2: v }),
    });
    if (transform)
      node.setAttribute("gradientTransform", matrix(new DOMMatrix(transform)));
    for (const { offset, color: ink, alpha = 1 } of stops)
      add(node, "stop", {
        offset,
        "stop-color": color(ink),
        "stop-opacity": alpha,
      });
    return "url(#" + id + ")";
  }
  function paint(clip, d) {
    if (clip._tile) {
      const f = d.bitmapFill,
        id = fresh();
      const m = f.locked ? local(clip).inverse() : new DOMMatrix();
      m.translateSelf(f.x, f.y).rotateSelf(f.rotation).skewXSelf(f.skew);
      const pattern = add(defs, "pattern", {
        id,
        patternUnits: "userSpaceOnUse",
        width: f.w,
        height: f.h,
        patternTransform: matrix(m),
      });
      add(pattern, "image", {
        href: imageData(clip._tile),
        width: f.w,
        height: f.h,
        preserveAspectRatio: "none",
      });
      return "url(#" + id + ")";
    }
    if (!d.gradient) return;
    const [a, b] = gradientAxis(d);
    return gradient(
      d.gradient === "radial",
      a,
      b,
      d.gradientFocal ?? 0,
      d.gradientStops ?? [
        { offset: 0, color: clip._shape?.fill ?? d.fill },
        { offset: 1, color: d.endColor ?? "#ffffff" },
      ],
    );
  }
  // SVG clipPath takes geometry children directly. Flatten only the mask
  // matrices, keeping the drawing's named groups and transforms independent.
  function mask(parent, source) {
    const id = fresh();
    const clip = add(defs, "clipPath", { id, clipPathUnits: "userSpaceOnUse" });
    function visit(item, base) {
      if (item._shown === false) return;
      const transform = base.multiply(local(item));
      for (const op of operations(item)) {
        if (
          op[0] === "stroke" ||
          op[0] === "text" ||
          (op[0] === "vector" && (op[8] || item.def.openPath))
        )
          continue;
        add(clip, "path", { transform: matrix(transform), d: pathData(op) });
      }
      for (const child of item.children) visit(child, transform);
    }
    visit(source, new DOMMatrix());
    return add(parent, "g", { "clip-path": "url(#" + id + ")" });
  }
  function text(parent, d) {
    warnings.add(
      "Text stays editable and uses local fonts. Metrics and wrapping may differ.",
    );
    const w = d.w ?? scene.width * 0.22,
      h = d.h ?? scene.height * 0.15;
    const center = d.align === "center",
      right = d.align === "right";
    const x = center ? w / 2 : right ? w : 0;
    if (d.fill && !d.canvasText)
      add(parent, "rect", {
        width: w,
        height: h,
        fill: color(d.fill),
        rx: d.radius ?? 4,
      });
    const label = add(parent, "text", {
      fill: color(d.ink ?? "#fff"),
      "font-family": d.font ?? "system-ui",
      "font-size": d.size ?? 18,
      "font-weight": d.weight ?? 600,
      "letter-spacing": d.spacing ?? 0,
      "text-anchor": center ? "middle" : right ? "end" : "start",
      "dominant-baseline": "central",
      "xml:space": "preserve",
    });
    if (d.direction === "rtl") label.setAttribute("direction", "rtl");
    const lines = d.text.split("\n");
    lines.forEach(
      (line, i) =>
        (add(label, "tspan", {
          x,
          y: ((i + 0.5) * h) / lines.length,
        }).textContent = line),
    );
  }
  function stroke(d, clip, width) {
    const fields = {
      "stroke-width": width,
      "stroke-linecap": d.lineCap ?? "round",
      "stroke-linejoin": d.lineJoin ?? "round",
      "stroke-miterlimit": d.miterLimit ?? 3,
    };
    const mode = d.lineScaleMode ?? "normal";
    if (mode !== "normal") {
      const scale =
        mode === "horizontal"
          ? clip.scaleX
          : mode === "vertical"
            ? clip.scaleY
            : 1;
      fields["stroke-width"] = width * Math.abs(scale);
      fields["vector-effect"] = "non-scaling-stroke";
    }
    return fields;
  }
  function art(group, clip) {
    const style = clip._shape?.style;
    const d = style
      ? {
          ...clip.def,
          gradientAxis: undefined,
          gradientStops: undefined,
          gradientFocal: undefined,
          ...style,
        }
      : clip.def;
    const fill = paint(clip, d);
    const ops = operations(clip);
    const dash =
      d.pattern === "dash" ? "9 6" : d.pattern === "dot" ? "0.1 8" : "none";
    for (const op of ops) {
      const [kind, x, y, a, b, ink, , gradientInfo, pen] = op;
      if (kind === "text") {
        add(group, "text", {
          x,
          y,
          fill: color(ink),
          "font-family": "monospace",
          "font-weight": "bold",
          "font-size": a,
        }).textContent = b;
        continue;
      }
      const path = add(group, "path", {
        d: pathData(op),
        opacity: d.fillOpacity ?? 1,
      });
      let brush = fill ?? color(kind === "circle" ? b : ink);
      if (kind === "vector" && gradientInfo) {
        const { radial, stops, matrix, focal } = gradientInfo;
        const extent = 16384 / 20;
        brush = gradient(
          radial,
          [radial ? 0 : -extent, 0],
          [extent, 0],
          focal,
          stops.map(([offset, color]) => ({ offset, color })),
          matrix,
        );
      }
      if (kind === "vector" && pen)
        attr(path, {
          fill: "none",
          stroke: brush,
          "stroke-width": pen.weight,
          "stroke-linecap": pen.cap,
          "stroke-linejoin": pen.join,
          "stroke-miterlimit": pen.miter,
          "stroke-dasharray": pen.dash.join(" ") || "none",
        });
      else if (kind === "stroke" && !gradientInfo)
        attr(path, {
          fill: "none",
          stroke: brush,
          ...stroke(d, clip, b),
          "stroke-dasharray": dash,
        });
      else path.setAttribute("fill", d.openPath ? "none" : brush);
      if (d.outline && op === ops[0])
        add(group, "path", {
          d: path.getAttribute("d"),
          fill: "none",
          stroke: color(d.lineColor),
          ...stroke(d, clip, d.outline),
          "stroke-dasharray": dash,
          opacity: d.lineOpacity ?? 1,
        });
    }
  }
  function visit(parent, clip, sliced = false) {
    if (clip._shown === false || !clip.visible) return;
    const d = clip.def,
      p = clip.placement;
    if (clip.mask) parent = mask(parent, clip.mask);
    const name = p.layerName ?? clip.name;
    let group = add(parent, "g", {
      id: fresh(),
      transform: matrix(local(clip)),
      opacity: clip.alpha,
      "data-name": name,
    });
    add(group, "title").textContent = name;
    if (clip._colorEffect) {
      const id=fresh(), v=clip._colorEffect.values;
      const filter=add(defs,"filter",{id,"color-interpolation-filters":"sRGB"});
      const transfer=add(filter,"feComponentTransfer");
      for(const [i,ch] of [..."RGBA"].entries())
        add(transfer,"feFunc"+ch,{type:"linear",slope:v[i]/100,intercept:v[i+4]/255});
      if (v[7]>0) warnings.add("Positive alpha offsets may reveal transparent bounds.");
      group.setAttribute("filter","url(#"+id+")");
    }
    const cells = !sliced && sliceRegions(clip);
    if (cells) {
      // Keep a single editable source. Each clipped use references it.
      const id = fresh();
      for (const { x, y, width, height, a, d, e, f } of cells) {
        const cut = fresh();
        add(add(defs, "clipPath", { id: cut }), "rect", {
          x,
          y,
          width,
          height,
        });
        const cell = add(group, "g", { "clip-path": "url(#" + cut + ")" });
        add(cell, "use", {
          href: "#" + id,
          transform: matrix({ a, b: 0, c: 0, d, e, f }),
        });
      }
      group = add(defs, "g", { id });
    }
    for (const [active, issue] of [
      [p.perspective, "3D rotation and depth are omitted."],
      [p.effect, "Filters are omitted."],
      [p.blendMode && p.blendMode !== "normal", "Blend modes are omitted."],
      [p.erasures, "Eraser cuts are omitted."],
      [d.brushClip, "Brush clipping is omitted."],
      [clip._mesh || clip._covered, "Skins use undeformed artwork."],
      [d.button || d.field === "input", "Interactive controls are omitted."],
    ])
      if (active) warnings.add(issue);
    if (clip.bitmap)
      add(group, "image", {
        href: imageData(clip.bitmap),
        width: d.w,
        height: d.h,
        preserveAspectRatio: "none",
        "image-rendering": d.smoothing === false ? "pixelated" : "auto",
      });
    art(group, clip);
    if (d.canvasText || d.field === "output") text(group, d);
    const masks = new Set(clip.children.map((c) => c.mask));
    for (const child of clip.children)
      if (!masks.has(child)) visit(group, child, sliced || !!cells);
  }
  visit(svg, root);
  const warning = [...warnings].join(" ");
  desc.textContent =
    "Static artwork only. Animation, scripts and sound are not embedded. " +
    warning;
  const source = new XMLSerializer().serializeToString(xml);
  return { source, warning };
}
