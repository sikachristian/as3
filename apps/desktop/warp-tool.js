export function createWarpTool(
  session,
  {
    clone,
    checkpoint,
    roundedTransform,
    button,
    updateArt,
    assetRefs,
    refresh,
    drawingContours,
  },
) {
  function warpAllowed(p, d) {
    return (
      ["rect", "ellipse", "circle", "path", "polystar", "paint"].includes(
        d.kind,
      ) &&
      d.w > 0 &&
      d.h > 0 &&
      d.fill &&
      !d.openPath &&
      (d.kind !== "path" ||
        d.art[0][6].split(/(?=M)/).every((path) => /z\s*$/i.test(path))) &&
      !d.gradient &&
      !d.bitmapFill &&
      !d.brushClip &&
      !d.combined &&
      !d.traced &&
      !p.erasures &&
      !p.keys
    );
  }
  function warpDefinition(d) {
    if (d.warp) return d.warp;
    const x = d.left ?? 0,
      y = d.top ?? 0;
    const corners = [
      [x, y],
      [x + d.w, y],
      [x + d.w, y + d.h],
      [x, y + d.h],
    ];
    const controls = corners.flatMap((a, i) =>
      [0, 1, 2].map((j) =>
        a.map((v, k) => v + ((corners[(i + 1) % 4][k] - v) * j) / 3),
      ),
    );
    return { original: d, controls };
  }
  function warpOutline(source, controls) {
    const loops =
      source.kind === "paint" ? source.art[0][3] : drawingContours(source);
    const x = source.left ?? 0,
      y = source.top ?? 0;
    function cubic(i, t, k) {
      const a = 1 - t;
      return (
        a * a * a * controls[i][k] +
        3 * t * a * a * controls[i + 1][k] +
        3 * t * t * a * controls[i + 2][k] +
        t * t * t * controls[(i + 3) % 12][k]
      );
    }
    function map(u, v, k) {
      const top = cubic(0, u, k),
        right = cubic(3, v, k),
        bottom = cubic(6, 1 - u, k),
        left = cubic(9, 1 - v, k);
      const upper = (1 - u) * controls[0][k] + u * controls[3][k],
        lower = (1 - u) * controls[9][k] + u * controls[6][k];
      return roundedTransform(
        (1 - v) * (top - upper) +
          v * (bottom - lower) +
          (1 - u) * left +
          u * right,
      );
    }
    const points = loops.map((loop) =>
      loop.flatMap(([a, b], i) => {
        const [c, d] = loop[(i + 1) % loop.length];
        const count = Math.min(
          128,
          Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 3)),
        );
        return Array.from({ length: count }, (_, j) => {
          const u = (a + ((c - a) * j) / count - x) / source.w;
          const v = (b + ((d - b) * j) / count - y) / source.h;
          return [map(u, v, 0), map(u, v, 1)];
        });
      }),
    );
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const loop of points)
      for (const [a, b] of loop) {
        left = Math.min(left, a);
        top = Math.min(top, b);
        right = Math.max(right, a);
        bottom = Math.max(bottom, b);
      }
    const path = points.map((loop) => "M" + loop.join("L") + "Z").join("");
    return {
      path,
      left,
      top,
      w: Math.max(1, right - left),
      h: Math.max(1, bottom - top),
    };
  }
  function warpReplace(p, d) {
    if (assetRefs(p.symbol).length > 1)
      p.symbol = "warp" + crypto.randomUUID().slice(0, 8);
    session.scene.symbols[p.symbol] = d;
  }
  function warpSettings(box, p, d) {
    if (!warpAllowed(p, d)) return;
    for (const name of ["Distort", "Envelope"])
      button(
        box,
        name,
        () => {
          session.warpMode = session.warpMode === name ? "" : name;
          refresh();
        },
        session.warpMode === name,
      );
    if (d.warp)
      button(box, "Reset envelope", () => {
        checkpoint("Reset envelope");
        const source = clone(d.warp.original);
        for (const k of [
          "fill",
          "outline",
          "lineColor",
          "lineCap",
          "lineJoin",
          "lineScaleMode",
          "miterLimit",
          "pattern",
          "fillOpacity",
          "lineOpacity",
        ])
          source[k] = d[k];
        updateArt(source);
        warpReplace(p, source);
        refresh();
      });
  }
  function warpHandles(svg, p, d, m, inverse, grip) {
    const { original, controls } = warpDefinition(d);
    const at = controls.map(([x, y]) => m.transformPoint({ x, y }));
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    line.setAttribute(
      "points",
      [...at, at[0]].map(({ x, y }) => x + "," + y).join(" "),
    );
    svg.append(line);
    const edge = document.createElementNS(svg.namespaceURI, "path");
    edge.setAttribute("fill", "none");
    edge.setAttribute("stroke", "#ffbe51");
    edge.setAttribute(
      "d",
      "M" +
        [...at, at[0]]
          .map(({ x, y }, i) => (i === 1 ? "C" : " ") + x + "," + y)
          .join(""),
    );
    svg.append(edge);
    for (let i = 0; i < 12; i++) {
      const corner = i % 3 === 0;
      if (!corner && session.warpMode === "Distort") continue;
      const label = corner
        ? "Distort " + ["NW", "NE", "SE", "SW"][i / 3]
        : "Envelope handle " + i;
      grip(label, at[i], corner ? "#fff" : "#ffbe51", (pt) => {
        const target = inverse.transformPoint(pt);
        const next = clone(controls);
        next[i] = [target.x, target.y].map(roundedTransform);
        // Move neighboring tangents by the corner's linear contribution.
        // This keeps a straight edge straight, even across multiple drags.
        if (corner)
          for (const j of [-2, -1, 1, 2]) {
            const index = (i + j + 12) % 12;
            next[index] = controls[index].map(
              (value, k) =>
                value + (next[i][k] - controls[i][k]) * (1 - Math.abs(j) / 3),
            );
          }
        const { path, ...bounds } = warpOutline(original, next);
        const warped = {
          ...d,
          ...bounds,
          kind: "path",
          warp: { original, controls: next },
        };
        for (const k of [
          "anchors",
          "penClosed",
          "corners",
          "oval",
          "polygons",
          "radius",
          "primitiveSize",
        ])
          delete warped[k];
        warped.art = [["vector", 0, 0, warped.w, warped.h, d.fill, path]];
        warpReplace(p, warped);
      });
    }
  }
  return { warpAllowed, warpReplace, warpSettings, warpHandles };
}
