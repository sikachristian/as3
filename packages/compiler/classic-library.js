// Classic ActionScript's word operators used string comparison even when the
// operands were numbers. Keep source offsets intact for Babel's diagnostics.
const words = new Map(
  Object.entries({
    and: "&&",
    or: "||",
    not: "!",
    eq: "==",
    ne: "!=",
    lt: "<",
    le: "<=",
    gt: ">",
    ge: ">=",
    add: "+",
  }),
);
const tokens =
  /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[a-zA-Z_$][\w$]*|[^\s]/g;
const keywords = new Set(
  (
    "if else do while for in instanceof continue break switch case default " +
    "var function new return this with try throw catch finally delete typeof void true false null"
  ).split(" "),
);
export function normalizeAS1(source) {
  let previous = "";
  return source.replace(tokens, (token, offset) => {
    if (token.startsWith("//") || token.startsWith("/*")) return token;
    const lower = token.toLowerCase();
    if (previous !== "." && keywords.has(lower)) {
      previous = lower;
      return lower;
    }
    const op = words.get(lower);
    const operand =
      previous.length > 0 &&
      /[\w$"'\])]/.test(previous[0]) &&
      !/^(var|function|return|new|case)$/i.test(previous);
    if (
      op &&
      (lower === "not"
        ? ![".", "var", "function"].includes(previous) &&
          !/^\s*[:=]/.test(source.slice(offset + token.length))
        : operand)
    ) {
      previous = op;
      return op.padEnd(token.length);
    }
    previous = token;
    return token;
  });
}

export function rewriteAS1(node, original) {
  const start = node.left.end;
  if (start === undefined) return node;
  const between = original
    .slice(start, node.right.start)
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, "");
  if (!/\b(eq|ne|lt|le|gt|ge|add)\b/i.test(between)) return node;
  const string = (right) => ({
    type: "BinaryExpression",
    operator: "+",
    left: { type: "StringLiteral", value: "" },
    right,
  });
  return {
    type: "BinaryExpression",
    operator: node.operator,
    left: string(node.left),
    right: string(node.right),
  };
}

// Script arrays use ordinary indexed storage, but capacity is bounded before
// mutation. Also cap native operations that expand many references in one call.
const maxEntries = 65536;
const maxText = 1048576;
// Native constructors return handles rather than the internal JS objects.
// Type checks must not expose a host prototype or rely on script-writable IDs.
const types = new WeakMap();
const descriptions = new WeakMap();
const formatting = new Set();
export function nativeText(handle, format) {
  descriptions.set(handle, format);
  return format;
}
export function nativeHandle(obj, ...constructors) {
  types.set(obj, constructors);
  return obj;
}
export function nativeInstance(obj, ctor) {
  return types.get(obj)?.includes(ctor) ?? false;
}
function checkSize(n, max = maxEntries) {
  if (n > max) throw RangeError("ActionScript value too large");
}
function stringResult(s) {
  checkSize(s.length, maxText);
  return s;
}
function joined(values, separator) {
  const path = new Set();
  let entries = 0,
    result = "";
  function visit(array, sep) {
    if (path.has(array)) return;
    checkSize(path.size, 64);
    path.add(array);
    checkSize((entries += array.length));
    for (let i = 0; i < array.length; i++) {
      if (i) result = stringResult(result + sep);
      const v = array[i];
      if (Array.isArray(v)) visit(v, ",");
      else if (v != null) result = stringResult(result + text(v));
    }
    path.delete(array);
  }
  visit(values, separator);
  return result;
}
export function text(value) {
  if (Array.isArray(value)) return joined(value, ",");
  if (descriptions.has(value)) {
    if (formatting.has(value) || formatting.size >= 64)
      throw RangeError("Recursive ActionScript text conversion");
    formatting.add(value);
    try {
      return stringResult(descriptions.get(value)());
    } finally {
      formatting.delete(value);
    }
  }
  if (value instanceof Map) return "[object Object]";
  if (typeof value === "function") return "[type Function]";
  return stringResult(String(value));
}
export function number(value) {
  return Number(Array.isArray(value) ? text(value) : value);
}
function list(...values) {
  if (values.length === 1 && typeof values[0] === "number") {
    checkSize(values[0]);
    return new Array(values[0]);
  }
  checkSize(values.length);
  return values;
}
const indexed = /^(0|[1-9]\d*)$/;
const flags = {
  CASEINSENSITIVE: 1,
  DESCENDING: 2,
  UNIQUESORT: 4,
  RETURNINDEXEDARRAY: 8,
  NUMERIC: 16,
};
const calendar =
  "Date Day FullYear Hours Milliseconds Minutes Month Seconds".split(" ");
const dateMethods = [
  "getTime",
  "getTimezoneOffset",
  "getYear",
  "setTime",
  "setYear",
  "toUTCString",
];
for (const part of calendar) {
  dateMethods.push("get" + part, "getUTC" + part);
  if (part !== "Day") dateMethods.push("set" + part, "setUTC" + part);
}

export function classicLibrary(version) {
  const name = (k) => (version === 1 ? text(k).toLowerCase() : text(k));
  const table = (values) =>
    new Map(Object.entries(values).map(([k, v]) => [name(k), v]));
  // User fields on arrays, dates and functions are never installed on JS
  // objects. Even "constructor" and "__proto__" are inert ActionScript names.
  const fields = new WeakMap(),
    descriptors = new WeakMap();
  function own(obj) {
    return obj instanceof Map ? obj : fields.get(obj);
  }
  function has(obj, k) {
    const key = name(k);
    if (
      (Array.isArray(obj) || typeof obj === "string") &&
      (key === "length" || indexed.test(key))
    )
      return Object.hasOwn(obj, key);
    return !!own(obj)?.has(key);
  }
  function describe(obj, key) {
    if (!descriptors.has(obj)) descriptors.set(obj, new Map());
    const map = descriptors.get(obj);
    if (!map.has(key)) {
      checkSize(map.size + 1);
      map.set(key, {});
    }
    return map.get(key);
  }
  function addProperty(obj, k, read, write) {
    if (
      !k ||
      typeof read !== "function" ||
      (write != null && typeof write !== "function")
    )
      return false;
    const key = name(k);
    if (!has(obj, key)) set(obj, key, undefined);
    Object.assign(describe(obj, key), { read, write });
    return true;
  }
  function set(obj, k, value) {
    const key = name(k);
    const descriptor = descriptors.get(obj)?.get(key);
    if (descriptor?.flags & 4) return value;
    if (descriptor?.watch)
      value = descriptor.watch.call(
        obj,
        key,
        get(obj, key),
        value,
        descriptor.data,
      );
    if (descriptor?.read) {
      descriptor.write?.call(obj, value);
      return value;
    }
    if (Array.isArray(obj)) {
      if (indexed.test(key)) {
        checkSize(+key + 1);
        obj[+key] = value;
        return value;
      }
      if (key === "length") {
        const size = number(value);
        checkSize(size);
        obj.length = size;
        return size;
      }
    }
    if (obj == null || (typeof obj !== "object" && typeof obj !== "function"))
      throw TypeError("Cannot set property " + key);
    let map = own(obj);
    if (!map) fields.set(obj, (map = new Map()));
    if (!map.has(key)) checkSize(map.size + 1);
    map.set(key, value);
    return value;
  }
  function remove(obj, k) {
    const key = name(k);
    if (descriptors.get(obj)?.get(key)?.flags & 2) return false;
    descriptors.get(obj)?.delete(key);
    if (Array.isArray(obj) && indexed.test(key)) return delete obj[+key];
    return !!own(obj)?.delete(key);
  }
  function allKeys(obj) {
    const result = Array.isArray(obj) ? Object.keys(obj) : [];
    const fields = own(obj);
    if (fields) for (const key of fields.keys()) result.push(key);
    return result;
  }
  function keys(obj) {
    const meta = descriptors.get(obj);
    return allKeys(obj).filter((key) => !(meta?.get(key)?.flags & 1));
  }
  // Flags 1, 2 and 4 are DontEnum, DontDelete and ReadOnly, respectively.
  // They apply only to private script properties, never the host object.
  function ASSetPropFlags(obj, properties, enable, clear = 0) {
    const names =
      properties == null
        ? allKeys(obj)
        : Array.isArray(properties)
          ? properties
          : text(properties).split(",", maxEntries + 1);
    checkSize(names.length);
    const on = number(enable) & 7,
      off = number(clear) & 7;
    for (const property of names) {
      const key = name(property);
      if (!has(obj, key)) continue;
      const descriptor = describe(obj, key);
      descriptor.flags = (descriptor.flags & ~off) | on;
    }
  }
  function sorted(array, by, options, custom) {
    const columns = Array.isArray(by) ? by : [by];
    const bits = Array.isArray(options) ? options : [options];
    const mode = number(bits[0]) | 0;
    const order = Array.from(array, (_, i) => i);
    checkSize(columns.length * order.length, maxText);
    function compare(i, j) {
      for (let f = 0; f < columns.length; f++) {
        const field = columns[f],
          flag = number(bits[f] ?? mode);
        const select = (value) => {
          const part = field === undefined ? value : get(value, field);
          if (custom) return part;
          if (flag & flags.NUMERIC) return number(part);
          return flag & flags.CASEINSENSITIVE
            ? text(part).toLowerCase()
            : text(part);
        };
        const a = select(array[i]),
          b = select(array[j]);
        const delta = custom ? number(custom(a, b)) : (a > b) - (a < b);
        if (delta) return flag & flags.DESCENDING ? -delta : delta;
      }
      return 0;
    }
    order.sort(compare);
    if (
      mode & flags.UNIQUESORT &&
      order.some((i, n) => n > 0 && !compare(order[n - 1], i))
    )
      return 0;
    if (mode & flags.RETURNINDEXEDARRAY) return order;
    const copy = array.slice();
    for (const [i, k] of order.entries()) array[i] = copy[k];
    return array;
  }
  function grow(array, method, values) {
    checkSize(array.length + values.length);
    return array[method](...values);
  }
  const arrays = table({
    push: (a, ...values) => grow(a, "push", values),
    pop: (a) => a.pop(),
    unshift: (a, ...values) => grow(a, "unshift", values),
    shift: (a) => a.shift(),
    slice: (a, ...args) => a.slice(...args.map(number)),
    reverse: (a) => a.reverse(),
    splice: (a, start, count = a.length, ...values) => {
      checkSize(a.length + values.length);
      return a.splice(number(start), number(count), ...values);
    },
    concat: (a, ...args) => {
      let length = a.length;
      for (const item of args) length += Array.isArray(item) ? item.length : 1;
      checkSize(length);
      return a.concat(...args);
    },
    join: (a, sep = ",") => joined(a, text(sep)),
    sort: (a, compare, options) =>
      typeof compare === "function"
        ? sorted(a, undefined, options, compare)
        : sorted(a, undefined, compare),
    sortOn: (a, by, options) => sorted(a, by, options),
  });
  const strings = table({
    charAt: (v, i) => v.charAt(number(i)),
    charCodeAt: (v, i) => v.charCodeAt(number(i)),
    concat: (v, ...args) =>
      args.reduce((s, item) => stringResult(s + text(item)), v),
    indexOf: (v, x, pos) => v.indexOf(text(x), number(pos)),
    lastIndexOf: (v, x, pos) => v.lastIndexOf(text(x), number(pos)),
    slice: (v, ...args) => v.slice(...args.map(number)),
    split: (v, sep, limit = maxEntries + 1) => {
      if (sep === undefined) return [v];
      const parts = v.split(
        text(sep),
        Math.min(maxEntries + 1, number(limit) >>> 0),
      );
      checkSize(parts.length);
      return parts;
    },
    substr: (v, ...args) => v.substr(...args.map(number)),
    substring: (v, ...args) => v.substring(...args.map(number)),
    toUpperCase: (v) => stringResult(v.toUpperCase()),
    toLowerCase: (v) => stringResult(v.toLowerCase()),
  });
  const dates = new Map(
    dateMethods.map((key) => [
      name(key),
      (date, ...args) => date[key](...args.map(number)),
    ]),
  );
  const functions = table({
    call: (fn, target, ...args) => Reflect.apply(fn, target, args),
    apply: (fn, target, args = []) => {
      if (!Array.isArray(args))
        throw TypeError("Function.apply expects an Array");
      return Reflect.apply(fn, target, args);
    },
  });
  const methods = table({
    toString: (obj, radix) =>
      typeof obj === "number" && radix !== undefined
        ? obj.toString(number(radix))
        : text(obj),
    valueOf: (obj) => (obj instanceof Date ? obj.getTime() : obj),
    hasOwnProperty: (obj, key) => has(obj, key),
    propertyIsEnumerable: (obj, key) => keys(obj).includes(name(key)),
    addProperty,
    watch: (obj, k, fn, data) => {
      if (typeof fn !== "function") return false;
      Object.assign(describe(obj, name(k)), { watch: fn, data });
      return true;
    },
    unwatch: (obj, k) => {
      const descriptor = descriptors.get(obj)?.get(name(k));
      if (!descriptor?.watch) return false;
      delete descriptor.watch;
      return true;
    },
  });
  function get(obj, k) {
    const key = name(k);
    if (obj == null) return undefined;
    const data = own(obj);
    if (data?.has(key)) {
      const descriptor = descriptors.get(obj)?.get(key);
      return descriptor?.read ? descriptor.read.call(obj) : data.get(key);
    }
    let group;
    if (Array.isArray(obj) || typeof obj === "string") {
      if (key === "length" || indexed.test(key)) return obj[key];
      group = Array.isArray(obj) ? arrays : strings;
    } else if (obj instanceof Date) group = dates;
    else if (typeof obj === "function") group = functions;
    const method = group?.get(key) ?? methods.get(key);
    if (method) return (...args) => method(obj, ...args);
  }
  const math = new Map();
  for (const key of "E LN10 LN2 LOG10E LOG2E PI SQRT1_2 SQRT2".split(" "))
    math.set(name(key), Math[key]);
  for (const key of "abs acos asin atan atan2 ceil cos exp floor log max min pow random round sin sqrt tan".split(
    " ",
  ))
    math.set(name(key), (...args) => Math[key](...args.map(number)));
  function builtin(fn, object) {
    fields.set(fn, table(object));
    return fn;
  }
  const ord = (v) => text(v).charCodeAt(0);
  const chr = (code) => String.fromCharCode(number(code));
  const length = (v) => text(v).length;
  const substring = (v, index, count) =>
    text(v).substr(number(index) - 1, number(count));
  function ErrorConstructor(message = "") {
    const error = table({
      name: "Error",
      message: text(message),
      toString: () => text(get(error, "message")),
    });
    nativeText(error, get(error, "toString"));
    return nativeHandle(error, ErrorConstructor);
  }
  const globals = table({
    Math: math,
    ASSetPropFlags,
    Array: builtin((...args) => list(...args), flags),
    Object: (value) => (value instanceof Map ? value : new Map()),
    Error: ErrorConstructor,
    String: builtin((...args) => (args.length ? text(args[0]) : ""), {
      fromCharCode: (...args) => String.fromCharCode(...args.map(number)),
    }),
    Number: builtin((...args) => (args.length ? number(args[0]) : 0), {
      MAX_VALUE: Number.MAX_VALUE,
      MIN_VALUE: Number.MIN_VALUE,
      NaN,
      POSITIVE_INFINITY: Infinity,
      NEGATIVE_INFINITY: -Infinity,
    }),
    Boolean: (value) => Boolean(value),
    Date: builtin((...args) => new Date(...args.map(number)), {
      UTC: (...args) => Date.UTC(...args.map(number)),
    }),
    parseFloat: (v) => parseFloat(text(v)),
    parseInt: (v, radix) => parseInt(text(v), number(radix)),
    isFinite: (v) => Number.isFinite(number(v)),
    isNaN: (v) => Number.isNaN(number(v)),
    escape: (v) => stringResult(encodeURIComponent(text(v))),
    unescape: (v) => decodeURIComponent(text(v)),
    int: (v) => Math.trunc(number(v)),
    random: (v) => Math.floor(Math.random() * number(v)),
    ord,
    chr,
    length,
    substring,
    mbord: ord,
    mbchr: chr,
    mblength: length,
    mbsubstring: substring,
    NaN,
    Infinity,
    undefined,
  });
  // Every movie owns its prototype extensions. These empty script maps
  // contain no host constructor or native prototype chain.
  for (const type of ["Object", "Array", "Error"]) {
    const constructor = get(globals, type);
    set(constructor, "prototype", new Map());
    ASSetPropFlags(constructor, "prototype", 3);
  }
  return { globals, get, set, has, remove, keys, addProperty };
}
