import { text, number, nativeHandle } from "./classic-library.js";
import { geometry } from "./classic-geometry.js";

export const keyCodes = {
  BACKSPACE: 8,
  TAB: 9,
  ENTER: 13,
  SHIFT: 16,
  CONTROL: 17,
  CAPSLOCK: 20,
  ESCAPE: 27,
  SPACE: 32,
  PGUP: 33,
  PGDN: 34,
  END: 35,
  HOME: 36,
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
  INSERT: 45,
  DELETEKEY: 46,
};

export function environment({ lib, vm, root, scope, flash, trace, table }) {
  const { get, set, globals, addProperty } = lib;
  const channels = new Set();
  function Sound() {
    let media = new flash.media.Sound();
    const transform = new flash.media.SoundTransform();
    let channel;
    function stop() {
      if (channel) {
        channel.stop();
        channels.delete(stop);
        channel = null;
      }
    }
    function adjust(property, n) {
      transform[property] = number(n) / 100;
      if (channel) channel.soundTransform = transform;
    }
    const sound = table({
      attachSound(id) {
        stop();
        media = new flash.media.Sound();
        media.load(new flash.net.URLRequest(text(id)));
        set(sound, "duration", media.length);
      },
      getBytesLoaded: () => media.bytesLoaded,
      getBytesTotal: () => media.bytesTotal,
      setVolume: (n) => adjust("volume", n),
      getVolume: () => 100 * transform.volume,
      setPan: (n) => adjust("pan", n),
      getPan: () => 100 * transform.pan,
      start(offset = 0, count = 1) {
        stop();
        if (channels.size >= 128) throw Error("Too many sounds");
        channel = media.play(
          number(offset) * 1000,
          number(count) - 1,
          transform,
        );
        if (!channel) return;
        channels.add(stop);
        channel.addEventListener("soundComplete", () => {
          channels.delete(stop);
          channel = null;
          notify(sound, "onSoundComplete", []);
        });
      },
      stop,
    });
    addProperty(sound, "position", () => channel?.position ?? 0);
    return nativeHandle(sound, Sound);
  }

  const timers = new Map();
  let serial = 0;
  function clear(id) {
    timers.get(id)?.stop();
    timers.delete(id);
  }
  function schedule(once, fn, ...args) {
    if (timers.size >= 256) throw Error("Too many ActionScript timers");
    const method = typeof fn !== "function";
    const key = method && args.shift(),
      target = method ? fn : scope;
    const timer = new flash.utils.Timer(
      Math.max(1, number(args.shift()) || 1),
      once ? 1 : 0,
    );
    const id = ++serial;
    timer.addEventListener("timer", () => {
      if (once) clear(id);
      if (method) notify(target, key, args);
      else vm.call(fn, target, args);
    });
    timers.set(id, timer);
    timer.start();
    return id;
  }

  function notify(object, name, args) {
    const fn = vm.lookup(object, name);
    if (typeof fn === "function") vm.call(fn, object, args);
  }
  function initialize(result) {
    const listeners = new Set();
    function broadcast(name, ...args) {
      for (const obj of [...listeners]) notify(obj, name, args);
    }
    for (const [key, method] of table({
      addListener(item) {
        const n = listeners.size;
        if (n >= 256) throw RangeError("Too many listeners");
        return listeners.add(item).size !== n;
      },
      removeListener: (item) => listeners.delete(item),
      broadcastMessage: broadcast,
    }))
      set(result, key, method);
    return { result, broadcast };
  }
  let code = 0,
    ascii = 0;
  const held = new Set();
  const key = initialize(
    table({
      ...keyCodes,
      getCode: () => code,
      getAscii: () => ascii,
      isDown: (k) => held.has(number(k)),
    }),
  );
  for (const down of [true, false])
    root.addEventListener(down ? "keyDown" : "keyUp", (e) => {
      code = e.keyCode;
      ascii = e.charCode;
      if (down) held.add(code);
      else held.delete(code);
      key.broadcast(down ? "onKeyDown" : "onKeyUp");
    });
  const mouse = initialize(new Map());
  for (const suffix of ["Move", "Down", "Up", "Wheel"])
    root.addEventListener("mouse" + suffix, (e) =>
      mouse.broadcast(
        "onMouse" + suffix,
        ...(suffix === "Wheel" ? [e.delta] : []),
      ),
    );
  const stage = initialize(
    table({ width: root.stageWidth, height: root.stageHeight }),
  );
  function LoadVars() {
    const vars = table({
      decode(query) {
        for (const [key, value] of new URLSearchParams(text(query)))
          set(vars, key, value);
      },
      toString() {
        const query = new URLSearchParams();
        for (const [key, value] of vars)
          if (typeof value !== "function") query.append(key, text(value));
        return text(query.toString());
      },
    });
    return nativeHandle(vars, LoadVars);
  }
  for (const [k, v] of table({
    _global: globals,
    _root: scope,
    _level0: scope,
    trace: (...args) => trace(...args.map(text)),
    Key: key.result,
    Mouse: mouse.result,
    Stage: stage.result,
    Sound,
    LoadVars,
    ...xmlObjects(lib, table),
    ...geometry(lib, table),
    AsBroadcaster: table({
      initialize(obj) {
        initialize(obj);
      },
    }),
    MovieClip: function MovieClip() {},
    getTimer: flash.utils.getTimer,
    setInterval: (...a) => schedule(false, ...a),
    clearInterval: clear,
    setTimeout: (...a) => schedule(true, ...a),
    clearTimeout: clear,
    stopAllSounds() {
      for (const stop of channels) stop();
    },
  }))
    globals.set(k, v);
}

// Use a detached XML document solely to read local data. Scripts see Map
// handles, never DOM nodes. Do not resolve external entities or fetch URLs.
function xmlObjects({ get, set, addProperty }, table) {
  const tree = new WeakMap();
  const escape = (value) =>
    text(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  function visit(obj, depth, copy, deep) {
    if (depth > 128) throw RangeError("XML tree too deep");
    const kind = get(obj, "nodeType"),
      name = get(obj, "nodeName"),
      value = get(obj, "nodeValue");
    const attrs = get(obj, "attributes");
    const children = tree.get(obj).children;
    if (copy) {
      const result = XMLNode(kind, kind === 1 ? name : value);
      set(result, "attributes", new Map(attrs));
      if (deep)
        for (const child of children)
          tree.get(result).insert(visit(child, depth + 1, true, true));
      return result;
    }
    if (kind === 3) return escape(value);
    let output = "";
    if (name) {
      output = "<" + text(name);
      for (const [k, v] of attrs)
        output = text(output + " " + k + '="' + escape(v) + '"');
      if (!children.length) return output + " />";
      output += ">";
    }
    for (const child of children)
      output = text(output + visit(child, depth + 1, false));
    if (name) output += "</" + text(name) + ">";
    return text(output);
  }
  function XMLNode(kind, data) {
    const state = { parent: null, children: [], insert, removeNode };
    function removeNode() {
      if (!state.parent) return;
      const children = tree.get(state.parent).children;
      children.splice(children.indexOf(obj), 1);
      state.parent = null;
    }
    function insert(child, before) {
      if (child === before || !tree.has(child)) return;
      let depth = 0;
      for (let p = obj; p; p = tree.get(p).parent) {
        if (p === child) throw Error("XML node cycle");
        if (++depth > 128) throw RangeError("XML tree too deep");
      }
      if (state.children.length >= 8192)
        throw RangeError("Too many XML children");
      const next = tree.get(child);
      next.removeNode();
      next.parent = obj;
      const i = state.children.indexOf(before);
      if (i < 0) state.children.push(child);
      else state.children.splice(i, 0, child);
    }
    function sibling(offset) {
      const siblings = tree.get(state.parent)?.children;
      return siblings?.[siblings.indexOf(obj) + offset] ?? null;
    }
    const obj = table({
      nodeType: kind,
      nodeName: kind === 1 ? data : null,
      nodeValue: kind === 3 ? data : null,
      attributes: new Map(),
      appendChild: insert,
      insertBefore: insert,
      removeNode,
      hasChildNodes: () => state.children.length > 0,
      cloneNode: (deep) => visit(obj, 0, true, deep),
      toString: () => visit(obj, 0, false),
    });
    tree.set(obj, state);
    for (const [key, read] of Object.entries({
      firstChild: () => state.children[0] ?? null,
      lastChild: () => state.children.at(-1) ?? null,
      childNodes: () => state.children.slice(),
      parentNode: () => state.parent,
      previousSibling: () => sibling(-1),
      nextSibling: () => sibling(1),
    }))
      addProperty(obj, key, read);
    return nativeHandle(obj, XMLNode);
  }
  function XML(source) {
    const doc = XMLNode(1, null);
    function parseXML(input) {
      const raw = text(input),
        root = tree.get(doc);
      set(doc, "status", -6);
      for (const child of root.children) tree.get(child).parent = null;
      root.children = [];
      if (/<!DOCTYPE|<!ENTITY/i.test(raw)) return;
      const parsed = new DOMParser().parseFromString(raw, "application/xml");
      if (parsed.querySelector("parsererror")) return;
      let count = 0;
      function read(parent, el) {
        if (++count > 8192) throw RangeError("Too many XML nodes");
        const target = XMLNode(1, el.nodeName);
        tree.get(parent).insert(target);
        for (const attr of el.attributes)
          set(get(target, "attributes"), attr.name, attr.value);
        for (const child of el.childNodes) {
          if (child.nodeType === 1) read(target, child);
          else if (
            [3, 4].includes(child.nodeType) &&
            (!get(doc, "ignoreWhite") || child.nodeValue.trim())
          )
            tree.get(target).insert(XMLNode(3, child.nodeValue));
        }
      }
      read(doc, parsed.documentElement);
      set(doc, "status", 0);
    }
    set(doc, "parseXML", parseXML);
    set(doc, "status", 0);
    set(doc, "ignoreWhite", false);
    set(doc, "createElement", (name) => XMLNode(1, text(name)));
    set(doc, "createTextNode", (value) => XMLNode(3, text(value)));
    if (source != null) parseXML(source);
    return nativeHandle(doc, XML, XMLNode);
  }
  return { XMLNode, XML };
}
