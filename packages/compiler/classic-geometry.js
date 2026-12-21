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
export function geometry({ get, set, addProperty }, table) {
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
      const second = read(other, colorFields);
      for (let i = 0; i < 4; i++) {
        const offset = colorFields[i + 4];
        values[offset] = values[offset] * second[i] + second[i + 4];
        values[colorFields[i]] *= second[i];
      }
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

  const types = {
    Point: ASPoint,
    Rectangle: ASRectangle,
    Matrix: ASMatrix,
    ColorTransform,
  };
  return { ...types, flash: table({ geom: table(types) }) };
}
