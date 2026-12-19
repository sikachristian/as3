import { clone } from "./project-chooser.js";
import { primitivePath } from "./primitives.js";
import { pose, placementMatrix } from "./player.js";

export function createPrimitiveEditor(
  session,
  {
    button,
    field,
    move,
    options,
    refresh,
    point,
    checkpoint,
    widthOutline,
    pullNodes,
  },
) {
  // Keep primitive parameters editable while storing ordinary vector paths for
  // masks, playback and conversion. Positive radii round out, negative ones cut in.
  const primitiveDefaults = new Map();
  // One set of vertices drives the draft polygon, final path and inspector.

  function polyGeometry({ style, sides, pointSize }, phase) {
    sides = Math.max(3, Math.min(32, Math.round(sides)));
    const count = style === "star" ? 2 * sides : sides;
    const points = Array.from({ length: count }, (_, i) => {
      const t = (phase * Math.PI) / 180 + (i * 2 * Math.PI) / count;
      const r = style === "star" && i % 2 ? pointSize : 1;
      return [r * Math.cos(t), r * Math.sin(t)];
    });
    const xs = points.map(([x]) => x),
      ys = points.map(([, y]) => y);
    const left = Math.min(...xs),
      top = Math.min(...ys);
    return {
      points,
      left,
      top,
      width: Math.max(...xs) - left,
      height: Math.max(...ys) - top,
    };
  }
  function polyControls(d, p) {
    function change(key, value) {
      const next = { ...d, [key]: value };
      if (p) {
        // Preserve the drag center, including when an odd number of sides
        // changes the distance from the center to the bounding box.
        const before = polyGeometry(d, d.phase),
          after = polyGeometry(next, next.phase);
        const rx = d.w / before.width,
          ry = d.h / before.height;
        const pos = pose(p, session.frame);
        const delta = placementMatrix(pos, p).transformPoint({
          x: rx * (after.left - before.left),
          y: ry * (after.top - before.top),
          w: 0,
        });
        move(p, pos.x + delta.x, pos.y + delta.y);
        d.w = rx * after.width;
        d.h = ry * after.height;
        Object.assign(session.polyTool, {
          style: next.style,
          sides: next.sides,
          pointSize: next.pointSize,
        });
      }
      d[key] = value;
      if (p) updateArt(d);
    }
    options(
      "PolyStar style",
      d.style,
      { polygon: "Polygon", star: "Star" },
      (v) => change("style", v),
    );
    const sides = field(
      "Number of sides",
      d.sides,
      (n) => change("sides", Math.max(3, Math.min(32, Math.round(n)))),
      "number",
    );
    Object.assign(sides, { min: 3, max: 32 });
    if (d.style === "star") {
      const depth = field(
        "Star point size",
        d.pointSize,
        (v) => change("pointSize", Math.max(0, Math.min(1, v))),
        "number",
      );
      Object.assign(depth, { min: 0, max: 1, step: 0.01 });
    }
    if (p)
      field(
        "First point angle",
        d.phase,
        (n) => change("phase", n % 360),
        "number",
      );
  }
  function polyBox(e) {
    const { x, y } = point(e);
    const radius = Math.max(
      4,
      Math.hypot(x - session.drag.x, y - session.drag.y),
    );
    const phase =
      (Math.atan2(y - session.drag.y, x - session.drag.x) * 180) / Math.PI;
    const { points, left, top, width, height } = polyGeometry(
      session.polyTool,
      phase,
    );
    return {
      x: session.drag.x + left * radius,
      y: session.drag.y + top * radius,
      w: width * radius,
      h: height * radius,
      phase,
      preview: points
        .map(([u, v]) => [
          session.drag.x + u * radius,
          session.drag.y + v * radius,
        ])
        .join(" "),
    };
  }
  function primitiveSvg(d) {
    if (d.kind === "polystar") {
      const { points, left, top, width, height } = polyGeometry(d, d.phase);
      return (
        "M" +
        points
          .map(([x, y]) => [
            ((x - left) * d.w) / width,
            ((y - top) * d.h) / height,
          ])
          .join("L") +
        "Z"
      );
    }
    return primitivePath(d);
  }
  function primitiveControls(box, d) {
    const rect = d.kind === "rect";
    const store = () => {
      const params = rect
        ? { corners: d.corners, independent: d.independent }
        : { oval: d.oval, openPath: d.openPath };
      primitiveDefaults.set(d.kind, clone(params));
      updateArt(d);
    };
    if (rect) {
      const corners = d.corners ?? Array(4).fill(d.radius ?? 0);
      const names = d.independent
        ? ["Top left", "Top right", "Bottom right", "Bottom left"]
        : ["Corner radius"];
      names.forEach((name, i) =>
        field(
          name,
          corners[i],
          (n) => {
            if (d.independent) corners[i] = n;
            else corners.fill(n);
            d.corners = corners;
            store();
          },
          "number",
        ),
      );
      button(box, d.independent ? "Lock corners" : "Unlock corners", () => {
        checkpoint("Toggle corner lock");
        d.independent = !d.independent;
        d.corners = d.independent ? corners : corners.fill(corners[0]);
        store();
        refresh();
      });
    } else {
      const oval = d.oval ?? { start: 0, end: 360, inner: 0 };
      for (const [key, title, max] of [
        ["start", "Start angle", 360],
        ["end", "End angle", 360],
        ["inner", "Inner radius %", 99],
      ])
        field(
          title,
          oval[key],
          (n) => {
            oval[key] = Math.max(0, Math.min(max, n));
            d.oval = oval;
            store();
          },
          "number",
        );
      button(box, d.openPath ? "Close path" : "Open path", () => {
        checkpoint("Open or close oval");
        d.oval = oval;
        d.openPath = !d.openPath;
        if (d.openPath && !d.outline) d.outline = 1;
        store();
        refresh();
      });
    }
    button(box, "Reset primitive", () => {
      checkpoint("Reset primitive");
      if (d.primitiveSize) [d.w, d.h] = d.primitiveSize;
      delete d.primitiveSize;
      delete d.corners;
      delete d.independent;
      delete d.radius;
      delete d.oval;
      delete d.openPath;
      primitiveDefaults.delete(d.kind);
      updateArt(d);
      refresh();
    });
    button(box, "Convert to path", () => {
      checkpoint("Convert to path");
      const nodes = pullNodes(d);
      if (nodes) {
        d.anchors = nodes;
        d.penClosed = true;
      }
      if (rect) d.corners ??= Array(4).fill(d.radius ?? 0);
      else d.oval ??= { start: 0, end: 360, inner: 0 };
      updateArt(d);
      d.kind = "path";
      delete d.primitiveSize;
      delete d.radius;
      delete d.corners;
      delete d.independent;
      delete d.oval;
      refresh();
    });
  }
  function updateArt(d) {
    if (d.kind === "path") d.art[0][5] = d.fill;
    if (d.corners || d.oval || d.kind === "polystar") {
      d.art = [["vector", 0, 0, d.w, d.h, d.fill, primitiveSvg(d)]];
      return;
    }
    if (d.combined) {
      let start = 0;
      d.art = d.combined.map(({ count, fill, stroke, ink }) => {
        const loops = d.polygons.slice(start, start + count);
        start += count;
        return [
          "paint",
          0,
          0,
          loops.map((poly) => poly.map(([x, y]) => [x * d.w, y * d.h])),
          0,
          fill,
          stroke,
          ink,
        ];
      });
      return;
    }
    if (d.kind === "paint")
      d.art = [
        [
          "paint",
          0,
          0,
          d.polygons.map((poly) => poly.map(([a, b]) => [a * d.w, b * d.h])),
          0,
          d.fill + (d.traceAlpha ?? ""),
        ],
      ];
    if (d.kind === "rect" || d.kind === "ellipse")
      d.art = [[d.kind, 0, 0, d.w, d.h, d.fill, d.radius ?? 0]];
    if (d.points && d.profile === "custom") {
      d.art = [["paint", 0, 0, [widthOutline(d)], 0, d.fill]];
      return;
    }
    if (d.points)
      d.art = [
        [
          "stroke",
          0,
          0,
          d.points.map(([x, y]) => [x * d.w, y * d.h]),
          d.stroke,
          d.fill,
          0,
          d.profile,
          d.samples,
          d.quadratic,
          !!d.pencilMode && !d.quadratic,
        ],
      ];
    if (d.kind === "circle")
      d.art = [["circle", d.w / 2, d.w / 2, d.w / 2, d.fill]];
  }
  return {
    primitiveDefaults,
    polyGeometry,
    polyControls,
    polyBox,
    primitiveSvg,
    primitiveControls,
    updateArt,
  };
}
