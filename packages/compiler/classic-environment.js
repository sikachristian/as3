import { text, number, nativeHandle, nativeText } from "./classic-library.js";
import { geometry } from "./classic-geometry.js";
import { assetPath, assetText } from "./classic-env-assets.js";
import { selection } from "./classic-env-input.js";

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
  NUMLOCK: 144,
  SCROLLLOCK: 145,
};

// Sound.setTransform has four independent channel gains. Keep the existing
// player's gain, pan, lifetime and master output after the stereo matrix.
function stereoRoutes({ source, gain }) {
  const context = source.context;
  const split = context.createChannelSplitter(2);
  const merge = context.createChannelMerger(2);
  source.disconnect();
  source.connect(split);
  merge.connect(gain);
  const right = source.buffer.numberOfChannels === 1 ? 0 : 1;
  return [0, 0, right, right].map((input, i) => {
    const path = context.createGain();
    split.connect(path, input, 0);
    path.connect(merge, 0, i % 2);
    return path.gain;
  });
}

export function environment({
  lib,
  vm,
  root,
  scope,
  flash,
  trace,
  table,
  byScope,
  poseChanges,
  assets,
  sounds,
  canvas,
  clips,
  resolve,
  wrap,
  path,
}) {
  const { get, set, globals, addProperty } = lib;
  const channels = new Set();
  function Sound() {
    let media = new flash.media.Sound();
    const transform = new flash.media.SoundTransform();
    const gains = ["ll", "lr", "rl", "rr"];
    let channel, matrix, routes;
    function coefficients() {
      const pan = transform.pan * 100;
      return matrix ?? [100 - Math.max(pan, 0), 0, 0, 100 + Math.min(pan, 0)];
    }
    function update() {
      if (!channel) return;
      channel.soundTransform = transform;
      if (matrix && !routes) routes = stereoRoutes(channel);
      if (routes) {
        const levels = matrix ?? [100, 0, 0, 100];
        routes.forEach((route, i) => {
          route.value = levels[i] / 100;
        });
      }
    }
    function stop() {
      if (channel) {
        channel.stop();
        channels.delete(stop);
        channel = null;
        routes = null;
      }
    }
    function attachSound(id) {
      stop();
      media = new flash.media.Sound();
      if (id) media.load(new flash.net.URLRequest(text(id)));
      set(sound, "duration", media.length);
    }
    function start(offset = 0, count = 1) {
      stop();
      if (channels.size >= 128) throw Error("Too many sounds");
      channel = media.play(number(offset) * 1000, number(count) - 1, transform);
      if (!channel) return;
      channels.add(stop);
      update();
      channel.addEventListener("soundComplete", () => {
        channels.delete(stop);
        channel = null;
        routes = null;
        notify(sound, "onSoundComplete", []);
      });
    }
    const sound = table({
      attachSound,
      loadSound(url, streaming) {
        const path = assetPath(url);
        attachSound(path && sounds && Object.hasOwn(sounds, path) ? path : "");
        const current = media;
        const ok = media.bytesLoaded > 0;
        if (ok && streaming) start();
        schedule(
          true,
          () => {
            if (current === media) notify(sound, "onLoad", [ok]);
          },
          1,
        );
      },
      getBytesLoaded: () => media.bytesLoaded,
      getBytesTotal: () => media.bytesTotal,
      setVolume(n) {
        transform.volume = Math.max(0, Math.min(10000, number(n) || 0)) / 100;
        update();
      },
      getVolume: () => 100 * transform.volume,
      setPan(n) {
        matrix = null;
        transform.pan = Math.max(-100, Math.min(100, number(n) || 0)) / 100;
        update();
      },
      getPan: () => 100 * transform.pan,
      getTransform() {
        const [ll, lr, rl, rr] = coefficients();
        return table({ ll, lr, rl, rr });
      },
      setTransform(next) {
        const prior = coefficients();
        matrix = gains.map((field, i) => {
          const n = number(get(next, field) ?? prior[i]);
          return Math.max(-10000, Math.min(10000, n || 0));
        });
        transform.pan = 0;
        update();
      },
      start,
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
    addProperty(result, "_listeners", () => Array.from(listeners));
    return { result, broadcast };
  }
  // mx.events.EventDispatcher differs from AsBroadcaster. It accepts both
  // functions and listener objects, passing one event with a target property.
  function dispatching(target) {
    const listeners = new Map();
    let count = 0;
    set(target, "addEventListener", (type, item) => {
      const name = text(type);
      if (count >= 256) throw RangeError("Too many listeners");
      if (!listeners.has(name)) listeners.set(name, new Set());
      const entries = listeners.get(name);
      if (entries.has(item)) return false;
      entries.add(item);
      count++;
      return true;
    });
    set(target, "removeEventListener", (type, item) => {
      const name = text(type),
        entries = listeners.get(name);
      if (!entries?.delete(item)) return false;
      if (!entries.size) listeners.delete(name);
      count--;
      return true;
    });
    set(target, "dispatchEvent", (event) => {
      const name = text(get(event, "type"));
      set(event, "target", target);
      for (const item of [...(listeners.get(name) ?? [])]) {
        if (typeof item === "function") vm.call(item, target, [event]);
        else if (typeof vm.lookup(item, name) === "function")
          notify(item, name, [event]);
        else notify(item, "handleEvent", [event]);
      }
    });
  }
  function EventDispatcher() {
    const obj = new Map();
    dispatching(obj);
    return nativeHandle(obj, EventDispatcher);
  }
  set(EventDispatcher, "initialize", dispatching);
  const Delegate = table({
    create:
      (target, fn) =>
      (...args) =>
        vm.call(fn, target, args),
  });
  let code = 0,
    ascii = 0;
  const held = new Set(),
    toggled = new Set();
  const key = initialize(
    table({
      ...keyCodes,
      getCode: () => code,
      getAscii: () => ascii,
      isDown: (k) => held.has(number(k)),
      isToggled: (k) => toggled.has(number(k)),
    }),
  );
  for (const down of [true, false])
    root.addEventListener(down ? "keyDown" : "keyUp", (e) => {
      code = e.keyCode;
      ascii = e.charCode;
      if (down) {
        if (
          [20, 144, 145].includes(code) &&
          !held.has(code) &&
          !toggled.delete(code)
        )
          toggled.add(code);
        held.add(code);
      } else held.delete(code);
      key.broadcast(down ? "onKeyDown" : "onKeyUp");
    });
  function cursor(hidden) {
    const visible = Number(!root._mouseHidden);
    root._mouseHidden = hidden;
    if (canvas) canvas.style.cursor = hidden ? "none" : "default";
    return visible;
  }
  const mouse = initialize(
    table({ hide: () => cursor(true), show: () => cursor(false) }),
  );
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
  // A replacement load cancels a pending response on the same object.
  // Custom onData handlers replace Flash's normal parse/onLoad behavior.
  function reader(obj, parse) {
    let bytes = 0,
      pending;
    set(obj, "getBytesLoaded", () => bytes);
    set(obj, "getBytesTotal", () => bytes);
    set(obj, "onData", (raw) => {
      const ok = raw !== undefined && parse(raw);
      set(obj, "loaded", ok);
      notify(obj, "onLoad", [ok]);
    });
    set(obj, "load", (url) => {
      if (pending) clear(pending);
      bytes = 0;
      set(obj, "loaded", false);
      const path = text(url);
      pending = schedule(
        true,
        () => {
          pending = undefined;
          const data = assetText(assets, path);
          bytes = data?.bytes ?? 0;
          notify(obj, "onData", [data?.source]);
        },
        1,
      );
      return true;
    });
  }
  function LoadVars() {
    function decode(query) {
      const raw = text(query);
      vm.charge(1 + (raw.length >> 5));
      const fields = new URLSearchParams(raw);
      if (fields.size > 4096) throw RangeError("Too many loaded variables");
      vm.charge(fields.size);
      for (const [key, value] of fields) set(vars, key, value);
      return true;
    }
    const vars = table({
      decode,
      toString() {
        const query = new URLSearchParams();
        let length = 0;
        for (const [key, value] of vars) {
          if (typeof value === "function" || key === "loaded") continue;
          const item = text(value);
          length += key.length + item.length + 2;
          if (length > 1048576) throw RangeError("LoadVars too large");
          query.append(key, item);
        }
        return text(query.toString());
      },
    });
    reader(vars, decode);
    nativeText(vars, get(vars, "toString"));
    return nativeHandle(vars, LoadVars);
  }
  function MovieClip() {
    return nativeHandle(new Map(), MovieClip);
  }
  set(MovieClip, "prototype", table({ constructor: MovieClip }));
  for (const [k, v] of table({
    _global: globals,
    _root: scope,
    _level0: scope,
    trace: (...args) => trace(...args.map(text)),
    Key: key.result,
    Mouse: mouse.result,
    Stage: stage.result,
    Selection: selection({
      root,
      canvas,
      clips,
      resolve,
      wrap,
      path,
      notify,
      initialize,
      table,
    }),
    Sound,
    LoadVars,
    ...xmlObjects(lib, table, reader, vm.charge),
    ...geometry(lib, table, byScope, poseChanges),
    AsBroadcaster: table({
      initialize(obj) {
        initialize(obj);
      },
    }),
    mx: table({
      events: table({ EventDispatcher }),
      utils: table({ Delegate }),
    }),
    EventDispatcher,
    Delegate,
    MovieClip,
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
function xmlObjects({ get, set, addProperty }, table, reader, charge) {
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
    if (kind === 3) return text(escape(value));
    let output = "";
    if (name) {
      output = "<" + text(name);
      for (const [k, v] of attrs)
        output = text(output + " " + k + '="' + escape(v) + '"');
      if (!children.length) return text(output + " />");
      output += ">";
    }
    for (const child of children)
      output = text(output + visit(child, depth + 1, false));
    if (name) output += "</" + text(name) + ">";
    return text(output);
  }
  function XMLNode(kind, data) {
    // Parsing and deep clones allocate many script handles in a single call.
    charge(4);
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
    function prefix() {
      const name = get(obj, "nodeName");
      if (name == null) return null;
      const label = text(name);
      return label.slice(0, Math.max(0, label.indexOf(":")));
    }
    function localName() {
      const name = get(obj, "nodeName");
      if (name == null) return null;
      const label = text(name);
      return label.slice(label.indexOf(":") + 1);
    }
    function getNamespaceForPrefix(part) {
      const key = part ? "xmlns:" + text(part) : "xmlns";
      for (let node = obj; node; node = tree.get(node).parent) {
        const uri = get(get(node, "attributes"), key);
        if (uri != null) return uri;
      }
      return null;
    }
    function getPrefixForNamespace(uri) {
      const seen = new Set();
      for (let node = obj; node; node = tree.get(node).parent) {
        for (const [key, value] of get(node, "attributes")) {
          if (seen.has(key) || (key !== "xmlns" && !key.startsWith("xmlns:")))
            continue;
          seen.add(key);
          if (value === uri) return key.slice(6);
        }
      }
      return null;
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
      getNamespaceForPrefix,
      getPrefixForNamespace,
      cloneNode: (deep) => visit(obj, 0, true, deep),
      toString: () => visit(obj, 0, false),
    });
    tree.set(obj, state);
    nativeText(obj, get(obj, "toString"));
    for (const [key, read] of Object.entries({
      firstChild: () => state.children[0] ?? null,
      lastChild: () => state.children.at(-1) ?? null,
      childNodes: () => state.children.slice(),
      parentNode: () => state.parent,
      previousSibling: () => sibling(-1),
      nextSibling: () => sibling(1),
      prefix,
      localName,
      namespaceURI: () => getNamespaceForPrefix(prefix()) ?? "",
    }))
      addProperty(obj, key, read);
    return nativeHandle(obj, XMLNode);
  }
  function XML(source) {
    const doc = XMLNode(1, null);
    function parseXML(input) {
      const raw = text(input),
        root = tree.get(doc);
      charge(1 + (raw.length >> 5));
      set(doc, "status", -6);
      set(doc, "xmlDecl", raw.match(/^\s*<\?xml\s[^?]*\?>/)?.[0] ?? null);
      const ids = new Map();
      set(doc, "idMap", ids);
      for (const child of root.children) tree.get(child).parent = null;
      root.children = [];
      if (/<!DOCTYPE|<!ENTITY/i.test(raw)) return;
      const parsed = new DOMParser().parseFromString(raw, "application/xml");
      // A movie can legitimately store an element called parsererror.
      // Inspect only the namespaces browsers use for their diagnostics.
      if (
        parsed.getElementsByTagNameNS(
          "http://www.w3.org/1999/xhtml",
          "parsererror",
        ).length ||
        parsed.getElementsByTagNameNS(
          "http://www.mozilla.org/newlayout/xml/parsererror.xml",
          "parsererror",
        ).length
      )
        return;
      let count = 0;
      function read(parent, el) {
        if (++count > 8192) throw RangeError("Too many XML nodes");
        const target = XMLNode(1, el.nodeName);
        tree.get(parent).insert(target);
        for (const attr of el.attributes)
          set(get(target, "attributes"), attr.name, attr.value);
        const id = get(get(target, "attributes"), "id");
        if (id !== undefined) set(ids, id, target);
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
    set(doc, "ignoreWhite", get(get(XML, "prototype"), "ignoreWhite"));
    set(doc, "createElement", (name) => XMLNode(1, text(name)));
    set(doc, "createTextNode", (value) => XMLNode(3, text(value)));
    reader(doc, (raw) => {
      parseXML(raw);
      return get(doc, "status") === 0;
    });
    if (source != null) parseXML(source);
    return nativeHandle(doc, XML, XMLNode);
  }
  set(XML, "prototype", table({ ignoreWhite: false }));
  set(XMLNode, "ELEMENT_NODE", 1);
  set(XMLNode, "TEXT_NODE", 3);
  return { XMLNode, XML };
}
