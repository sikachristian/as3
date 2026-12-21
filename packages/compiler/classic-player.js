import { classicVM } from "./classic-vm.js";
import { classicLibrary, text, number as numeric } from "./classic-library.js";
import { environment, keyCodes } from "./classic-environment.js";
import { classicStyle } from "./classic-style.js";
import { destination } from "../runtime/clip-timeline.js";
import { bitmapData } from "./classic-bitmap.js";
import { installStorage } from "./classic-storage.js";

// Script objects are Map handles. Backing display objects, DOM nodes, player
// internals and the JavaScript prototype chain are never passed to scripts.
const localEvents = {
  onRelease: "click",
  onPress: "mouseDown",
  onReleaseOutside: "releaseOutside",
  onRollOver: "rollOver",
  onRollOut: "rollOut",
  onDragOver: "rollOver",
  onDragOut: "rollOut",
  onEnterFrame: "enterFrame",
  onChanged: "change",
};
const broadcasts = {
  onMouseDown: "mouseDown",
  onMouseUp: "mouseUp",
  onMouseMove: "mouseMove",
  onKeyDown: "keyDown",
  onKeyUp: "keyUp",
  onKeyPress: "keyDown",
};
const matrixProps = {
  _x: "x",
  _y: "y",
  _rotation: "rotation",
  _xscale: "scaleX",
  _yscale: "scaleY",
  _alpha: "alpha",
};
const percent = new Set(["_alpha", "_xscale", "_yscale"]);
const props = {
  ...matrixProps,
  _visible: "visible",
  enabled: "enabled",
  useHandCursor: "useHandCursor",
  tabEnabled: "tabEnabled",
  tabIndex: "tabIndex",
  _name: "name",
  text: "text",
  htmlText: "text",
};

export function classicProject({ scene, scripts, version, classes = [] }) {
  const lib = classicLibrary(version);
  const name = (k) => (version === 1 ? text(k).toLowerCase() : text(k));
  const table = (data) =>
    new Map(Object.entries(data).map(([k, v]) => [name(k), v]));
  const events = table({ ...localEvents, ...broadcasts }),
    globalEvents = table(broadcasts);
  const readable = table(props);
  const byClip = new WeakMap(),
    byScope = new WeakMap(),
    active = new WeakSet(),
    watched = new WeakMap();
  const depths = new WeakMap(),
    registered = new Map();
  const style = classicStyle({ lib, table, byScope });
  const poseChanges = new WeakMap();
  let root,
    host,
    getBitmap,
    started = false;
  const vm = classicVM(version, {
    ...lib,
    get,
    has,
    set,
    isClip: (v) => byScope.has(v),
  });

  function wrap(clip) {
    if (!clip) return undefined;
    if (!byClip.has(clip)) {
      const scope = new Map();
      byClip.set(clip, scope);
      byScope.set(scope, clip);
    }
    return byClip.get(clip);
  }
  function instance(clip, k) {
    for (const child of clip.children) {
      const p = child.placement;
      if (
        child._shown !== false &&
        (name(child.name) === k ||
          (p.asName && name(p.asName) === k) ||
          (p.originalName && name(p.originalName) === k))
      )
        return child;
    }
  }
  function path(clip) {
    const segments = [];
    for (let node = clip; node.parent; node = node.parent)
      segments.unshift(node.name);
    return "/" + segments.join("/");
  }
  function resolve(clip, value) {
    if (byScope.has(value)) return byScope.get(value);
    const route = text(value);
    let target = route.startsWith("/") ? root : clip;
    for (const step of route.replaceAll("..", "_parent").split(/[./:]/)) {
      if (!step || step === "this") continue;
      if (step === "_parent") target = target.parent;
      else if (step === "_root" || step === "_level0") target = root;
      else target = instance(target, name(step));
      if (!target) break;
    }
    return target;
  }

  const getters = table({
    _root: () => wrap(root),
    _level0: () => wrap(root),
    _parent: (c) => wrap(c.parent),
    _currentframe: (c) => c.currentFrame,
    _totalframes: (c) => c.totalFrames,
    _framesloaded: (c) => c.framesLoaded,
    _xmouse: (c) => c.mouseX,
    _ymouse: (c) => c.mouseY,
    _target: path,
    _width: (c) => Math.abs(c.scaleX) * (c.def.w ?? 0),
    _height: (c) => Math.abs(c.scaleY) * (c.def.h ?? 0),
    _droptarget: (c) => (c.dropTarget ? path(c.dropTarget) : ""),
    mask: (c) => wrap(c.mask),
    textColor: (c) => parseInt(c.def.ink?.slice(1), 16),
    length: (c) => c.text?.length,
  });
  function has(obj, property) {
    const clip = byScope.get(obj),
      key = name(property);
    return (
      lib.has(obj, key) ||
      (!!clip &&
        (getters.has(key) ||
          readable.has(key) ||
          methods.has(key) ||
          !!instance(clip, key)))
    );
  }
  function get(obj, property) {
    const clip = byScope.get(obj),
      key = name(property);
    if (!clip) return lib.get(obj, key);
    if (getters.has(key)) return getters.get(key)(clip);
    if (readable.has(key)) {
      const value = clip[readable.get(key)];
      return percent.has(key) ? value * 100 : value;
    }
    if (lib.has(obj, key)) return lib.get(obj, key);
    if (methods.has(key)) return (...args) => methods.get(key)(clip, ...args);
    return wrap(instance(clip, key)) ?? lib.get(obj, key);
  }
  function set(obj, property, value) {
    const clip = byScope.get(obj),
      key = name(property);
    if (!clip) return lib.set(obj, key, value);
    if (key === name("textColor"))
      style.setTextFormat(clip, table({ color: value }));
    else if (readable.has(key)) {
      const prop = readable.get(key);
      if (prop === "name" || prop === "text") clip[prop] = text(value);
      else if (typeof clip[prop] === "boolean") clip[prop] = !!value;
      else clip[prop] = numeric(value) / (percent.has(key) ? 100 : 1);
      if (clip.placement.keys && Object.hasOwn(matrixProps, key)) {
        if (!poseChanges.has(clip)) poseChanges.set(clip, {});
        poseChanges.get(clip)[prop] = clip[prop];
      }
    } else if (key === "_width" || key === "_height") {
      const [scale, dim] = key === "_width" ? ["scaleX", "w"] : ["scaleY", "h"];
      clip[scale] = numeric(value) / (clip.def[dim] || 1);
    } else if (key === "mask") clip.mask = byScope.get(value) ?? null;
    else {
      if (events.has(key)) watch(clip, key);
      lib.set(obj, key, value);
    }
    return value;
  }

  function execute(clip, kind, action) {
    try {
      action();
    } catch (e) {
      if (!e.classic) {
        e.message =
          "AS" +
          version +
          " · " +
          (clip.name || "Stage") +
          " / frame " +
          clip._frame +
          " " +
          kind +
          " · " +
          e.message;
        e.classic = true;
      }
      throw e;
    }
  }
  function send(clip, k, event) {
    if (!active.has(clip) || !clip.enabled) return;
    const scope = wrap(clip);
    const fn = vm.lookup(scope, k);
    if (typeof fn === "function")
      execute(clip, k, () => vm.call(fn, scope, []));
    for (const handler of scripts[clip.placement.handlers] ?? []) {
      if (name(handler.event) !== k) continue;
      if (handler.key) {
        const key = handler.key.replace(/[<>]/g, "").toUpperCase();
        if (event.keyCode !== (keyCodes[key] ?? key.charCodeAt(0))) continue;
      }
      execute(clip, k, () =>
        vm.run(handler.body, handler.clip ? scope : wrap(clip.parent)),
      );
    }
  }
  function watch(clip, key) {
    const seen = watched.get(clip) ?? new Set();
    if (seen.has(key)) return;
    seen.add(key);
    watched.set(clip, seen);
    const type = events.get(key);
    if (!type) return;
    const target = globalEvents.has(key) ? root : clip;
    if (
      target === clip &&
      ["click", "mouseDown", "rollOver", "rollOut"].includes(type) &&
      clip !== root
    ) {
      clip.buttonMode = true;
      clip.mouseChildren = false;
    }
    target.addEventListener(type, (e) => {
      if (type === "rollOver" || type === "rollOut") {
        const drag = !!e.buttonDown;
        if (drag !== key.toLowerCase().startsWith("ondrag")) return;
      }
      send(clip, key, e);
    });
  }
  function bindText(clip, variable) {
    const at = variable.lastIndexOf(".");
    const key = variable.slice(at + 1);
    const owner = wrap(resolve(clip.parent, variable.slice(0, at + 1)));
    if (!owner) return;
    let value = lib.get(owner, key) ?? clip.text;
    let displayed = (clip.text = text(value));
    lib.addProperty(
      owner,
      key,
      () => (clip.text === displayed ? value : clip.text),
      (v) => {
        value = v;
        displayed = clip.text = text(v);
      },
    );
  }
  function boot(clip) {
    active.add(clip);
    if (clip.placement.asVariable) bindText(clip, clip.placement.asVariable);
    const handlers = scripts[clip.placement.handlers];
    const linked = clip.def.classicClass || clip.def.linkage;
    const ctor =
      registered.get(clip.def.classicLinkage ?? linked) ??
      (linked && lib.globals.get(name(linked.split(".").at(-1))));
    if (handlers || ctor) {
      if (ctor) {
        const self = wrap(clip);
        vm.construct(ctor, self, []);
        for (const key of events.keys())
          if (vm.lookup(self, key)) watch(clip, key);
      }
      for (const h of handlers ?? []) watch(clip, name(h.event));
      send(clip, name("onLoad"));
    }
  }
  function unload(clip) {
    send(clip, name("onUnload"));
    active.delete(clip);
    poseChanges.delete(clip);
    for (const child of clip.children) if (active.has(child)) unload(child);
  }
  function runFrame(clip) {
    // The player initializes leaf frames first. Wait for the root's first
    // application of exposure ranges before activating any script or button.
    if (!started) {
      if (clip !== root) return;
      started = true;
      boot(root);
    }
    if (!active.has(clip)) return;
    const frame = clip._frame;
    for (const child of clip.children) {
      if (poseChanges.has(child)) Object.assign(child, poseChanges.get(child));
      if (child._shown === false) {
        if (active.has(child)) unload(child);
      } else if (!active.has(child)) {
        boot(child);
        if (
          child._frame !== 1 &&
          !child.placement.sync &&
          !child.placement.start
        )
          child.enter(1);
        else runFrame(child);
      }
    }
    const index = clip.def.classic?.[frame];
    if (index !== undefined && clip._frame === frame)
      execute(clip, "", () => vm.run(scripts[index], wrap(clip)));
  }

  function go(clip, playing, a, b) {
    const frame = text(b === undefined ? a : b);
    const target = /^\d+$/.test(frame) ? Number(frame) : frame;
    const absolute = destination(
      clip,
      target,
      b === undefined ? undefined : text(a),
    );
    clip.playing = playing;
    // AS1/AS2 self jumps change the playback state without recursively
    // executing the same frame. Compare absolute indices across scenes.
    if (clip._frame !== absolute) clip.enter(absolute, true);
  }
  const depth = (c) =>
    depths.get(c) ?? (c.parent ? c.parent.getChildIndex(c) - 16384 : 0);
  const atDepth = (parent, d) => parent.children.find((c) => depth(c) === d);
  let created = 0;
  function erase(child) {
    if (child?.parent) {
      unload(child);
      child.parent.removeChild(child);
    }
  }
  function place(parent, child, id, d, init) {
    if (++created > 4096) throw RangeError("Too many dynamic MovieClips");
    d = numeric(d);
    erase(atDepth(parent, d));
    child.name = text(id);
    depths.set(child, d);
    const index = parent.children.findIndex((c) => depth(c) > d);
    parent.addChildAt(child, index < 0 ? parent.children.length : index);
    const scope = wrap(child);
    if (init instanceof Map) for (const [k, v] of init) set(scope, k, v);
    boot(child);
    runFrame(child);
    return scope;
  }
  function checkSubtree(symbol, level) {
    if (level > 128 || ++created > 4096)
      throw RangeError("Too many dynamic MovieClips");
    for (const child of scene.symbols[symbol].children ?? [])
      checkSubtree(child.symbol, level + 1);
  }
  function make(symbol) {
    // Imported classic linkage can refer to a symbol outside the visible
    // document tree. Bound every descendant before the player mounts it.
    checkSubtree(symbol, 0);
    created--; // place() counts the root of the new tree
    const Type = host.libraryClass(symbol, host.flash.display.MovieClip);
    return new Type();
  }
  function duplicate(source, id, d, init) {
    if (!source.parent) return;
    const symbol = source.placement.symbol;
    const copy = symbol ? make(symbol) : new host.flash.display.MovieClip();
    for (const key of Object.values(matrixProps)) copy[key] = source[key];
    return place(source.parent, copy, id, d, init);
  }
  function drag(clip, lock, left, top, right, bottom) {
    let bounds;
    if (left !== undefined)
      bounds = new host.flash.geom.Rectangle(
        numeric(left),
        numeric(top),
        numeric(right) - numeric(left),
        numeric(bottom) - numeric(top),
      );
    clip.startDrag(!!lock, bounds);
  }
  function bounds(c, target) {
    const d = c.def;
    const x = d.left ?? 0,
      y = d.top ?? 0,
      w = d.w ?? 0,
      h = d.h ?? 0;
    const pts = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ].map(([x, y]) => target.globalToLocal(c.localToGlobal({ x, y })));
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    return {
      xMin: Math.min(...xs),
      yMin: Math.min(...ys),
      xMax: Math.max(...xs),
      yMax: Math.max(...ys),
    };
  }
  const methods = table({
    ...style,
    play: (c) => c.play(),
    stop: (c) => c.stop(),
    nextFrame: (c) => c.nextFrame(),
    prevFrame: (c) => c.prevFrame(),
    nextScene: (c) => c.nextScene(),
    prevScene: (c) => c.prevScene(),
    gotoAndPlay: (c, a, b) => go(c, true, a, b),
    gotoAndStop: (c, a, b) => go(c, false, a, b),
    __target: (c, v) => wrap(resolve(c, v)),
    getProperty: (c, v, k) => get(wrap(resolve(c, v)), k),
    setProperty: (c, v, k, value) => set(wrap(resolve(c, v)), k, value),
    targetPath: (c, v) => path(resolve(c, v)),
    eval: (c, v) => wrap(resolve(c, v)),
    getDepth: depth,
    getNextHighestDepth: (c) =>
      c.children.reduce((n, child) => Math.max(depth(child) + 1, n), 0),
    getInstanceAtDepth: (c, d) => wrap(atDepth(c, numeric(d))),
    swapDepths(c, other) {
      const target = byScope.get(other) ?? atDepth(c.parent, numeric(other));
      if (target) {
        const a = depth(c),
          b = depth(target);
        c.parent.swapChildren(c, target);
        depths.set(c, b);
        depths.set(target, a);
      } else depths.set(c, numeric(other));
    },
    createEmptyMovieClip: (c, id, d) =>
      place(c, new host.flash.display.MovieClip(), id, d),
    attachBitmap(c, data, d, snap, smoothing) {
      const { surface, width, height } = getBitmap(data);
      const bitmap = new host.flash.display.MovieClip();
      bitmap.def = { frames: 1, w: width, h: height, smoothing: !!smoothing };
      bitmap.bitmap = surface;
      place(c, bitmap, "", d);
    },
    createTextField(c, id, d, x, y, w, h) {
      const field = new host.flash.display.MovieClip();
      field.def = {
        frames: 1,
        w: numeric(w),
        h: numeric(h),
        canvasText: true,
        ink: "#000000",
        align: "left",
        size: 12,
        weight: "400",
      };
      field.x = numeric(x);
      field.y = numeric(y);
      field.text = "";
      return place(c, field, id, d);
    },
    duplicateMovieClip(c, id, d, init) {
      const from = resolve(c, id);
      if (from && typeof d === "string") return duplicate(from, d, init);
      return duplicate(c, id, d, init);
    },
    removeMovieClip: (c, target) =>
      erase(target === undefined ? c : resolve(c, target)),
    removeTextField: erase,
    attachMovie(c, className, id, d, init) {
      const entry = Object.entries(scene.symbols).find(
        ([, def]) => (def.classicLinkage ?? def.linkage) === className,
      );
      if (entry) return place(c, make(entry[0]), id, d, init);
    },
    startDrag(c, lock, ...args) {
      if (byScope.has(lock) || typeof lock === "string")
        drag(resolve(c, lock), ...args);
      else drag(c, lock, ...args);
    },
    stopDrag: (c) => c.stopDrag(),
    setMask(c, mask) {
      c.mask = byScope.get(mask) ?? null;
    },
    hitTest(c, a, b, shape) {
      const target = byScope.get(a);
      if (!target) return c.hitTestPoint(numeric(a), numeric(b), !!shape);
      const u = bounds(c, root),
        v = bounds(target, root);
      return (
        u.xMin <= v.xMax &&
        u.xMax >= v.xMin &&
        u.yMin <= v.yMax &&
        u.yMax >= v.yMin
      );
    },
    getBounds: (c, target) => table(bounds(c, byScope.get(target) ?? c)),
    getBytesLoaded: () => 1,
    getBytesTotal: () => 1,
  });

  for (const fn of ["localToGlobal", "globalToLocal"])
    methods.set(name(fn), (c, pt) => {
      const result = c[fn]({
        x: numeric(get(pt, "x")),
        y: numeric(get(pt, "y")),
      });
      set(pt, "x", result.x);
      set(pt, "y", result.y);
    });
  for (const fn of [
    "clear",
    "beginFill",
    "endFill",
    "lineStyle",
    "moveTo",
    "lineTo",
    "curveTo",
  ]) {
    const alpha = { beginFill: 1, lineStyle: 2 }[fn];
    methods.set(name(fn), (c, ...args) => {
      const values = args.map(numeric);
      if (values.length > alpha) values[alpha] /= 100;
      c.graphics[fn](...values);
    });
  }
  return {
    scene,
    link(bindings) {
      host = bindings;
      return host.flash.display.MovieClip;
    },
    initialize(stage) {
      root = stage;
      environment({
        lib,
        vm,
        root,
        scope: wrap(root),
        flash: host.flash,
        trace: host.trace,
        table,
      });
      getBitmap = bitmapData(lib, table, vm);
      installStorage(lib, root.def.title, vm.charge);
      lib.set(
        lib.globals.get(name("Object")),
        "registerClass",
        (id, constructor) => {
          if (constructor == null) return registered.delete(text(id));
          if (typeof constructor !== "function") return false;
          registered.set(text(id), constructor);
          return true;
        },
      );
      vm.run(classes, lib.globals);
    },
    runFrame,
  };
}
