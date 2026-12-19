export function placementMatrix(v, p) {
  const px = p.pivotX ?? 0,
    py = p.pivotY ?? 0;
  const matrix = new DOMMatrix()
    .translateSelf(v.x + px, v.y + py)
    .rotateSelf(v.rotation)
    .scaleSelf(v.scaleX, v.scaleY);
  // Compose local X then Y shear. X alone preserves the decomposition
  // used by imported FLA files. Keep the registration translation last.
  const x = v.shearX ?? p.shearX,
    y = v.shearY ?? p.shearY;
  if (Number.isFinite(x)) {
    matrix.c += matrix.a * x;
    matrix.d += matrix.b * x;
  }
  if (Number.isFinite(y)) {
    matrix.a += matrix.c * y;
    matrix.b += matrix.d * y;
  }
  return matrix.translateSelf(-px, -py);
}
// Source margins are local pixels, independent of the keyframe's scale.
// Map each source interval into pre-transform coordinates so pivots,
// reflections and rotation still come from the ordinary placement matrix.
export function sliceRegions(clip) {
  const margins = clip.placement.scale9;
  if (!margins || !clip.scaleX || !clip.scaleY) return null;
  const d = clip.def;
  if (!(d.w >= 3 && d.h >= 3)) return null;
  function axis(start, size, scale, a, b) {
    // A smaller replacement must retain a nonempty source center.
    const fit = Math.min(1, (size - 1) / (a + b));
    a *= fit;
    b *= fit;
    const stretch = Math.min(1 / Math.abs(scale), size / (a + b));
    const end = start + size;
    const source = [start, start + a, end - b, end];
    const dest = [start, start + a * stretch, end - b * stretch, end];
    return [0, 1, 2].map((i) => {
      const length = dest[i + 1] - dest[i];
      const factor = length / (source[i + 1] - source[i]);
      return {
        start: dest[i],
        length,
        factor,
        offset: dest[i] - source[i] * factor,
      };
    });
  }
  const cols = axis(d.left ?? 0, d.w, clip.scaleX, margins[0], margins[2]);
  const rows = axis(d.top ?? 0, d.h, clip.scaleY, margins[1], margins[3]);
  const cells = [];
  for (const col of cols)
    for (const row of rows) {
      if (col.length <= 1e-9 || row.length <= 1e-9) continue;
      cells.push({
        x: col.start,
        y: row.start,
        width: col.length,
        height: row.length,
        a: col.factor,
        d: row.factor,
        e: col.offset,
        f: row.offset,
      });
    }
  return cells;
}
// A contour samples equal rays around the center so corresponding points stay aligned.
export function contour(kind) {
  return Array.from({ length: 96 }, (_, i) => {
    const angle = (i * Math.PI) / 48;
    const x = Math.cos(angle),
      y = Math.sin(angle);
    const r =
      kind === "rect"
        ? Math.max(Math.abs(x), Math.abs(y))
        : kind === "diamond"
          ? Math.abs(x) + Math.abs(y)
          : 1;
    return [(x / r + 1) / 2, (y / r + 1) / 2];
  });
}
// A centered cutout uses the opposite winding, including in clip masks and
// Stage hit testing. The original contour indices stay stable for hints.
export function shapePolygons(shape, d) {
  const outer = shape.points.map(([x, y]) => [x * d.w, y * d.h]);
  if (!shape.hole) return [outer];
  const inner = shape.points.map(([x, y]) => [
    (0.5 + (x - 0.5) * shape.hole) * d.w,
    (0.5 + (y - 0.5) * shape.hole) * d.h,
  ]);
  return [outer, inner.reverse()];
}
function shapePath(clip) {
  return paintPath(shapePolygons(clip._shape, clip.def));
}
// A sampled axis is stored in local coordinates so the fill travels with its shape.
export function gradientAxis(d) {
  if (d.gradientAxis) return d.gradientAxis;
  const x = d.w / 2,
    y = d.h / 2;
  if (d.gradient === "radial")
    return [
      [x, y],
      [x + Math.max(x, y), y],
    ];
  const angle = ((d.angle ?? 0) * Math.PI) / 180;
  const dx = Math.cos(angle),
    dy = Math.sin(angle),
    extent = Math.abs(dx) * x + Math.abs(dy) * y;
  return [
    [x - dx * extent, y - dy * extent],
    [x + dx * extent, y + dy * extent],
  ];
}
function gradient(ctx, d, start) {
  const [[x, y], [u, v]] = gradientAxis(d);
  const focal = d.gradientFocal ?? 0;
  const fill =
    d.gradient === "radial"
      ? ctx.createRadialGradient(
          x + (u - x) * focal,
          y + (v - y) * focal,
          0,
          x,
          y,
          Math.hypot(u - x, v - y),
        )
      : ctx.createLinearGradient(x, y, u, v);
  if (d.gradientStops) {
    for (const { offset, color, alpha } of d.gradientStops) {
      const opacity = Math.round((alpha ?? 1) * 255)
        .toString(16)
        .padStart(2, "0");
      // The drawing panel stores hex. Imported art can use CSS color names.
      const value = /^#[a-f0-9]{6}$/i.test(color)
        ? color + opacity
        : "color-mix(in srgb, " +
          color +
          " " +
          (alpha ?? 1) * 100 +
          "%, transparent)";
      fill.addColorStop(offset, value);
    }
  } else {
    fill.addColorStop(0, start);
    fill.addColorStop(1, d.endColor ?? "#ffffff");
  }
  return fill;
}
function bitmapPaint(ctx, clip) {
  const f = clip.def.bitmapFill;
  const image = clip._tile;
  const pattern = ctx.createPattern(image, "repeat");
  // Locked coordinates belong to the timeline, before the object's local transform.
  const matrix = f.locked
    ? placementMatrix(clip, clip.placement).inverse()
    : new DOMMatrix();
  matrix
    .translateSelf(f.x, f.y)
    .rotateSelf(f.rotation)
    .skewXSelf(f.skew)
    .scaleSelf(f.w / image.width, f.h / image.height);
  pattern.setTransform(matrix);
  return pattern;
}
export function brushBoundary({ art, matrix }) {
  const path = maskPath({
    def: { art },
    children: [],
    graphics: { paths: [] },
    placement: {},
    x: 0,
    y: 0,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
  });
  const result = new Path2D();
  result.addPath(path, new DOMMatrix(matrix));
  return result;
}
// Each sweep polygon cuts the previous clip independently. A single even-odd
// path would paint overlapping eraser samples back in.
function cutArtwork(ctx, cuts, part, d) {
  for (const cut of cuts) {
    if (cut.part !== "normal" && cut.part !== part) continue;
    if (!cut.polygons.length) ctx.clip(new Path2D());
    for (const poly of cut.polygons) {
      const hole = paintPath([poly.map(([u, v]) => [u * d.w, v * d.h])]);
      hole.rect(-1e6, -1e6, 2e6, 2e6);
      ctx.clip(hole, "evenodd");
    }
  }
}
export function probeArtwork(ctx, def, placement, part) {
  artwork(
    ctx,
    {
      def,
      placement,
      _shape: placement.shape,
      scaleX: placement.scaleX,
      scaleY: placement.scaleY,
    },
    part,
  );
}
function artwork(ctx, clip, part = "normal", paths) {
  const style = clip._shape?.style;
  const d = style
    ? {
        ...clip.def,
        gradientAxis: undefined,
        gradientStops: undefined,
        gradientFocal: undefined,
        gradient: style.gradient,
        endColor: style.endColor,
        angle: style.angle,
        outline: style.outline,
        lineColor: style.lineColor,
      }
    : clip.def;
  if (d.brushClip) {
    ctx.save();
    ctx.clip(brushBoundary(d.brushClip));
    for (const parent of d.brushClip.parents ?? [])
      ctx.clip(brushBoundary(parent));
  }
  const paint = clip._tile
    ? bitmapPaint(ctx, clip)
    : d.gradient
      ? gradient(ctx, d, clip._shape?.fill ?? d.fill)
      : undefined;
  if (d.pattern === "dash") ctx.setLineDash([9, 6]);
  if (d.pattern === "dot") ctx.setLineDash([0.1, 8]);
  const cuts = clip.placement?.erasures;
  // Inherit the parent alpha without crossing the canvas API for opaque art.
  const fillAlpha = d.fillOpacity ?? 1;
  const lineAlpha = d.lineOpacity ?? 1;
  const baseOpacity = fillAlpha !== 1 || lineAlpha !== 1 ? ctx.globalAlpha : 1;
  if (fillAlpha !== 1) ctx.globalAlpha = baseOpacity * fillAlpha;
  const outlineOnly = part === "lines" && !d.points;
  if (cuts || outlineOnly) {
    ctx.save();
    if (cuts) cutArtwork(ctx, cuts, d.points ? "lines" : "fills", d);
    if (outlineOnly) ctx.globalAlpha = 0;
  }
  let path;
  if (clip._shape) {
    ctx.fillStyle = paint ?? clip._shape.fill;
    path = shapePath(clip);
    ctx.fill(path);
  } else if (d.openPath) {
    path = vectorPath(d.art[0]);
  } else {
    for (const shape of d.art ?? [])
      drawOperation(ctx, shape, paint, clip, paths);
  }
  if (cuts || outlineOnly) ctx.restore();
  if (fillAlpha !== 1) ctx.globalAlpha = baseOpacity;
  if (d.outline && part !== "fills") {
    if (lineAlpha !== 1) ctx.globalAlpha = baseOpacity * lineAlpha;
    if (cuts) {
      ctx.save();
      cutArtwork(ctx, cuts, "lines", d);
    }
    ctx.strokeStyle = d.lineColor ?? "#000000";
    if (!path && d.art?.[0]?.[0] === "vector") path = vectorPath(d.art[0]);
    strokeArtwork(ctx, clip, d.outline, path);
    if (cuts) ctx.restore();
    if (lineAlpha !== 1) ctx.globalAlpha = baseOpacity;
  }
  if (d.pattern) ctx.setLineDash([]);
  if (d.brushClip) ctx.restore();
}
function maskPath(mask, wire = false) {
  const path = new Path2D();
  if (mask._shown === false) return path;
  if (mask._shape) path.addPath(shapePath(mask));
  else
    for (const op of mask.def.art ?? []) {
      const [kind, x, y, a, b, , radius = 0, , pen] = op;
      if (wire && kind === "stroke") {
        path.moveTo(...a[0]);
        for (const pt of a) path.lineTo(...pt);
      }
      if (kind === "vector" && ((!pen && !mask.def.openPath) || wire))
        path.addPath(vectorPath(op));
      if (kind === "paint") path.addPath(cachedPaintPath(a));
      if (kind === "rect") path.roundRect(x, y, a, b, radius);
      if (kind === "circle") {
        path.moveTo(x + a, y);
        path.arc(x, y, a, 0, 2 * Math.PI);
      }
      if (kind === "ellipse") {
        path.moveTo(x + a, y + b / 2);
        path.ellipse(x + a / 2, y + b / 2, a / 2, b / 2, 0, 0, 2 * Math.PI);
      }
    }
  // A graphic mask may contain a synchronized timeline of nested shapes.
  for (const child of mask.children) {
    if (child._shown !== false && child.visible)
      path.addPath(maskPath(child, wire));
  }
  if (wire && (mask.bitmap || mask.button))
    path.rect(0, 0, mask.def.w, mask.def.h);
  for (const item of mask.graphics.paths)
    if (item.fill) path.addPath(item.path);
  const result = new Path2D();
  result.addPath(path, placementMatrix(mask, mask.placement));
  return result;
}
function inkStroke(ctx, points, width, profile, samples) {
  let distance = 0;
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i],
      prev = points[i - 1];
    distance += Math.hypot(x - prev[0], y - prev[1]);
    lengths.push(distance);
  }
  function radius(i, t) {
    if (profile === "taper") return (width * (1 - 0.95 * t)) / 2;
    if (profile === "brush")
      return (width * (0.05 + 0.95 * Math.sin(t * Math.PI))) / 2;
    const [strength, tilt] = samples[i];
    return (
      (width * Math.max(0.05, strength) * (profile === "tilt" ? 1 + tilt : 1)) /
      2
    );
  }
  ctx.beginPath();
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [u, v] = points[i];
    const length = lengths[i] - lengths[i - 1];
    const count = Math.min(512, Math.max(1, Math.ceil(length / 3)));
    const angle = Math.atan2(v - y, u - x);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    for (let j = 0; j <= count; j++) {
      const f = j / count,
        t = (lengths[i - 1] + length * f) / (distance || 1);
      const size = radius(i - 1, t) * (1 - f) + radius(i, t) * f;
      const a = x + f * (u - x),
        b = y + f * (v - y);
      ctx.moveTo(a + size, b);
      ctx.arc(a, b, size, 0, 2 * Math.PI);
      if (j) {
        const a0 = a - (u - x) / count,
          b0 = b - (v - y) / count;
        const dx = sin * size,
          dy = -cos * size;
        ctx.moveTo(a0 + dx, b0 + dy);
        ctx.lineTo(a + dx, b + dy);
        ctx.lineTo(a - dx, b - dy);
        ctx.lineTo(a0 - dx, b0 - dy);
        ctx.closePath();
      }
    }
  }
  ctx.fill();
}
export function paintPath(polys) {
  const path = new Path2D();
  for (const poly of polys) {
    path.moveTo(...poly[0]);
    for (let i = 1; i < poly.length; i++) path.lineTo(...poly[i]);
    path.closePath();
  }
  return path;
}
// Brush strokes can have thousands of vertices. Keep the public paintPath
// result mutable and private to its caller. Only cache internal draw paths.
// Compare coordinates and polygon boundaries because edits can happen in place.
const paintPaths = new WeakMap();
function unchanged(polys, snapshot) {
  let i = 0;
  for (const poly of polys) {
    if (snapshot[i++] !== poly.length) return false;
    for (const point of poly)
      if (snapshot[i++] !== point[0] || snapshot[i++] !== point[1]) return false;
  }
  return i === snapshot.length;
}
function cachedPaintPath(polys) {
  const cached = paintPaths.get(polys);
  if (cached && unchanged(polys, cached.snapshot)) return cached.path;
  let size = polys.length;
  for (const poly of polys) size += 2 * poly.length;
  const snapshot = new Float64Array(size);
  let i = 0;
  for (const poly of polys) {
    snapshot[i++] = poly.length;
    for (const point of poly) {
      snapshot[i++] = point[0];
      snapshot[i++] = point[1];
    }
  }
  const path = paintPath(polys);
  paintPaths.set(polys, { snapshot, path });
  return path;
}

// Reuse local geometry across redraws, independently of color, opacity
// and the current instance transform. Compare scalar coordinates because
// editing tools can mutate the operation in place.
const primitivePaths = new WeakMap();
function primitivePath(op, circle) {
  const kind = op[0], x = op[1], y = op[2], size = op[3];
  const height = circle ? 0 : op[4];
  const radius = circle ? 0 : op[6];
  const cached = primitivePaths.get(op);
  if (
    cached && cached.kind === kind && cached.x === x && cached.y === y &&
    cached.size === size && cached.height === height &&
    cached.radius === radius
  ) return cached.path;
  const path = new Path2D();
  if (circle) path.arc(x, y, size, 0, Math.PI * 2);
  else path.roundRect(x, y, size, height, radius);
  // Canvas also accepts mutable per-corner arrays and point objects.
  if (typeof radius === "number")
    primitivePaths.set(op, { kind, x, y, size, height, radius, path });
  return path;
}

const vectorPaths = new WeakMap();
function vectorPath(op) {
  const svg = op[6];
  let cached = vectorPaths.get(op);
  if (!cached || cached.svg !== svg) {
    cached = { svg, path: new Path2D(svg) };
    vectorPaths.set(op, cached);
  }
  return cached.path;
}
// SWF gradients span ±16384 twips. Draw in gradient space so affine
// transformations preserve the focal point, elliptical axes and skew.
function drawVector(ctx, op) {
  const path = vectorPath(op);
  const gradient = op[7], pen = op[8];
  if (pen) {
    ctx.save();
    ctx.lineWidth = pen.weight;
    ctx.lineCap = pen.cap;
    ctx.lineJoin = pen.join;
    ctx.miterLimit = pen.miter;
    ctx.setLineDash(pen.dash);
    ctx.strokeStyle = ctx.fillStyle;
    ctx.stroke(path);
    ctx.restore();
    return;
  }
  if (!gradient) return ctx.fill(path);
  const { matrix, stops, radial, focal } = gradient;
  const extent = 16384 / 20;
  const brush = radial
    ? ctx.createRadialGradient(focal * extent, 0, 0, 0, 0, extent)
    : ctx.createLinearGradient(-extent, 0, extent, 0);
  for (const [offset, color] of stops) brush.addColorStop(offset, color);
  const local = new Path2D();
  local.addPath(path, new DOMMatrix(matrix).inverse());
  ctx.save();
  ctx.transform(...matrix);
  ctx.fillStyle = brush;
  ctx.fill(local);
  ctx.restore();
}
// The current canvas path already includes the instance transform. Path2D
// is transformed at stroke time, so compensate its coordinates explicitly
// when removing the instance scales from the pen.
function strokeArtwork(ctx, clip, width, path) {
  const d = clip?.def ?? {};
  const mode = d.lineScaleMode ?? "normal";
  ctx.save();
  ctx.lineCap = d.lineCap ?? "round";
  ctx.lineJoin = d.lineJoin ?? "round";
  ctx.miterLimit = d.miterLimit ?? 3;
  if (mode !== "normal") {
    const x = Math.abs(clip.scaleX ?? 1),
      y = Math.abs(clip.scaleY ?? 1);
    if (!x || !y) {
      ctx.restore();
      return;
    }
    if (mode === "horizontal") width *= x;
    if (mode === "vertical") width *= y;
    if (path) {
      const projected = new Path2D();
      projected.addPath(path, new DOMMatrix().scale(x, y));
      path = projected;
    }
    ctx.scale(1 / x, 1 / y);
  }
  ctx.lineWidth = width;
  if (path) ctx.stroke(path);
  else ctx.stroke();
  ctx.restore();
}
export function draw(ctx, op, paint, clip) {
  drawOperation(ctx, op, paint, clip);
}

function drawOperation(ctx, op, paint, clip, paths) {
  if (op[0] === "vector") {
    ctx.fillStyle = paint ?? op[5];
    return drawVector(ctx, op);
  }
  // Outlines stroke the context's current path. Only use an independent
  // Path2D when the fill is the last operation on that geometry.
  if (paths && !clip.def.outline && (op[0] === "circle" || op[0] === "rect")) {
    // Flat backdrops often contain dozens of square-corner bands.
    // Submit them directly instead of allocating a path for each band.
    if (op[0] === "rect" && !op[6]) {
      ctx.fillStyle = paint ?? op[5];
      ctx.fillRect(op[1], op[2], op[3], op[4]);
      return;
    }
    let path = paths.get(op);
    const circle = op[0] === "circle";
    if (!path) {
      path = primitivePath(op, circle);
      paths.set(op, path);
    }
    ctx.fillStyle = paint ?? op[circle ? 4 : 5];
    ctx.fill(path);
    return;
  }
  // Circles have a shorter tuple with the color at index 4.
  if (op[0] === "circle") {
    ctx.fillStyle = paint ?? op[4];
    ctx.beginPath();
    ctx.arc(op[1], op[2], op[3], 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const [
    kind,
    x,
    y,
    a,
    b,
    color,
    radius = 0,
    profile,
    samples,
    quadratic,
    linear,
  ] = op;
  ctx.fillStyle = paint ?? color;
  if (kind === "stroke" && profile)
    return inkStroke(ctx, a, b, profile, samples);
  if (kind === "stroke") {
    ctx.beginPath();
    ctx.strokeStyle = paint ?? color;
    ctx.moveTo(...a[0]);
    for (let i = 1; i < a.length - 1; i++) {
      if (linear) ctx.lineTo(...a[i]);
      else
        ctx.quadraticCurveTo(
          ...a[i],
          quadratic ? a[i + 1][0] : (a[i][0] + a[i + 1][0]) / 2,
          quadratic ? a[i + 1][1] : (a[i][1] + a[i + 1][1]) / 2,
        );
    }
    ctx.lineTo(...a.at(-1));
    strokeArtwork(ctx, clip, b);
  } else if (kind === "paint") {
    let path = paths?.get(a);
    if (!path) {
      path = cachedPaintPath(a);
      paths?.set(a, path);
    }
    ctx.fill(path);
    if (radius) {
      ctx.save();
      ctx.strokeStyle = profile;
      ctx.lineWidth = radius;
      ctx.lineJoin = "round";
      ctx.stroke(path);
      ctx.restore();
    }
  } else if (kind === "rect") {
    ctx.beginPath();
    ctx.roundRect(x, y, a, b, radius);
    ctx.fill();
  } else if (kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(x + a / 2, y + b / 2, a / 2, b / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "text") {
    ctx.font = "bold " + a + "px monospace";
    ctx.fillText(b, x, y);
  } else throw Error("Unsupported artwork " + kind);
}

export { artwork, maskPath };
