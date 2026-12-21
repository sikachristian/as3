import { Matrix, Point } from "../runtime/graphics.js";
import { Rectangle } from "../runtime/rectangle.js";
import { number, nativeHandle, nativeText } from "./classic-library.js";

// Each exported geometry object is a script Map. Fields are live views of a
// private numeric instance. Only the operations listed here may be invoked.
const pointFields = ["x", "y"];
const rectangleFields = ["x", "y", "width", "height"];
const matrixFields = ["a", "b", "c", "d", "tx", "ty"];
const channels = ["red", "green", "blue", "alpha"];
const colorFields = ["Multiplier", "Offset"].flatMap((part) =>
  channels.map((c) => c + part),
);
// Reconstruct the same registration-point transform as placementMatrix.
// This also works outside the browser, where DOMMatrix is unavailable.
function localMatrix(clip) {
  const { placement: p } = clip;
  const x = p.pivotX ?? 0,
    y = p.pivotY ?? 0;
  const angle = (clip.rotation * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const sx = clip.shearX ?? p.shearX ?? 0;
  const sy = clip.shearY ?? p.shearY ?? 0;
  let a = cos * clip.scaleX,
    b = sin * clip.scaleX;
  const c = a * sx - sin * clip.scaleY;
  const d = b * sx + cos * clip.scaleY;
  a += c * sy;
  b += d * sy;
  return new Matrix(
    a,
    b,
    c,
    d,
    clip.x + x - a * x - c * y,
    clip.y + y - b * x - d * y,
  );
}
function worldMatrix(clip) {
  const world = localMatrix(clip);
  for (let p = clip.parent; p; p = p.parent) world.concat(localMatrix(p));
  return world;
}
function localColor(clip) {
  const values = clip._colorEffect?.values ?? [100, 100, 100, 100, 0, 0, 0, 0];
  const color = values.map((n, i) => (i < 4 ? n / 100 : n));
  color[3] *= clip.alpha;
  return color;
}
function combine(first, second) {
  for (let i = 0; i < 4; i++) {
    first[i + 4] = first[i + 4] * second[i] + second[i + 4];
    first[i] *= second[i];
  }
}
function bounds(clip) {
  const { left = 0, top = 0, w = 0, h = 0 } = clip._drawingBounds ?? clip.def;
  const m = worldMatrix(clip);
  const pts = [
    [left, top],
    [left + w, top],
    [left, top + h],
    [left + w, top + h],
  ].map(([x, y]) => m.transformPoint({ x, y }));
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y);
  const x = Math.floor(Math.min(...xs)),
    y = Math.floor(Math.min(...ys));
  return new Rectangle(
    x,
    y,
    Math.ceil(Math.max(...xs)) - x,
    Math.ceil(Math.max(...ys)) - y,
  );
}

export function geometry(
  { get, set, addProperty },
  table,
  byScope,
  poseChanges,
) {
  const read = (handle, fields) =>
    fields.map((key) => number(get(handle, key)));
  const point = (handle) => new Point(...read(handle, pointFields));
  const matrix = (handle) => new Matrix(...read(handle, matrixFields));
  const rect = (handle) => new Rectangle(...read(handle, rectangleFields));

  function wrap(value) {
    if (value instanceof Point) return pointObject(value);
    if (value instanceof Matrix) return matrixObject(value);
    if (value instanceof Rectangle) return rectObject(value);
    return value;
  }
  function expose(handle, value, fields, convert = number) {
    for (const key of fields)
      addProperty(
        handle,
        key,
        () => wrap(value[key]),
        (v) => {
          value[key] = convert(v);
        },
      );
  }
  function methods(handle, value, list, convert) {
    for (const method of list.split(" "))
      set(handle, method, (...args) =>
        wrap(value[method](...args.map(convert))),
      );
  }

  function pointObject(value) {
    const handle = nativeHandle(new Map(), ASPoint);
    expose(handle, value, pointFields);
    addProperty(handle, "length", () => value.length);
    methods(handle, value, "setTo offset normalize clone", number);
    set(
      handle,
      "toString",
      nativeText(handle, () => value.toString()),
    );
    methods(handle, value, "equals copyFrom add subtract", point);
    return handle;
  }
  function ASPoint(...args) {
    return pointObject(new Point(...args.map(number)));
  }
  set(ASPoint, "polar", (len, angle) =>
    wrap(Point.polar(number(len), number(angle))),
  );
  set(ASPoint, "distance", (a, b) => Point.distance(point(a), point(b)));
  set(ASPoint, "interpolate", (a, b, f) =>
    wrap(Point.interpolate(point(a), point(b), number(f))),
  );

  function rectObject(value) {
    const handle = nativeHandle(new Map(), ASRectangle);
    expose(handle, value, [
      ...rectangleFields,
      "left",
      "top",
      "right",
      "bottom",
    ]);
    expose(handle, value, ["topLeft", "bottomRight", "size"], point);
    methods(
      handle,
      value,
      "clone setTo setEmpty isEmpty contains offset inflate",
      number,
    );
    set(
      handle,
      "toString",
      nativeText(handle, () => value.toString()),
    );
    methods(handle, value, "offsetPoint inflatePoint containsPoint", point);
    methods(
      handle,
      value,
      "copyFrom equals containsRect intersection intersects union",
      rect,
    );
    return handle;
  }
  function ASRectangle(...args) {
    return rectObject(new Rectangle(...args.map(number)));
  }

  function matrixObject(value) {
    const handle = nativeHandle(new Map(), ASMatrix);
    expose(handle, value, matrixFields);
    methods(
      handle,
      value,
      "clone setTo identity translate scale rotate invert createBox createGradientBox",
      number,
    );
    methods(handle, value, "transformPoint deltaTransformPoint", point);
    methods(handle, value, "concat", matrix);
    set(
      handle,
      "toString",
      nativeText(
        handle,
        () =>
          "(" + matrixFields.map((k) => k + "=" + value[k]).join(", ") + ")",
      ),
    );
    return handle;
  }
  function ASMatrix(...args) {
    return matrixObject(new Matrix(...args.map(number)));
  }

  function ColorTransform(...args) {
    const handle = nativeHandle(new Map(), ColorTransform);
    const values = Object.fromEntries(
      colorFields.map((key, i) => [
        key,
        args[i] === undefined ? Number(i < 4) : number(args[i]),
      ]),
    );
    expose(handle, values, colorFields);
    addProperty(
      handle,
      "rgb",
      () =>
        ((values.redOffset & 255) << 16) |
        ((values.greenOffset & 255) << 8) |
        (values.blueOffset & 255),
      (value) => {
        const rgb = number(value);
        for (let i = 0; i < 3; i++) {
          values[colorFields[i]] = 0;
          values[colorFields[i + 4]] = (rgb >> ((2 - i) * 8)) & 255;
        }
      },
    );
    set(handle, "concat", (other) => {
      // (value * m1 + b1) * m2 + b2 for each channel, including alpha.
      const channels = read(handle, colorFields);
      combine(channels, read(other, colorFields));
      colorFields.forEach((field, i) => {
        values[field] = channels[i];
      });
    });
    set(
      handle,
      "toString",
      nativeText(
        handle,
        () =>
          "(" + colorFields.map((k) => k + "=" + values[k]).join(", ") + ")",
      ),
    );
    return handle;
  }

  function Transform(target) {
    const clip = byScope.get(target);
    if (!clip) throw TypeError("Transform requires a MovieClip");
    const handle = nativeHandle(new Map(), Transform);
    function apply(pose) {
      Object.assign(clip, pose);
      if (clip.placement.keys)
        poseChanges.set(clip, { ...poseChanges.get(clip), ...pose });
    }
    addProperty(
      handle,
      "matrix",
      () => wrap(localMatrix(clip)),
      (next) => {
        const { a, b, c, d, tx, ty } = matrix(next);
        const p = clip.placement,
          px = p.pivotX ?? 0,
          py = p.pivotY ?? 0;
        const sx = Math.hypot(a, b);
        // Preserve reflection in the sign of Y scale and recover the rotation
        // from the second column when the first axis has collapsed to zero.
        apply({
          x: tx + a * px + c * py - px,
          y: ty + b * px + d * py - py,
          rotation:
            ((sx ? Math.atan2(b, a) : Math.atan2(-c, d)) * 180) / Math.PI,
          scaleX: sx,
          scaleY: sx ? (a * d - b * c) / sx : Math.hypot(c, d),
          shearX: sx ? (a * c + b * d) / (sx * sx) : 0,
          shearY: 0,
        });
      },
    );
    addProperty(handle, "concatenatedMatrix", () => wrap(worldMatrix(clip)));
    addProperty(handle, "pixelBounds", () => wrap(bounds(clip)));
    addProperty(
      handle,
      "colorTransform",
      () => ColorTransform(...localColor(clip)),
      (next) => {
        const values = read(next, colorFields);
        apply({ alpha: values[3] });
        values[3] = 1;
        const effect = { values: values.map((n, i) => (i < 4 ? n * 100 : n)) };
        clip._colorEffect = effect;
        clip.placement = { ...clip.placement, colorEffect: effect };
      },
    );
    addProperty(handle, "concatenatedColorTransform", () => {
      const color = localColor(clip);
      for (let p = clip.parent; p; p = p.parent) combine(color, localColor(p));
      return ColorTransform(...color);
    });
    return handle;
  }

  const types = {
    Point: ASPoint,
    Rectangle: ASRectangle,
    Matrix: ASMatrix,
    ColorTransform,
    Transform,
  };
  return { ...types, flash: table({ geom: table(types) }) };
}
