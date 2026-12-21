import { assetPath, assetText } from "./classic-env-assets.js";
import { nativeHandle, number } from "./classic-library.js";

// File selection is an editor capability. A movie can address only its
// embedded catalogue, using the same paths as XML, LoadVars and Sound.
export function classicLoader({
  root,
  assets,
  images,
  lib,
  wrap,
  resolve,
  table,
  erase,
  empty,
  send,
}) {
  const { globals, get, set } = lib;
  const bytes = new WeakMap(),
    pending = new Map(),
    loaded = new WeakSet();
  function level(n, create) {
    const key = "_level" + (number(n) | 0);
    if (key === "_level0") return root;
    const current = resolve(root, key);
    if (current || !create) return current;
    return empty(key, number(n) | 0);
  }
  function target(c, v) {
    // A method call accepts an optional GET or POST argument. Neither
    // permits network access. Only the embedded catalogue is consulted.
    if (v === undefined || (typeof v === "string" && /^(GET|POST)$/i.test(v)))
      return c;
    if (typeof v === "number") return level(v, false);
    return resolve(c, v);
  }
  function enqueue(clip, task) {
    if (!clip) return false;
    if (pending.size >= 128) throw RangeError("Too many pending movie loads");
    pending.set(clip, task);
    return true;
  }
  // Dispatch on the movie clock. Loads started by a listener wait for the
  // following tick, and a new request may replace or cancel a pending one.
  root.addEventListener("enterFrame", () => {
    for (const [clip, task] of [...pending]) {
      if (pending.get(clip) !== task) continue;
      pending.delete(clip);
      if (clip === root || clip.parent) task();
    }
  });
  function load(c, url, notify) {
    if (c === root) return false;
    const path = assetPath(url);
    const asset = path && assets && Object.hasOwn(assets, path) && assets[path];
    const image =
      asset &&
      /^image\/(?:png|jpeg|gif)$/i.test(asset.mime) &&
      images.get(asset.data);
    return enqueue(c, () => {
      const scope = wrap(c);
      notify?.("onLoadStart", scope);
      if (!image) {
        notify?.("onLoadError", scope, "URLNotFound", 0);
        return;
      }
      const size =
        Math.floor((asset.data.length * 3) / 4) -
        asset.data.match(/=*$/)[0].length;
      bytes.set(c, size);
      loaded.add(c);
      c.stop();
      for (const child of [...c.children]) erase(child);
      c.def = { frames: 1, w: image.width, h: image.height };
      c.bitmap = image;
      c.graphics.clear();
      delete c._drawingBounds;
      notify?.("onLoadProgress", scope, size, size);
      notify?.("onLoadComplete", scope, 0);
      send(c, "onData");
      notify?.("onLoadInit", scope);
    });
  }
  function unload(c) {
    if (!c || c === root) return false;
    const cancelled = pending.delete(c);
    if (!loaded.delete(c)) return cancelled;
    bytes.delete(c);
    c.bitmap = null;
    c.def = { frames: 1 };
    send(c, "onUnload");
    return true;
  }
  function variables(c, url) {
    const path = assetPath(url);
    return enqueue(c, () => {
      const result = assetText(assets, path);
      if (!result) return;
      const fields = new URLSearchParams(result.source);
      if (fields.size > 4096) throw RangeError("Too many loaded variables");
      const scope = wrap(c);
      for (const [key, value] of fields) set(scope, key, value);
      bytes.set(c, result.bytes);
      send(c, "onData");
    });
  }
  function MovieClipLoader() {
    const loader = nativeHandle(new Map(), MovieClipLoader);
    get(get(globals, "AsBroadcaster"), "initialize")(loader);
    const notify = get(loader, "broadcastMessage");
    set(loader, "loadClip", (url, v) =>
      load(
        typeof v === "number" ? level(v, true) : resolve(root, v),
        url,
        notify,
      ),
    );
    set(loader, "unloadClip", (v) => unload(target(root, v)));
    set(loader, "getProgress", (v) => {
      const size = bytes.get(target(root, v)) ?? 0;
      return table({ bytesLoaded: size, bytesTotal: size });
    });
    return loader;
  }
  set(globals, "MovieClipLoader", MovieClipLoader);
  return {
    loadMovie: (c, url, v) => load(target(c, v), url),
    unloadMovie: (c, v) => unload(target(c, v)),
    loadMovieNum: (_c, url, n) => load(level(n, true), url),
    unloadMovieNum: (_c, n) => unload(level(n, false)),
    loadVariables: (c, url, v) => variables(target(c, v), url),
    loadVariablesNum: (_c, url, n) => variables(level(n, false), url),
    getBytesLoaded: (c) => bytes.get(c) ?? 1,
    getBytesTotal: (c) => bytes.get(c) ?? 1,
  };
}
