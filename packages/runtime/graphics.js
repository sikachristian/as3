function rgba(color, alpha) {
  return (
    "rgba(" +
    [(color >> 16) & 255, (color >> 8) & 255, color & 255, alpha].join(",") +
    ")"
  );
}
export const GradientType = Object.freeze({
  LINEAR: "linear",
  RADIAL: "radial",
});
export class Matrix {
  constructor(a = 1, b = 0, c = 0, d = 1, tx = 0, ty = 0) {
    this.setTo(a, b, c, d, tx, ty);
  }
  setTo(a, b, c, d, tx, ty) {
    Object.assign(this, { a, b, c, d, tx, ty });
  }
  identity() {
    this.setTo(1, 0, 0, 1, 0, 0);
  }
  clone() {
    return new Matrix(this.a, this.b, this.c, this.d, this.tx, this.ty);
  }
  transformPoint(p) {
    return new Point(
      this.a * p.x + this.c * p.y + this.tx,
      this.b * p.x + this.d * p.y + this.ty,
    );
  }
  deltaTransformPoint(p) {
    return new Point(this.a * p.x + this.c * p.y, this.b * p.x + this.d * p.y);
  }
  translate(x, y) {
    this.tx += x;
    this.ty += y;
  }
  concat(m) {
    const { a, b, c, d, tx, ty } = this;
    this.setTo(
      m.a * a + m.c * b,
      m.b * a + m.d * b,
      m.a * c + m.c * d,
      m.b * c + m.d * d,
      m.a * tx + m.c * ty + m.tx,
      m.b * tx + m.d * ty + m.ty,
    );
  }
  scale(sx, sy) {
    this.concat(new Matrix(sx, 0, 0, sy));
  }
  rotate(angle) {
    const x = Math.cos(angle),
      y = Math.sin(angle);
    this.concat(new Matrix(x, y, -y, x));
  }
  invert() {
    const { a, b, c, d, tx, ty } = this;
    const det = a * d - b * c;
    if (det === 0) return this.setTo(0, 0, 0, 0, -tx, -ty);
    this.setTo(
      d / det,
      -b / det,
      -c / det,
      a / det,
      (c * ty - d * tx) / det,
      (b * tx - a * ty) / det,
    );
  }
  createBox(sx, sy, rotation = 0, tx = 0, ty = 0) {
    this.identity();
    this.rotate(rotation);
    this.scale(sx, sy);
    this.translate(tx, ty);
  }
  createGradientBox(width, height, rotation = 0, tx = 0, ty = 0) {
    this.createBox(
      width / 1638.4,
      height / 1638.4,
      rotation,
      tx + width / 2,
      ty + height / 2,
    );
  }
}
function paintRamp(ctx, path, fill, winding) {
  const { a, b, c, d, tx, ty } = fill.matrix;
  const matrix = new DOMMatrix([a, b, c, d, tx, ty]);
  const local = new Path2D();
  local.addPath(path, matrix.inverse());
  ctx.save();
  ctx.transform(a, b, c, d, tx, ty);
  const radius = 819.2;
  const ramp =
    fill.type === GradientType.LINEAR
      ? ctx.createLinearGradient(-radius, 0, radius, 0)
      : ctx.createRadialGradient(fill.focus * radius, 0, 0, 0, 0, radius);
  for (const [at, color] of fill.stops) ramp.addColorStop(at, color);
  ctx.fillStyle = ramp;
  ctx.fill(local, winding);
  ctx.restore();
}
export const GraphicsPathCommand = Object.freeze({
  NO_OP: 0,
  MOVE_TO: 1,
  LINE_TO: 2,
  CURVE_TO: 3,
  WIDE_MOVE_TO: 4,
  WIDE_LINE_TO: 5,
  CUBIC_CURVE_TO: 6,
});
export const GraphicsPathWinding = Object.freeze({
  EVEN_ODD: "evenOdd",
  NON_ZERO: "nonZero",
});
export class Graphics {
  constructor() {
    this.clear();
  }
  clear() {
    this.paths = [];
    this.fill = null;
    this.stroke = null;
    this.active = null;
    this.cx = this.cy = 0;
  }
  beginFill(color, alpha = 1) {
    this.fill = rgba(color, alpha);
    this.active = null;
  }
  beginGradientFill(
    type,
    colors,
    alphas,
    ratios,
    matrix = null,
    spread = "pad",
    interpolation = "rgb",
    focus = 0,
  ) {
    if (
      !Object.values(GradientType).includes(type) ||
      spread !== "pad" ||
      interpolation !== "rgb"
    )
      throw Error("Unsupported gradient mode");
    if (
      !colors.length ||
      colors.length !== alphas.length ||
      colors.length !== ratios.length
    )
      throw Error("Invalid gradient stops");
    this.fill = {
      type,
      focus: Math.max(-1, Math.min(1, focus)),
      matrix: matrix?.clone() ?? new Matrix(),
      stops: colors.map((color, i) => [
        ratios[i] / 255,
        rgba(color, alphas[i]),
      ]),
    };
    this.active = null;
  }
  endFill() {
    this.fill = null;
    this.active = null;
  }
  lineStyle(thickness = NaN, color = 0, alpha = 1) {
    this.stroke = Number.isNaN(thickness)
      ? null
      : { color: rgba(color, alpha), width: thickness || 1 };
    this.active = null;
  }
  _path() {
    if (!this.active) {
      const path = new Path2D();
      path.moveTo(this.cx, this.cy);
      this.active = path;
      this.paths.push({ path, fill: this.fill, stroke: this.stroke });
    }
    return this.active;
  }
  moveTo(x, y) {
    this._path().moveTo(x, y);
    this.cx = x;
    this.cy = y;
  }
  lineTo(x, y) {
    this._path().lineTo(x, y);
    this.cx = x;
    this.cy = y;
  }
  curveTo(cx, cy, x, y) {
    this._path().quadraticCurveTo(cx, cy, x, y);
    this.cx = x;
    this.cy = y;
  }
  cubicCurveTo(a, b, c, d, x, y) {
    this._path().bezierCurveTo(a, b, c, d, x, y);
    this.cx = x;
    this.cy = y;
  }
  drawPath(commands, data, winding = GraphicsPathWinding.EVEN_ODD) {
    if (!Object.values(GraphicsPathWinding).includes(winding))
      throw new RangeError("Invalid winding");
    const path = new Path2D();
    let x = this.cx,
      y = this.cy,
      i = 0;
    path.moveTo(x, y);
    const sizes = [0, 2, 2, 4, 4, 4, 6];
    for (const op of commands) {
      const size = sizes[op];
      if (size === undefined || i + size > data.length)
        throw new RangeError("Invalid path data");
      if (!size) continue;
      x = data[i + size - 2];
      y = data[i + size - 1];
      if (op === 1 || op === 4) path.moveTo(x, y);
      else if (op === 2 || op === 5) path.lineTo(x, y);
      else if (op === 3) path.quadraticCurveTo(data[i], data[i + 1], x, y);
      else
        path.bezierCurveTo(
          data[i],
          data[i + 1],
          data[i + 2],
          data[i + 3],
          x,
          y,
        );
      i += size;
    }
    this.paths.push({
      path,
      fill: this.fill,
      stroke: this.stroke,
      winding: winding.toLowerCase(),
    });
    this.active = null;
    this.cx = x;
    this.cy = y;
  }
  drawRect(x, y, w, h) {
    this._path().rect(x, y, w, h);
  }
  drawRoundRect(x, y, w, h, ew, eh = ew) {
    this._path().roundRect(x, y, w, h, { x: ew / 2, y: eh / 2 });
  }
  drawCircle(x, y, r) {
    this.drawEllipse(x - r, y - r, r * 2, r * 2);
  }
  drawEllipse(x, y, w, h) {
    const path = this._path();
    path.moveTo(x + w, y + h / 2);
    path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    path.closePath();
  }
  _paint(ctx) {
    for (const { path, fill, stroke, winding = "evenodd" } of this.paths) {
      if (fill?.matrix) paintRamp(ctx, path, fill, winding);
      else if (fill) {
        ctx.fillStyle = fill;
        ctx.fill(path, winding);
      }
      if (stroke) {
        ctx.lineWidth = stroke.width;
        ctx.strokeStyle = stroke.color;
        ctx.lineJoin = ctx.lineCap = "round";
        ctx.stroke(path);
      }
    }
  }
}

export class Point {
  static distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  static interpolate(a, b, f) {
    return new Point(b.x + (a.x - b.x) * f, b.y + (a.y - b.y) * f);
  }
  static polar(length, angle) {
    return new Point(length * Math.cos(angle), length * Math.sin(angle));
  }
  setTo(x, y) {
    this.x = x;
    this.y = y;
  }
  copyFrom(p) {
    this.setTo(p.x, p.y);
  }
  offset(dx, dy) {
    this.x += dx;
    this.y += dy;
  }
  equals(p) {
    return this.x === p.x && this.y === p.y;
  }
  normalize(thickness) {
    const len = this.length;
    if (len) {
      this.x *= thickness / len;
      this.y *= thickness / len;
    }
  }
  toString() {
    return "(x=" + this.x + ", y=" + this.y + ")";
  }

  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
  clone() {
    return new Point(this.x, this.y);
  }
  add(p) {
    return new Point(this.x + p.x, this.y + p.y);
  }
  subtract(p) {
    return new Point(this.x - p.x, this.y - p.y);
  }
  get length() {
    return Math.hypot(this.x, this.y);
  }
}
