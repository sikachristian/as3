export function EventDispatcher() {
  this.listeners = new Map();
}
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
class FocusEvent extends Event {
  static FOCUS_IN = "focusIn";
  static FOCUS_OUT = "focusOut";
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

export { FocusEvent, timerClass };
