import { nativeHandle, text } from "./classic-library.js";

const limit = 100 * 1024;
const bytes = (value) => new TextEncoder().encode(value).length;
const specialNumbers = new Map([
  ["NaN", NaN],
  ["Infinity", Infinity],
  ["-Infinity", -Infinity],
  ["-0", -0],
]);

// Use data-only tags. Parsed host records can never introduce JS objects,
// functions or prototypes into the interpreter's object graph.
function transfer(lib, value, saving) {
  let left = limit;
  // Record references in traversal order. This preserves both cycles and
  // shared subobjects, without permitting pointers into another movie.
  const seen = new Map(),
    restored = [];
  function visit(item, depth) {
    if (depth > 32 || --left < 0)
      throw RangeError("SharedObject nesting or size limit");
    if (item === null || typeof item === "boolean") return item;
    if (typeof item === "number") {
      if (!saving) return item;
      if (!Number.isFinite(item)) return ["number", String(item)];
      if (Object.is(item, -0)) return ["number", "-0"];
      return item;
    }
    if (typeof item === "string") {
      left -= item.length;
      if (left < 0) throw RangeError("SharedObject size limit");
      return item;
    }
    const child = (v) => visit(v, depth + 1);
    if (saving) {
      if (item === undefined) return ["missing"];
      if (seen.has(item)) return ["ref", seen.get(item)];
      seen.set(item, seen.size);
      if (item instanceof Date) return ["date", child(item.getTime())];
      if (Array.isArray(item)) return ["array", Array.from(item, child)];
      if (item instanceof Map) {
        const pairs = [];
        for (const [key, val] of item) pairs.push([child(key), child(val)]);
        return ["object", pairs];
      }
    } else if (Array.isArray(item)) {
      const [tag, data] = item;
      if (tag === "missing") return undefined;
      if (tag === "number" && specialNumbers.has(data))
        return specialNumbers.get(data);
      if (
        tag === "ref" &&
        Number.isInteger(data) &&
        data >= 0 &&
        data < restored.length
      )
        return restored[data];
      if (tag === "date") {
        const time = child(data);
        if (typeof time !== "number")
          throw TypeError("Invalid SharedObject date");
        const result = new Date(time);
        restored.push(result);
        return result;
      }
      if (tag === "array" && Array.isArray(data)) {
        const result = [];
        restored.push(result);
        for (const value of data) result.push(child(value));
        return result;
      }
      if (tag === "object") {
        const result = new Map();
        restored.push(result);
        for (const [k, v] of data) {
          if (typeof k !== "string")
            throw TypeError("Invalid SharedObject key");
          lib.set(result, k, child(v));
        }
        return result;
      }
    }
    throw TypeError("Unsupported SharedObject data");
  }
  return visit(value, 0);
}

export function installStorage(
  lib,
  project = "",
  charge = () => {},
  host = globalThis,
) {
  const local = new Map();
  function SharedObject() {
    throw TypeError("Use SharedObject.getLocal(name)");
  }
  function getLocal(name, path = "", secure = false) {
    const id = text(name),
      area = text(path);
    if (
      !id ||
      id.length > 256 ||
      area.length > 1024 ||
      (secure && host.location?.protocol !== "https:")
    )
      return null;
    const key =
      "flashERAS:local:v1:" +
      JSON.stringify([host.location?.pathname, project, id, area, !!secure]);
    if (local.has(key)) return local.get(key);
    if (local.size >= 128) throw RangeError("Too many SharedObjects");
    charge(256);
    const object = nativeHandle(new Map(), SharedObject);
    local.set(key, object);
    let data = new Map();
    // Test Movie uses an opaque-origin sandbox. Keep the in-memory handle
    // alive there, and never claim a save persisted when storage is denied.
    try {
      const stored = host.localStorage.getItem(key);
      if (stored && stored.length <= limit) {
        const saved = transfer(lib, JSON.parse(stored), false);
        if (saved instanceof Map) data = saved;
      }
    } catch {
      /* Missing, damaged or inaccessible local data. */
    }
    function pack() {
      charge(4096);
      const payload = JSON.stringify(transfer(lib, data, true));
      if (bytes(payload) > limit)
        throw RangeError("SharedObject exceeds 100 KiB");
      return payload;
    }
    function flush() {
      charge(256);
      try {
        if (data.size) host.localStorage.setItem(key, pack());
        else host.localStorage.removeItem(key);
        return true;
      } catch {
        return false;
      }
    }
    lib.addProperty(object, "data", () => data, null);
    lib.set(object, "flush", flush);
    lib.set(object, "getSize", () => (data.size ? bytes(pack()) : 0));
    lib.set(object, "clear", () => {
      data.clear();
      flush();
    });
    return object;
  }
  lib.set(SharedObject, "getLocal", getLocal);
  lib.set(lib.globals, "SharedObject", SharedObject);
}
