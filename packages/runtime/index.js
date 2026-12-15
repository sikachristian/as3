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
export function DisplayObject() {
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

export function EventDispatcher() {
  this.listeners = new Map();
}
export function InteractiveObject() {
  DisplayObject.call(this);
  this.mouseEnabled = true;
}
export function DisplayObjectContainer() {
  InteractiveObject.call(this);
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
function moveDrag(root) {
  const drag = root._drag;
  if (!drag) return;
  const { clip, dx, dy, bounds } = drag;
  if (clip.stage !== root) {
    root._drag = null;
    return;
  }
  clip._dropTarget = objectsUnder(root, root._pointer, clip).at(-1) ?? null;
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
export function sceneList(def) {
  const entries = Object.entries({ 1: "Scene 1", ...def.sceneStarts });
  return entries.map(([key, name], i) => {
    const start = Number(key),
      limit = Number(entries[i + 1]?.[0] ?? def.frames + 1);
    const labels = Object.entries(def.labels ?? {})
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
EventDispatcher.prototype.addEventListener = function (
  type,
  fn,
  capture = false,
  priority = 0,
) {
  if (!this.listeners.has(type)) this.listeners.set(type, []);
  const list = this.listeners.get(type);
  if (!list.some((e) => e.fn === fn && e.capture === capture)) {
    list.push({ fn, capture, priority });
    list.sort((a, b) => b.priority - a.priority);
  }
};
EventDispatcher.prototype.removeEventListener = function (
  type,
  fn,
  capture = false,
) {
  const list = this.listeners.get(type);
  if (list)
    this.listeners.set(
      type,
      list.filter((e) => e.fn !== fn || e.capture !== capture),
    );
};
EventDispatcher.prototype.hasEventListener = function (type) {
  return !!this.listeners.get(type)?.length;
};
EventDispatcher.prototype.willTrigger = function (type) {
  for (let n = this; n; n = n.parent) if (n.hasEventListener(type)) return true;
  return false;
};
EventDispatcher.prototype.dispatch = EventDispatcher.prototype.dispatchEvent =
  function (event) {
    if (event.target) event = event.clone();
    event.target = this;
    const path = [];
    if (event.bubbles) for (let n = this.parent; n; n = n.parent) path.push(n);
    function fire(node, phase) {
      const list = node.listeners.get(event.type);
      if (!list) return;
      event.currentTarget = node;
      event.eventPhase = phase;
      for (const listener of [...list]) {
        if (
          listener.capture === (phase === 1) &&
          node.listeners.get(event.type).includes(listener)
        )
          listener.fn.call(node, event);
        if (event.immediate) break;
      }
    }
    for (let i = path.length - 1; i >= 0 && !event.stopped; i--)
      fire(path[i], 1);
    if (!event.stopped) fire(this, 2);
    for (const node of path) {
      if (event.stopped) break;
      fire(node, 3);
    }
    return !event.defaultPrevented;
  };
MovieClip.prototype.stop = function () {
  this.playing = false;
};
MovieClip.prototype.play = function () {
  this.playing = true;
};
MovieClip.prototype.gotoAndPlay = function (frame, name) {
  const f = destination(this, frame, name);
  this.play();
  this.enter(f);
};
MovieClip.prototype.gotoAndStop = function (frame, name) {
  const f = destination(this, frame, name);
  this.stop();
  this.enter(f);
};
export class Event {
  static ADDED = "added";
  static REMOVED = "removed";
  static ADDED_TO_STAGE = "addedToStage";
  static REMOVED_FROM_STAGE = "removedFromStage";
  static CHANGE = "change";
  static ENTER_FRAME = "enterFrame";
  static EXIT_FRAME = "exitFrame";
  constructor(type, bubbles = false, cancelable = false) {
    this.type = type;
    this.bubbles = bubbles;
    this.cancelable = cancelable;
    this.defaultPrevented = false;
  }
  clone() {
    return new this.constructor(this.type, this.bubbles, this.cancelable);
  }
  stopPropagation() {
    this.stopped = true;
  }
  stopImmediatePropagation() {
    this.stopped = this.immediate = true;
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  isDefaultPrevented() {
    return this.defaultPrevented;
  }
}
export class KeyboardEvent extends Event {
  static KEY_DOWN = "keyDown";
  static KEY_UP = "keyUp";
  constructor(
    type,
    bubbles = true,
    cancelable = false,
    charCode = 0,
    keyCode = 0,
    keyLocation = 0,
    ctrlKey = false,
    altKey = false,
    shiftKey = false,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      charCode,
      keyCode,
      keyLocation,
      ctrlKey,
      altKey,
      shiftKey,
    });
  }
  clone() {
    return new KeyboardEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.charCode,
      this.keyCode,
      this.keyLocation,
      this.ctrlKey,
      this.altKey,
      this.shiftKey,
    );
  }
}
export class MouseEvent extends Event {
  static CLICK = "click";
  static ROLL_OVER = "rollOver";
  static ROLL_OUT = "rollOut";
  static MOUSE_OVER = "mouseOver";
  static MOUSE_OUT = "mouseOut";
  static MOUSE_WHEEL = "mouseWheel";
  static DOUBLE_CLICK = "doubleClick";
  static MOUSE_DOWN = "mouseDown";
  static MOUSE_MOVE = "mouseMove";
  static MOUSE_UP = "mouseUp";
  constructor(type, bubbles = true, cancelable = false) {
    super(type, bubbles, cancelable);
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
export function placementMatrix(v, p) {
  const px = p.pivotX ?? 0,
    py = p.pivotY ?? 0;
  return new DOMMatrix()
    .translate(v.x + px, v.y + py)
    .rotate(v.rotation)
    .scale(v.scaleX, v.scaleY)
    .translate(-px, -py);
}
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
function shapePath(clip) {
  const path = new Path2D();
  for (const [x, y] of clip._shape.points)
    path.lineTo(x * clip.def.w, y * clip.def.h);
  path.closePath();
  return path;
}
function gradient(ctx, d, start) {
  const x = d.w / 2,
    y = d.h / 2;
  let fill;
  if (d.gradient === "radial")
    fill = ctx.createRadialGradient(x, y, 0, x, y, Math.max(x, y));
  else {
    const angle = ((d.angle ?? 0) * Math.PI) / 180;
    const dx = Math.cos(angle),
      dy = Math.sin(angle),
      extent = Math.abs(dx) * x + Math.abs(dy) * y;
    fill = ctx.createLinearGradient(
      x - dx * extent,
      y - dy * extent,
      x + dx * extent,
      y + dy * extent,
    );
  }
  fill.addColorStop(0, start);
  fill.addColorStop(1, d.endColor ?? "#ffffff");
  return fill;
}
function artwork(ctx, clip) {
  const d = clip.def;
  const paint = d.gradient
    ? gradient(ctx, d, clip._shape?.fill ?? d.fill)
    : undefined;
  if (d.pattern === "dash") ctx.setLineDash([9, 6]);
  if (d.pattern === "dot") ctx.setLineDash([0.1, 8]);
  let path;
  if (clip._shape) {
    ctx.fillStyle = paint ?? clip._shape.fill;
    path = shapePath(clip);
    ctx.fill(path);
  } else for (const shape of d.art ?? []) draw(ctx, shape, paint);
  if (d.outline) {
    ctx.strokeStyle = d.lineColor ?? "#000000";
    ctx.lineWidth = d.outline;
    ctx.lineJoin = ctx.lineCap = "round";
    if (path) ctx.stroke(path);
    else ctx.stroke();
  }
  if (d.pattern) ctx.setLineDash([]);
}
function maskPath(mask, wire = false) {
  const path = new Path2D();
  if (mask._shown === false) return path;
  if (mask._shape) path.addPath(shapePath(mask));
  else
    for (const [kind, x, y, a, b, , radius = 0] of mask.def.art ?? []) {
      if (wire && kind === "stroke") {
        path.moveTo(...a[0]);
        for (const pt of a) path.lineTo(...pt);
      }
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
  if (wire && (mask.bitmap || mask.button))
    path.rect(0, 0, mask.def.w, mask.def.h);
  for (const item of mask.graphics.paths)
    if (item.fill) path.addPath(item.path);
  const result = new Path2D();
  result.addPath(path, placementMatrix(mask, mask.placement));
  return result;
}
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
      x < (d.left ?? 0) + d.w &&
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
  if (clip.bitmap) probe.drawImage(clip.bitmap, 0, 0, d.w, d.h);
  artwork(probe, clip);
  clip.graphics._paint(probe);
  return probe.getImageData(0, 0, 1, 1).data[3] ? clip : null;
}
DisplayObject.prototype.hitTestPoint = function (x, y, shapeFlag = false) {
  return !!hit(this, new Point(x, y), shapeFlag);
};

export const Endian = Object.freeze({
  BIG_ENDIAN: "bigEndian",
  LITTLE_ENDIAN: "littleEndian",
});
export class EOFError extends Error {
  constructor(
    message = "Error #2030: End of file was encountered.",
    id = 2030,
  ) {
    super(message);
    this.name = "EOFError";
    this.errorID = id;
  }
}

// A ByteArray has a logical length independent of its cursor and storage capacity.
export class ByteArray {
  constructor() {
    this._endian = Endian.BIG_ENDIAN;
    this._position = 0;
    this._length = 0;
    this._bytes = new Uint8Array(0);
    this._view = new DataView(this._bytes.buffer);
    const index = (key) => typeof key === "string" && String(key >>> 0) === key;
    return new Proxy(this, {
      get(target, key) {
        return index(key)
          ? target._bytes.subarray(0, target.length)[key]
          : target[key];
      },
      set(target, key, value) {
        if (index(key)) {
          target._reserve(Number(key) + 1);
          target._bytes[key] = value;
        } else target[key] = value;
        return true;
      },
    });
  }
  get endian() {
    return this._endian;
  }
  set endian(value) {
    if (value !== Endian.BIG_ENDIAN && value !== Endian.LITTLE_ENDIAN)
      throw new RangeError("Invalid endian");
    this._endian = value;
  }
  get position() {
    return this._position;
  }
  set position(value) {
    this._position = value >>> 0;
  }
  get length() {
    return this._length;
  }
  set length(value) {
    value >>>= 0;
    if (value < this.length) {
      this._bytes.fill(0, value, this.length);
      this._length = value;
      this.position = Math.min(value, this.position);
    } else this._reserve(value);
  }
  get bytesAvailable() {
    return Math.max(0, this.length - this.position);
  }
  _reserve(end) {
    if (end > 0xffffffff) throw new RangeError("ByteArray length overflow");
    if (end > this._bytes.length) {
      const next = new Uint8Array(
        Math.max(64, end, Math.min(0xffffffff, this._bytes.length * 2)),
      );
      next.set(this._bytes);
      this._bytes = next;
      this._view = new DataView(next.buffer);
    }
    this._length = Math.max(this.length, end);
  }
  clear() {
    this._length = this._position = 0;
    this._bytes = new Uint8Array(0);
    this._view = new DataView(this._bytes.buffer);
  }
  _take(n) {
    if (n > this.bytesAvailable) throw new EOFError();
    const at = this.position;
    this.position += n;
    return at;
  }
  _put(data, at) {
    this._reserve(at + data.length);
    this._bytes.set(data, at);
  }
  readBytes(bytes, offset = 0, length = 0) {
    const n = length >>> 0 || this.bytesAvailable;
    const at = this._take(n);
    bytes._put(this._bytes.subarray(at, at + n), offset >>> 0);
  }
  writeBytes(bytes, offset = 0, length = 0) {
    const at = Math.min(bytes.length, offset >>> 0);
    const n = Math.min(bytes.length - at, length >>> 0 || bytes.length);
    this._put(bytes._bytes.subarray(at, at + n), this.position);
    this.position += n;
  }
  writeUTF(value) {
    const data = new TextEncoder().encode(value);
    if (data.length > 65535)
      throw new RangeError("UTF-8 string exceeds 65535 bytes");
    this.writeShort(data.length);
    this._put(data, this.position);
    this.position += data.length;
  }
  writeUTFBytes(value) {
    const data = new TextEncoder().encode(value);
    this._put(data, this.position);
    this.position += data.length;
  }
  readUTF() {
    return this.readUTFBytes(this.readUnsignedShort());
  }
  readUTFBytes(length) {
    const n = length >>> 0,
      at = this._take(n);
    return new TextDecoder().decode(this._bytes.subarray(at, at + n));
  }
  toString() {
    return new TextDecoder().decode(this._bytes.subarray(0, this.length));
  }
  readBoolean() {
    return this.readByte() !== 0;
  }
  writeBoolean(value) {
    this.writeByte(Number(!!value));
  }
  _read(method, size) {
    return this._view[method](
      this._take(size),
      this.endian === Endian.LITTLE_ENDIAN,
    );
  }
  _write(method, size, value) {
    this._reserve(this.position + size);
    this._view[method](
      this.position,
      value,
      this.endian === Endian.LITTLE_ENDIAN,
    );
    this.position += size;
  }
  readByte() {
    return this._read("getInt8", 1);
  }
  writeByte(value) {
    this._write("setInt8", 1, value);
  }
  readUnsignedByte() {
    return this._read("getUint8", 1);
  }
  readShort() {
    return this._read("getInt16", 2);
  }
  writeShort(value) {
    this._write("setInt16", 2, value);
  }
  readUnsignedShort() {
    return this._read("getUint16", 2);
  }
  readInt() {
    return this._read("getInt32", 4);
  }
  writeInt(value) {
    this._write("setInt32", 4, value);
  }
  readUnsignedInt() {
    return this._read("getUint32", 4);
  }
  writeUnsignedInt(value) {
    this._write("setUint32", 4, value);
  }
  readFloat() {
    return this._read("getFloat32", 4);
  }
  writeFloat(value) {
    this._write("setFloat32", 4, value);
  }
  readDouble() {
    return this._read("getFloat64", 8);
  }
  writeDouble(value) {
    this._write("setFloat64", 8, value);
  }
}

export class TimerEvent extends Event {
  static TIMER = "timer";
  static TIMER_COMPLETE = "timerComplete";
}
function timerClass(timers) {
  return class Timer extends EventDispatcher {
    constructor(delay, repeatCount = 0) {
      super();
      this.currentCount = 0;
      this.delay = delay;
      this.repeatCount = repeatCount;
    }
    get running() {
      return timers.has(this);
    }
    get delay() {
      return this._delay;
    }
    set delay(value) {
      if (!Number.isFinite(value) || value < 0)
        throw new RangeError("Invalid delay");
      this._delay = value;
      this.elapsed = 0;
    }
    get repeatCount() {
      return this._repeat;
    }
    set repeatCount(value) {
      this._repeat = value;
      if (value > 0 && value <= this.currentCount) this.stop();
    }
    start() {
      timers.add(this);
    }
    stop() {
      timers.delete(this);
      this.elapsed = 0;
    }
    reset() {
      this.stop();
      this.currentCount = 0;
    }
    advance(ms) {
      this.elapsed += ms;
      if (this.elapsed < this.delay) return;
      this.elapsed %= Math.max(this.delay, 1);
      this.currentCount++;
      this.dispatchEvent(new TimerEvent(TimerEvent.TIMER));
      if (this.repeatCount && this.currentCount >= this.repeatCount) {
        this.stop();
        this.dispatchEvent(new TimerEvent(TimerEvent.TIMER_COMPLETE));
      }
    }
  };
}

function linkDocument(link, timers, scene, libraryClass) {
  const linked = new Set(
    Object.values(scene.symbols)
      .map((def) => def.linkage)
      .filter(Boolean),
  );
  const bound = new WeakMap();
  // Royale emits synthVector for typed literals and CHECK_INDEX for writes.
  const vectors = new Map();
  const checkIndex = Symbol("checkIndex");
  function synthVector(type) {
    if (vectors.has(type)) return vectors.get(type);
    const cast = new Map([
      ["int", (v) => v | 0],
      ["uint", (v) => v >>> 0],
      ["Number", Number],
    ]).get(type);
    if (!cast) throw new TypeError("Unsupported vector type " + type);
    class NumericVector extends Array {
      constructor(length = 0, fixed = false) {
        super(length >>> 0);
        this.fill(0);
        this.fixed = fixed;
        return new Proxy(this, {
          set(target, key, value) {
            if (key === "length") {
              if (target.fixed && value !== target.length)
                throw new RangeError("Fixed vector");
              const previous = target.length;
              target.length = value;
              if (value > previous) target.fill(0, previous);
            } else if (typeof key === "string" && String(key >>> 0) === key) {
              target[checkIndex](Number(key));
              target[key] = cast(value);
            } else target[key] = value;
            return true;
          },
        });
      }
      [checkIndex](index) {
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index > this.length ||
          (this.fixed && index === this.length)
        )
          throw new RangeError("Vector index out of bounds");
        return index;
      }
      static coerce(values) {
        const result = new NumericVector(values.length);
        for (let i = 0; i < values.length; i++) result[i] = values[i];
        return result;
      }
    }
    vectors.set(type, NumericVector);
    return NumericVector;
  }
  const Language = {
    synthVector,
    CHECK_INDEX: checkIndex,
    is(value, Type) {
      if (value == null) return false;
      if (Type === Object) return true;
      if (Type === Number) return typeof value === "number";
      if (Type === String) return typeof value === "string";
      if (Type === Boolean) return typeof value === "boolean";
      return value instanceof Type;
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
          "flash.errors.EOFError",
          "flash.events.TimerEvent",
          "flash.events.EventDispatcher",
          "flash.events.Event",
          "flash.text.TextField",
          "flash.events.MouseEvent",
          "flash.events.KeyboardEvent",
          "org.apache.royale.utils.Language",
        ].includes(name)
      )
        throw Error("Unknown import " + name);
    },
    inherits(child, parent) {
      child.prototype = Object.create(parent.prototype);
      child.prototype.constructor = child;
      child.base = (self, method, ...args) =>
        parent.prototype[method].apply(self, args);
    },
  };
  const start = performance.now();
  return link({
    libraryClass,
    trace(...args) {
      console.log(...args);
      if (document.querySelector('meta[name="as3-preview"]'))
        parent.postMessage({ as3Trace: args.map(String).join(" ") }, "*");
    },
    goog,
    flash: {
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
      events: { Event, MouseEvent, KeyboardEvent, EventDispatcher, TimerEvent },
    },
    org: { apache: { royale: { utils: { Language } } } },
  });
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
        const angle = Math.atan2(v - y, u - x);
        const dx = Math.sin(angle) * size,
          dy = -Math.cos(angle) * size;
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
export function draw(
  ctx,
  [kind, x, y, a, b, color, radius = 0, profile, samples],
  paint,
) {
  ctx.fillStyle = paint ?? color;
  if (kind === "stroke" && profile)
    return inkStroke(ctx, a, b, profile, samples);
  if (kind === "stroke") {
    ctx.beginPath();
    ctx.lineWidth = b;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = paint ?? color;
    ctx.moveTo(...a[0]);
    for (let i = 1; i < a.length - 1; i++)
      ctx.quadraticCurveTo(
        ...a[i],
        (a[i][0] + a[i + 1][0]) / 2,
        (a[i][1] + a[i + 1][1]) / 2,
      );
    ctx.lineTo(...a.at(-1));
    ctx.stroke();
  } else if (kind === "rect") {
    ctx.beginPath();
    ctx.roundRect(x, y, a, b, radius);
    ctx.fill();
  } else if (kind === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(x + a / 2, y + b / 2, a / 2, b / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "circle") {
    ctx.fillStyle = paint ?? b;
    ctx.beginPath();
    ctx.arc(x, y, a, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "text") {
    ctx.font = "bold " + a + "px monospace";
    ctx.fillText(b, x, y);
  } else throw Error("Unsupported artwork " + kind);
}
const transforms = ["x", "y", "scaleX", "scaleY", "rotation", "alpha"];
const properties = [...transforms, "shoulder", "flex"];
// The time axis of a cubic Bezier is monotone when both control times are in [0,1].
export function easeAt(mode, t) {
  if (Array.isArray(mode)) {
    if (t === 0 || t === 1) return t;
    const [x1, y1, x2, y2] = mode;
    const cubic = (p, q, v) =>
      3 * (1 - v) * (1 - v) * v * p + 3 * (1 - v) * v * v * q + v * v * v;
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 30; i++) {
      const u = (lo + hi) / 2;
      if (cubic(x1, x2, u) < t) lo = u;
      else hi = u;
    }
    return cubic(y1, y2, (lo + hi) / 2);
  }
  if (mode === "in") return t * t;
  if (mode === "out") return t * (2 - t);
  if (mode === "smooth") return t * t * (3 - 2 * t);
  return t;
}
// Link the entire keyed span to an arc-length table baked by the editor.
// No guide artwork has to be published with the movie.
function guidePose(v, p, frames, f) {
  if (frames.length < 2 || f < frames[0]) return;
  const first = frames[0],
    end = frames.at(-1);
  const t = easeAt(
    p.keys[first].ease,
    Math.min(1, (f - first) / (end - first)),
  );
  const path = p.motionPath;
  const distance =
    Math.max(0, Math.min(1, p.reversePath ? 1 - t : t)) * path.at(-1)[2];
  let lo = 1,
    hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (path[mid][2] < distance) lo = mid + 1;
    else hi = mid;
  }
  const [x, y, start] = path[lo - 1],
    [a, b, finish] = path[lo];
  const u = (distance - start) / (finish - start);
  v.x = x + (a - x) * u;
  v.y = y + (b - y) * u;
  if (p.orientPath)
    v.rotation =
      (Math.atan2(b - y, a - x) * 180) / Math.PI + (p.reversePath ? 180 : 0);
}
// A hint pairs two contour samples. Interpolate the correspondence between
// successive pairs, wrapping at the contour seam. Ignore incomplete pairs.
function matchedContour(points, hints) {
  const anchors = hints
    .filter(([a, b]) => a !== null && b !== null)
    .sort(([a], [b]) => a - b);
  if (!anchors.length) return points;
  const n = points.length;
  return points.map((_, i) => {
    const next = anchors.findIndex(([a]) => a > i);
    const [x, a] = anchors.at(next < 0 ? -1 : next - 1);
    const [y, b] = anchors[next < 0 ? 0 : next];
    const t = ((i - x + n) % n) / ((y - x + n) % n || n);
    const at = (a + t * ((b - a + n) % n || n)) % n;
    const j = Math.floor(at);
    return points[j].map((v, k) => v + (points[(j + 1) % n][k] - v) * (at - j));
  });
}
export function pose(p, f) {
  const { track, show, keys } = p;
  const value = {
    rotation: p.rotation ?? 0,
    fk: p.fk ?? false,
    shoulder: p.shoulder ?? 0,
    flex: p.flex ?? 0,
    scaleX: p.scaleX ?? 1,
    scaleY: p.scaleY ?? 1,
    alpha: p.alpha ?? 1,
    x: p.x ?? 0,
    y: p.y ?? 0,
    visible: !show || (f >= show[0] && f <= show[1]),
  };
  if (track) {
    const [key, a, b, start, end, ease] = track;
    const t = Math.max(0, Math.min(1, (f - a) / (b - a)));
    value[key] = start + (end - start) * (ease === "quad" ? t * t : t);
  }
  if (keys) {
    const frames = Object.keys(keys).map(Number);
    const a = frames.findLast((k) => k <= f);
    const b = frames.find((k) => k > f);
    if (a) {
      const from = keys[a];
      Object.assign(value, from);
      if (from.shape) value.shape = { ...from.shape };
      if (from.tween && b && keys[b].visible) {
        const t = (f - a) / (b - a);
        const u = easeAt(from.ease, t);
        for (const k of properties) {
          const progress = easeAt(from.curves?.[k] || from.ease, t);
          value[k] += ((keys[b][k] ?? value[k]) - value[k]) * progress;
          if (k === "x" || k === "y") {
            const bend = k === "x" ? from.bendX : from.bendY;
            value[k] += 4 * progress * (1 - progress) * (bend ?? 0);
          }
        }
        if (from.shape && keys[b].shape && f !== a) {
          const start = from.shape,
            end = keys[b].shape;
          const destination = from.hints
            ? matchedContour(end.points, from.hints)
            : end.points;
          const mix = (x, y) => x + (y - x) * u;
          const byte = (s, i) => parseInt(s.fill.slice(i, i + 2), 16);
          value.shape = {
            kind: "custom",
            points: start.points.map((point, i) =>
              point.map((x, j) => mix(x, destination[i][j])),
            ),
            fill:
              "#" +
              [1, 3, 5]
                .map((i) =>
                  Math.round(mix(byte(start, i), byte(end, i)))
                    .toString(16)
                    .padStart(2, "0"),
                )
                .join(""),
          };
        }
      }
    }
    if (p.motionPath) guidePose(value, p, frames, f);
  }
  return value;
}
export function graphicFrame(p, frame, total) {
  const first = p.start ?? 1;
  if (p.sync === "single") return first;
  const index = first - 1 + Math.max(0, frame - (p.show?.[0] ?? 1));
  return p.sync === "once" ? Math.min(total, index + 1) : 1 + (index % total);
}
// A quadratic transition between the two rigid spans keeps the tangent
// continuous. Shared cross sections form a tapered strip in parent space.
function skinMesh(chain, rig) {
  const { x, y, jx, jy, angle, elbow } = chain;
  const { a, b, skin } = rig;
  const range = Math.min(a, b, Math.max(1, skin.softness));
  const end = angle + elbow;
  const sections = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      s = t * (a + b);
    const u = Math.max(0, Math.min(1, (s - a + range) / (2 * range)));
    const first = Math.min(s, a - range) + range * (2 * u - u * u);
    const second = Math.max(0, s - a - range) + range * u * u;
    const px = x + first * Math.cos(angle) + second * Math.cos(end);
    const py = y + first * Math.sin(angle) + second * Math.sin(end);
    const radius = (skin.width + (skin.tip - skin.width) * t) / 2;
    const nx = -Math.sin(angle + elbow * u) * radius,
      ny = Math.cos(angle + elbow * u) * radius;
    sections.push([
      [px - nx, py - ny],
      [px + nx, py + ny],
    ]);
  }
  return sections;
}
// Map one right triangle of the source strip to three posed vertices.
function textureFace(ctx, image, a, b, c, u, v, du, dv) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineTo(...c);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (b[0] - a[0]) / du,
    (b[1] - a[1]) / du,
    (c[0] - a[0]) / dv,
    (c[1] - a[1]) / dv,
    ...a,
  );
  ctx.drawImage(image, -u, -v);
  ctx.restore();
}
function paintSkin(ctx, clip) {
  const rows = clip._mesh;
  if (clip._texture && !clip._wire) {
    const source = clip._texture,
      h = source.height,
      step = source.width / (rows.length - 1);
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = rows[i - 1],
        [c, d] = rows[i];
      textureFace(ctx, source, a, c, b, (i - 1) * step, 0, step, h);
      textureFace(ctx, source, d, b, c, i * step, h, -step, -h);
    }
  } else {
    ctx.beginPath();
    for (const row of rows) ctx.lineTo(...row[0]);
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(...rows[i][1]);
    ctx.closePath();
    if (clip._wire) {
      ctx.strokeStyle = clip._wire;
      ctx.stroke();
    } else {
      ctx.fillStyle = clip.placement.ik.skin.color;
      ctx.fill();
    }
  }
}
// Solve in parent coordinates. Each bone extends along local +X from its pivot.
function constrainRotation(angle, limits) {
  if (!limits) return angle;
  const normalized = Math.atan2(Math.sin(angle), Math.cos(angle));
  return Math.max(
    (limits[0] * Math.PI) / 180,
    Math.min((limits[1] * Math.PI) / 180, normalized),
  );
}
export function solveBones(children) {
  for (const child of children) {
    child._mesh = null;
    child._covered = false;
  }
  for (const upper of children) {
    const p = upper.placement,
      rig = p.ik;
    if (!rig) continue;
    const lower = children.find((c) => c.name === rig.lower);
    const target = children.find((c) => c.name === rig.target);
    if (!lower || !target) continue;
    const x = upper.x + (p.pivotX ?? 0),
      y = upper.y + (p.pivotY ?? 0);
    const dx = target.x + (target.placement.pivotX ?? 0) - x;
    const dy = target.y + (target.placement.pivotY ?? 0) - y;
    const a = rig.a,
      b = rig.b;
    const cosine = (dx * dx + dy * dy - a * a - b * b) / (2 * a * b);
    const elbow = constrainRotation(
      upper.fk
        ? (upper.flex * Math.PI) / 180
        : (rig.reverse ? -1 : 1) * Math.acos(Math.max(-1, Math.min(1, cosine))),
      rig.elbowLimits,
    );
    const angle = constrainRotation(
      upper.fk
        ? (upper.shoulder * Math.PI) / 180
        : Math.atan2(dy, dx) -
            Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow)),
      rig.shoulderLimits,
    );
    upper.rotation = (angle * 180) / Math.PI + (rig.upperOffset ?? 0);
    lower.rotation = ((angle + elbow) * 180) / Math.PI + (rig.lowerOffset ?? 0);
    lower.x = x + a * Math.cos(angle) - (lower.placement.pivotX ?? 0);
    const jx = x + a * Math.cos(angle),
      jy = y + a * Math.sin(angle);
    lower.y = jy - (lower.placement.pivotY ?? 0);
    const tx = jx + b * Math.cos(angle + elbow),
      ty = jy + b * Math.sin(angle + elbow);
    if (upper.fk) {
      target.x = tx - (target.placement.pivotX ?? 0);
      target.y = ty - (target.placement.pivotY ?? 0);
    }
    upper._chain = { x, y, jx, jy, tx, ty, angle, elbow, lower, target };
    if (rig.skin) {
      upper._mesh = skinMesh(upper._chain, rig);
      lower._covered = true;
    }
  }
}
function applyFrame(clip) {
  for (const child of clip.children) {
    const p = child.placement;
    const v = pose(p, clip._frame);
    child._shown = v.visible;
    if (p.ik) {
      child.fk = v.fk;
      child.shoulder = v.shoulder;
      child.flex = v.flex;
    }
    child._shape = v.shape;
    if (p.sync) child.enter(graphicFrame(p, clip._frame, child.totalFrames));
    if (p.keys) for (const k of transforms) child[k] = v[k];
    if (p.track) child[p.track[0]] = v[p.track[0]];
  }
  solveBones(clip.children);
}
export function decodeBitmap(encoded) {
  return createImageBitmap(
    new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
  );
}
export async function createPlayer({
  container,
  project,
  autoplay = false,
  images = new Map(),
}) {
  const { scene, link } = project;
  if (scene.version !== 1) throw Error("Unsupported project version");
  const timers = new Set();
  // Keep authored placements on their raw constructors. AS3 new expressions
  // receive a constructor that hydrates a fresh tree before returning it.
  const Main = linkDocument(
    link,
    timers,
    scene,
    (symbol, Type) =>
      new Proxy(Type, {
        construct(Target) {
          const start = clips.length;
          const result = mount(new Target(), { symbol });
          const subtree = clips.splice(start);
          for (const item of subtree.reverse()) item.enter(item._frame);
          return result;
        },
      }),
  );
  const host = document.createElement("div");
  host.style.cssText =
    "position:relative;width:100%;container-type:inline-size;overflow:hidden";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%";
  const sheet = document.createElement("style");
  sheet.textContent = `
[data-as3-button] {background:var(--up)}
[data-as3-button]:enabled:hover {background:var(--over)}
[data-as3-button]:enabled:active {background:var(--down)}
[data-as3-button]::after {content:"";position:absolute;inset:var(--hit)}
`;
  host.append(canvas, sheet);
  const ctx = canvas.getContext("2d");
  const clips = [];
  const controls = new WeakMap();
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Movie stage");
  let running = false,
    dead = false,
    request,
    last,
    elapsed = 0,
    depth = 0;
  let sound,
    pendingResume,
    pendingPause,
    volume,
    muted = false;
  function setMuted(value) {
    muted = value;
    if (volume) volume.gain.value = muted ? 0 : 1;
  }
  function unlock() {
    if (!sound && Object.values(scene.symbols).some((data) => data.cues)) {
      sound = new AudioContext();
      volume = sound.createGain();
      volume.connect(sound.destination);
      setMuted(muted);
      pendingResume = sound.resume();
    }
  }
  host.addEventListener("click", unlock, true);
  const buffers = new Map(),
    voices = new Map();
  for (const [id, data] of Object.entries(scene.sounds ?? {})) {
    const bytes = Uint8Array.from(atob(data.bytes), (c) => c.charCodeAt(0));
    buffers.set(
      id,
      await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer),
    );
    voices.set(id, new Set());
  }
  function playCue(cue) {
    if (typeof cue === "number") return chime(cue);
    const active = voices.get(cue.id);
    if (cue.mode === "stop") {
      for (const source of active) source.stop();
      active.clear();
      return;
    }
    if (cue.mode === "start" && active.size) return;
    startVoice(cue, 0, (cue.end - cue.start) * cue.plays);
  }
  function startVoice(cue, offset, duration) {
    const active = voices.get(cue.id);
    const source = sound.createBufferSource(),
      gain = sound.createGain();
    source.buffer = buffers.get(cue.id);
    source.loop = cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    gain.gain.value = cue.volume;
    source.connect(gain).connect(volume);
    active.add(source);
    source.onended = () => active.delete(source);
    source.start(0, cue.start + (offset % (cue.end - cue.start)), duration);
    return source;
  }
  // A stream belongs to a clip and spans the interval up to its next cue.
  // Seek into the trimmed region on entry, including after a wrap or jump.
  const streaming = [];
  function syncStream(track) {
    const { clip, times, voice } = track;
    const frame = clip._frame;
    const from = times.findLast((n) => n <= frame);
    const cue = clip.def.cues[from];
    const playing =
      clip.isPlaying && clip.root === root && cue?.mode === "stream";
    const offset = (frame - from) / scene.fps;
    if (voice) {
      const drift = Math.abs(sound.currentTime - track.epoch - offset);
      if (
        playing &&
        from === track.from &&
        frame >= track.frame &&
        drift < 1.25 / scene.fps + 0.06
      ) {
        track.frame = frame;
        return;
      }
      if (voices.get(track.id).delete(voice)) voice.stop();
      track.voice = null;
    }
    if (!playing) return;
    const end = times.find((n) => n > from) ?? clip.totalFrames + 1;
    const duration =
      Math.min((end - from) / scene.fps, (cue.end - cue.start) * cue.plays) -
      offset;
    if (duration <= 0) return;
    track.id = cue.id;
    track.voice = startVoice(cue, offset, duration);
    track.frame = frame;
    track.from = from;
    track.epoch = sound.currentTime - offset;
  }

  function chime(hz) {
    const tone = sound.createOscillator(),
      gain = sound.createGain(),
      t = sound.currentTime;
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    tone.connect(gain).connect(volume);
    tone.start(t);
    tone.stop(t + 0.56);
  }
  function mount(clip, p) {
    clips.push(clip);
    const def = scene.symbols[p.symbol];
    Object.assign(clip, {
      placement: p,
      blendMode: p.blendMode ?? BlendMode.NORMAL,
      def,
      visible: true,
      x: p.x ?? 0,
      y: p.y ?? 0,
      _frame: p.start ?? 1,
      name: p.name ?? "",
      alpha: p.alpha ?? 1,
      scaleX: p.scaleX ?? 1,
      scaleY: p.scaleY ?? 1,
      rotation: p.rotation ?? 0,
    });
    if (Object.values(def.cues ?? {}).some((cue) => cue.mode === "stream"))
      streaming.push({ clip, times: Object.keys(def.cues).map(Number) });
    clip.enter = (target) => {
      const frame = target;
      if (!Number.isInteger(frame) || frame < 1 || frame > def.frames)
        throw Error("Unknown frame " + target);
      if (depth >= 64) throw Error("Recursive frame jump");
      clip._frame = frame;
      applyFrame(clip);
      if (
        !p.sync &&
        sound &&
        running &&
        def.cues?.[frame] &&
        def.cues[frame].mode !== "stream"
      )
        playCue(def.cues[frame]);
      if (!p.sync && def.scripts?.[frame]) {
        depth++;
        try {
          clip["frame" + frame]();
        } finally {
          depth--;
        }
      }
    };
    for (const child of def.children ?? []) {
      if (child.name in MovieClip.prototype || Object.hasOwn(clip, child.name))
        throw Error("Reserved instance " + child.name);
      const Type = Main.symbols?.get(child.symbol) ?? MovieClip;
      clip[child.name] = mount(new Type(), child);
      clip.addChild(clip[child.name]);
    }
    for (const child of clip.children)
      if (child.placement.mask)
        child.mask = clip.getChildByName(child.placement.mask);
    if (def.canvasText) clip.text = def.text;
    else if (def.field) {
      const input = def.field === "input";
      const element = document.createElement(
        input ? (def.mode === "multiline" ? "textarea" : "input") : "output",
      );
      element.setAttribute("aria-label", def.label ?? p.name);
      element.value = def.text;
      element.dir = def.direction ?? "auto";
      if (input) {
        if (def.mode === "password") element.type = "password";
        if (def.maxChars) element.maxLength = def.maxChars;
        element.oninput = () =>
          clip.dispatchEvent(new Event(Event.CHANGE, true));
        clip.setSelection = (start, end) =>
          element.setSelectionRange(start, end);
        clip.replaceSelectedText = (text) =>
          element.setRangeText(
            text,
            element.selectionStart,
            element.selectionEnd,
            "end",
          );
        Object.defineProperties(clip, {
          selectionBeginIndex: { get: () => element.selectionStart },
          selectionEndIndex: { get: () => element.selectionEnd },
          caretIndex: {
            get: () =>
              element.selectionDirection === "backward"
                ? element.selectionStart
                : element.selectionEnd,
          },
        });
      }
      clip.appendText = (text) => (element.value += text);
      Object.defineProperty(clip, "length", {
        get: () => element.value.length,
      });
      element.style.cssText =
        "position:absolute;display:flex;align-items:center;box-sizing:border-box;white-space:pre-wrap;overflow:hidden;border:0;padding:" +
        (input ? "0 1em" : "0");
      element.style.resize = "none";
      element.style.overflowWrap = "anywhere";
      element.style.backgroundColor = def.fill ?? "transparent";
      element.style.color = def.ink ?? "#fff";
      Object.defineProperty(clip, "text", {
        get: () => element.value,
        set: (value) => (element.value = value),
      });
      clip.button = element;
      host.append(element);
    }
    if (def.button) {
      const button = document.createElement("button");
      button.textContent = def.button;
      button.style.cssText =
        "position:absolute;width:22%;height:15%;font:600 1rem monospace;border:0;color:#122633;cursor:pointer";
      button.dataset.as3Button = "";
      button.style.setProperty("--up", def.fill ?? "#ffb947");
      button.style.setProperty("--over", def.over ?? "#ffcc77");
      button.style.setProperty("--down", def.down ?? "#d68d22");
      button.style.setProperty(
        "--hit",
        (-100 * Math.max(0, def.hit ?? 0)) / scene.width + "cqw",
      );
      button.style.color = def.ink ?? "#122633";
      clip.button = button;
      host.append(button);
    }
    if (clip.button) controls.set(clip.button, clip);
    return clip;
  }
  const root = mount(new Main(), { symbol: scene.root });
  for (const clip of clips) {
    const source = scene.symbols[clip.placement.ik?.skin?.source];
    if (source) {
      if (source.bitmap) {
        if (!images.has(source.bitmap))
          images.set(source.bitmap, await decodeBitmap(source.bitmap));
        clip._texture = images.get(source.bitmap);
      } else {
        const texture = new OffscreenCanvas(
          Math.ceil(source.w),
          Math.ceil(source.h),
        );
        const g = texture.getContext("2d");
        g.translate(-(source.left ?? 0), -(source.top ?? 0));
        artwork(g, { def: source });
        clip._texture = texture;
      }
    }
    const key = clip.def.bitmap;
    if (key) {
      if (!images.has(key)) images.set(key, await decodeBitmap(key));
      clip.bitmap = images.get(key);
    }
  }
  root._stage = root;
  root._pointer = new Point();
  root.stageWidth = scene.width;
  root.stageHeight = scene.height;
  broadcastStage(root, Event.ADDED_TO_STAGE);
  host.onkeydown = host.onkeyup = (e) => {
    if (!running) return;
    const event = new KeyboardEvent(
      e.type === "keydown" ? KeyboardEvent.KEY_DOWN : KeyboardEvent.KEY_UP,
      true,
      true,
      e.key.length === 1 ? e.key.charCodeAt(0) : 0,
      e.keyCode,
      e.location,
      e.ctrlKey,
      e.altKey,
      e.shiftKey,
    );
    if (!(controls.get(e.target) ?? root).dispatchEvent(event))
      e.preventDefault();
    paint();
  };
  let hover = null,
    pressed = null;
  function pointer(e) {
    if (!running || (e.type === "mouseleave" && host.contains(e.relatedTarget)))
      return;
    const rect = canvas.getBoundingClientRect();
    const stage = new Point(
      ((e.clientX - rect.left) * scene.width) / rect.width,
      ((e.clientY - rect.top) * scene.height) / rect.height,
    );
    root._pointer = stage;
    if (e.type === "mousemove") moveDrag(root);
    const target =
      e.type === "mouseleave"
        ? null
        : (controls.get(e.target) ?? hit(root, stage, true, true) ?? root);
    function emit(node, type, relatedObject = null, bubbles = true) {
      const local = node.globalToLocal(stage);
      const event = new MouseEvent(type, bubbles);
      Object.assign(event, {
        stageX: stage.x,
        stageY: stage.y,
        localX: local.x,
        localY: local.y,
        relatedObject,
        buttonDown: !!e.buttons,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        delta: type === MouseEvent.MOUSE_WHEEL ? -Math.sign(e.deltaY) : 0,
      });
      node.dispatch(event);
    }
    if (e.type === "mousedown") pressed = target;
    if (!e.buttons) pressed = null;
    canvas.style.cursor =
      (target instanceof SimpleButton ||
        target?.def.stateButton ||
        target?.buttonMode) &&
      target.useHandCursor
        ? "pointer"
        : "default";
    if (hover !== target) {
      const old = hover;
      hover = target;
      const chain = (node) => {
        const result = [];
        for (let n = node; n; n = n.parent) result.push(n);
        return result;
      };
      const from = chain(old),
        to = chain(target);
      if (old) emit(old, MouseEvent.MOUSE_OUT, target);
      for (const node of from)
        if (!to.includes(node)) emit(node, MouseEvent.ROLL_OUT, target, false);
      for (const node of to.reverse())
        if (!from.includes(node)) emit(node, MouseEvent.ROLL_OVER, old, false);
      if (target) emit(target, MouseEvent.MOUSE_OVER, old);
    }
    if (target && (e.type !== "dblclick" || target.doubleClickEnabled))
      emit(
        target,
        {
          mousedown: MouseEvent.MOUSE_DOWN,
          mouseup: MouseEvent.MOUSE_UP,
          mousemove: MouseEvent.MOUSE_MOVE,
          click: MouseEvent.CLICK,
          dblclick: MouseEvent.DOUBLE_CLICK,
          wheel: MouseEvent.MOUSE_WHEEL,
        }[e.type],
      );
    paint();
  }
  const pointerEvents = [
    "onclick",
    "onmousemove",
    "onmousedown",
    "onmouseup",
    "onmouseleave",
    "ondblclick",
    "onwheel",
  ];
  const surfacesForInput = [
    canvas,
    ...host.querySelectorAll("input,output,button,textarea"),
  ];
  for (const node of surfacesForInput)
    for (const name of pointerEvents) node[name] = pointer;
  // Attach all named children before running the first frame of any timeline.
  for (const clip of clips.slice().reverse()) clip.enter(clip._frame);
  const blends = {
    add: "lighter",
    hardlight: "hard-light",
    layer: "source-over",
  };
  function filterChain(value, scale) {
    return (
      [value]
        .flat()
        .filter((fx) => !fx.disabled)
        .map((fx) => effectStyle(fx, scale))
        .join(" ") || "none"
    );
  }
  function effectStyle(fx, scale) {
    if (fx.type === "color")
      return `brightness(${fx.brightness}%) contrast(${fx.contrast}%) saturate(${fx.saturation}%) hue-rotate(${fx.hue}deg)`;
    const radius = fx.radius * scale + "px";
    if (fx.type === "blur") return "blur(" + radius + ")";
    const offset =
      fx.type === "glow"
        ? "0px 0px"
        : fx.x * scale + "px " + fx.y * scale + "px";
    return `drop-shadow(${offset} ${radius} ${fx.color})`;
  }
  // WebKit can accept an expando named filter without filtering the canvas.
  // Compose the isolated layer before applying its blend mode to the parent.
  function softwareFilters(context, stack) {
    const { width: w, height: h } = context.canvas;
    for (const fx of [stack].flat()) {
      if (fx.disabled) continue;
      const radius = fx.radius * devicePixelRatio;
      if (fx.type === "shadow" || fx.type === "glow") {
        const source = new OffscreenCanvas(w, h);
        source.getContext("2d").drawImage(context.canvas, 0, 0);
        context.save();
        context.resetTransform();
        context.clearRect(0, 0, w, h);
        context.shadowColor = fx.color;
        context.shadowBlur = 2 * radius;
        if (fx.type === "shadow") {
          context.shadowOffsetX = fx.x * devicePixelRatio;
          context.shadowOffsetY = fx.y * devicePixelRatio;
        }
        context.drawImage(source, 0, 0);
        context.restore();
        continue;
      }
      const pixels = context.getImageData(0, 0, w, h),
        d = pixels.data;
      if (fx.type === "color") {
        const brightness = fx.brightness / 100,
          contrast = fx.contrast / 100,
          sat = fx.saturation / 100,
          angle = (fx.hue * Math.PI) / 180;
        const cos = Math.cos(angle),
          sin = Math.sin(angle);
        const adjust = (v) =>
          Math.min(
            255,
            Math.max(
              0,
              (Math.min(255, v * brightness) - 127.5) * contrast + 127.5,
            ),
          );
        for (let i = 0; i < d.length; i += 4) {
          const red = adjust(d[i]),
            green = adjust(d[i + 1]),
            blue = adjust(d[i + 2]);
          const y = 0.213 * red + 0.715 * green + 0.072 * blue;
          const r = (red - y) * sat,
            g = (green - y) * sat,
            b = (blue - y) * sat;
          d[i] = y + cos * r + sin * b;
          d[i + 1] = y + cos * g + sin * (0.143 * r + 0.14 * g - 0.283 * b);
          d[i + 2] = y + cos * b - sin * r;
        }
      } else {
        // Three separable box passes approximate a Gaussian. Premultiply to
        // keep transparent pixels from darkening colored edges.
        const size = Math.round(radius),
          divisor = 2 * size + 1;
        const temp = new Uint8ClampedArray(d.length);
        for (let i = 0; i < d.length; i += 4)
          for (let c = 0; c < 3; c++) d[i + c] *= d[i + 3] / 255;
        function pass(src, out, lines, length, stride, step) {
          for (let line = 0; line < lines; line++)
            for (let c = 0; c < 4; c++) {
              const base = line * stride + c;
              let sum = 0;
              for (let i = 0; i <= Math.min(size, length - 1); i++)
                sum += src[base + i * step];
              for (let i = 0; i < length; i++) {
                out[base + i * step] = sum / divisor;
                if (i >= size) sum -= src[base + (i - size) * step];
                if (i + size + 1 < length)
                  sum += src[base + (i + size + 1) * step];
              }
            }
        }
        for (let k = 0; k < 3; k++) {
          pass(d, temp, h, w, w * 4, 4);
          pass(temp, d, w, h, 4, w * 4);
        }
        for (let i = 0; i < d.length; i += 4)
          if (d[i + 3]) for (let c = 0; c < 3; c++) d[i + c] *= 255 / d[i + 3];
      }
      context.putImageData(pixels, 0, 0);
    }
  }
  const surfaces = new WeakMap();
  function render(clip, ancestorShown = true, output = ctx) {
    let target = output;
    const fx = clip.placement.effect;
    if (clip.blendMode !== BlendMode.NORMAL || (fx && !clip.button)) {
      if (!surfaces.has(clip))
        surfaces.set(
          clip,
          new OffscreenCanvas(canvas.width, canvas.height).getContext("2d"),
        );
      target = surfaces.get(clip);
      if (
        target.canvas.width !== canvas.width ||
        target.canvas.height !== canvas.height
      ) {
        target.canvas.width = canvas.width;
        target.canvas.height = canvas.height;
      }
      target.reset();
      target.setTransform(output.getTransform());
    }
    renderContents(clip, ancestorShown, target);
    if (target !== output) {
      output.save();
      output.resetTransform();
      output.globalCompositeOperation =
        blends[clip.blendMode] ?? clip.blendMode;
      if (fx) {
        if ("filter" in output)
          output.filter = filterChain(fx, devicePixelRatio);
        else softwareFilters(target, fx);
      }
      output.drawImage(target.canvas, 0, 0);
      output.restore();
    }
  }
  function renderContents(clip, ancestorShown, ctx) {
    const shown =
      ancestorShown && clip.visible && clip._shown !== false && !isMask(clip);
    ctx.save();
    if (clip.mask && clip.parent) ctx.clip(maskPath(clip.mask));
    if (shown && clip._mesh) {
      ctx.save();
      ctx.globalAlpha *= Math.max(0, Math.min(1, clip.alpha));
      paintSkin(ctx, clip);
      ctx.restore();
    }
    if (shown && clip._wire && !clip._mesh && !clip._covered) {
      ctx.save();
      ctx.strokeStyle = clip._wire;
      ctx.lineWidth = 1.4;
      ctx.stroke(maskPath(clip, true));
      ctx.restore();
    }
    const m = placementMatrix(clip, clip.placement);
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.globalAlpha *= Math.max(0, Math.min(1, clip.alpha));
    if (clip.button) {
      const style = clip.button.style;
      style.width =
        (100 * (clip.def.w ?? scene.width * 0.22)) / scene.width + "%";
      style.height =
        (100 * (clip.def.h ?? scene.height * 0.15)) / scene.height + "%";
      style.font =
        (clip.def.weight ?? "600") +
        " " +
        (100 * (clip.def.size ?? 18)) / scene.width +
        "cqw " +
        (clip.def.font ?? "system-ui");
      if (clip.def.field) {
        style.textAlign = clip.def.align ?? "start";
        style.justifyContent = style.textAlign;
        style.letterSpacing =
          (100 * (clip.def.spacing ?? 0)) / scene.width + "cqw";
      }
      style.borderRadius = (100 * (clip.def.radius ?? 4)) / scene.width + "cqw";
      style.display = shown && !clip._wire ? "flex" : "none";
      if (clip.def.button) {
        style.justifyContent = "center";
        style.cursor =
          clip.useHandCursor && clip.enabled ? "pointer" : "default";
      }
      style.alignItems = "center";
      clip.button.hidden = !shown || !!clip._wire;
      clip.button.disabled = !running || !clip.enabled;
      const { a, b, c, d, e, f } = ctx.getTransform(),
        s = devicePixelRatio;
      style.left = (100 * e) / s / scene.width + "%";
      style.top = (100 * f) / s / scene.height + "%";
      style.transformOrigin = "0 0";
      style.transform =
        "matrix(" + [a / s, b / s, c / s, d / s, 0, 0].join(",") + ")";
      style.opacity = ctx.globalAlpha;
      const fx = clip.placement.effect;
      style.filter = fx
        ? filterChain(fx, container.clientWidth / scene.width)
        : "none";
    }
    if (shown && clip instanceof SimpleButton) {
      let visual = clip.upState;
      if (hover === clip && clip.enabled)
        visual = pressed === clip ? clip.downState : clip.overState;
      if (visual && visual !== clip && !visual.parent)
        render(visual, true, ctx);
    }
    if (clip.def.stateButton && clip.parent) {
      const state =
        hover === clip && clip.enabled ? (pressed === clip ? 3 : 2) : 1;
      if (clip._frame !== state) clip.enter(state);
    }
    const rigid = shown && !clip._wire && !clip._mesh && !clip._covered;
    if (rigid && clip.bitmap)
      ctx.drawImage(clip.bitmap, 0, 0, clip.def.w, clip.def.h);
    if (rigid) artwork(ctx, clip);
    // Imported text paints at its actual display-list depth. Native
    // inputs and buttons retain their interactive HTML elements.
    if (rigid && clip.def.canvasText) {
      const d = clip.def;
      ctx.fillStyle = d.ink;
      ctx.font = d.weight + " " + d.size + "px " + (d.font ?? "system-ui");
      ctx.textBaseline = "middle";
      ctx.textAlign = d.align;
      const x =
        ctx.textAlign === "center"
          ? d.w / 2
          : ctx.textAlign === "right"
            ? d.w
            : 0;
      const lines = clip.text.split("\n");
      lines.forEach((line, i) =>
        ctx.fillText(line, x, ((i + 0.5) * d.h) / lines.length, d.w),
      );
    }
    if (shown && !clip._wire) clip.graphics._paint(ctx);
    solveBones(clip.children);
    for (const child of clip.children) render(child, shown, ctx);
    ctx.restore();
  }
  function paint() {
    if (sound && running) for (const track of streaming) syncStream(track);
    ctx.clearRect(0, 0, scene.width, scene.height);
    for (const clip of clips)
      if (clip.button && clip.root !== root) clip.button.style.display = "none";
    render(root);
  }
  function resize() {
    const scale = devicePixelRatio;
    canvas.width = scene.width * scale;
    canvas.height = scene.height * scale;
    ctx.scale(scale, scale);
    paint();
  }
  function tick() {
    const active = [];
    function visit(c) {
      active.push(c);
      for (const child of c.children) visit(child);
    }
    visit(root);
    for (const c of active) c.dispatch(new Event(Event.ENTER_FRAME));
    for (const c of active)
      if (c.isPlaying && !c.def.stateButton && c.root === root)
        c.enter((c._frame % c.totalFrames) + 1);
    for (const c of active) c.dispatch(new Event(Event.EXIT_FRAME));
  }
  function loop(now) {
    // Do not subtract elapsed time when resuming in an already active frame.
    now = Math.max(now, last);
    for (const timer of [...timers])
      if (timer.running) timer.advance(now - last);
    elapsed += now - last;
    last = now;
    const step = 1000 / scene.fps;
    for (let i = 0; i < 12 && elapsed >= step; i++) {
      tick();
      elapsed -= step;
    }
    paint();
    request = requestAnimationFrame(loop);
  }
  function schedule() {
    cancelAnimationFrame(request);
    if (running && !document.hidden) {
      last = performance.now();
      request = requestAnimationFrame(loop);
    }
  }
  function play() {
    if (dead) throw Error("Destroyed player");
    running = true;
    pendingResume = sound?.resume();
    schedule();
    paint();
  }
  function pause() {
    pendingPause = sound?.suspend();
    running = false;
    schedule();
    paint();
  }
  function destroy() {
    if (dead) return;
    dead = true;
    timers.clear();
    running = false;
    cancelAnimationFrame(request);
    document.removeEventListener("visibilitychange", schedule);
    for (const clip of clips) {
      clip.listeners.clear();
    }
    for (const node of surfacesForInput)
      for (const name of pointerEvents) node[name] = null;
    host.onkeydown = host.onkeyup = null;
    host.removeEventListener("click", unlock, true);
    // Closing the context can reject a pending transport change. Settle
    // these promises during teardown, including an immediate pause/resume.
    Promise.allSettled([pendingPause, pendingResume]);
    sound?.close();
    host.remove();
  }
  resize();
  container.append(host);
  document.addEventListener("visibilitychange", schedule);
  if (autoplay) play();
  return {
    root,
    play,
    pause,
    resume: play,
    resize,
    setMuted,
    redraw: paint,
    destroy,
    step() {
      tick();
      paint();
    },
  };
}
