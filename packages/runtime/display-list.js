import { EventDispatcher, Event } from "./events.js";
import { Point, Graphics } from "./graphics.js";
import { paintSkin } from "./motion.js";
import { sceneList, destination, applyFrame } from "./clip-timeline.js";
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

export { AccessibilityProperties, moveDrag, broadcastStage, hit };
