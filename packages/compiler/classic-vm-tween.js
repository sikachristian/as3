import { nativeHandle, number, text } from "./classic-library.js";

function finite(value) {
  const n = number(value);
  if (!Number.isFinite(n)) throw RangeError("Invalid Tween value");
  return n;
}

// All curves work in [0,1]. Reflecting an ease-in curve about the
// midpoint gives its corresponding ease-out and ease-in-out variants.
function curves(table, inward) {
  function ease(mode) {
    return (time, begin, change, duration, ...options) => {
      const b = finite(begin),
        c = finite(change),
        d = finite(duration);
      const x = finite(time) / d;
      if (d <= 0 || x >= 1) return b + c;
      if (x <= 0 || c === 0) return b;
      const sample = (u) =>
        inward(u, mode === 2, c, d, ...options.slice(0, 2).map(finite));
      if (mode === 0) return b + c * sample(x);
      if (mode === 1) return b + c * (1 - sample(1 - x));
      return b + c * (x < 0.5 ? sample(2 * x) / 2 : 1 - sample(2 - 2 * x) / 2);
    };
  }
  return table({ easeIn: ease(0), easeOut: ease(1), easeInOut: ease(2) });
}

function back(x, both, c, d, amount = 1.70158) {
  const s = both ? amount * 1.525 : amount;
  return x * x * ((s + 1) * x - s);
}

function bounce(x) {
  const t = 1 - x;
  if (t < 1 / 2.75) return 1 - 7.5625 * t * t;
  if (t < 2 / 2.75) return 0.25 - 7.5625 * (t - 1.5 / 2.75) ** 2;
  if (t < 2.5 / 2.75) return 0.0625 - 7.5625 * (t - 2.25 / 2.75) ** 2;
  return 0.015625 - 7.5625 * (t - 2.625 / 2.75) ** 2;
}

function elastic(x, both, change, duration, amplitude = 0, period = 0) {
  const a = Math.max(1, Math.abs(amplitude / change));
  const p = period / duration || (both ? 0.45 : 0.3);
  const phase = (2 * Math.PI * (x - 1)) / p - Math.asin(1 / a);
  return -a * 2 ** (10 * (x - 1)) * Math.sin(phase);
}

export function installTweens({ lib, vm, root, table }) {
  const { get, set, globals, addProperty } = lib;
  const easing = table({
    None: curves(table, (x) => x),
    Regular: curves(table, (x) => x * x),
    Strong: curves(table, (x) => x ** 5),
    Back: curves(table, back),
    Bounce: curves(table, bounce),
    Elastic: curves(table, elastic),
  });
  const linear = get(easing, "None");
  const easeNone = get(linear, "easeIn");
  set(linear, "easeNone", easeNone);
  const initialize = get(get(globals, "AsBroadcaster"), "initialize");
  const active = new Set();
  // Use the movie clock even in seconds mode, so pausing, frame stepping
  // and exports advance identically. All callbacks share one VM budget.
  function advance() {
    for (const tick of [...active]) if (active.has(tick)) tick();
  }
  const frame = () => vm.call(advance, null, []);

  function Tween(obj, prop, func, begin, finish, duration, useSeconds = false) {
    vm.charge(128);
    let time = 0,
      position = finite(begin),
      startValue = position,
      endValue = finite(finish);
    let length = Math.max(0, finite(duration)),
      fps = root._fps,
      phase = 0;
    const tween = nativeHandle(
      table({
        obj,
        prop: text(prop),
        func: func || easeNone,
        useSeconds: !!useSeconds,
        looping: false,
        start,
        stop,
        resume,
        rewind,
        nextFrame,
        prevFrame,
        getPosition,
        update,
        fforward: () => seek(length),
        continueTo,
        yoyo: () => continueTo(startValue, time),
      }),
      Tween,
    );
    initialize(tween);
    get(tween, "addListener")(tween);
    const broadcast = get(tween, "broadcastMessage");
    function notify(event) {
      broadcast("onMotion" + event, tween, position);
    }
    function attach() {
      if (active.size >= 256 && !active.has(tick))
        throw RangeError("Too many Tweens");
      if (!active.size) root.addEventListener("enterFrame", frame);
      active.add(tick);
      phase = 0;
    }
    function detach() {
      if (!active.delete(tick)) return false;
      if (!active.size) root.removeEventListener("enterFrame", frame);
      return true;
    }
    function getPosition(at = time) {
      const fn = get(tween, "func");
      return finite(
        vm.call(fn, tween, [
          finite(at),
          startValue,
          endValue - startValue,
          length,
        ]),
      );
    }
    function setPosition(value) {
      position = finite(value);
      vm.assign(get(tween, "obj"), get(tween, "prop"), position);
      notify("Changed");
    }
    function update() {
      setPosition(getPosition());
    }
    function rewind(at = 0) {
      time = Math.max(0, Math.min(length, finite(at)));
      phase = 0;
      update();
    }
    function start() {
      attach();
      try {
        rewind();
        notify("Started");
      } catch (e) {
        detach();
        throw e;
      }
    }
    function stop() {
      if (detach()) notify("Stopped");
    }
    function resume() {
      attach();
      notify("Resumed");
    }
    function continueTo(to, duration = length) {
      startValue = position;
      endValue = finite(to);
      length = Math.max(0, finite(duration));
      start();
    }
    function seek(at) {
      time = Math.max(0, finite(at));
      if (time + 1e-10 < length) update();
      else if (length && get(tween, "looping")) {
        time = Math.max(time, length) % length;
        update();
        notify("Looped");
      } else {
        time = length;
        const playing = detach();
        update();
        if (playing) notify("Finished");
      }
    }
    function step() {
      return get(tween, "useSeconds") ? 1 / fps : 1;
    }
    function nextFrame() {
      seek(time + step());
    }
    function prevFrame() {
      seek(time - step());
    }
    function tick() {
      phase += fps / root._fps;
      const count = Math.floor(phase + 1e-10);
      if (!count) return;
      phase -= count;
      try {
        seek(time + count * step());
      } catch (e) {
        detach();
        throw e;
      }
    }
    addProperty(tween, "isPlaying", () => active.has(tick));
    addProperty(tween, "time", () => time, seek);
    addProperty(tween, "position", () => position, setPosition);
    addProperty(
      tween,
      "begin",
      () => startValue,
      (v) => {
        startValue = finite(v);
      },
    );
    addProperty(
      tween,
      "finish",
      () => endValue,
      (v) => {
        endValue = finite(v);
      },
    );
    addProperty(
      tween,
      "duration",
      () => length,
      (v) => {
        length = Math.max(0, finite(v));
      },
    );
    addProperty(
      tween,
      "FPS",
      () => fps,
      (v) => {
        fps = Math.min(240, Math.max(1, finite(v)));
        phase = 0;
      },
    );
    start();
    return tween;
  }
  set(get(globals, "mx"), "transitions", table({ Tween, easing }));
  set(globals, "Tween", Tween);
  for (const [key, value] of easing) set(globals, key, value);
}
