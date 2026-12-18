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

export function EventDispatcher() {
  this.listeners = new Map();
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
        Object.defineProperty(labels, mark.text, { value: +f, enumerable: true });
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
  this.enter(f, true);
};
MovieClip.prototype.gotoAndStop = function (frame, name) {
  const f = destination(this, frame, name);
  this.stop();
  this.enter(f, true);
};
export class Event {
  static ADDED = "added";
  static REMOVED = "removed";
  static ADDED_TO_STAGE = "addedToStage";
  static REMOVED_FROM_STAGE = "removedFromStage";
  static OPEN = "open";
  static COMPLETE = "complete";
  static SOUND_COMPLETE = "soundComplete";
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
  static RELEASE_OUTSIDE = "releaseOutside";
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
  const matrix = new DOMMatrix()
    .translate(v.x + px, v.y + py)
    .rotate(v.rotation)
    .scale(v.scaleX, v.scaleY);
  // Compose local X then Y shear. X alone preserves the decomposition
  // used by imported FLA files. Keep the registration translation last.
  const x = v.shearX ?? p.shearX, y = v.shearY ?? p.shearY;
  if (Number.isFinite(x)) {
    matrix.c += matrix.a * x;
    matrix.d += matrix.b * x;
  }
  if (Number.isFinite(y)) {
    matrix.a += matrix.c * y;
    matrix.b += matrix.d * y;
  }
  return matrix.translate(-px, -py);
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
  if (d.gradient === "radial") return [[x, y], [x + Math.max(x, y), y]];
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
  const fill = d.gradient === "radial"
    ? ctx.createRadialGradient(x + (u - x) * focal, y + (v - y) * focal, 0, x, y, Math.hypot(u - x, v - y))
    : ctx.createLinearGradient(x, y, u, v);
  if (d.gradientStops) {
    for (const { offset, color, alpha } of d.gradientStops) {
      const opacity = Math.round((alpha ?? 1) * 255).toString(16).padStart(2, "0");
      // The drawing panel stores hex. Imported art can use CSS color names.
      const value = /^#[a-f0-9]{6}$/i.test(color) ? color + opacity :
        "color-mix(in srgb, " + color + " " + ((alpha ?? 1) * 100) + "%, transparent)";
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
    x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1,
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
  artwork(ctx, { def, placement, _shape: placement.shape, scaleX: placement.scaleX, scaleY: placement.scaleY }, part);
}
function artwork(ctx, clip, part = "normal") {
  const style = clip._shape?.style;
  const d = style ? {
    ...clip.def,
    gradientAxis: undefined,
    gradientStops: undefined,
    gradientFocal: undefined,
    gradient: style.gradient,
    endColor: style.endColor,
    angle: style.angle,
    outline: style.outline,
    lineColor: style.lineColor,
  } : clip.def;
  if (d.brushClip) {
    ctx.save();
    ctx.clip(brushBoundary(d.brushClip));
    for (const parent of d.brushClip.parents ?? []) ctx.clip(brushBoundary(parent));
  }
  const paint = clip._tile
    ? bitmapPaint(ctx, clip)
    : d.gradient
      ? gradient(ctx, d, clip._shape?.fill ?? d.fill)
      : undefined;
  if (d.pattern === "dash") ctx.setLineDash([9, 6]);
  if (d.pattern === "dot") ctx.setLineDash([0.1, 8]);
  const cuts = clip.placement?.erasures;
  const baseOpacity = ctx.globalAlpha;
  ctx.globalAlpha *= d.fillOpacity ?? 1;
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
    path = new Path2D(d.art[0][6]);
  } else for (const shape of d.art ?? []) draw(ctx, shape, paint, clip);
  if (cuts || outlineOnly) ctx.restore();
  ctx.globalAlpha = baseOpacity;
  if (d.outline && part !== "fills") {
    ctx.globalAlpha *= d.lineOpacity ?? 1;
    if (cuts) {
      ctx.save();
      cutArtwork(ctx, cuts, "lines", d);
    }
    ctx.strokeStyle = d.lineColor ?? "#000000";
    if (!path && d.art?.[0]?.[0] === "vector") path = new Path2D(d.art[0][6]);
    strokeArtwork(ctx, clip, d.outline, path);
    if (cuts) ctx.restore();
  }
  ctx.globalAlpha = baseOpacity;
  if (d.pattern) ctx.setLineDash([]);
  if (d.brushClip) ctx.restore();
}
function maskPath(mask, wire = false) {
  const path = new Path2D();
  if (mask._shown === false) return path;
  if (mask._shape) path.addPath(shapePath(mask));
  else
    for (const [kind, x, y, a, b, , radius = 0, , pen] of mask.def.art ?? []) {
      if (wire && kind === "stroke") {
        path.moveTo(...a[0]);
        for (const pt of a) path.lineTo(...pt);
      }
      if (kind === "vector" && ((!pen && !mask.def.openPath) || wire))
        path.addPath(new Path2D(radius));
      if (kind === "paint") path.addPath(paintPath(a));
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
    if (child._shown !== false && child.visible) path.addPath(maskPath(child, wire));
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

class FocusEvent extends Event {
  static FOCUS_IN = "focusIn";
  static FOCUS_OUT = "focusOut";
}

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

// URLLoader keeps cancellation scoped to the owning player. The browser's
// existing content security policy still applies, including in Test Movie.
const URLLoaderDataFormat = Object.freeze({
  TEXT: "text",
  BINARY: "binary",
  VARIABLES: "variables",
});
class URLVariables {
  constructor(source = null) {
    if (source !== null) this.decode(source);
  }
  decode(source) {
    for (const [name, value] of new URLSearchParams(source)) {
      if (Object.hasOwn(this, name)) this[name] = [].concat(this[name], value);
      else
        Object.defineProperty(this, name, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
    }
  }
  toString() {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(this))
      for (const item of [].concat(value)) params.append(name, item);
    return params.toString();
  }
}
class URLRequest {
  constructor(url = null) {
    this.url = url;
    this.data = null;
    this.method = "GET";
  }
}
class ProgressEvent extends Event {
  static PROGRESS = "progress";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    bytesLoaded = 0,
    bytesTotal = 0,
  ) {
    super(type, bubbles, cancelable);
    this.bytesLoaded = bytesLoaded;
    this.bytesTotal = bytesTotal;
  }
  clone() {
    return new ProgressEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.bytesLoaded,
      this.bytesTotal,
    );
  }
}
class HTTPStatusEvent extends Event {
  static HTTP_STATUS = "httpStatus";
  constructor(type, bubbles = false, cancelable = false, status = 0) {
    super(type, bubbles, cancelable);
    this.status = status;
  }
  clone() {
    return new HTTPStatusEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.status,
    );
  }
}
class ErrorEvent extends Event {
  static ERROR = "error";
  constructor(type, bubbles = false, cancelable = false, text = "", id = 0) {
    super(type, bubbles, cancelable);
    this.text = text;
    this.errorID = id;
  }
  clone() {
    return new this.constructor(
      this.type,
      this.bubbles,
      this.cancelable,
      this.text,
      this.errorID,
    );
  }
}
class IOErrorEvent extends ErrorEvent {
  static IO_ERROR = "ioError";
}
class SecurityErrorEvent extends ErrorEvent {
  static SECURITY_ERROR = "securityError";
}
class SoundTransform {
  constructor(vol = 1, panning = 0) {
    this.volume = vol;
    this.pan = panning;
  }
}
// Give each player its own library, playback clock and channel lifetimes.
// URLRequest selects an embedded asset by ID or filename without network I/O.
function soundClasses(scene, buffers, channels, output) {
  class SoundChannel extends EventDispatcher {
    constructor(buffer, startTime, loops, transform) {
      super();
      const master = output();
      const context = master.context;
      this.source = context.createBufferSource();
      this.gain = context.createGain();
      this.pan = context.createStereoPanner();
      this.source.connect(this.gain).connect(this.pan).connect(master);
      this.soundTransform = transform ?? new SoundTransform();
      this.source.buffer = buffer;
      this.source.loop = loops > 0;
      this.source.loopStart = startTime / 1000;
      this.source.loopEnd = buffer.duration;
      this.offset = startTime;
      this.span = buffer.duration * 1000 - startTime;
      this.epoch = context.currentTime;
      this.source.onended = () => {
        this.release(buffer.duration * 1000);
        this.dispatchEvent(new Event(Event.SOUND_COMPLETE));
      };
      this.source.start(0, startTime / 1000, (this.span / 1000) * (loops + 1));
      channels.add(this);
    }
    get position() {
      return (
        this.finalPosition ??
        this.offset +
          (((this.source.context.currentTime - this.epoch) * 1000) % this.span)
      );
    }
    get soundTransform() {
      return new SoundTransform(this.volumeValue, this.panValue);
    }
    set soundTransform(value) {
      // Web Audio may still report values from the previous render quantum.
      // AS3 reads back a copy of the last assignment synchronously.
      this.volumeValue = Math.max(0, value.volume);
      this.panValue = Math.max(-1, Math.min(1, value.pan));
      this.gain.gain.value = this.volumeValue;
      this.pan.pan.value = this.panValue;
    }
    release(position) {
      this.finalPosition = position;
      this.source.onended = null;
      this.source.disconnect();
      this.gain.disconnect();
      this.pan.disconnect();
      channels.delete(this);
    }
    stop() {
      if (!channels.has(this)) return;
      this.release(this.position);
      this.source.stop();
    }
  }
  class Sound extends EventDispatcher {
    constructor(stream = null) {
      super();
      this.url = null;
      this.bytesLoaded = this.bytesTotal = this.length = 0;
      if (stream) this.load(stream);
    }
    load(stream) {
      if (this.url !== null) throw new ArgumentError("Sound already loaded");
      this.url = stream.url;
      const library = scene.sounds ?? {};
      const id = buffers.has(this.url)
        ? this.url
        : Object.keys(library).find((key) => library[key].name === this.url);
      this.buffer = buffers.get(id);
      if (!this.buffer) {
        queueMicrotask(() =>
          this.dispatchEvent(
            new IOErrorEvent(
              IOErrorEvent.IO_ERROR,
              false,
              false,
              "Missing library sound " + this.url,
            ),
          ),
        );
        return;
      }
      this.length = this.buffer.duration * 1000;
      this.bytesLoaded = this.bytesTotal = atob(library[id].bytes).length;
      queueMicrotask(() => {
        this.dispatchEvent(new Event(Event.OPEN));
        this.dispatchEvent(
          new ProgressEvent(
            ProgressEvent.PROGRESS,
            false,
            false,
            this.bytesLoaded,
            this.bytesTotal,
          ),
        );
        this.dispatchEvent(new Event(Event.COMPLETE));
      });
    }
    play(startTime = 0, loops = 0, transform = null) {
      if (!this.buffer || startTime >= this.length) return null;
      return new SoundChannel(
        this.buffer,
        Math.max(0, startTime),
        Math.max(0, loops | 0),
        transform,
      );
    }
  }
  return { Sound, SoundChannel, SoundTransform };
}
function loaderClass(loaders) {
  return class URLLoader extends EventDispatcher {
    constructor(request = null) {
      super();
      this.bytesLoaded = this.bytesTotal = 0;
      this.data = null;
      this.dataFormat = URLLoaderDataFormat.TEXT;
      if (request) this.load(request);
    }
    close() {
      if (!loaders.delete(this)) throw Error("Invalid stream");
      this.controller.abort();
    }
    load(request) {
      if (!request?.url) throw new TypeError("Missing request URL");
      if (request.method !== "GET")
        throw new TypeError("Only GET is supported");
      if (!Object.values(URLLoaderDataFormat).includes(this.dataFormat))
        throw new TypeError("Invalid data format");
      const url = new URL(request.url, document.baseURI);
      if (request.data !== null) {
        const params = new URLSearchParams(String(request.data));
        for (const [k, v] of params) url.searchParams.append(k, v);
      }
      if (loaders.has(this)) this.close();
      this.data = null;
      this.bytesLoaded = this.bytesTotal = 0;
      this.controller = new AbortController();
      loaders.add(this);
      const { signal } = this.controller;
      queueMicrotask(() => this.receive(url, signal));
    }
    async receive(url, signal) {
      if (signal.aborted) return;
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.origin !== location.origin
      ) {
        loaders.delete(this);
        this.dispatchEvent(
          new SecurityErrorEvent(
            SecurityErrorEvent.SECURITY_ERROR,
            false,
            false,
            "Same-origin HTTP(S) required",
            2048,
          ),
        );
        return;
      }
      const fail = (error) => {
        if (!signal.aborted) {
          loaders.delete(this);
          this.dispatchEvent(
            new IOErrorEvent(
              IOErrorEvent.IO_ERROR,
              false,
              false,
              error.message,
              2032,
            ),
          );
        }
      };
      const response = await fetch(url, {
        signal,
        mode: "same-origin",
        credentials: "omit",
        redirect: "error",
      }).catch(fail);
      if (!response || signal.aborted) return;
      this.dispatchEvent(
        new HTTPStatusEvent(
          HTTPStatusEvent.HTTP_STATUS,
          false,
          false,
          response.status,
        ),
      );
      if (signal.aborted) return;
      if (!response.ok) {
        this.controller.abort();
        loaders.delete(this);
        this.dispatchEvent(
          new IOErrorEvent(
            IOErrorEvent.IO_ERROR,
            false,
            false,
            "HTTP " + response.status,
            2032,
          ),
        );
        return;
      }
      this.bytesTotal = Number(response.headers.get("Content-Length"));
      this.dispatchEvent(new Event(Event.OPEN));
      if (signal.aborted) return;
      const bytes = new ByteArray();
      const reader = response.body?.getReader();
      while (reader) {
        const part = await reader.read().catch(fail);
        if (!part || signal.aborted) return;
        if (part.done) break;
        bytes._put(part.value, bytes.length);
        this.bytesLoaded = bytes.length;
        this.dispatchEvent(
          new ProgressEvent(
            ProgressEvent.PROGRESS,
            false,
            false,
            this.bytesLoaded,
            this.bytesTotal,
          ),
        );
        if (signal.aborted) return;
      }
      this.bytesTotal = this.bytesLoaded;
      this.data =
        this.dataFormat === URLLoaderDataFormat.BINARY
          ? bytes
          : this.dataFormat === URLLoaderDataFormat.VARIABLES
            ? new URLVariables(bytes.toString())
            : bytes.toString();
      loaders.delete(this);
      this.dispatchEvent(new Event(Event.COMPLETE));
    }
  };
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
// Keep native exceptions catchable alongside AS3-created errors with IDs.
function asError(Native, name) {
  return class extends Native {
    constructor(message = "", id = 0) {
      super(message);
      this.name = name;
      this.errorID = id | 0;
    }
    static [Symbol.hasInstance](value) {
      return value instanceof Native;
    }
  };
}
class ArgumentError extends Error {
  constructor(message = "", id = 0) {
    super(message);
    this.name = "ArgumentError";
    this.errorID = id | 0;
  }
}
class AccelerometerEvent extends Event {
  static UPDATE = "update";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    timestamp = 0,
    accelerationX = 0,
    accelerationY = 0,
    accelerationZ = 0,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      timestamp,
      accelerationX,
      accelerationY,
      accelerationZ,
    });
  }
  clone() {
    return new AccelerometerEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.timestamp,
      this.accelerationX,
      this.accelerationY,
      this.accelerationZ,
    );
  }
}
class GeolocationEvent extends Event {
  static UPDATE = "update";
  constructor(
    type,
    bubbles = false,
    cancelable = false,
    latitude = 0,
    longitude = 0,
    altitude = 0,
    horizontalAccuracy = 0,
    verticalAccuracy = 0,
    speed = 0,
    heading = 0,
    timestamp = 0,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      latitude,
      longitude,
      altitude,
      horizontalAccuracy,
      verticalAccuracy,
      speed,
      heading,
      timestamp,
    });
  }
  clone() {
    return new GeolocationEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.latitude,
      this.longitude,
      this.altitude,
      this.horizontalAccuracy,
      this.verticalAccuracy,
      this.speed,
      this.heading,
      this.timestamp,
    );
  }
}
class TouchEvent extends Event {
  static TOUCH_BEGIN = "touchBegin";
  static TOUCH_MOVE = "touchMove";
  static TOUCH_END = "touchEnd";
  constructor(
    type,
    bubbles = true,
    cancelable = false,
    touchPointID = 0,
    isPrimaryTouchPoint = false,
    localX = NaN,
    localY = NaN,
    sizeX = NaN,
    sizeY = NaN,
    pressure = NaN,
  ) {
    super(type, bubbles, cancelable);
    Object.assign(this, {
      touchPointID,
      isPrimaryTouchPoint,
      localX,
      localY,
      sizeX,
      sizeY,
      pressure,
    });
  }
  clone() {
    return new TouchEvent(
      this.type,
      this.bubbles,
      this.cancelable,
      this.touchPointID,
      this.isPrimaryTouchPoint,
      this.localX,
      this.localY,
      this.sizeX,
      this.sizeY,
      this.pressure,
    );
  }
}

// Simulator input belongs to one preview. Never request the host's location
// or hardware permissions, or listen for parent messages in published movies.
function simulator() {
  const enabled = !!document.querySelector('meta[name="as3-preview"]');
  const motion = new Set(),
    location = new Set();
  function sensor(list) {
    return class extends EventDispatcher {
      static isSupported = enabled;
      muted = !enabled;
      constructor() {
        super();
        list.add(this);
      }
    };
  }
  const Multitouch = {
    inputMode: "none",
    supportsTouchEvents: enabled,
    maxTouchPoints: enabled ? 2 : 0,
  };
  return {
    sensors: { Accelerometer: sensor(motion), Geolocation: sensor(location) },
    ui: {
      Multitouch,
      MultitouchInputMode: { NONE: "none", TOUCH_POINT: "touchPoint" },
    },
    attach(root) {
      function receive({ source, data }) {
        if (source !== parent || !data?.as3Simulation) return;
        const { kind, values } = data.as3Simulation;
        const now = performance.now();
        if (kind === "key") {
          for (const type of ["keyDown", "keyUp"])
            root.dispatchEvent(
              new KeyboardEvent(type, true, true, 0, values[0]),
            );
        } else if (kind === "motion") {
          for (const item of motion)
            item.dispatchEvent(
              new AccelerometerEvent("update", false, false, now, ...values),
            );
        } else if (kind === "location") {
          for (const item of location)
            item.dispatchEvent(
              new GeolocationEvent(
                "update",
                false,
                false,
                ...values,
                0,
                0,
                0,
                0,
                0,
                now,
              ),
            );
        } else if (kind === "touch" && Multitouch.inputMode === "touchPoint") {
          for (const type of ["touchBegin", "touchMove", "touchEnd"]) {
            for (const id of [1, 2]) {
              const x =
                  values[0] +
                  (id === 1 ? -1 : 1) * (type === "touchBegin" ? 8 : 32),
                y = values[1];
              const stage = new Point(x, y);
              const target = hit(root, stage, true, true) ?? root;
              const local = target.globalToLocal(stage);
              const event = new TouchEvent(
                type,
                true,
                false,
                id,
                id === 1,
                local.x,
                local.y,
                8,
                8,
                1,
              );
              event.stageX = x;
              event.stageY = y;
              target.dispatchEvent(event);
            }
          }
        }
      }
      if (enabled) window.addEventListener("message", receive);
      return () => window.removeEventListener("message", receive);
    },
  };
}
function linkDocument(
  link,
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
    fl: { controls: { ComboBox }, data: { DataProvider } },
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
export function paintPath(polys) {
  const path = new Path2D();
  for (const poly of polys) {
    path.moveTo(...poly[0]);
    for (let i = 1; i < poly.length; i++) path.lineTo(...poly[i]);
    path.closePath();
  }
  return path;
}
// SWF gradients span ±16384 twips. Draw in gradient space so affine
// transformations preserve the focal point, elliptical axes and skew.
const vectorPaths = new WeakMap();
function drawVector(ctx, op) {
  const [, , , , , , svg, gradient, pen] = op;
  let cached = vectorPaths.get(op);
  if (!cached || cached.svg !== svg) {
    cached = { svg, path: new Path2D(svg) };
    vectorPaths.set(op, cached);
  }
  const { path } = cached;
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
    const x = Math.abs(clip.scaleX ?? 1), y = Math.abs(clip.scaleY ?? 1);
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
  const [kind, x, y, a, b, color, radius = 0, profile, samples, quadratic, linear] = op;
  ctx.fillStyle = paint ?? color;
  if (kind === "vector") return drawVector(ctx, op);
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
    const path = paintPath(a);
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
const extraTransforms = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
const transforms = ["x", "y", "scaleX", "scaleY", "rotation", "alpha", ...extraTransforms];
const properties = [...transforms, "shoulder", "flex", "wrist"];
const slides = ["elbowX", "elbowY", "wristX", "wristY"];
const jointProperties = [...properties, ...slides];
export function limitSlide(limits, value) {
  if (!limits?.length) return value;
  return Math.max(limits[0], Math.min(limits[1], value));
}
// The time axis of a cubic Bezier is monotone when both control times are in [0,1].
export function easeAt(mode, t) {
  if (Array.isArray(mode)) {
    if (t === 0 || t === 1) return t;
    let i=0;
    while (i+4<mode.length && t>mode[i+4]) i+=6;
    const x0=mode[i-2] ?? 0, y0=mode[i-1] ?? 0;
    const x3=mode[i+4] ?? 1, y3=mode[i+5] ?? 1;
    const cubic=(a,b,c,d,u)=>{
      const v=1-u;
      return v*v*v*a+3*v*v*u*b+3*v*u*u*c+u*u*u*d;
    };
    let lo=0, hi=1;
    for (let j=0;j<30;j++) {
      const u=(lo+hi)/2;
      if(cubic(x0,mode[i],mode[i+2],x3,u)<t) lo=u;
      else hi=u;
    }
    return cubic(y0,mode[i+1],mode[i+3],y3,(lo+hi)/2);
  }
  if (mode === "in") return t * t;
  if (mode === "out") return t * (2 - t);
  if (mode === "smooth") return t * t * (3 - 2 * t);
  return t;
}
// Link the entire keyed span to an arc-length table baked by the editor.
// No guide artwork has to be published with the movie.
function guideSample(table, t) {
  // Equal offsets make hard stops. Use the last color at the boundary.
  let i = 0;
  while (i + 1 < table.length && table[i + 1][0] <= t) i++;
  const [start, ...values] = table[i];
  if (!table[i + 1] || t <= start) return values;
  const [end, ...next] = table[i + 1];
  return values.map((v, j) => v + (next[j] - v) * ((t - start) / (end - start)));
}
function guidePose(v, p, frames, f) {
  if (frames.length < 2 || f < frames[0]) return;
  const first = frames[0],
    end = frames.at(-1);
  const t = easeAt(
    p.rovingPath ? "linear" : p.keys[first].ease,
    Math.min(1, (f - first) / (end - first)),
  );
  const path = p.motionPath;
  const progress = Math.max(0, Math.min(1, p.reversePath ? 1 - t : t));
  const distance = progress * path.at(-1)[2];
  if (p.guideWidths) {
    const [scale] = guideSample(p.guideWidths, progress);
    v.scaleX *= scale;
    v.scaleY *= scale;
  }
  if (p.guideColors) {
    const [r, g, b, opacity] = guideSample(p.guideColors, progress);
    v.colorEffect = { mode: "advanced", values: [0, 0, 0, 100, r, g, b, 0] };
    v.alpha *= opacity;
  }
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
  const anchors = hints.sort(([a], [b]) => a - b);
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
// Match winding while retaining the first sample as the seam. Explicit
// hints take priority over automatic corner alignment.
function shapeDestination(from, end) {
  const start = from.shape.points;
  const area = (points) =>
    points.reduce((sum, [x, y], i) => {
      const [a, b] = points[(i + 1) % points.length];
      return sum + x * b - y * a;
    }, 0);
  let points = end.points;
  let hints = (from.hints ?? []).filter(([a, b]) => a !== null && b !== null);
  if (area(start) * area(points) < 0) {
    points = [points[0], ...points.slice(1).reverse()];
    hints = hints.map(([a, b]) => [a, (points.length - b) % points.length]);
  }
  if (from.shapeBlend === "angular" && !hints.length) {
    // A direction change over 15 degrees is a corner. Only pair equal
    // corner counts, preserving cyclic order on asymmetric polygons.
    const corners = (points) =>
      points.flatMap(([x, y], i) => {
        const [a, b] = points.at(i - 1),
          [c, d] = points[(i + 1) % points.length];
        const dot = (x - a) * (c - x) + (y - b) * (d - y);
        return dot <
          Math.cos(Math.PI / 12) *
            Math.hypot(x - a, y - b) *
            Math.hypot(c - x, d - y)
          ? [i]
          : [];
      });
    const left = corners(start),
      right = corners(points);
    if (left.length === right.length) hints = left.map((n, i) => [n, right[i]]);
  }
  return matchedContour(points, hints);
}
function tweenShape(from, end, u) {
  const start = from.shape,
    destination = shapeDestination(from, end);
  const mix = (x, y) => x + (y - x) * u;
  const color = (a, b) =>
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const shape = {
    kind: "custom",
    points: start.points.map((pt, i) =>
      pt.map((x, j) => mix(x, destination[i][j])),
    ),
    fill: color(start.fill, end.fill),
  };
  if (start.hole || end.hole) shape.hole = mix(start.hole ?? 0, end.hole ?? 0);
  const a = start.style,
    b = end.style;
  if (a && b)
    shape.style = {
      gradient: (u < 0.5 ? a.gradient : b.gradient) || a.gradient || b.gradient,
      endColor: color(
        a.gradient ? a.endColor : start.fill,
        b.gradient ? b.endColor : end.fill,
      ),
      angle: mix(a.angle, b.angle),
      outline: Math.max(0, mix(a.outline, b.outline)),
      lineColor: color(a.lineColor, b.lineColor),
    };
  return shape;
}
// Directed arcs count full revolutions in addition to reaching the
// authored end angle. Keep the sign of an exact half turn in nearest mode.
export function rotationDistance(delta, spin) {
  const arc = delta % 360;
  if (spin.direction === "none") return 0;
  if (spin.direction === "nearest")
    return Math.abs(arc) <= 180 ? arc : arc - Math.sign(arc) * 360;
  const sign = spin.direction === "cw" ? 1 : -1;
  return sign * (((arc * sign + 360) % 360) + spin.turns * 360);
}
export function pose(p, f) {
  const { track, show, keys } = p;
  const value = {
    rotation: p.rotation ?? 0,
    fk: p.fk ?? false,
    shoulder: p.shoulder ?? 0,
    flex: p.flex ?? 0,
    wrist: p.wrist ?? 0,
    scaleX: p.scaleX ?? 1,
    scaleY: p.scaleY ?? 1,
    alpha: p.alpha ?? 1,
    x: p.x ?? 0,
    y: p.y ?? 0,
    visible: !show || (f >= show[0] && f <= show[1]),
  };
  if (p.colorEffect) value.colorEffect=p.colorEffect;
  for (const k of extraTransforms) value[k] = p[k] ?? 0;
  const translation = p.ik?.translation;
  if (translation)
    for (const key of slides) value[key] = p[key] ?? 0;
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
      // A property key divides only the named channels. Interpolate the
      // others between their own surrounding keys, including independent bends.
      const sparse = from.channels || (b && keys[b].channels);
      const base = sparse && { ...value };
      Object.assign(value, from);
      if (f !== a) {
        delete value.channels;
        delete value.split;
        delete value.spin;
      }
      if (from.shape) {
        value.shape = { ...from.shape };
        if (from.shape.style) value.shape.style = { ...from.shape.style };
      }
      if (from.tween && b && keys[b].visible) {
        const t = (f - a) / (b - a);
        const u = easeAt(from.ease, t);
        for (const k of translation ? jointProperties : properties) {
          let left = a,
            right = b;
          if (sparse) {
            const applies = (n) =>
              !keys[n].channels || keys[n].channels.includes(k);
            left = frames.findLast((n) => n <= f && applies(n)) || a;
            right = frames.find((n) => n > f && applies(n)) || b;
            value[k] = keys[left][k] ?? base[k];
          }
          const start = keys[left];
          const progress = easeAt(
            start.curves?.[k] || start.ease,
            (f - left) / (right - left),
          );
          // Legacy keys omit joint translations. At those keys the
          // joint returns to its authored rest position.
          const fallback = extraTransforms.includes(k) || (translation && slides.includes(k))
            ? p[k] ?? 0 : value[k];
          const delta = (keys[right][k] ?? fallback) - value[k];
          const distance = k === "rotation" && start.spin
            ? rotationDistance(delta, start.spin)
            : delta;
          value[k] += distance * progress;
          if (k === "x" || k === "y") {
            const bend = k === "x" ? start.bendX : start.bendY;
            value[k] += 4 * progress * (1 - progress) * (bend ?? 0);
          }
        }
        if (f!==a && (value.colorEffect || keys[b].colorEffect)) {
          const neutral=[100,100,100,100,0,0,0,0];
          const left=value.colorEffect?.values ?? neutral;
          const right=(keys[b].colorEffect ?? p.colorEffect)?.values ?? neutral;
          value.colorEffect={mode:"advanced",values:left.map((start,i)=>start+(right[i]-start)*u)};
        }
        if (from.shape && keys[b].shape && f !== a)
          value.shape = tweenShape(from, keys[b].shape, u);
      }
    }
    const span = p.rovingSpans?.find(({ first, last }) => first <= f && f <= last);
    if (span) {
      guidePose(value, {
        motionPath: span.path, rovingPath: true, orientPath: p.orientPath,
      }, [span.first, span.last], f);
    } else if (p.motionPath) guidePose(value, p, frames, f);
    else if (p.orientPath && a) {
      // Sample the same eased property curves as playback. At the endpoint
      // use the incoming tangent so the held final frame keeps its heading.
      const at = Math.min(f, frames.at(-1));
      const source = { ...p, orientPath: false };
      const left = pose(source, b ? at : at - 0.001);
      const right = pose(source, b ? at + 0.001 : at);
      const dx = right.x - left.x, dy = right.y - left.y;
      if (dx || dy) value.rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
    }
  }
  if (translation) {
    for (const key of ["x", "y", ...slides])
      value[key] = limitSlide(translation[key], value[key]);
  }
  for (const k of extraTransforms)
    if (!value[k] && !p[k]) delete value[k];
  return value;
}
// Preserve the local Graphic clock when a scene is moved or duplicated.
// Each saved offset starts a new run, including a partially played video.
export function graphicElapsed(p, frame) {
  const from = p.syncOffsets && Object.keys(p.syncOffsets).findLast(n => n <= frame);
  return from ? p.syncOffsets[from] + frame - from : frame - (p.show?.[0] ?? 1);
}
export function graphicFrame(p, frame, total) {
  // A placement owns the inclusive source range. The first displayed
  // frame can be offset within it, but looping always wraps to the in point.
  const [begin, end] = (p.sync && p.videoTrim) || [1, total];
  const first = Math.max(begin, Math.min(end, p.start ?? begin));
  if (p.sync === "single") {
    const held = p.drawings && Object.keys(p.drawings).findLast(n => n <= frame);
    return held ? Math.max(begin, Math.min(end, p.drawings[held])) : first;
  }
  const source = first + Math.max(0, graphicElapsed(p, frame));
  return p.sync === "once"
    ? Math.min(end, source)
    : begin + ((source - begin) % (end - begin + 1));
}
// A quadratic transition between the two rigid spans keeps the tangent
// continuous. Shared cross sections form a tapered strip in parent space.
function skinMesh(chain, rig) {
  const { x, y, jx, jy, wx, wy, angle, elbow, wrist } = chain;
  const { a, b, c = 0, skin } = rig;
  const end = angle + elbow;
  const bones = [
    [x, y, angle, 0],
    [jx, jy, end, a],
    [wx, wy, end + wrist, a + b],
  ];
  // Integrate the linear falloff on either side of each joint. Keep
  // the two falloffs disjoint, even for very short middle bones.
  const range = Math.min(a, c ? b / 2 : b, Math.max(1, skin.softness));
  const distal = Math.min(c, b / 2, Math.max(1, skin.softness));
  const sections = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      s = t * (a + b + c);
    const u = Math.max(0, Math.min(1, (s - a + range) / (2 * range)));
    const v = c
      ? Math.max(0, Math.min(1, (s - a - b + distal) / (2 * distal)))
      : 0;
    const first = Math.min(s, a - range) + range * (2 * u - u * u);
    const third = Math.max(0, s - a - b - distal) + distal * v * v;
    const second = Math.max(0, s - a - range) + range * u * u - third;
    const px =
      x +
      first * Math.cos(angle) +
      second * Math.cos(end) +
      third * Math.cos(end + wrist);
    const py =
      y +
      first * Math.sin(angle) +
      second * Math.sin(end) +
      third * Math.sin(end + wrist);
    const radius = (skin.width + (skin.tip - skin.width) * t) / 2;
    const normal = angle + elbow * u + wrist * v;
    sections.push(
      [-radius, radius].map((r, side) => {
        const binding = skin.bindings?.[2 * i + side];
        if (!binding)
          return [px - r * Math.sin(normal), py + r * Math.cos(normal)];
        // A manually assigned vertex retains its rest offset in the
        // coordinate system of each selected bone, with equal weights.
        let vx = 0,
          vy = 0;
        for (const id of binding) {
          const [ox, oy, theta, offset] = bones[id];
          vx += ox + (s - offset) * Math.cos(theta) - r * Math.sin(theta);
          vy += oy + (s - offset) * Math.sin(theta) + r * Math.cos(theta);
        }
        return [vx / binding.length, vy / binding.length];
      }),
    );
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
// The closed-form damped oscillator advances exactly one frame at a time.
// Rest positions change halfway between adjacent authored samples. Cache
// offsets by frame so scrubbing, repeated renders and playback agree.
const springHistories = new WeakMap();
function boneResponse(owner, target, frame, fps) {
  // Both placements are editable in place. Include their keyed curves,
  // defaults, mode switches and rig settings rather than relying on identity.
  const revision = JSON.stringify([owner, target, fps]);
  let history = springHistories.get(owner);
  if (history?.revision !== revision) {
    const { strength, damping } = owner.ik.spring;
    const omega = 3 + 0.27 * strength;
    const decay = (omega * damping) / 100;
    const frequency = Math.sqrt(Math.max(0, omega * omega - decay * decay));
    // Transition matrix for displacement and velocity, with the critical
    // damping limit sin(w*t)/w -> t when the frequency reaches zero.
    const transition = (t) => {
      const amplitude = Math.exp(-decay * t);
      const c = amplitude * Math.cos(frequency * t);
      const s =
        amplitude * (frequency ? Math.sin(frequency * t) / frequency : t);
      return [c + decay * s, s, -omega * omega * s, c - decay * s];
    };
    history = {
      revision,
      offsets: [[]],
      step: transition(1 / fps),
      half: transition(0.5 / fps),
    };
    springHistories.set(owner, history);
  }
  const { offsets, step, half } = history;
  while (offsets.length <= frame) {
    const n = offsets.length,
      upper = pose(owner, n);
    let rest;
    if (upper.fk) rest = [upper.shoulder, upper.flex, upper.wrist];
    else {
      const goal = pose(target, n);
      rest = [goal.x - upper.x, goal.y - upper.y];
    }
    const previous = offsets.at(-1),
      next = rest.map(() => 0),
      speed = rest.map(() => 0);
    // IK reach and FK angles have different units. Start from rest whenever
    // a keyed mode switch changes coordinate systems.
    if (previous.length === rest.length) {
      for (let k = 0; k < rest.length; k++) {
        const delta = history.rest[k] - rest[k],
          v = history.speed[k],
          x = previous[k];
        next[k] = step[0] * x + step[1] * v + half[0] * delta;
        speed[k] = step[2] * x + step[3] * v + half[2] * delta;
      }
    }
    history.speed = speed;
    history.rest = rest;
    offsets.push(next);
  }
  return offsets[frame];
}
// Local X is perpendicular to the parent bone. Local Y extends it.
// Solve with the translated chord, then convert back to joint angles
// before applying independent rotation limits.
function jointSegment(length, x, y) {
  return {
    length: Math.max(1e-6, Math.hypot(length + y, x)),
    tilt: Math.atan2(x, length + y),
  };
}
export function solveBones(children, frame = 1, fps = 24) {
  // Resolve parents before their branches, independently of paint order.
  // A missing parent or a circular link has no root, so it stays unsolved.
  const pending = new Map(), queue = [];
  for (const child of children) {
    child._mesh = null;
    child._chain = null;
    child._covered = false;
    const rig = child.placement.ik;
    if (!rig) continue;
    if (!rig.parent) queue.push([child]);
    else {
      if (!pending.has(rig.parent)) pending.set(rig.parent, []);
      pending.get(rig.parent).push(child);
    }
  }
  for (const [upper, parent] of queue) {
    const p = upper.placement,
      rig = p.ik;
    const lower = children.find((c) => c.name === rig.lower);
    const target = children.find((c) => c.name === rig.target);
    if (!lower || !target) continue;
    let base = 0;
    if (parent) {
      const { x, y, jx, jy, wx, wy, tx, ty, angle, elbow, wrist } = parent;
      const [cx, cy, axis] = {
        shoulder: [x, y, parent.base],
        elbow: [jx, jy, angle],
        wrist: [wx, wy, angle + elbow],
        tip: [tx, ty, angle + elbow + wrist],
      }[rig.joint] ?? [x, y, parent.base];
      upper.x = cx - (p.pivotX ?? 0);
      upper.y = cy - (p.pivotY ?? 0);
      base = axis;
    } else if (rig.translation) {
      upper.x = limitSlide(rig.translation.x, upper.x);
      upper.y = limitSlide(rig.translation.y, upper.y);
    }
    const x = upper.x + (p.pivotX ?? 0),
      y = upper.y + (p.pivotY ?? 0);
    let dx = target.x + (target.placement.pivotX ?? 0) - x;
    let dy = target.y + (target.placement.pivotY ?? 0) - y;
    let shoulder = upper.shoulder, flex = upper.flex, wristAngle = upper.wrist;
    if (rig.spring?.enabled && frame > 1) {
      const response = boneResponse(p, target.placement, frame, fps);
      if (upper.fk) {
        shoulder += response[0];
        flex += response[1];
        wristAngle += response[2];
      } else {
        dx += response[0];
        dy += response[1];
      }
    }
    const { c = 0 } = rig;
    let a = rig.a, middle = rig.b, first = 0, second = 0;
    if (rig.translation) {
      const v = pose(p, frame);
      ({ length: a, tilt: first } = jointSegment(a, v.elbowX, v.elbowY));
      if (c) ({ length: middle, tilt: second } = jointSegment(middle, v.wristX, v.wristY));
    }
    const hand = c && children.find((child) => child.name === rig.hand);
    if (c && !hand) continue;
    const direction = rig.reverse ? -1 : 1;
    let wrist = 0,
      offset = 0,
      b = middle;
    if (c) {
      // Collapse the two outer bones into one chord. Pick its length
      // inside both triangle inequalities, then solve the original IK.
      const d = Math.hypot(dx, dy);
      const chord = Math.max(
        Math.abs(middle - c),
        Math.min(
          middle + c,
          d + a,
          Math.max(
            Math.abs(d - a),
            ((middle + c) * (1 + d / (a + middle + c))) / 2,
          ),
        ),
      );
      wrist = constrainRotation(
        upper.fk
          ? (wristAngle * Math.PI) / 180
          : second + direction *
              Math.acos(
                Math.max(
                  -1,
                  Math.min(
                    1,
                    (chord * chord - middle * middle - c * c) /
                      (2 * middle * c),
                  ),
                ),
              ),
        rig.wristLimits,
      );
      const rx = middle + c * Math.cos(wrist - second),
        ry = c * Math.sin(wrist - second);
      b = Math.max(1e-9, Math.hypot(rx, ry));
      offset = Math.atan2(ry, rx);
    }
    const cosine = (dx * dx + dy * dy - a * a - b * b) / (2 * a * b);
    const elbow = constrainRotation(
      upper.fk
        ? (flex * Math.PI) / 180
        : direction * Math.acos(Math.max(-1, Math.min(1, cosine))) - offset + first - second,
      rig.elbowLimits,
    );
    const angle = base + constrainRotation(
      upper.fk
        ? (shoulder * Math.PI) / 180
        : Math.atan2(dy, dx) - base - first -
            Math.atan2(
              b * Math.sin(elbow + second - first + offset),
              a + b * Math.cos(elbow + second - first + offset),
            ),
      rig.shoulderLimits,
    );
    upper.rotation = (angle * 180) / Math.PI + (rig.upperOffset ?? 0);
    lower.rotation = ((angle + elbow) * 180) / Math.PI + (rig.lowerOffset ?? 0);
    lower.x = x + a * Math.cos(angle + first) - (lower.placement.pivotX ?? 0);
    const jx = x + a * Math.cos(angle + first),
      jy = y + a * Math.sin(angle + first);
    lower.y = jy - (lower.placement.pivotY ?? 0);
    const wx = jx + middle * Math.cos(angle + elbow + second),
      wy = jy + middle * Math.sin(angle + elbow + second);
    const tx = wx + c * Math.cos(angle + elbow + wrist),
      ty = wy + c * Math.sin(angle + elbow + wrist);
    if (c) {
      hand.x = wx - (hand.placement.pivotX ?? 0);
      hand.y = wy - (hand.placement.pivotY ?? 0);
      hand.rotation = ((angle + elbow + wrist) * 180) / Math.PI + (rig.handOffset ?? 0);
      hand._covered = !!rig.skin;
    }
    if (upper.fk) {
      target.x = tx - (target.placement.pivotX ?? 0);
      target.y = ty - (target.placement.pivotY ?? 0);
    }
    upper._chain = {
      base,
      x,
      y,
      jx,
      jy,
      wx,
      wy,
      tx,
      ty,
      angle,
      elbow,
      wrist,
      lower,
      hand,
      target,
    };
    const linked = pending.get(p.name);
    if (linked) {
      pending.delete(p.name);
      for (const child of linked) queue.push([child, upper._chain]);
    }
    if (rig.skin) {
      upper._mesh = skinMesh(
        { ...upper._chain, angle: angle + first, elbow: elbow + second - first, wrist: wrist - second },
        { ...rig, a, b: middle },
      );
      lower._covered = true;
    }
  }
}
function applyFrame(clip, linearExport = false) {
  if (!clip.children.length) return;
  for (const child of clip.children) {
    const p = child.placement;
    // Imported exposure sheets often have thousands of fixed placements.
    // A held drawing needs only its exposure interval and instance color.
    if (!p.keys && !p.track && !p.ik && !p.perspective) {
      child._shown = !p.show || (clip._frame >= p.show[0] && clip._frame <= p.show[1]);
      child._colorEffect = p.colorEffect;
      child._shape = undefined;
      if (p.sync && (!linearExport || child._shown))
        child.enter(graphicFrame(p, clip._frame, child.totalFrames));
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
    if (p.perspective) child._plane = {
      tiltX: v.tiltX ?? 0, tiltY: v.tiltY ?? 0, depth: v.depth ?? 0,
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
// Measure in stage pixels, independent of browser zoom and preview scale.
let textMeasure;
export function extendingWidth(def, text) {
  textMeasure ??= document.createElement("canvas").getContext("2d");
  const size = def.size ?? 18;
  textMeasure.font =
    (def.weight ?? "600") + " " + size + "px " + (def.font ?? "system-ui");
  const padding = def.field === "input" ? size * 2 : 0;
  const value = def.mode === "password" ? "•".repeat(text.length) : text;
  let width = 0;
  for (const line of value.split("\n"))
    width = Math.max(
      width,
      textMeasure.measureText(line).width + line.length * (def.spacing ?? 0),
    );
  return Math.ceil(Math.max(8, width + padding + 2));
}
// Classic bitmap text is rasterized at stage resolution, then transformed
// with nearest-neighbor sampling. Keep the live string on the field.
function classicText(ctx, clip, bitmap) {
  const d = clip.def;
  const font = d.font ?? "system-ui",
    decl = d.weight + " " + d.size + "px ";
  ctx.font = decl + font;
  ctx.fillStyle = d.ink;
  ctx.textAlign = d.align;
  ctx.fontKerning = d.kerning === false ? "none" : "auto";
  if (bitmap && font.startsWith('"')) {
    // Distinguish a missing local face from a glyph-compatible installed
    // face by changing only the final generic family.
    const probe = "Wi08.";
    const width = ctx.measureText(probe).width;
    ctx.font = decl + font.replace(/, sans-serif$/, ", monospace");
    if (ctx.measureText(probe).width !== width) {
      // Match the nominal sans-serif cap height in whole pixels, using
      // common small-screen typefaces where available.
      ctx.font = decl + "sans-serif";
      const target = Math.round(ctx.measureText("H").actualBoundingBoxAscent);
      const fallback = "Geneva, Tahoma, sans-serif";
      ctx.font = decl + fallback;
      const cap = ctx.measureText("H").actualBoundingBoxAscent;
      const size = Math.max(1, Math.round((d.size * target) / cap));
      ctx.font = d.weight + " " + size + "px " + fallback;
    } else ctx.font = decl + font;
  }
  ctx.letterSpacing = (d.spacing ?? 0) + "px";
  const x =
    ctx.textAlign === "center" ? d.w / 2 : ctx.textAlign === "right" ? d.w : 0;
  const lines = clip.text.split("\n");
  ctx.textBaseline = bitmap ? "alphabetic" : "middle";
  const cap = bitmap ? ctx.measureText("H").actualBoundingBoxAscent : 0;
  lines.forEach((line, i) => {
    const y = ((i + 0.5) * d.h) / lines.length;
    ctx.fillText(line, x, bitmap ? Math.floor(y + cap / 2) : y, d.w);
  });
}
function drawClassicText(ctx, clip) {
  const d = clip.def,
    w = Math.ceil(d.w),
    h = Math.ceil(d.h);
  if (!d.bitmapText || w * h > 1048576) return classicText(ctx, clip, false);
  if (clip._bitmapLabel?.text !== clip.text) {
    const canvas = new OffscreenCanvas(w, h);
    const g = canvas.getContext("2d");
    classicText(g, clip, true);
    const image = g.getImageData(0, 0, w, h);
    for (let i = 3; i < image.data.length; i += 4)
      image.data[i] = image.data[i] >= 128 ? 255 : 0;
    g.putImageData(image, 0, 0);
    // Restore exact ink after unpremultiplying the original mask.
    g.globalCompositeOperation = "source-in";
    g.fillRect(0, 0, w, h);
    clip._bitmapLabel = { text: clip.text, canvas };
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(clip._bitmapLabel.canvas, 0, 0);
}
const maxBitmapBytes = 48 * 1024 * 1024;
const maxBitmapEncoded = 64 * 1024 * 1024;
const maxBitmapSide = 8192;
const maxBitmapPixels = 32000000;
function invalidBitmap() {
  throw Error("Invalid or unsupported PNG, JPEG or GIF image.");
}
function bitmapBytes(source) {
  let bytes;
  if (typeof source === "string") {
    if (!source || source.length > maxBitmapEncoded)
      throw Error("Image exceeds the 48 MiB encoded limit.");
    try {
      // Avoid allocating an intermediate array of individual characters.
      const raw = atob(source);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    } catch {
      invalidBitmap();
    }
  } else if (source instanceof ArrayBuffer) bytes = new Uint8Array(source);
  else if (ArrayBuffer.isView(source))
    bytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  else invalidBitmap();
  if (!bytes.length || bytes.length > maxBitmapBytes)
    throw Error("Image exceeds the 48 MiB encoded limit.");
  return bytes;
}
function jpegBitmapSize(bytes) {
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at++] !== 0xff) invalidBitmap();
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (
      marker === 0 ||
      marker === undefined ||
      marker === 0xd9 ||
      marker === 0xda
    )
      invalidBitmap();
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (at + 2 > bytes.length) invalidBitmap();
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) invalidBitmap();
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      if (length < 7) invalidBitmap();
      return [
        (bytes[at + 5] << 8) | bytes[at + 6],
        (bytes[at + 3] << 8) | bytes[at + 4],
      ];
    }
    at += length;
  }
  invalidBitmap();
}
function gifBlocks(bytes, at) {
  for (;;) {
    if (at >= bytes.length) invalidBitmap();
    const length = bytes[at++];
    if (!length) return at;
    if (at + length > bytes.length) invalidBitmap();
    at += length;
  }
}
function checkedBitmapSize(w, h) {
  if (!w || !h || Math.max(w, h) > maxBitmapSide || w * h > maxBitmapPixels)
    throw Error("Choose an image under 8,192 px per side and 32 megapixels.");
  return [w, h];
}
function gifBitmapSize(bytes, view) {
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  if (!/^GIF8[79]a$/.test(signature) || bytes.length < 14) invalidBitmap();
  const w = view.getUint16(6, true),
    h = view.getUint16(8, true);
  checkedBitmapSize(w, h);
  let at = 13;
  if (bytes[10] & 0x80) at += 6 << (bytes[10] & 7);
  let frames = 0;
  for (;;) {
    if (at >= bytes.length) invalidBitmap();
    if (bytes[at] === 0x3b) break;
    if (bytes[at] === 0x21) {
      at = gifBlocks(bytes, at + 2);
      continue;
    }
    if (bytes[at] !== 0x2c || at + 10 > bytes.length) invalidBitmap();
    const x = view.getUint16(at + 1, true),
      y = view.getUint16(at + 3, true),
      width = view.getUint16(at + 5, true),
      height = view.getUint16(at + 7, true),
      packed = bytes[at + 9];
    if (!width || !height || x + width > w || y + height > h)
      invalidBitmap();
    frames++;
    at += 10;
    if (packed & 0x80) at += 6 << (packed & 7);
    if (at >= bytes.length) invalidBitmap();
    at = gifBlocks(bytes, at + 1);
  }
  if (!frames) invalidBitmap();
  if (frames > 1200 || frames * w * h > 128000000)
    throw Error("Choose at most 1,200 GIF drawings and 128 megapixels total.");
  return [w, h];
}
export function bitmapSize(source) {
  const bytes = bitmapBytes(source);
  if (bytes.length < 10) invalidBitmap();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) === 0xffd8) return checkedBitmapSize(...jpegBitmapSize(bytes));
  if (
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  )
    return checkedBitmapSize(view.getUint32(16), view.getUint32(20));
  return gifBitmapSize(bytes, view);
}
// Validate the entire library before the editor or player starts decoding.
// The cache is keyed by payload, so repeated frames need only one allocation.
export function projectBitmaps(symbols) {
  const unique = new Set();
  let encoded = 0,
    pixels = 0;
  function include(bitmap) {
    if (typeof bitmap !== "string" || !bitmap)
      throw Error("Invalid project image data.");
    if (unique.has(bitmap)) return;
    unique.add(bitmap);
    encoded += bitmap.length;
    if (unique.size > 1200 || encoded > maxBitmapEncoded)
      throw Error(
        "Project images exceed 1,200 assets or 64 MiB of embedded data.",
      );
    const [w, h] = bitmapSize(bitmap);
    pixels += w * h;
    if (pixels > 128000000)
      throw Error("Project images exceed 128 megapixels.");
  }
  for (const def of Object.values(symbols)) {
    if (def.bitmap) include(def.bitmap);
    if (def.video) {
      if (!Array.isArray(def.video) || def.video.length > 1200)
        throw Error("A video may contain up to 1,200 frames.");
      for (const bitmap of def.video) include(bitmap);
    }
  }
  return unique;
}
export function decodeBitmap(encoded) {
  const bytes = bitmapBytes(encoded);
  bitmapSize(bytes);
  return createImageBitmap(new Blob([bytes]));
}
// Legacy timelines store a number or object directly at each frame.
// Only simultaneous cues need an array. A stream ends at the next key on
// its own layer, independent of keys on other layers of the same clip.
export function cueTracks(cues) {
  const tracks = new Map();
  for (const [frame, value] of Object.entries(cues))
    for (const cue of [].concat(value)) {
      const layer = cue.layer ?? "";
      if (!tracks.has(layer)) tracks.set(layer, {});
      tracks.get(layer)[frame] = cue;
    }
  return tracks;
}

export function publishedCues(def, omitted) {
  const guides = new Set(
    (def.children ?? []).filter((p) => p.guide && p.name).map((p) => p.name),
  );
  const output = {};
  for (const [frame, value] of Object.entries(def.cues)) {
    const keep = [].concat(value).filter((cue) => {
      if (!cue.guide && !guides.has(cue.layer)) return true;
      omitted?.add(cue.id);
      return false;
    });
    if (keep.length) output[frame] = keep.length === 1 ? keep[0] : keep;
  }
  return output;
}

// Each envelope spans one trimmed play. Seeking into a stream starts at
// the interpolated gain on that segment, including after a loop boundary.
export function connectCue(source, output, cue, when, offset) {
  const context = source.context;
  const master = context.createGain();
  master.gain.value = cue.volume;
  source.connect(master);
  if (!cue.envelope && !cue.pan) {
    master.connect(output);
    return;
  }
  const points = cue.envelope ?? [
    [0, 1, 1],
    [1, 1, 1],
  ];
  const pan = cue.pan ?? 0;
  const span = cue.end - cue.start;
  if (
    !Number.isFinite(pan) ||
    Math.abs(pan) > 1 ||
    !(span > 0) ||
    !Number.isInteger(cue.plays) ||
    cue.plays < 1 ||
    cue.plays > 99 ||
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 8 ||
    points[0]?.[0] !== 0 ||
    points.at(-1)?.[0] !== 1 ||
    points.some(
      (p, i) =>
        !Array.isArray(p) ||
        p.length !== 3 ||
        p.some((x) => !Number.isFinite(x) || x < 0 || x > 1) ||
        (i && p[0] <= points[i - 1][0]),
    )
  )
    throw Error("Invalid stereo cue envelope");
  // Explicit speaker mixing duplicates mono into both channels before
  // splitting. A stereo recording retains its original channel order.
  master.channelCount = 2;
  master.channelCountMode = "explicit";
  const split = context.createChannelSplitter(2);
  const mix = context.createChannelMerger(2);
  master.connect(split);
  mix.connect(output);
  for (const channel of [0, 1]) {
    const node = context.createGain();
    split.connect(node, channel);
    node.connect(mix, 0, channel);
    const level = Math.min(1, 1 + (channel ? pan : -pan));
    if (cue.loop) {
      // One cycle of control data repeats at the exact trim period. This
      // bounds the automation graph even for an open-ended looping event.
      const control = context.createBufferSource();
      const size = Math.max(
        1,
        Math.min(4096, Math.round(context.sampleRate * span)),
      );
      control.buffer = context.createBuffer(1, size, context.sampleRate);
      const data = control.buffer.getChannelData(0);
      let next = 1;
      for (let i = 0; i < size; i++) {
        const f = i / size;
        while (points[next][0] < f) next++;
        const a = points[next - 1],
          b = points[next];
        const t = (f - a[0]) / (b[0] - a[0]);
        data[i] = level * (a[channel + 1] * (1 - t) + b[channel + 1] * t);
      }
      node.gain.value = 0;
      control.loop = true;
      control.playbackRate.value = control.buffer.duration / span;
      control.connect(node.gain);
      control.start(when, (offset % span) * control.playbackRate.value);
      source.addEventListener("ended", () => control.stop(), { once: true });
      continue;
    }
    for (let loop = Math.floor(offset / span); loop < cue.plays; loop++) {
      const start = loop * span - offset;
      let previous = points[0];
      for (const point of points.slice(1)) {
        const end = start + point[0] * span;
        if (end > 0) {
          const from = start + previous[0] * span;
          const a = previous[channel + 1] * level;
          const b = point[channel + 1] * level;
          if (previous === points[0] || from <= 0)
            node.gain.setValueAtTime(
              a + ((b - a) * Math.max(0, -from)) / (end - from),
              when + Math.max(0, from),
            );
          node.gain.linearRampToValueAtTime(b, when + end);
        }
        previous = point;
      }
    }
  }
}

export async function createPlayer({
  container,
  project,
  autoplay = false,
  linearExport = false,
  images = new Map(),
}) {
  const { scene, link } = project;
  if (scene.version !== 1) throw Error("Unsupported project version");
  projectBitmaps(scene.symbols);
  const timers = new Set();
  const loaders = new Set();
  const simulation = simulator();
  const streamBuffers = new Map();
  const buffers = new Map(),
    channels = new Set();
  // Keep authored placements on their raw constructors. AS3 new expressions
  // receive a constructor that hydrates a fresh tree before returning it.
  const Main = linkDocument(
    link,
    timers,
    loaders,
    scene,
    simulation,
    soundClasses(scene, buffers, channels, audioOutput),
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
  const lists = new Set();
  // Canvas buttons keep their authored Hit frame for pointer interaction.
  // Native peers supply focus, accessible names and keyboard activation.
  const peers = new WeakMap();
  let keyPress = null;
  function expose(clip, p, def) {
    const state = def.stateButton && p.symbol !== scene.root;
    let node = clip.button;
    if (
      !node &&
      (state ||
        def.canvasText ||
        p.accessibleName ||
        p.description ||
        p.tabIndex)
    ) {
      node = document.createElement(state ? "button" : "span");
      node.style.cssText =
        "position:absolute;pointer-events:none;border:0;background:transparent;padding:0;outline-offset:2px";
      if (state) {
        node.onblur = () => {
          keyPress = null;
          paint();
        };
      } else if (def.canvasText) {
        node.setAttribute("role", "status");
        node.style.color = "transparent";
        node.style.overflow = "hidden";
      } else node.setAttribute("role", "img");
      node.setAttribute("aria-label", p.accessibleName || p.name);
      peers.set(clip, node);
      host.append(node);
    }
    if (!node) return;
    if (p.accessibleName) node.setAttribute("aria-label", p.accessibleName);
    if (p.description) node.setAttribute("aria-description", p.description);
    controls.set(node, clip);
  }
  function accessAttribute(node, key, value) {
    if (value) {
      if (node.getAttribute(key) !== value) node.setAttribute(key, value);
    } else if (node.hasAttribute(key)) node.removeAttribute(key);
  }
  function updateAccess(clip, shown, context) {
    const peer = peers.get(clip);
    const node = peer || clip.button;
    if (!node) return;
    const p = clip.placement;
    const props = clip.accessibilityProperties;
    // Native fields expose their current value independently from their name.
    // Mirror canvas text only on change to avoid repeated announcements.
    if (clip.def.canvasText && node.textContent !== clip.text)
      node.textContent = clip.text;
    const fallback =
      clip instanceof ComboBox
        ? clip.name || "ComboBox"
        : p.accessibleName || clip.def.label || (!clip.def.button && p.name);
    accessAttribute(node, "aria-label", props?.name || fallback);
    accessAttribute(
      node,
      "aria-description",
      props?.description || p.description,
    );
    let excluded = p.decorative || props?.silent;
    let skip = !clip.tabEnabled || clip.def.field === "output";
    for (let parent = clip.parent; parent; parent = parent.parent) {
      const ancestor = parent.placement;
      if (!parent.tabChildren) skip = true;
      if (
        ancestor.decorative ||
        ancestor.hideChildren ||
        parent.accessibilityProperties?.silent ||
        parent.accessibilityProperties?.forceSimple ||
        parent.def.stateButton
      )
        excluded = true;
    }
    const tabIndex =
      excluded || skip
        ? -1
        : clip.tabIndex > 0
          ? clip.tabIndex
          : node.tagName === "BUTTON" ||
              node.tagName === "SELECT" ||
              clip.def.field === "input"
            ? 0
            : -1;
    if (node.tabIndex !== tabIndex) node.tabIndex = tabIndex;
    if (excluded) node.setAttribute("aria-hidden", "true");
    else node.removeAttribute("aria-hidden");
    if (!peer) return;
    node.hidden = !shown || excluded || !running;
    node.disabled = !clip.enabled;
    const { a, b, c, d, e, f } = context.getTransform();
    const scale = devicePixelRatio;
    const { w = 1, h = 1, left = 0, top = 0 } = clip.def;
    node.style.width = (100 * w) / scene.width + "%";
    node.style.height = (100 * h) / scene.height + "%";
    node.style.left =
      (100 * (e + a * left + c * top)) / scale / scene.width + "%";
    node.style.top =
      (100 * (f + b * left + d * top)) / scale / scene.height + "%";
    node.style.transformOrigin = "0 0";
    node.style.transform =
      "matrix(" +
      [a / scale, b / scale, c / scale, d / scale, 0, 0].join(",") +
      ")";
  }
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
  function audioOutput() {
    if (!sound) {
      sound = new AudioContext();
      volume = sound.createGain();
      volume.connect(sound.destination);
      setMuted(muted);
      pendingResume = sound.resume();
    }
    return volume;
  }
  function unlock() {
    if (running && sound) pendingResume = sound.resume();
    if (Object.values(scene.symbols).some((data) => data.cues)) audioOutput();
  }
  host.addEventListener("click", unlock, true);
  const voices = new Map();
  function decodeSound(encoded) {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer);
  }
  for (const [id, data] of Object.entries(scene.sounds ?? {})) {
    buffers.set(id, await decodeSound(data.bytes));
    if (data.streamBytes) streamBuffers.set(id, await decodeSound(data.streamBytes));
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
    startVoice(cue, 0, cue.loop ? undefined : (cue.end - cue.start) * cue.plays);
  }
  function startVoice(cue, offset, duration) {
    const active = voices.get(cue.id);
    const source = sound.createBufferSource();
    source.buffer = cue.mode === "stream" && streamBuffers.has(cue.id)
      ? streamBuffers.get(cue.id) : buffers.get(cue.id);
    source.loop = !!cue.loop || cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    connectCue(source, volume, cue, sound.currentTime, offset);
    active.add(source);
    source.onended = () => active.delete(source);
    source.start(0, cue.start + (offset % (cue.end - cue.start)), duration);
    return source;
  }
  // A stream belongs to a clip and spans the interval up to its next cue.
  // Seek into the trimmed region on entry, including after a wrap or jump.
  const streaming = [];
  const buttonSounds = new WeakMap();
  function syncStream(track) {
    const { clip, times, voice } = track;
    const frame = clip._frame;
    const from = times.findLast((n) => n <= frame);
    const cue = track.cues[from];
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
    // Segment positions are seconds across the original trimmed repeats.
    // Keep the stream clock local, but seek the source and envelope together.
    const [begin, finish] = cue.segment ?? [0, cue.loop ? Infinity : (cue.end - cue.start) * cue.plays];
    const duration = Math.min((end - from) / scene.fps, finish - begin) - offset;
    if (duration <= 0) return;
    track.id = cue.id;
    track.voice = startVoice(cue, begin + offset, duration);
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
  // Published playback chrome stays outside the canvas and rendered movies.
  const videoBars = new Map();
  function mountVideoBar(clip, settings) {
    const bar = document.createElement("div");
    const dark = settings.skin === "dark";
    bar.dataset.videoControls = "";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Video controls · " + clip.name);
    bar.style.cssText = "position:absolute;display:flex;align-items:center;box-sizing:border-box;transform-origin:0 0;gap:3px;padding:2px;color:" +
      (dark ? "#fff;background:#101319e6" : "#141921;background:#fffffff0");
    const toggle = document.createElement("button");
    toggle.style.cssText = "padding:0;border:0;background:transparent;color:inherit;cursor:pointer;flex:none";
    const seek = document.createElement("input");
    seek.type = "range";
    seek.min = 1;
    seek.max = clip.totalFrames;
    seek.setAttribute("aria-label", "Seek video");
    seek.style.cssText = "min-width:0;flex:1;cursor:pointer;margin:0";
    bar.append(toggle, seek);
    host.append(bar);
    toggle.onclick = () => {
      if (clip.isPlaying) clip.stop();
      else if (clip._frame === clip.totalFrames) clip.gotoAndPlay(1);
      else clip.play();
      paint();
    };
    seek.oninput = () => {
      clip.enter(seek.valueAsNumber, true);
      paint();
    };
    const h = Math.min(32, clip.def.h);
    videoBars.set(clip, (ctx, shown) => {
      bar.style.display = shown ? "flex" : "none";
      if (!shown) return;
      const s = devicePixelRatio;
      const { a, b, c, d, e, f } = ctx.getTransform().translate(0, clip.def.h - h);
      bar.style.transform = "matrix(" + [a / s, b / s, c / s, d / s, 0, 0].join(",") + ")";
      bar.style.left = (100 * e) / s / scene.width + "%";
      bar.style.top = (100 * f) / s / scene.height + "%";
      bar.style.width = (100 * clip.def.w) / scene.width + "%";
      bar.style.height = (100 * h) / scene.height + "%";
      bar.style.opacity = ctx.globalAlpha;
      toggle.style.width = (85 * h) / scene.width + "cqw";
      toggle.style.fontSize = (50 * h) / scene.width + "cqw";
      toggle.disabled = seek.disabled = !running;
      toggle.textContent = clip.isPlaying ? "Ⅱ" : "▶";
      toggle.setAttribute("aria-label", clip.isPlaying ? "Pause video" : "Play video");
      seek.value = clip._frame;
      seek.setAttribute("aria-valuetext", "Frame " + clip._frame + " of " + clip.totalFrames);
    });
  }
  function mount(clip, p) {
    clips.push(clip);
    const def = scene.symbols[p.symbol];
    Object.assign(clip, {
      placement: p,
      tabEnabled: p.tabEnabled ?? clip.tabEnabled,
      tabIndex: p.tabIndex ?? clip.tabIndex,
      tabChildren: p.tabChildren ?? clip.tabChildren,
      blendMode: p.blendMode ?? BlendMode.NORMAL,
      def,
      visible: true,
      x: p.x ?? 0,
      y: p.y ?? 0,
      _frame: p.start ?? 1,
      _fps: scene.fps,
      name: p.name ?? "",
      alpha: p.alpha ?? 1,
      scaleX: p.scaleX ?? 1,
      scaleY: p.scaleY ?? 1,
      rotation: p.rotation ?? 0,
    });
    const streams = [];
    const audible = def.cues && publishedCues(def);
    if (def.stateButton && audible)
      buttonSounds.set(clip, { cues: audible, state: 1 });
    else if (!p.sync && audible)
      for (const cues of cueTracks(audible).values()) {
        if (!Object.values(cues).some((cue) => cue.mode === "stream")) continue;
        const track = { clip, cues, times: Object.keys(cues).map(Number) };
        streams.push(track);
        streaming.push(track);
      }
    if (autoplay && !p.sync && def.video && p.player) {
      clip.playing = p.player.start !== "paused";
      if (p.player.skin !== "hidden") mountVideoBar(clip, p.player);
    }
    let lastVideoFrame;
    const markers = [...(def.embeddedCues ?? []), ...(p.videoCues ?? [])];
    clip.enter = (target, seek = false) => {
      const frame = target;
      if (!Number.isInteger(frame) || frame < 1 || frame > def.frames)
        throw Error("Unknown frame " + target);
      if (depth >= 64) throw Error("Recursive frame jump");
      // Even a one-frame explicit seek must reposition audio. Only natural
      // playback advances can use the drift tolerance in syncStream.
      if (seek) for (const track of streams) track.from = null;
      clip._frame = frame;
      if (clip._video) {
        clip.bitmap = clip._video[frame - 1];
        if (lastVideoFrame !== frame && markers.length) {
          lastVideoFrame = frame;
          for (const point of markers) {
            if (point.frame !== frame) continue;
            const event = new Event("cuePoint", true);
            event.info = { type: "actionscript", time: (frame - 1) / scene.fps, ...structuredClone(point) };
            depth++;
            try {
              clip.dispatchEvent(event);
            } finally {
              depth--;
            }
            if (clip._frame !== frame) return;
          }
        }
      }
      applyFrame(clip, linearExport);
      if (!def.stateButton && !p.sync && sound && running && audible?.[frame])
        for (const cue of [].concat(audible[frame]))
          if (cue.mode !== "stream") playCue(cue);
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
        input
          ? def.mode === "multiline" || def.mode === "nowrap"
            ? "textarea"
            : "input"
          : "output",
      );
      element.setAttribute("aria-label", def.label ?? p.name);
      element.value = def.text;
      element.dir = def.direction ?? "auto";
      if (def.mode === "nowrap") element.wrap = "off";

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
      if (!input)
        element.style.userSelect = def.selectable === false ? "none" : "text";
      if (def.extending || def.mode === "nowrap")
        element.style.whiteSpace = "pre";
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
    expose(clip, p, def);
    return clip;
  }
  const root = mount(new Main(), { symbol: scene.root });
  const decoded = [];
  async function loadBitmap(data) {
    if (!images.has(data)) {
      const image = await decodeBitmap(data);
      images.set(data, image);
      decoded.push([data, image]);
    }
    return images.get(data);
  }
  try {
    for (const clip of clips) {
      const source = scene.symbols[clip.placement.ik?.skin?.source];
      if (source) {
        if (source.bitmap) clip._texture = await loadBitmap(source.bitmap);
        else {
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
      if (clip.def.video) {
        clip._video = [];
        for (const data of clip.def.video)
          clip._video.push(await loadBitmap(data));
      }
      const key = clip.def.bitmapFill
        ? scene.symbols[clip.def.bitmapFill.source].bitmap
        : clip.def.bitmap;
      if (key) {
        const image = await loadBitmap(key);
        if (clip.def.bitmapFill) clip._tile = image;
        else clip.bitmap = image;
      }
    }
  } catch (error) {
    for (const [data, image] of decoded) {
      if (images.get(data) === image) images.delete(data);
      image.close();
    }
    throw error;
  }
  root._stage = root;
  const detachSimulation = simulation.attach(root);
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
    const target = controls.get(e.target) ?? root;
    if (!target.dispatchEvent(event)) e.preventDefault();
    if (target.def.stateButton && (e.key === " " || e.key === "Enter")) {
      keyPress = e.type === "keydown" && !e.defaultPrevented ? target : null;
      if (e.repeat) e.preventDefault();
    }
    paint();
  };
  let hover = null,
    pressed = null,
    clickOrigin = null;
  function pointer(e, outside = false) {
    if (!running || (e.type === "mouseleave" && host.contains(e.relatedTarget)))
      return;
    const rect = canvas.getBoundingClientRect();
    const control = controls.get(e.target);
    if (control?.def.stateButton && e.type === "click") {
      if (control.enabled)
        control.dispatchEvent(new MouseEvent(MouseEvent.CLICK, true));
      paint();
      return;
    }
    const stage = new Point(
      ((e.clientX - rect.left) * scene.width) / rect.width,
      ((e.clientY - rect.top) * scene.height) / rect.height,
    );
    root._pointer = stage;
    // Resolve the final pointer before RELEASE_OUTSIDE listeners can
    // call stopDrag() and retain the previous target.
    if (e.type === "mousemove" || e.type === "mouseup") moveDrag(root, outside);
    const target =
      outside || e.type === "mouseleave"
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
    // Canvas clicks share one DOM target even when the pointer crossed
    // display objects. Keep the original AS3 target through mouseup.
    if (e.type === "mousedown") pressed = clickOrigin = target;
    if (e.type === "mouseup" && pressed && target !== pressed)
      emit(pressed, MouseEvent.RELEASE_OUTSIDE);
    if (e.type === "click") {
      const origin = clickOrigin;
      clickOrigin = null;
      if (e.detail && origin && target !== origin) return;
    }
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
  function pointerOffStage(e) {
    if (pressed && !host.contains(e.target)) pointer(e, true);
  }
  document.addEventListener("mousemove", pointerOffStage, true);
  document.addEventListener("mouseup", pointerOffStage, true);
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
    ...host.querySelectorAll(":is(input,output,button,textarea):not([data-video-controls] *)"),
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
  function relief(fx) {
    return ["bevel", "gradientBevel", "gradientGlow"].includes(fx.type);
  }
  function displacement(fx, scale) {
    const angle = (fx.angle * Math.PI) / 180;
    return [
      Math.round(fx.distance * scale * Math.cos(angle)),
      Math.round(fx.distance * scale * Math.sin(angle)),
    ];
  }
  function effectStyle(fx, scale) {
    if (fx.type === "color")
      return `brightness(${fx.brightness}%) contrast(${fx.contrast}%) saturate(${fx.saturation}%) hue-rotate(${fx.hue}deg)`;
    const radius = fx.radius * scale + "px";
    if (fx.type === "blur") return "blur(" + radius + ")";
    // Live DOM form controls retain native interaction. Approximate their
    // relief with CSS shadows, using the actual ramp colors.
    if (relief(fx)) {
      const [x, y] = displacement(fx, scale);
      const shadow = (s, sign) =>
        `drop-shadow(${x * sign}px ${y * sign}px ${radius} ${s.color}${Math.round(
          s.alpha * 255,
        )
          .toString(16)
          .padStart(2, "0")})`;
      if (fx.type === "gradientGlow") return shadow(fx.gradientStops[1], 1);
      return (
        shadow(fx.gradientStops[0], 1) +
        " " +
        shadow(fx.gradientStops.at(-1), -1)
      );
    }
    const offset =
      fx.type === "glow"
        ? "0px 0px"
        : fx.x * scale + "px " + fx.y * scale + "px";
    return `drop-shadow(${offset} ${radius} ${fx.color})`;
  }
  function pass(src, out, lines, length, stride, step, size, channels) {
    const divisor = 2 * size + 1;
    for (let line = 0; line < lines; line++)
      for (let c = 0; c < channels; c++) {
        const base = line * stride + c;
        let sum = 0;
        for (let i = 0; i <= Math.min(size, length - 1); i++)
          sum += src[base + i * step];
        for (let i = 0; i < length; i++) {
          out[base + i * step] = sum / divisor;
          if (i >= size) sum -= src[base + (i - size) * step];
          if (i + size + 1 < length) sum += src[base + (i + size + 1) * step];
        }
      }
  }
  // A signed difference between opposing samples of the softened alpha
  // mask gives the two bevel faces. A glow uses the one-sided silhouette.
  function blurMask(fx, d, w, h, radius) {
    const mask = new Uint8ClampedArray(w * h);
    const temp = new Uint8ClampedArray(mask.length);
    for (let i = 0; i < mask.length; i++) mask[i] = d[4 * i + 3];
    const size = Math.round(radius);
    for (let k = 0; k < Math.min(3, Number(fx.quality ?? 3)); k++) {
      pass(mask, temp, h, w, w, 1, size, 1);
      pass(temp, mask, w, h, 1, w, Math.round((fx.radiusY ?? fx.radius) * devicePixelRatio), 1);
    }
    return mask;
  }
  function shadeRelief(fx, d, w, h, radius) {
    const mask = blurMask(fx, d, w, h, radius);
    const [dx, dy] = displacement(fx, devicePixelRatio);
    const sample = (x, y) =>
      x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0;
    const ramp = new OffscreenCanvas(511, 1).getContext("2d");
    const paint = ramp.createLinearGradient(0.5, 0, 510.5, 0);
    for (const stop of fx.gradientStops)
      paint.addColorStop(
        stop.offset,
        stop.color +
          Math.round(stop.alpha * 255)
            .toString(16)
            .padStart(2, "0"),
      );
    ramp.fillStyle = paint;
    ramp.fillRect(0, 0, 511, 1);
    const colors = ramp.getImageData(0, 0, 511, 1).data;
    // Canvas gradients can dither even the endpoint samples. Bevels use
    // those two samples for entire faces, so preserve the exact stop RGBA.
    for (const [index, stop] of [[0, fx.gradientStops[0]], [510, fx.gradientStops.at(-1)]]) {
      const rgb = parseInt(stop.color.slice(1), 16);
      colors.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, Math.round(stop.alpha * 255)], index * 4);
    }
    const glow = fx.type === "gradientGlow";
    const intensity = fx.strength / 100;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        const a = d[i + 3] / 255;
        const inside = a > 0;
        if (
          (inside && fx.region === "outer") ||
          (!inside && fx.region === "inner")
        ) {
          if (fx.knockout) d[i + 3] = 0;
          continue;
        }
        const back = sample(x - dx, y - dy);
        const value = glow
          ? inside
            ? 255 - back
            : back
          : sample(x + dx, y + dy) - back;
        const amount = Math.abs(value) / 255;
        const stop =
          4 *
          (glow
            ? 2 * value
            : fx.type === "bevel"
              ? value > 0
                ? 510
                : 0
              : 255 + value);
        const alpha = Math.min(
          1,
          (intensity * amount * colors[stop + 3]) / 255,
        );
        const layer = inside ? alpha * a : alpha;
        const base = fx.knockout ? 0 : a * (1 - alpha);
        const total = base + layer;
        if (total)
          for (let c = 0; c < 3; c++)
            d[i + c] = (base * d[i + c] + layer * colors[stop + c]) / total;
        d[i + 3] = total * 255;
      }
  }
  // WebKit can accept an expando named filter without filtering the canvas.
  // Compose the isolated layer before applying its blend mode to the parent.
  function customFilter(fx) {
    return relief(fx) || (fx.radiusY !== undefined && fx.radiusY !== fx.radius) ||
      fx.region === "inner" || fx.knockout || fx.hideObject ||
      (fx.opacity ?? 100) !== 100 || (fx.strength ?? 100) !== 100;
  }
  function shadeShadow(context, fx, w, h, radius) {
    const image = context.getImageData(0, 0, w, h), d = image.data;
    const mask = blurMask(fx, d, w, h, radius);
    // Glow has no offset. Compact projects may omit both shadow fields.
    const dx = fx.type === "glow" ? 0 : Math.round(devicePixelRatio * fx.x);
    const dy = fx.type === "glow" ? 0 : Math.round(devicePixelRatio * fx.y);
    const rgb = [1,3,5].map(i => parseInt(fx.color.slice(i,i+2),16));
    const intensity = (fx.opacity ?? 100) * (fx.strength ?? 100) / 10000;
    const inner = fx.region === "inner";
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const i = 4*(y*w+x), u=x-dx, v=y-dy;
      const source = d[i+3]/255;
      const shadow = u>=0 && v>=0 && u<w && v<h ? mask[v*w+u]/255 : 0;
      const alpha = Math.min(1, (inner ? 1-shadow : shadow) * intensity);
      const original = fx.hideObject || fx.knockout ? 0 : source;
      const base = inner ? original*(1-alpha) : original;
      const tint = alpha * (inner ? source : fx.hideObject && !fx.knockout ? 1 : 1-source);
      const total = base+tint;
      if (total) for (let c=0;c<3;c++) d[i+c]=(base*d[i+c]+tint*rgb[c])/total;
      d[i+3]=255*total;
    }
    context.putImageData(image,0,0);
  }
  function softwareFilters(context, stack) {
    const { width: w, height: h } = context.canvas;
    for (const fx of [stack].flat()) {
      if (fx.disabled) continue;
      const radius = fx.radius * devicePixelRatio;
      if (fx.type === "shadow" || fx.type === "glow") {
        if (customFilter(fx)) {
          shadeShadow(context, fx, w, h, radius);
          continue;
        }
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
      if (relief(fx)) shadeRelief(fx, d, w, h, radius);
      else if (fx.type === "color") {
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
        const size = Math.round(radius);
        const temp = new Uint8ClampedArray(d.length);
        for (let i = 0; i < d.length; i += 4)
          for (let c = 0; c < 3; c++) d[i + c] *= d[i + 3] / 255;
        for (let k = 0; k < 3; k++) {
          pass(d, temp, h, w, w * 4, 4, size, 4);
          pass(temp, d, w, h, 4, w * 4, Math.round((fx.radiusY ?? fx.radius) * devicePixelRatio), 4);
        }
        for (let i = 0; i < d.length; i += 4)
          if (d[i + 3]) for (let c = 0; c < 3; c++) d[i + c] *= 255 / d[i + 3];
      }
      context.putImageData(pixels, 0, 0);
    }
  }
  // Project a flat display list around its registration point. Inverse-map
  // the image so oblique edges have no gaps between triangular patches.
  function projectPlane(target, parent, clip, angles) {
    const p = clip.placement, camera = p.perspective;
    const local = placementMatrix(clip, p).translate(camera.x, camera.y);
    const basis = camera.global
      ? parent.translate(local.e, local.f)
      : parent.multiply(local);
    const lens = new DOMMatrix();
    lens.m34 = 1 / camera.distance;
    const matrix = basis.multiply(lens)
      .translate(0, 0, angles.depth)
      .rotate(angles.tiltX, angles.tiltY, 0)
      .multiply(basis.inverse());
    // Restrict the homography to z=0 before inversion.
    matrix.m13 = matrix.m23 = matrix.m43 = 0;
    matrix.m31 = matrix.m32 = matrix.m34 = 0;
    matrix.m33 = 1;
    const inv = matrix.inverse();
    const { width, height } = target.canvas;
    const src = target.getImageData(0, 0, width, height).data;
    const result = target.createImageData(width, height);
    const dst = result.data;
    for (let y = 0; y < height; y++) {
      let u = inv.m21 * (y + 0.5) + inv.m41 + inv.m11 / 2;
      let v = inv.m22 * (y + 0.5) + inv.m42 + inv.m12 / 2;
      let w = inv.m24 * (y + 0.5) + inv.m44 + inv.m14 / 2;
      for (let x = 0; x < width; x++, u += inv.m11, v += inv.m12, w += inv.m14) {
        const a = u / w, b = v / w;
        if (!(w > 0 && a >= 0 && a < width && b >= 0 && b < height)) continue;
        // Interpolate premultiplied samples to avoid dark outlines on
        // translucent artwork, then return straight RGBA to ImageData.
        const sx = Math.max(0, a - 0.5), sy = Math.max(0, b - 0.5);
        const left = Math.floor(sx), top = Math.floor(sy);
        const dx = sx - left, dy = sy - top;
        const tl = 4 * (top * width + left);
        const tr = tl + 4 * Math.min(1, width - 1 - left);
        const bl = tl + 4 * width * Math.min(1, height - 1 - top);
        const br = bl + tr - tl;
        const one = src[tl+3] * (1-dx) * (1-dy), two = src[tr+3] * dx * (1-dy);
        const three = src[bl+3] * (1-dx) * dy, four = src[br+3] * dx * dy;
        const alpha = one + two + three + four;
        if (!alpha) continue;
        const j = (y * width + x) * 4;
        dst[j+3] = alpha;
        for (let k = 0; k < 3; k++)
          dst[j+k] = (one*src[tl+k] + two*src[tr+k] +
            three*src[bl+k] + four*src[br+k]) / alpha;
      }
    }
    target.putImageData(result, 0, 0);
  }
  const surfaces = new WeakMap();
  let slicing = false, canvasOnly = false;
  function render(clip, ancestorShown = true, output = ctx) {
    // Interactive playback still visits hidden descendants to synchronize
    // accessibility peers, video controls and native fields.
    if (canvasOnly && (!ancestorShown || !clip.visible || clip._shown === false)) return;
    let target = output;
    const fx = clip.placement.effect;
    const transform = clip._colorEffect?.values;
    if (ancestorShown && clip.visible && clip._shown !== false &&
        (clip._plane || clip.blendMode !== BlendMode.NORMAL || transform || (fx && !clip.button))) {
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
      if (clip._plane) projectPlane(target, target.getTransform(), clip, clip._plane);
      if (transform) {
        const pixels=target.getImageData(0,0,target.canvas.width,target.canvas.height);
        const data=pixels.data;
        for(let i=0;i<data.length;i+=4) {
          if(!data[i+3]) continue;
          for(let k=0;k<4;k++) data[i+k]=data[i+k]*transform[k]/100+transform[k+4];
        }
        target.putImageData(pixels,0,0);
      }
      if (fx) {
        if ("filter" in output && ![fx].flat().some(customFilter))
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
    if (clip instanceof ComboBox && !lists.has(clip)) {
      lists.add(clip);
      host.append(clip.button);
      controls.set(clip.button, clip);
      for (const name of pointerEvents) clip.button[name] = pointer;
    }
    updateAccess(clip, shown, ctx);
    videoBars.get(clip)?.(ctx, shown);
    if (clip.button) {
      const style = clip.button.style;
      if (clip.def.extending && clip._measuredText !== clip.text) {
        clip._measuredText = clip.text;
        clip._fieldWidth = extendingWidth(clip.def, clip.text);
      }
      style.width =
        (100 * (clip._fieldWidth ?? clip.def.w ?? scene.width * 0.22)) /
          scene.width +
        "%";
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
        style.fontKerning = clip.def.kerning === false ? "none" : "auto";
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
        clip.enabled && keyPress === clip
          ? 3
          : hover === clip && clip.enabled
            ? pressed === clip
              ? 3
              : 2
            : 1;
      if (clip._frame !== state) clip.enter(state);
      // Keep the interaction state separate from script seeks, parent
      // sync and frame-4 Hit probes. Legacy Stream cues on a button play
      // as events because the states have no independent playback clock.
      const button = buttonSounds.get(clip);
      if (button && button.state !== state) {
        button.state = state;
        const value = button.cues[state];
        if (
          value && running && shown && clip.enabled &&
          (sound || navigator.userActivation.hasBeenActive)
        ) {
          audioOutput();
          for (const cue of [].concat(value)) playCue(cue);
        }
      }
    }
    const rigid = shown && !clip._wire && !clip._mesh && !clip._covered;
    // Render vector children directly into each clipped region. Nested
    // grids are suppressed to bound work to nine passes per subtree.
    const cells = rigid && !slicing && sliceRegions(clip);
    if (cells) {
      slicing = true;
      for (const { x, y, width, height, a, d, e, f } of cells) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
        ctx.transform(a, 0, 0, d, e, f);
        drawBody(clip, ctx, rigid, shown);
        ctx.restore();
      }
      slicing = false;
    } else drawBody(clip, ctx, rigid, shown);
    ctx.restore();
  }
  function drawBody(clip, ctx, rigid, shown) {
    if (rigid && clip.bitmap) {
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = clip.def.smoothing !== false;
      ctx.drawImage(clip.bitmap, 0, 0, clip.def.w, clip.def.h);
      ctx.imageSmoothingEnabled = smooth;
    }
    if (rigid) artwork(ctx, clip);
    // Imported text paints at its actual display-list depth. Native
    // inputs and buttons retain their interactive HTML elements.
    if (rigid && clip.def.canvasText) drawClassicText(ctx, clip);
    if (shown && !clip._wire) clip.graphics._paint(ctx);
    solveBones(clip.children, clip._frame, clip._fps);
    for (const child of clip.children) render(child, shown, ctx);
  }
  function paint() {
    if (sound && running) for (const track of streaming) syncStream(track);
    ctx.clearRect(0, 0, scene.width, scene.height);
    // Plain MovieClip playback has no document class updating native UI.
    // Recheck each frame in case controls were mounted after initialization.
    canvasOnly = linearExport || (Main === MovieClip && host.childElementCount === 2);
    if (!canvasOnly) for (const clip of clips)
      if (clip.root !== root) {
        videoBars.get(clip)?.(ctx, false);
        if (clip.button) clip.button.style.display = "none";
        const peer = peers.get(clip);
        if (peer) peer.hidden = true;
      }
    for (const list of lists) {
      if (list.root !== root) {
        list.button.remove();
        lists.delete(list);
        for (const name of pointerEvents) list.button[name] = null;
      }
    }
    render(root);
  }
  function resize() {
    const scale = devicePixelRatio;
    canvas.width = scene.width * scale;
    canvas.height = scene.height * scale;
    ctx.scale(scale, scale);
    paint();
  }
  // The editor strips frame scripts for movie and sprite capture. Independent
  // MovieClips keep ticking even when their parent is off the display list.
  const clocks = linearExport && clips.filter(c => c.isPlaying && !c.def.stateButton);
  function tick() {
    if (clocks) {
      for (const clip of clocks) clip.enter(clip._frame % clip.totalFrames + 1);
      return;
    }
    const active = [];
    function visit(c) {
      active.push(c);
      for (const child of c.children) visit(child);
    }
    visit(root);
    for (const c of active) c.dispatch(new Event(Event.ENTER_FRAME));
    for (const c of active)
      if (c.isPlaying && !c.def.stateButton && c.root === root) {
        if (autoplay && c.placement.player && c._frame === c.totalFrames &&
            c.placement.player.start !== "loop") {
          c.stop();
          c.dispatchEvent(new Event(Event.COMPLETE));
        } else c.enter((c._frame % c.totalFrames) + 1);
      }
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
    detachSimulation();
    timers.clear();
    for (const loader of loaders) loader.close();
    for (const channel of channels) channel.stop();
    running = false;
    cancelAnimationFrame(request);
    document.removeEventListener("visibilitychange", schedule);
    document.removeEventListener("mousemove", pointerOffStage, true);
    document.removeEventListener("mouseup", pointerOffStage, true);
    for (const clip of clips) {
      clip.listeners.clear();
    }
    for (const node of surfacesForInput)
      for (const name of pointerEvents) node[name] = null;
    for (const list of lists)
      for (const name of pointerEvents) list.button[name] = null;
    lists.clear();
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
