import { deckClass } from "./media-deck.js";
import { ComboBox, DataProvider } from "./list-controls.js";
import { Rectangle } from "./rectangle.js";
import {
  GradientType,
  Matrix,
  GraphicsPathCommand,
  GraphicsPathWinding,
  Graphics,
  Point,
} from "./graphics.js";
import { Endian, EOFError, ByteArray } from "./bytes.js";
import {
  EventDispatcher,
  Event,
  KeyboardEvent,
  MouseEvent,
  FocusEvent,
  TimerEvent,
  timerClass,
} from "./events.js";
import {
  URLLoaderDataFormat,
  URLVariables,
  URLRequest,
  ProgressEvent,
  HTTPStatusEvent,
  ErrorEvent,
  IOErrorEvent,
  SecurityErrorEvent,
  loaderClass,
} from "./network.js";
import { asError, ArgumentError } from "./errors.js";
import { AccelerometerEvent, GeolocationEvent, TouchEvent } from "./devices.js";

import {
  BlendMode,
  AccessibilityProperties,
  DisplayObject,
  InteractiveObject,
  DisplayObjectContainer,
  Sprite,
  MovieClip,
  SimpleButton,
  Shape,
} from "./display-list.js";

export function linkDocument(
  link,
  canvas,
  timers,
  loaders,
  scene,
  simulation,
  media,
  libraryClass,
) {
  const linked = new Set(
    Object.values(scene.symbols)
      .map((def) => def.linkage)
      .filter(Boolean),
  );
  const bound = new WeakMap();
  // Royale emits synthVector for typed literals and CHECK_INDEX for writes.
  // Keep each type local to this movie, including project-defined classes.
  const vectors = new Map();
  const vectorBases = new Map();
  const vectorTypes = new Map(Object.entries({ Array, Function, Error }));
  const checkIndex = Symbol("checkIndex");
  const numericKey = (key) =>
    typeof key === "string" && String(Number(key)) === key;
  const primitives = new Map([
    ["int", [0, (v) => v | 0]],
    ["uint", [0, (v) => v >>> 0]],
    ["Number", [0, Number]],
    ["Boolean", [false, Boolean]],
    ["String", [null, (v) => (v == null ? null : String(v))]],
    ["Object", [null, (v) => v]],
    ["*", [null, (v) => v]],
  ]);
  function synthVector(type) {
    if (vectors.has(type)) return vectors.get(type);
    let [initial, cast] = primitives.get(type) ?? [null];
    let base;
    if (!cast) {
      const nested = /^Vector\.<(.+)>$/.exec(type);
      const Type = nested ? synthVector(nested[1]) : vectorTypes.get(type);
      if (!Type) throw new TypeError("Unsupported vector type " + type);
      base = Type;
      cast = (value) => Language.as(value, Type, true);
    }
    class TypedVector extends Array {
      static get [Symbol.species]() {
        return Array;
      }
      constructor(length = 0, fixed = false) {
        super(length);
        this.fill(initial);
        Object.defineProperty(this, "fixed", {
          value: !!fixed,
          writable: true,
        });
        return new Proxy(this, {
          get(target, key, receiver) {
            if (numericKey(key)) target[checkIndex](Number(key), true);
            return Reflect.get(target, key, receiver);
          },
          set(target, key, value) {
            if (key === "length") {
              if (target.fixed && value !== target.length)
                throw new RangeError("Fixed vector");
              const previous = target.length;
              target.length = value;
              if (value > previous) target.fill(initial, previous);
            } else if (numericKey(key)) {
              target[checkIndex](Number(key));
              target[key] = cast(value);
            } else target[key] = value;
            return true;
          },
        });
      }
      [checkIndex](index, reading = false) {
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index > this.length ||
          ((reading || this.fixed) && index === this.length)
        )
          throw new RangeError("Vector index out of bounds");
        return index;
      }
      // Native Array methods can delete or move elements before attempting
      // to write length. Check fixed vectors before any destructive action.
      checkResize() {
        if (this.fixed) throw new RangeError("Fixed vector");
      }
      pop() {
        this.checkResize();
        return super.pop();
      }
      shift() {
        this.checkResize();
        return super.shift();
      }
      push(...values) {
        this.checkResize();
        return super.push(...values.map(cast));
      }
      unshift(...values) {
        this.checkResize();
        this.splice(0, 0, ...values);
        return this.length;
      }
      splice(start, count = 0xffffffff, ...values) {
        const next = Array.from(this);
        const removed = next.splice(start, count, ...values.map(cast));
        this.length = next.length;
        for (let i = 0; i < next.length; i++) this[i] = next[i];
        return TypedVector.coerce(removed);
      }
      slice(...args) {
        return TypedVector.coerce(super.slice(...args));
      }
      concat(...values) {
        if (
          !values.every((v) => {
            if (v instanceof TypedVector) return true;
            const subtype = vectorBases.get(v?.constructor);
            return base && subtype && Language.is(subtype.prototype, base);
          })
        )
          throw new TypeError("Incompatible vector");
        return TypedVector.coerce(super.concat(...values));
      }
      map(...args) {
        return TypedVector.coerce(super.map(...args));
      }
      filter(...args) {
        return TypedVector.coerce(super.filter(...args));
      }
      static coerce(values) {
        if (values instanceof TypedVector) return values;
        const result = new TypedVector(values.length);
        for (let i = 0; i < values.length; i++) result[i] = values[i];
        return result;
      }
    }
    if (base) vectorBases.set(TypedVector, base);
    vectors.set(type, TypedVector);
    return TypedVector;
  }
  const Language = {
    _int: (value) => value | 0,
    _uint: (value) => value >>> 0,
    string(value) {
      return value == null ? null : String(value);
    },
    synthVector,
    CHECK_INDEX: checkIndex,
    is(value, Type) {
      if (value == null) return false;
      if (Type === Object) return true;
      if (Type === Number) return typeof value === "number";
      if (Type === String) return typeof value === "string";
      if (Type === Boolean) return typeof value === "boolean";
      if (value instanceof Type) return true;
      // Royale stores the implemented interfaces on each declaring prototype.
      // Derived classes can replace their own metadata without losing inherited contracts.
      for (
        let p = Object.getPrototypeOf(value);
        p;
        p = Object.getPrototypeOf(p)
      ) {
        const info = Object.getOwnPropertyDescriptor(
          p,
          "ROYALE_CLASS_INFO",
        )?.value;
        if (
          info?.interfaces?.some(
            (base) => base === Type || Language.is(base.prototype, Type),
          )
        )
          return true;
      }
      return false;
    },
    as(value, Type, coerce = false) {
      if (value == null) return null;
      if (Language.is(value, Type)) return value;
      if (coerce) throw new TypeError("AS3 type coercion failed");
      return null;
    },
    closure(fn, owner) {
      if (!bound.has(owner)) bound.set(owner, new Map());
      const methods = bound.get(owner);
      if (!methods.has(fn)) methods.set(fn, fn.bind(owner));
      return methods.get(fn);
    },
  };
  const goog = {
    vectorTypes(types) {
      for (const [name, Type] of Object.entries(types))
        vectorTypes.set(name, Type);
    },
    projectTypes(names) {
      for (const name of names) linked.add(name);
    },
    provide(name) {
      if (
        !linked.has(name) &&
        name !== "Main" &&
        !/^StudioSymbol\d+$/.test(name)
      )
        throw Error("Unknown document " + name);
    },
    require(name) {
      if (
        !linked.has(name) &&
        !/^StudioSymbol\d+$/.test(name) &&
        ![
          "flash.accessibility.AccessibilityProperties",
          "fl.media.MediaDeck",
          "fl.controls.ComboBox",
          "fl.data.DataProvider",
          "flash.events.FocusEvent",
          "flash.display.MovieClip",
          "flash.display.Scene",
          "flash.display.DisplayObject",
          "flash.display.InteractiveObject",
          "flash.display.DisplayObjectContainer",
          "flash.display.SimpleButton",
          "flash.display.Shape",
          "flash.display.BlendMode",
          "flash.display.Sprite",
          "flash.display.Stage",
          "flash.display.Graphics",
          "flash.display.GraphicsPathCommand",
          "flash.display.GraphicsPathWinding",
          "flash.geom.Rectangle",
          "flash.geom.Matrix",
          "flash.display.GradientType",
          "flash.geom.Point",
          "flash.utils.getTimer",
          "flash.utils.Timer",
          "flash.utils.ByteArray",
          "flash.utils.Endian",
          "ArgumentError",
          "flash.errors.EOFError",
          "flash.events.ProgressEvent",
          "flash.events.HTTPStatusEvent",
          "flash.events.ErrorEvent",
          "flash.events.IOErrorEvent",
          "flash.events.SecurityErrorEvent",
          "flash.media.Sound",
          "flash.media.SoundChannel",
          "flash.media.SoundTransform",
          "flash.net.URLRequest",
          "flash.net.URLLoader",
          "flash.net.URLLoaderDataFormat",
          "flash.net.URLVariables",
          "flash.events.TimerEvent",
          "flash.events.EventDispatcher",
          "flash.events.Event",
          "flash.text.TextField",
          "flash.events.MouseEvent",
          "flash.events.AccelerometerEvent",
          "flash.events.GeolocationEvent",
          "flash.events.TouchEvent",
          "flash.sensors.Accelerometer",
          "flash.sensors.Geolocation",
          "flash.ui.Multitouch",
          "flash.ui.MultitouchInputMode",
          "flash.events.KeyboardEvent",
          "org.apache.royale.utils.Language",
        ].includes(name)
      )
        throw Error("Unknown import " + name);
    },
    inherits(child, parent) {
      child.superClass_ = parent.prototype;
      child.prototype = Object.create(parent.prototype);
      child.prototype.constructor = child;
      child.base = (self, method, ...args) =>
        parent.prototype[method].apply(self, args);
    },
  };
  const start = performance.now();
  const bindings = {
    Error: asError(Error, "Error"),
    RangeError: asError(RangeError, "RangeError"),
    TypeError: asError(TypeError, "TypeError"),
    ArgumentError,
    libraryClass,
    trace(...args) {
      console.log(...args);
      if (document.querySelector('meta[name="as3-preview"]'))
        parent.postMessage({ as3Trace: args.map(String).join(" ") }, "*");
    },
    goog,
    fl: { controls: { ComboBox }, data: { DataProvider }, media: { MediaDeck: deckClass(canvas, loaders) } },
    flash: {
      accessibility: { AccessibilityProperties },
      media,
      sensors: simulation.sensors,
      ui: simulation.ui,
      errors: { EOFError },
      utils: {
        ByteArray,
        Endian,
        Timer: timerClass(timers),
        getTimer: () => Math.floor(performance.now() - start),
      },
      geom: { Point, Matrix, Rectangle },
      display: {
        GradientType,
        MovieClip,
        SimpleButton,
        Graphics,
        GraphicsPathCommand,
        GraphicsPathWinding,
        BlendMode,
        Sprite,
        Shape,
        DisplayObject,
        InteractiveObject,
        DisplayObjectContainer,
      },
      net: {
        URLRequest,
        URLVariables,
        URLLoaderDataFormat,
        URLLoader: loaderClass(loaders),
      },
      events: {
        AccelerometerEvent,
        GeolocationEvent,
        TouchEvent,
        ProgressEvent,
        HTTPStatusEvent,
        ErrorEvent,
        IOErrorEvent,
        SecurityErrorEvent,
        FocusEvent,
        Event,
        MouseEvent,
        KeyboardEvent,
        EventDispatcher,
        TimerEvent,
      },
    },
    org: { apache: { royale: { utils: { Language } } } },
  };
  for (const [group, members] of Object.entries(bindings.flash))
    for (const [name, Type] of Object.entries(members))
      if (typeof Type === "function")
        vectorTypes.set("flash." + group + "." + name, Type);
  return link(bindings);
}
