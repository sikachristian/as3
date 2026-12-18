import { EventDispatcher, Event, FocusEvent } from "./events.js";
import { Point, Graphics } from "./graphics.js";
import {
  pose,
  graphicFrame,
  solveBones,
  transforms,
  paintSkin,
  sampleTrack,
} from "./motion.js";
import { placementMatrix, sliceRegions, artwork, maskPath } from "./artwork.js";

// Function constructors are required by Royale's generated base calls.
export const BlendMode = Object.freeze({
  NORMAL: "normal",
  LAYER: "layer",
  MULTIPLY: "multiply",
  SCREEN: "screen",
  LIGHTEN: "lighten",
  DARKEN: "darken",
  DIFFERENCE: "difference",
  ADD: "add",
  OVERLAY: "overlay",
  HARDLIGHT: "hardlight",
});
class AccessibilityProperties {
  name = "";
  description = "";
  silent = false;
  forceSimple = false;
}
export function DisplayObject() {
  this.accessibilityProperties = null;
  this.doubleClickEnabled = false;
  this.blendMode = BlendMode.NORMAL;
  this.graphics = new Graphics();
  this.mask = null;
  this.parent = null;
  this.name = "";
  this.placement = {};
  this.def = { frames: 1 };
  this._frame = 1;
  this.x = this.y = 0;
  this.scaleX = this.scaleY = this.alpha = 1;
  this.enabled = this.useHandCursor = this.visible = true;
  EventDispatcher.call(this);
  this.children = [];
  this.playing = true;
  this.rotation = 0;
}

export function InteractiveObject() {
  DisplayObject.call(this);
  this.tabEnabled = true;
  this.tabIndex = -1;
  this.mouseEnabled = true;
}
export function DisplayObjectContainer() {
  InteractiveObject.call(this);
  this.tabChildren = true;
  this.mouseChildren = true;
}
export function Sprite() {
  DisplayObjectContainer.call(this);
  this.buttonMode = false;
  this.hitArea = null;
  this._dropTarget = null;
}
export function MovieClip() {
  Sprite.call(this);
}
export class SimpleButton extends InteractiveObject {
  constructor(
    upState = null,
    overState = null,
    downState = null,
    hitTestState = null,
  ) {
    super();
    Object.assign(this, { upState, overState, downState, hitTestState });
  }
}
export function Shape() {
  DisplayObject.call(this);
}
Object.setPrototypeOf(DisplayObject.prototype, EventDispatcher.prototype);
Object.setPrototypeOf(Shape.prototype, DisplayObject.prototype);
Object.setPrototypeOf(InteractiveObject.prototype, DisplayObject.prototype);
Object.setPrototypeOf(
  DisplayObjectContainer.prototype,
  InteractiveObject.prototype,
);
Object.setPrototypeOf(Sprite.prototype, DisplayObjectContainer.prototype);
Object.setPrototypeOf(MovieClip.prototype, Sprite.prototype);
export class Rectangle {
  constructor(x = 0, y = 0, width = 0, height = 0) {
    this.setTo(x, y, width, height);
  }
  setTo(x, y, width, height) {
    Object.assign(this, { x, y, width, height });
  }
  get topLeft() {
    return new Point(this.left, this.top);
  }
  set topLeft(p) {
    this.left = p.x;
    this.top = p.y;
  }
  get bottomRight() {
    return new Point(this.right, this.bottom);
  }
  set bottomRight(p) {
    this.right = p.x;
    this.bottom = p.y;
  }
  get size() {
    return new Point(this.width, this.height);
  }
  set size(p) {
    this.width = p.x;
    this.height = p.y;
  }
  copyFrom(r) {
    this.setTo(r.x, r.y, r.width, r.height);
  }
  offsetPoint(p) {
    this.offset(p.x, p.y);
  }
  inflatePoint(p) {
    this.inflate(p.x, p.y);
  }
  toString() {
    return (
      "(x=" +
      this.x +
      ", y=" +
      this.y +
      ", w=" +
      this.width +
      ", h=" +
      this.height +
      ")"
    );
  }
  get left() {
    return this.x;
  }
  get top() {
    return this.y;
  }
  get right() {
    return this.x + this.width;
  }
  get bottom() {
    return this.y + this.height;
  }
  set left(n) {
    this.width = this.right - n;
    this.x = n;
  }
  set top(n) {
    this.height = this.bottom - n;
    this.y = n;
  }
  set right(n) {
    this.width = n - this.x;
  }
  set bottom(n) {
    this.height = n - this.y;
  }
  clone() {
    return new Rectangle(this.x, this.y, this.width, this.height);
  }
  equals(other) {
    return (
      this.x === other.x &&
      this.y === other.y &&
      this.width === other.width &&
      this.height === other.height
    );
  }
  isEmpty() {
    return this.width <= 0 || this.height <= 0;
  }
  setEmpty() {
    this.setTo(0, 0, 0, 0);
  }
  contains(x, y) {
    return x >= this.x && y >= this.y && x < this.right && y < this.bottom;
  }
  containsPoint(p) {
    return this.contains(p.x, p.y);
  }
  containsRect(r) {
    return (
      r.x >= this.x &&
      r.y >= this.y &&
      r.right <= this.right &&
      r.bottom <= this.bottom
    );
  }
  offset(dx, dy) {
    this.x += dx;
    this.y += dy;
  }
  inflate(dx, dy) {
    this.offset(-dx, -dy);
    this.width += 2 * dx;
    this.height += 2 * dy;
  }
  intersection(r) {
    const x = Math.max(this.x, r.x),
      y = Math.max(this.y, r.y);
    const result = new Rectangle(
      x,
      y,
      Math.min(this.right, r.right) - x,
      Math.min(this.bottom, r.bottom) - y,
    );
    return result.isEmpty() ? new Rectangle() : result;
  }
  intersects(r) {
    return !this.intersection(r).isEmpty();
  }
  union(r) {
    if (this.isEmpty()) return r.clone();
    if (r.isEmpty()) return this.clone();
    const x = Math.min(this.x, r.x),
      y = Math.min(this.y, r.y);
    return new Rectangle(
      x,
      y,
      Math.max(this.right, r.right) - x,
      Math.max(this.bottom, r.bottom) - y,
    );
  }
}
function moveDrag(root, outside = false) {
  const drag = root._drag;
  if (!drag) return;
  const { clip, dx, dy, bounds } = drag;
  if (clip.stage !== root) {
    root._drag = null;
    return;
  }
  clip._dropTarget = outside
    ? null
    : (objectsUnder(root, root._pointer, clip).at(-1) ?? null);
  const point = clip.parent.globalToLocal(root._pointer);
  clip.x = point.x + dx;
  clip.y = point.y + dy;
  if (bounds) {
    clip.x = Math.max(bounds.left, Math.min(bounds.right, clip.x));
    clip.y = Math.max(bounds.top, Math.min(bounds.bottom, clip.y));
  }
}
Object.defineProperty(Sprite.prototype, "dropTarget", {
  get() {
    return this._dropTarget;
  },
});
Sprite.prototype.startDrag = function (lockCenter = false, bounds = null) {
  if (!this.parent || !this.stage) return;
  const root = this.stage;
  const pos = this.parent.globalToLocal(root._pointer);
  root._drag = {
    clip: this,
    dx: lockCenter ? 0 : this.x - pos.x,
    dy: lockCenter ? 0 : this.y - pos.y,
    bounds: bounds?.clone(),
  };
  moveDrag(root);
};
Sprite.prototype.stopDrag = function () {
  if (this.stage) this.stage._drag = null;
};
// Named anchors are valid frame targets. Frame comments never enter the
// label table. A real frame label wins over an imported name collision.
export function frameLabels(def) {
  const labels = { ...def.labels };
  for (const layer of def.children ?? [])
    for (const f in layer.frameMarkers) {
      const mark = layer.frameMarkers[f];
      if (mark.type === "anchor" && !Object.hasOwn(labels, mark.text))
        Object.defineProperty(labels, mark.text, {
          value: +f,
          enumerable: true,
        });
    }
  return labels;
}
export function sceneList(def) {
  const targets = Object.entries(frameLabels(def));
  const entries = Object.entries({ 1: "Scene 1", ...def.sceneStarts });
  return entries.map(([key, name], i) => {
    const start = Number(key),
      limit = Number(entries[i + 1]?.[0] ?? def.frames + 1);
    const labels = targets
      .filter(([, f]) => f >= start && f < limit)
      .map(([name, f]) => ({ name, frame: f - start + 1 }))
      .sort((a, b) => a.frame - b.frame);
    return { name, start, numFrames: limit - start, labels };
  });
}
function destination(clip, target, name) {
  const scene =
    name == null ? clip.currentScene : clip.scenes.find((s) => s.name === name);
  if (!scene) throw Error("Unknown scene " + name);
  const f =
    typeof target === "string"
      ? scene.labels.find((l) => l.name === target)?.frame
      : target;
  if (!Number.isInteger(f) || f < 1 || f > scene.numFrames)
    throw Error("Unknown frame " + target);
  return scene.start + f - 1;
}
Object.defineProperties(MovieClip.prototype, {
  scenes: {
    get() {
      return sceneList(this.def);
    },
  },
  currentScene: {
    get() {
      return this.scenes.findLast((s) => s.start <= this._frame);
    },
  },
  currentFrame: {
    get() {
      return this._frame - this.currentScene.start + 1;
    },
  },
  totalFrames: {
    get() {
      return this.def.frames;
    },
  },
  framesLoaded: {
    get() {
      return this.totalFrames;
    },
  },
  isPlaying: {
    get() {
      return !this.placement.sync && this.playing && this.totalFrames > 1;
    },
  },
  currentLabels: {
    get() {
      return this.currentScene.labels;
    },
  },
  currentLabel: {
    get() {
      return (
        this.currentLabels.findLast((l) => l.frame <= this.currentFrame)
          ?.name ?? null
      );
    },
  },
  currentFrameLabel: {
    get() {
      return (
        this.currentLabels.find((l) => l.frame === this.currentFrame)?.name ??
        null
      );
    },
  },
});
Object.defineProperties(DisplayObjectContainer.prototype, {
  numChildren: {
    get() {
      return this.children.length;
    },
  },
});
Object.defineProperties(DisplayObject.prototype, {
  mouseX: {
    get() {
      return this.globalToLocal(this.root._pointer ?? new Point()).x;
    },
  },
  mouseY: {
    get() {
      return this.globalToLocal(this.root._pointer ?? new Point()).y;
    },
  },
  stage: {
    get() {
      return this.root._stage ?? null;
    },
  },
  root: {
    get() {
      return this.parent?.root ?? this;
    },
  },
});
function checkIndex(index, count) {
  if (!Number.isInteger(index) || index < 0 || index >= count)
    throw new RangeError("Display index " + index);
}
function broadcastStage(node, type) {
  node.dispatchEvent(new Event(type));
  for (const child of [...node.children]) broadcastStage(child, type);
}
Object.assign(DisplayObjectContainer.prototype, {
  contains(child) {
    for (let c = child; c; c = c.parent) if (c === this) return true;
    return false;
  },
  getChildByName(name) {
    return this.children.find((child) => child.name === name) ?? null;
  },
  getChildAt(index) {
    checkIndex(index, this.numChildren);
    return this.children[index];
  },
  getChildIndex(child) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error("Expected a direct child");
    return index;
  },
  addChild(child) {
    return this.addChildAt(child, this.numChildren);
  },
  addChildAt(child, index) {
    checkIndex(index, this.numChildren + 1);
    for (let n = this; n; n = n.parent)
      if (child === n) throw Error("Display list cycle");
    if (child.parent === this) {
      this.children.splice(this.getChildIndex(child), 1);
      this.children.splice(index, 0, child);
      return child;
    }
    child.parent?.removeChild(child);
    child.parent = this;
    this.children.splice(index, 0, child);
    child.dispatchEvent(new Event(Event.ADDED, true));
    if (child.stage) broadcastStage(child, Event.ADDED_TO_STAGE);
    return child;
  },
  removeChild(child) {
    return this.removeChildAt(this.getChildIndex(child));
  },
  removeChildAt(index) {
    const child = this.getChildAt(index);
    if (child._removing) throw Error("Reentrant child removal");
    child._removing = true;
    try {
      child.dispatchEvent(new Event(Event.REMOVED, true));
      if (child.stage) broadcastStage(child, Event.REMOVED_FROM_STAGE);
    } finally {
      child._removing = false;
    }
    this.children.splice(this.getChildIndex(child), 1);
    child.parent = null;
    return child;
  },
  removeChildren(begin = 0, end = 2147483647) {
    if (!Number.isInteger(end) || end < begin)
      throw new RangeError("Invalid display range");
    checkIndex(begin, this.numChildren + 1);
    for (const child of this.children.slice(begin, end + 1))
      this.removeChild(child);
  },
  setChildIndex(child, index) {
    checkIndex(index, this.numChildren);
    this.getChildIndex(child);
    this.addChildAt(child, index);
  },
  swapChildren(a, b) {
    this.swapChildrenAt(this.getChildIndex(a), this.getChildIndex(b));
  },
  swapChildrenAt(i, j) {
    const a = this.getChildAt(i),
      b = this.getChildAt(j);
    this.children[i] = b;
    this.children[j] = a;
  },
});
Object.assign(MovieClip.prototype, {
  enter(target) {
    if (target !== 1) throw Error("Unknown frame " + target);
  },
  nextScene() {
    const next = this.scenes.find((s) => s.start > this._frame);
    if (next) this.gotoAndPlay(1, next.name);
  },
  prevScene() {
    const start = this.currentScene.start;
    const prev = this.scenes.findLast((s) => s.start < start);
    if (prev) this.gotoAndPlay(1, prev.name);
  },
  nextFrame() {
    this.stop();
    if (this._frame < this.totalFrames) this.enter(this._frame + 1);
  },
  prevFrame() {
    this.stop();
    if (this._frame > 1) this.enter(this._frame - 1);
  },
});
MovieClip.prototype.stop = function () {
  this.playing = false;
};
MovieClip.prototype.play = function () {
  this.playing = true;
};
MovieClip.prototype.gotoAndPlay = function (frame, name) {
  const f = destination(this, frame, name);
  this.play();
  this.enter(f, true);
};
MovieClip.prototype.gotoAndStop = function (frame, name) {
  const f = destination(this, frame, name);
  this.stop();
  this.enter(f, true);
};
function world(clip) {
  let result = new DOMMatrix();
  for (let c = clip; c; c = c.parent) {
    result.preMultiplySelf(placementMatrix(c, c.placement));
  }
  return result;
}
function projectPoint(matrix, p) {
  const { x, y } = matrix.transformPoint(p);
  return new Point(x, y);
}
DisplayObject.prototype.localToGlobal = function (point) {
  return projectPoint(world(this), point);
};
DisplayObject.prototype.globalToLocal = function (point) {
  return projectPoint(world(this).inverse(), point);
};
let probe;
function isMask(clip) {
  return clip.parent?.children.some((child) => child.mask === clip);
}
function withinLayer(clip, point, areaRoot) {
  if (isMask(clip)) return null;
  if (clip.mask && clip.parent) {
    const pos = clip.parent.globalToLocal(point);
    const test = new OffscreenCanvas(1, 1).getContext("2d");
    if (!test.isPointInPath(maskPath(clip.mask), pos.x, pos.y)) return null;
  }
  if ((!areaRoot && !clip.visible) || clip._shown === false) return null;
  return true;
}
function objectsUnder(container, point, excluded) {
  const result = [];
  function visit(parent) {
    for (const child of parent.children) {
      if (child === excluded || !withinLayer(child, point, false)) continue;
      if (hitContent(child, point, true, false, true)) result.push(child);
      visit(child);
    }
  }
  visit(container);
  return result;
}
DisplayObjectContainer.prototype.getObjectsUnderPoint = function (point) {
  return objectsUnder(this, point);
};
// All display objects in this player belong to the same local document.
DisplayObjectContainer.prototype.areInaccessibleObjectsUnderPoint =
  function () {
    return false;
  };
function hit(clip, point, exact, picking = false, areaRoot = false) {
  if (!withinLayer(clip, point, areaRoot)) return null;
  const slices = sliceRegions(clip);
  if (slices) {
    const { x, y } = clip.globalToLocal(point);
    const cell = slices.find(
      (c) => x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height,
    );
    if (!cell) return null;
    point = clip.localToGlobal(
      new Point((x - cell.e) / cell.a, (y - cell.f) / cell.d),
    );
  }
  return hitContent(clip, point, exact, picking, false);
}
function hitContent(clip, point, exact, picking, ownOnly) {
  const disabled = picking && clip.mouseEnabled === false;
  if (picking && clip.hitArea) {
    const area = clip.hitArea;
    const probePoint = area.parent ? point : clip.globalToLocal(point);
    return !disabled && hit(area, probePoint, true, false, true) ? clip : null;
  }
  if (
    disabled &&
    (clip instanceof SimpleButton || clip.mouseChildren === false)
  )
    return null;
  if (clip.def.stateButton && clip.parent) {
    // Sample only the hit frame. Do not dispatch scripts or audio while probing.
    const saved = clip._frame;
    clip._frame = 4;
    applyFrame(clip);
    const inside = clip.children.some((child) => hit(child, point, true));
    clip._frame = saved;
    applyFrame(clip);
    return inside && clip.enabled && !disabled ? clip : null;
  }
  if (clip instanceof SimpleButton) {
    const area = clip.hitTestState;
    if (!clip.enabled || !area || area === clip || area.parent) return null;
    return hit(area, clip.globalToLocal(point), true) ? clip : null;
  }
  if (!ownOnly)
    for (let i = clip.children.length - 1; i >= 0; i--) {
      const target = hit(
        clip.children[i],
        point,
        exact,
        picking && clip.mouseChildren,
      );
      if (!target) continue;
      if (picking && (!clip.mouseChildren || target instanceof Shape)) {
        if (disabled) continue;
        return clip;
      }
      return target;
    }
  if (disabled) return null;
  if (clip._covered) return null;
  if (clip._mesh) {
    const local = clip.parent.globalToLocal(point);
    probe ??= new OffscreenCanvas(1, 1).getContext("2d", {
      willReadFrequently: true,
    });
    probe.reset();
    probe.translate(-local.x, -local.y);
    paintSkin(probe, clip);
    return probe.getImageData(0, 0, 1, 1).data[3] ? clip : null;
  }
  const { x, y } = clip.globalToLocal(point);
  if (!Number.isFinite(x)) return null;
  const d = clip.def;
  if ((clip.button || !exact) && d.w)
    return x >= (d.left ?? 0) &&
      y >= (d.top ?? 0) &&
      x < (d.left ?? 0) + (clip._fieldWidth ?? d.w) &&
      y < (d.top ?? 0) + d.h
      ? clip
      : null;
  if (!clip.bitmap && !d.art && !clip.graphics.paths.length) return null;
  // Replay local art into a single pixel to test fills, outlines and text.
  probe ??= new OffscreenCanvas(1, 1).getContext("2d", {
    willReadFrequently: true,
  });
  probe.reset();
  probe.translate(0.5 - x, 0.5 - y);
  if (clip.bitmap) {
    probe.imageSmoothingEnabled = d.smoothing !== false;
    probe.drawImage(clip.bitmap, 0, 0, d.w, d.h);
  }
  artwork(probe, clip);
  clip.graphics._paint(probe);
  return probe.getImageData(0, 0, 1, 1).data[3] ? clip : null;
}
DisplayObject.prototype.hitTestPoint = function (x, y, shapeFlag = false) {
  return !!hit(this, new Point(x, y), shapeFlag);
};

// A shared provider retains object identity while each list owns its selection.
class DataProvider extends EventDispatcher {
  constructor(value = null) {
    super();
    this.items =
      value instanceof DataProvider ? value.toArray() : Array.from(value ?? []);
    this.views = new Set();
  }
  get length() {
    return this.items.length;
  }
  getItemAt(index) {
    if (index < 0 || index >= this.length)
      throw new RangeError("Invalid item index");
    return this.items[index];
  }
  getItemIndex(item) {
    return this.items.indexOf(item);
  }
  toArray() {
    return this.items.slice();
  }
  change(index, count, ...items) {
    if (index < 0 || index + count > this.length)
      throw new RangeError("Invalid item index");
    const prior = Array.from(this.views, (view) => [view, view.selectedItem]);
    const [removed] = this.items.splice(index, count, ...items);
    for (const [view, selection] of prior) view.refreshOptions(selection);
    return removed;
  }
  addItem(item) {
    this.addItemAt(item, this.length);
  }
  addItemAt(item, index) {
    this.change(index, 0, item);
  }
  removeItemAt(index) {
    return this.change(index, 1);
  }
  removeAll() {
    this.change(0, this.length);
  }
  replaceItemAt(item, index) {
    return this.change(index, 1, item);
  }
}

class ComboBox extends Sprite {
  constructor() {
    super();
    this.setSize(120, 24);
    this.button = document.createElement("select");
    this.button.style.cssText = "position:absolute;box-sizing:border-box";
    this.button.onfocus = () =>
      this.dispatchEvent(new FocusEvent(FocusEvent.FOCUS_IN, true));
    this.button.onblur = () =>
      this.dispatchEvent(new FocusEvent(FocusEvent.FOCUS_OUT, true));
    this.button.onchange = () => this.dispatchEvent(new Event(Event.CHANGE));
    this._field = "label";
    this.dataProvider = new DataProvider();
  }
  setSize(width, height) {
    this.def.w = width;
    this.def.h = height;
  }
  get dataProvider() {
    return this._provider;
  }
  set dataProvider(provider) {
    this._provider?.views.delete(this);
    this._provider = provider;
    provider.views.add(this);
    this.refreshOptions(null);
  }
  refreshOptions(previous) {
    const index = this.dataProvider.getItemIndex(previous);
    this.button.replaceChildren(
      ...this.dataProvider.items.map(
        (item) => new Option(String(item[this.labelField] ?? item)),
      ),
    );
    this.selectedIndex = Math.max(0, index);
  }
  get labelField() {
    return this._field;
  }
  set labelField(label) {
    this._field = label;
    this.refreshOptions(this.selectedItem);
  }
  get selectedIndex() {
    return this.button.selectedIndex;
  }
  set selectedIndex(index) {
    this.button.selectedIndex = index;
  }
  get selectedItem() {
    return this.selectedIndex < 0 ? null : this.getItemAt(this.selectedIndex);
  }
  set selectedItem(item) {
    this.selectedIndex = this.dataProvider.getItemIndex(item);
  }
  get selectedLabel() {
    return this.button.selectedOptions[0]?.text ?? "";
  }
  get value() {
    return this.selectedItem?.data ?? null;
  }
  get length() {
    return this.dataProvider.length;
  }
  addItem(item) {
    this.dataProvider.addItem(item);
  }
  getItemAt(index) {
    return this.dataProvider.getItemAt(index);
  }
  removeItemAt(index) {
    return this.dataProvider.removeItemAt(index);
  }
  removeAll() {
    this.dataProvider.removeAll();
  }
}

// Install once per Test Movie module. Standalone hosts keep their own
// exception policy. Do not prevent the browser's default error reporting.
if (
  typeof document !== "undefined" &&
  document.querySelector('meta[name="as3-preview"]')
) {
  const report = (error) =>
    parent.postMessage({ as3Trace: "Uncaught " + String(error) }, "*");
  window.addEventListener("error", (event) =>
    report(event.error ?? event.message),
  );
  window.addEventListener("unhandledrejection", (event) =>
    report(event.reason),
  );
}
function applyFrame(clip, linearExport = false) {
  if (!clip.children.length) return;
  for (const child of clip.children) {
    const p = child.placement;
    // Held exposures and single-channel tracks don't need a full pose.
    if (!p.keys && !p.ik && !p.perspective) {
      child._shown =
        !p.show || (clip._frame >= p.show[0] && clip._frame <= p.show[1]);
      child._colorEffect = p.colorEffect;
      child._shape = undefined;
      if (p.sync && (!linearExport || child._shown))
        child.enter(graphicFrame(p, clip._frame, child.totalFrames));
      if (p.track) child[p.track[0]] = sampleTrack(p.track, clip._frame);
      continue;
    }
    const v = pose(p, clip._frame);
    child._shown = v.visible;
    if (p.ik) {
      child.fk = v.fk;
      child.shoulder = v.shoulder;
      child.flex = v.flex;
      child.wrist = v.wrist;
    }
    child._shape = v.shape;
    child._colorEffect = v.colorEffect;
    if (p.perspective)
      child._plane = {
        tiltX: v.tiltX ?? 0,
        tiltY: v.tiltY ?? 0,
        depth: v.depth ?? 0,
      };
    // During script-free capture an unexposed Graphic has no observable
    // timeline. Seek it from the parent clock as soon as it reappears.
    if (p.sync && (!linearExport || v.visible))
      child.enter(graphicFrame(p, clip._frame, child.totalFrames));
    if (p.keys) for (const k of transforms) child[k] = v[k];
    if (p.track) child[p.track[0]] = v[p.track[0]];
  }
  solveBones(clip.children, clip._frame, clip._fps);
}

export {
  AccessibilityProperties,
  DataProvider,
  ComboBox,
  moveDrag,
  broadcastStage,
  hit,
  applyFrame,
};
