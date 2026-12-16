import { readBinaryVideo } from "./binary-video.js";
import { frameMetadata, instanceAction } from "./binary-actions.js";
import { readLegacyBitmaps, bitmapPlacement } from "./binary-bitmap.js";
import { readBinaryText } from "./binary-text.js";
// Read-only CFB (MS-CFB v3) reader for Flash 8 / CS3 / CS4 document streams.
// All offsets are in the supplied buffer. Never resolve linked paths or code.
const utf16 = new TextDecoder("utf-16le");
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const MAX_FLA_BYTES = 1024 ** 3;
export function checkFlaSize(file) {
  if (file.size > MAX_FLA_BYTES)
    throw Error("FLA files must be 1 GiB (1,073,741,824 bytes) or smaller.");
}
function check(ok) {
  if (!ok) throw Error("Damaged or unsupported binary FLA record.");
}
function streams(buffer) {
  const b = new Uint8Array(buffer),
    v = view(b),
    u = (i) => v.getUint32(i, true);
  check(
    u(0) === 0xe011cfd0 &&
      u(4) === 0xe11ab1a1 &&
      u(28) === 0x0009fffe &&
      v.getUint16(32, true) === 6,
  );
  const limit = Math.floor(b.length / 512) - 1;
  function sector(id) {
    check(id < limit);
    return b.subarray(512 * (id + 1), 512 * (id + 2));
  }
  const fatIds = [];
  function collect(block, count) {
    for (let i = 0; i < count && fatIds.length < u(44); i++)
      fatIds.push(view(block).getUint32(i * 4, true));
  }
  // Each FAT page indexes 128 sectors. The header holds 109 page IDs,
  // then every additional DIFAT sector supplies another 127.
  const maxFat = Math.ceil(limit / 128) + 16;
  check(u(44) <= maxFat && u(72) <= Math.max(0, Math.ceil((maxFat - 109) / 127)));
  collect(b.subarray(76), 109);
  let next = u(68);
  for (let i = 0; i < u(72); i++) {
    const block = sector(next);
    collect(block, 127);
    next = view(block).getUint32(508, true);
  }
  const fat = new Uint32Array(fatIds.length * 128);
  fatIds.forEach((id, i) =>
    fat.set(new Uint32Array(sector(id).buffer, (id + 1) * 512, 128), 128 * i),
  );
  let budget = b.length * 2;
  // Validate chains before allocating. Keep a single visitation table instead
  // of a Set and a typed-array view for every 512-byte sector in a large file.
  const visited = new Uint32Array(fat.length);
  let chain = 0;
  function read(first, len, mini) {
    const unit = mini ? 64 : 512,
      links = mini ? miniFat : fat,
      seen = mini ? new Set() : null;
    let count = 0, contiguous = true;
    chain++;
    for (let id = first; id !== 0xfffffffe && count * unit < len; id = links[id]) {
      check(id < links.length && (budget -= unit) >= 0);
      if (mini) {
        check((id + 1) * unit <= pool.length && !seen.has(id));
        seen.add(id);
      } else {
        check(id < limit && visited[id] !== chain);
        visited[id] = chain;
      }
      if (id !== first + count) contiguous = false;
      count++;
    }
    const size = len === Infinity ? unit * count : len;
    check(size <= count * unit);
    const source = mini ? pool : b;
    const start = (id) => (mini ? id : id + 1) * unit;
    if (contiguous && size)
      return source.subarray(start(first), start(first) + size);
    const result = new Uint8Array(size);
    let id = first;
    for (let offset = 0; offset < size; offset += unit) {
      const pos = start(id);
      result.set(source.subarray(pos, pos + Math.min(unit, size - offset)), offset);
      id = links[id];
    }
    return result;
  }
  const dir = read(u(48), Infinity, false),
    d = view(dir);
  const pool = read(d.getUint32(116, true), d.getUint32(120, true), false);
  const miniBytes = read(u(60), u(64) * 512, false);
  const miniFat = new Uint32Array(miniBytes.buffer, miniBytes.byteOffset, miniBytes.length / 4);
  const files = new Map();
  for (let i = 128; i < dir.length; i += 128) {
    if (dir[i + 66] !== 2) continue;
    const name = utf16.decode(
      dir.subarray(i, i + Math.min(62, d.getUint16(i + 64, true) - 2)),
    );
    if (!/^(Contents$|(?:Page|Symbol|S|P|M|Media) \d+)/.test(name)) continue;
    const size = d.getUint32(i + 120, true);
    check(files.size < 4096 && size <= b.length);
    files.set(name, read(d.getUint32(i + 116, true), size, size < 4096));
  }
  check(files.has("Contents"));
  return files;
}
// Quantize endpoints to Flash twips before joining adjacent contours.
// Rounding a half-tenth to either side of the decimal tears filled paths.
const round = (n) => Math.round(n * 20) / 20;
function matrix(v, i) {
  const n = (k) => v.getInt32(i + k, true);
  const a = n(0) / 65536,
    b = n(4) / 65536,
    c = n(8) / 65536,
    d = n(12) / 65536;
  const scaleX = Math.hypot(a, b);
  check(
    scaleX > 0.00001 &&
      scaleX < 1000 &&
      Math.abs(n(16)) + Math.abs(n(20)) < 20000000,
  );
  // Decompose the affine matrix as rotation × scale × horizontal shear.
  // Omitting the projection of column two onto column one distorts poses.
  const shearX = (a * c + b * d) / (scaleX * scaleX);
  return {
    ...(shearX ? { shearX } : {}),
    x: n(16) / 20,
    y: n(20) / 20,
    scaleX,
    scaleY: (a * d - b * c) / scaleX,
    rotation: (Math.atan2(b, a) * 180) / Math.PI,
  };
}
// Flash stores relative line and quadratic segments with three different
// coordinate precisions. A straight segment has an extra flag from CS3 on.
function geometry(v, start, revision, allowance) {
  let i = start;
  const byte = () => v.getUint8(i++),
    word = () => v.getUint16((i += 2) - 2, true);
  const count = v.getUint32(i, true);
  i += 4;
  check(count > 0 && count < 300000);
  function color() {
    let rgb = "#";
    for (let j = 0; j < 4; j++) rgb += byte().toString(16).padStart(2, "0");
    return rgb;
  }
  const gradients = new Map(),
    tiles = new Map();
  function fill(id) {
    let c = color();
    const flags = word();
    if (flags & 16) {
      const matrix = Array.from(
        { length: 6 },
        (_, k) => v.getInt32(i + 4 * k, true) / (k < 4 ? 65536 : 20),
      );
      i += 24;
      const stops = byte();
      if (revision > 2) i += 8;
      const colors = [];
      check(stops <= 16);
      for (let k = 0; k < stops; k++) {
        const offset = byte() / 255;
        const stop = color();
        colors.push([offset, stop]);
        if (!k || c.endsWith("00")) c = stop;
      }
      if (
        id &&
        colors.length &&
        matrix[0] * matrix[3] !== matrix[1] * matrix[2]
      )
        gradients.set(id, {
          matrix,
          stops: colors,
          radial: !!(flags & 2),
          focal: 0,
        });
    } else if (flags & 32) i += 36;
    else if (flags & 64) {
      // The six matrix coefficients are followed by a 16-bit media ID.
      const transform = matrix(v, i);
      const shear =
        (v.getInt32(i, true) * v.getInt32(i + 8, true) +
          v.getInt32(i + 4, true) * v.getInt32(i + 12, true)) /
        4294967296;
      i += 24;
      const media = word();
      if (id)
        tiles.set(id, {
          media,
          ...transform,
          skew:
            (Math.atan(shear / (transform.scaleX * transform.scaleY)) * 180) /
            Math.PI,
        });
    }
    return c;
  }
  const fills = [null],
    lines = [null],
    nf = word();
  check(nf < 2048);
  for (let k = 0; k < nf; k++) fills.push(fill(k + 1));
  const nl = word();
  check(nl < 2048);
  for (let k = 0; k < nl; k++) {
    const c = color(),
      width = word() / 20;
    i += 4;
    if (revision > 2) {
      i += 6;
      fill();
    }
    lines.push([c, Math.max(0.5, width)]);
  }
  const coord = (t) =>
    t === 0
      ? 0
      : t === 2
        ? v.getInt32((i += 4) - 4, true) / 5120
        : v.getInt16((i += 2) - 2, true) / (t === 1 ? 5120 : 40);
  let x = 0,
    y = 0,
    f0 = 0,
    f1 = 0,
    ls = 0;
  const edges = new Map();
  function add(key, segment) {
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push(segment);
  }
  for (let n = 0; n < count; n++) {
    check(--allowance.edges >= 0);
    const flags = byte();
    check(flags & 48);
    if (flags & 64) {
      const index = flags & 128 ? byte : word;
      ls = index() & 32767;
      f0 = index() & 32767;
      f1 = index() & 32767;
      check(ls <= nl && f0 <= nf && f1 <= nf);
    }
    x += coord(flags & 3);
    y += coord(flags & 3);
    const t = (flags >> 2) & 3,
      cx = x + coord(t),
      cy = y + coord(t),
      dx = coord((flags >> 4) & 3),
      dy = coord((flags >> 4) & 3);
    if (!t && revision >= 5) i++;
    if (n < allowance.max) {
      const points = [[round(x), round(y)]];
      if (t) points.push([round(cx), round(cy)]);
      points.push([round(x + dx), round(y + dy)]);
      if (f0 && f0 !== f1) add(f0, points);
      if (f1 && f0 !== f1) add(f1, [...points].reverse());
      if (ls) add(-ls, [...points]);
    }
    x += dx;
    y += dy;
  }
  const art = [];
  for (const [key, segments] of edges) {
    const starts = new Map();
    let svg = "",
      l = Infinity,
      r = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const seg of segments) {
      const from = seg[0].join();
      if (!starts.has(from)) starts.set(from, []);
      starts.get(from).push(seg);
    }
    function take(x, y) {
      const list = starts.get([x, y].join());
      while (list?.at(-1)?.used) list.pop();
      return list?.pop();
    }
    function continuation([x, y]) {
      const exact = take(x, y);
      if (exact || key < 0) return exact;
      // Independent quantization in adjacent curves can leave a one-twip gap.
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        const next = take(round(x + dx / 20), round(y + dy / 20));
        if (next) return next;
      }
    }
    for (const seg of segments) {
      if (seg.used) continue;
      svg += "M" + seg[0];
      let part = seg;
      while (part && !part.used) {
        part.used = true;
        for (const [a, b] of part) {
          l = Math.min(l, a);
          r = Math.max(r, a);
          top = Math.min(top, b);
          bottom = Math.max(bottom, b);
        }
        svg +=
          part.length === 3 ? "Q" + part[1] + " " + part[2] : "L" + part[1];
        const end = part.at(-1);
        if (key > 0 && end[0] === seg[0][0] && end[1] === seg[0][1]) break;
        part = continuation(end);
      }
    }
    const op = [
      "vector",
      l,
      top,
      Math.max(0.1, r - l),
      Math.max(0.1, bottom - top),
      key < 0 ? lines[-key][0] : fills[key],
      svg,
    ];
    if (key < 0)
      op.push(null, {
        weight: lines[-key][1],
        cap: "round",
        join: "round",
        miter: 3,
        dash: [],
      });
    if (gradients.has(key)) op.push(gradients.get(key));
    if (tiles.has(key)) op.tile = tiles.get(key);
    art.push(op);
  }
  // Inline artwork precedes the frame duration. Skip the cubic table
  // after the edge terminator when present.
  const end = i + 5 + v.getUint32(i + 1, true) * 32;
  return { art, end };
}
function stringAt(b, i) {
  if (b[i] !== 255 || b[i + 1] !== 254 || b[i + 2] !== 255) return "";
  return utf16.decode(b.subarray(i + 4, i + 4 + 2 * b[i + 3])).trim();
}
function metadata(b) {
  const names = new Map(),
    settings = new Map();
  let stage;
  let fps = 24,
    bg = "#ffffff";
  for (let i = 0; i < b.length - 12; i++) {
    if (
      b[i + 3] === 255 &&
      b[i + 7] === 255 &&
      b[i + 8] === 0 &&
      b[i + 9] === 0 &&
      b[i + 10] > 0 &&
      b[i + 10] <= 120 &&
      b[i + 11] === 0 &&
      b[i + 14] === 3 &&
      b[i + 15] === 180
    ) {
      bg =
        "#" +
        [...b.slice(i, i + 3)]
          .map((c) => c.toString(16).padStart(2, "0"))
          .join("");
      fps = b[i + 10];
      // The document RECT is in twips. HTML publish dimensions can be
      // scaled, stale or absent and must never override the authoring stage.
      if (i >= 53) {
        const rect = view(b);
        const width =
          (rect.getInt32(i - 49, true) - rect.getInt32(i - 53, true)) / 20;
        const height =
          (rect.getInt32(i - 41, true) - rect.getInt32(i - 45, true)) / 20;
        if (
          width > 0 &&
          height > 0 &&
          Number.isInteger(width) &&
          Number.isInteger(height)
        )
          stage = { width, height };
      }
    }
    if (b[i] === 255 && b[i + 1] === 254 && b[i + 2] === 255) {
      const key = stringAt(b, i);
      if (/^PublishHtmlProperties::(Width|Height)$/.test(key))
        settings.set(key.split("::")[1], +stringAt(b, i + 4 + 2 * b[i + 3]));
    }
    if (
      (b[i] !== 83 && b[i] !== 77) ||
      b[i + 1] !== 0 ||
      i === 0 ||
      b[i - 1] > 32
    )
      continue;
    const end = i + b[i - 1] * 2,
      title = stringAt(b, end);
    if (title) names.set(utf16.decode(b.subarray(i, end)), title);
  }
  return {
    names,
    bg,
    fps,
    width: stage?.width || settings.get("Width") || 550,
    height: stage?.height || settings.get("Height") || 400,
    stageSource: stage
      ? "document"
      : settings.get("Width") && settings.get("Height")
        ? "publish"
        : "fallback",
  };
}
// Flash blend IDs follow the SWF ordering, not the Animate menu order.
// A filter list has variable length, so this offset is only valid without it.
const blendModes = {
  2: "layer",
  3: "multiply",
  4: "screen",
  5: "lighten",
  6: "darken",
  7: "difference",
  8: "add",
  13: "overlay",
  14: "hardlight",
};
function records(bytes, allowance, symbol, scripts, owner) {
  const v = view(bytes),
    layers = [];
  let pending = [];
  function archive(layer) {
    for (const action of pending) scripts.push({ symbol, layer, ...action });
    pending = [];
  }
  let frame = 1,
    row = [],
    items = [];
  for (let i = 0; i < bytes.length - 36; i++) {
    // Parse exposure trailers independently of the preceding drawing type.
    if (bytes[i] === 24 || bytes[i] === 26 || bytes[i] === 29) {
      const meta = frameMetadata(v, i);
      if (meta) {
        const { duration, source, label, end } = meta;
        if (source) pending.push({ frame, source });
        row.push({
          frame,
          duration,
          items,
          frameLabel: label,
          tween: bytes[i + 3] === 1,
          sound: v.getUint16(i + 7, true),
        });
        frame += duration;
        items = [];
        i = end - 1;
        continue;
      }
    }
    if (bytes[i] === 255 && bytes[i + 1] === 254) {
      const action = instanceAction(v, i);
      if (action) {
        pending.push({ frame, source: action.text, kind: "instance" });
        i = action.end - 1;
        continue;
      }
    }
    if (
      bytes[i] !== 4 &&
      bytes[i] !== 5 &&
      !(bytes[i + 7] === 128 && bytes[i + 11] === 128)
    )
      continue;
    if (bytes[i + 2] || bytes[i + 3] || bytes[i + 12] > 1 || bytes[i + 13] > 1)
      continue;
    const revision = bytes[i + 14];
    if (
      revision === 4 &&
      i >= 15 &&
      i + 70 <= bytes.length &&
      String.fromCharCode(...bytes.subarray(i - 15, i)) === "CPicVideoStream"
    ) {
      try {
        const id = v.getUint16(i + 68, true);
        const width =
          (v.getInt32(i + 43, true) - v.getInt32(i + 39, true)) / 20;
        const height =
          (v.getInt32(i + 51, true) - v.getInt32(i + 47, true)) / 20;
        allowance.videoPlacements.push({
          symbol: owner,
          frame,
          id,
          width,
          height,
          ...matrix(v, i + 15),
        });
        i += 69;
      } catch {
        allowance.skips++;
      }
      continue;
    }
    if (revision === 2) {
      const media = bitmapPlacement(bytes, i, v);
      if (media && allowance.media.has(media))
        try {
          items.push({ ...matrix(v, i + 15), media });
          i += 40;
        } catch {
          allowance.skips++;
        }
      continue;
    }
    if (
      (revision === 13 || revision === 14) &&
      (bytes[i] === 4 || bytes[i] === 5) &&
      bytes[i + 63] === 255 &&
      bytes[i + 64] === 254 &&
      bytes[i + 65] === 255
    ) {
      try {
        const transform = matrix(v, i + 15);
        check(allowance.fields-- > 0);
        const { end, definition, label, dx, dy, alpha } = readBinaryText(
          bytes,
          i,
        );
        check((allowance.characters -= definition.text.length) >= 0);
        transform.x += dx;
        transform.y += dy;
        items.push({ ...transform, alpha, label, field: definition });
        i = end - 1;
        continue;
      } catch {
        allowance.skips++;
      }
    }
    if (
      (revision === 19 || revision === 22) &&
      (bytes[i] === 4 || bytes[i] === 5) &&
      bytes[i + 68] === 255 &&
      bytes[i + 69] === 254 &&
      bytes[i + 70] === 255
    ) {
      const ref = v.getUint16(i + 72, true);
      if (!ref) continue;
      try {
        const transform = matrix(v, i + 15);
        const label = stringAt(bytes, i + 108) || stringAt(bytes, i + 116);
        const blendMode = bytes[i + 79] === 0 && blendModes[bytes[i + 80]];
        items.push({
          ...transform,
          ...(blendMode ? { blendMode } : {}),
          ref,
          first: v.getUint16(i + 39, true),
          mode: bytes[i + 41],
          label: /^[A-Za-z_]\w*$/.test(label) ? label : "",
          alpha: Math.min(1, v.getUint16(i + 44, true) / 256),
        });
        i += 74;
      } catch {
        allowance.skips++;
      }
    } else if ((revision === 3 || revision === 6) && bytes[i + 39] === 5) {
      if (i + 56 > bytes.length) break;
      const count = v.getUint32(i + 40, true);
      if (!count) {
        const duration = v.getUint16(i + 54, true);
        if (
          bytes[15] !== 5 &&
          bytes[i + 53] > 24 &&
          bytes[i + 53] <= 30 &&
          duration > 0 &&
          duration <= 4000 &&
          !frameMetadata(v, i + 53)
        ) {
          row.push({ frame, duration, items });
          items = [];
          frame += duration;
        }
      } else if (allowance.edges > 0 && count < 300000) {
        try {
          const transform = matrix(v, i + 15);
          const { art, end } = geometry(v, i + 40, revision, allowance);
          if (art.length) items.push({ ...transform, art });
          if (
            bytes[15] !== 5 &&
            end + 3 < bytes.length &&
            bytes[end] > 24 &&
            bytes[end] <= 30
          ) {
            const duration = v.getUint16(end + 1, true);
            if (duration > 0 && duration <= 4000 && !frameMetadata(v, end)) {
              row.push({ frame, duration, items });
              items = [];
              frame += duration;
            }
          }
          if (end < bytes.length) i = end - 40;
        } catch {
          allowance.skips++;
        }
      }
      i += 39;
    } else if (
      (revision === 11 || revision === 13) &&
      bytes[i + 15] === 255 &&
      bytes[i + 16] === 254 &&
      bytes[i + 17] === 255
    ) {
      if (items.length) row.push({ frame, duration: 1, items });
      const end = i + 19 + 2 * bytes[i + 18];
      const label = stringAt(bytes, i + 15);
      archive(label);
      if (row.length)
        layers.push({
          label,
          row,
          hidden: bytes[end + 1] === 1,
          locked: bytes[end + 2] === 1,
          mask: bytes[end + 19] === 4,
          parent: end + 22 <= bytes.length ? v.getUint16(end + 20, true) : 0,
        });
      row = [];
      items = [];
      frame = 1;
      i += 17;
    }
  }
  if (items.length) row.push({ frame, duration: 1, items });
  if (row.length) layers.push({ label: "", row });
  archive("");
  return layers;
}
function measure(d) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const op of d.art) {
    left = Math.min(left, op[1]);
    right = Math.max(right, op[1] + op[3]);
    top = Math.min(top, op[2]);
    bottom = Math.max(bottom, op[2] + op[4]);
  }
  if (!Number.isFinite(left)) return;
  Object.assign(d, {
    left,
    top,
    w: Math.max(1, right - left),
    h: Math.max(1, bottom - top),
  });
}
function bounds(d, symbols) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const p of d.children) {
    const c = symbols[p.symbol],
      angle = ((p.rotation ?? 0) * Math.PI) / 180;
    for (const x of [c.left, c.left + c.w])
      for (const y of [c.top, c.top + c.h]) {
        const localX = x + (p.shearX ?? 0) * y;
        const u =
            p.x +
            localX * (p.scaleX ?? 1) * Math.cos(angle) -
            y * (p.scaleY ?? 1) * Math.sin(angle),
          v =
            p.y +
            localX * (p.scaleX ?? 1) * Math.sin(angle) +
            y * (p.scaleY ?? 1) * Math.cos(angle);
        l = Math.min(l, u);
        r = Math.max(r, u);
        t = Math.min(t, v);
        b = Math.max(b, v);
      }
  }
  if (!Number.isFinite(l)) return;
  Object.assign(d, {
    left: l,
    top: t,
    w: Math.max(1, r - l),
    h: Math.max(1, b - t),
  });
}
// Recognize Flash 8 PCM streams only when the sound header and sample
// count match. Retain sample bytes, channel order and rate.
function readPcm(b, key, raw) {
  if (!raw || !raw.length || raw.length > 16000000) return;

  for (let i = 4; i < b.length - 12; i++) {
    if (
      b[i] !== 77 ||
      b[i - 1] !== key.length ||
      utf16.decode(b.subarray(i, i + 2 * key.length)) !== key
    )
      continue;
    const at = i + 2 * key.length,
      name = stringAt(b, at);
    const path = at + 4 + 2 * b[at + 3] + 2;
    if (!/\.wav$/i.test(name) || !stringAt(b, path)) continue;
    const header = path + 4 + 2 * b[path + 3] + 97;
    if (header + 6 > b.length || ![14, 15].includes(b[header])) continue;
    const channels = b[header] - 13,
      samples = view(b).getUint32(header + 2, true);
    if (samples * channels * 2 !== raw.length) continue;
    const count = samples,
      wav = new Uint8Array(44 + raw.length),
      data = view(wav),
      source = view(raw);
    wav.set(new TextEncoder().encode("RIFF    WAVEfmt "));
    wav.set([100, 97, 116, 97], 36);
    for (const [offset, value] of [
      [4, wav.length - 8],
      [16, 16],
      [24, 44100],
      [28, 88200 * channels],
      [40, raw.length],
    ])
      data.setUint32(offset, value, true);
    for (const [offset, value] of [
      [20, 1],
      [22, channels],
      [32, 2 * channels],
      [34, 16],
    ])
      data.setUint16(offset, value, true);
    const peaks = Array(128).fill(0);
    wav.set(raw, 44);
    for (let j = 0; j < count; j++) {
      const bin = Math.floor((j * peaks.length) / count);
      for (let k = 0; k < channels; k++)
        peaks[bin] = Math.max(
          peaks[bin],
          Math.abs(source.getInt16((j * channels + k) * 2, true)) / 32768,
        );
    }
    return { name, duration: count / 44100, peaks, bytes: encodeBytes(wav) };
  }
}
// Only recover a missing assembly if both files contain the same owner
// stream and the assembly exclusively places matching local library items.
// Numeric IDs by themselves are not portable between Flash documents.
async function companionSymbols(files, index, allowance, companion) {
  if (!companion) return [];
  checkFlaSize(companion);
  const donor = streams(await companion.arrayBuffer());
  const names = metadata(donor.get("Contents")).names;
  const missing = new Map();
  for (const [owner, def] of index)
    for (const layer of def.layers)
      for (const { items } of layer.row)
        for (const { ref } of items) {
          if (!ref || index.has("clip" + ref)) continue;
          if (!missing.has(ref)) missing.set(ref, []);
          missing.get(ref).push(owner);
        }

  const matches = new Map();
  function sameOwner(owner) {
    if (!matches.has(owner)) {
      const key = "Symbol " + owner.slice(4);
      const a = files.get(key),
        b = donor.get(key);
      matches.set(
        owner,
        owner.startsWith("clip") &&
          a &&
          b &&
          names.get(key) === index.get(owner).title &&
          a.length === b.length &&
          a.every((byte, i) => byte === b[i]),
      );
    }
    return matches.get(owner);
  }

  const recovered = [];
  for (const [ref, owners] of missing) {
    const key = "Symbol " + ref,
      bytes = donor.get(key),
      title = names.get(key);
    if (!bytes || !title || bytes.length > 262144 || !owners.every(sameOwner))
      continue;
    const id = "clip" + ref,
      scripts = [];
    // Detect foreign bitmap placements even if their IDs exist locally.
    const budget = {
      ...allowance,
      media: { has: () => true },
      videoPlacements: [],
      skips: 0,
    };
    let layers;
    try {
      layers = records(bytes, budget, title, scripts, id);
    } catch {
      continue;
    }
    const rows = layers.flatMap((layer) => layer.row);
    const items = rows.flatMap((row) => row.items);
    if (
      !items.length ||
      scripts.length ||
      budget.skips ||
      budget.videoPlacements.length ||
      rows.some((row) => row.sound) ||
      !items.every(({ ref: dep }) => {
        const name = names.get("Symbol " + dep);
        return (
          name &&
          index.get("clip" + dep)?.title === name &&
          !owners.includes("clip" + dep)
        );
      })
    )
      continue;
    recovered.push({
      id,
      title,
      layers,
      file: companion.name,
      placements: owners.length,
    });
  }
  // Resolve against the original library only, regardless of donor order.
  return recovered.map(({ layers, ...item }) => {
    index.set(item.id, { title: item.title, layers });
    return item;
  });
}

export async function readBinaryFla(file, main, companion) {
  checkFlaSize(file);
  if (companion) checkFlaSize(companion);
  return recoverStreams(streams(await file.arrayBuffer()), file.name, main, {
    companion,
  });
}
export async function recoverStreams(files, filename, main, limits = {}) {
  const meta = metadata(files.get("Contents"));
  const { width, height, fps } = meta;
  check(width > 0 && height > 0 && width <= 8192 && height <= 8192);
  const name = filename.replace(/\.fla$/i, ""),
    symbols = {},
    index = new Map(),
    scripts = [],
    warnings = [];
  const { images, skipped, references } = await readLegacyBitmaps(files);
  for (const [id, bitmap] of images) symbols["bitmap" + id] = bitmap;
  if (skipped)
    warnings.push(skipped + " unreadable or oversized bitmap records omitted.");
  const allowance = {
    edges: 3500000,
    max: 300000,
    skips: 0,
    fields: 4096,
    media: new Map([...references].filter(([, id]) => images.has(id))),
    videoPlacements: [],
    characters: 1048576,
  };
  for (const [stream, b] of files) {
    if (stream === "Contents" || stream.startsWith("M")) continue;
    const page = stream.startsWith("P"),
      id = page ? "scene" : "clip" + stream.split(" ")[1];
    if (page && index.has(id)) continue;
    const title =
      meta.names.get(stream) || stream.split(" ").slice(0, 2).join(" ");
    index.set(id, {
      title,
      blank: b.length >= 93 && b[88] === 5 && view(b).getUint32(89, true) === 0,
      layers: records(b, allowance, page ? "Scene 1" : title, scripts, id),
    });
  }
  check(index.has("scene"));
  let serial = 0,
    points = 0,
    omitted = 0;
  const linked = await companionSymbols(files, index, allowance, limits.companion);
  const libraryIds = new Set(index.keys()),
    missing = new Map();
  const visiting = new Set(),
    unresolved = [],
    emptySymbols = [];
  function build(id, depth = 0) {
    if (visiting.has(id) || depth > 16 || !index.has(id)) return null;
    if (symbols[id]) return symbols[id];
    visiting.add(id);
    const { title, layers } = index.get(id);
    const d = { title, frames: 1, art: [], children: [], labels: {} };
    let complexity = 1;
    const timeline =
      layers.length <= 128 &&
      (layers.some((l) => l.row.length > 1) ||
        (id !== "scene" && layers.some((l) => l.hidden || l.mask)));
    let activeMask, maskParent;
    for (const { row, label, hidden, locked, mask, parent } of layers) {
      const base = d.children.length;
      const simple = label && !/^(Layer|Camada)\s*\d*$/i.test(label);
      for (const [
        ri,
        { frame, duration, items, tween, frameLabel },
      ] of row.entries()) {
        if (frame > 2000) continue;
        if (frameLabel && !(frameLabel in d.labels))
          d.labels[frameLabel] = frame;
        const last = Math.min(2000, frame + duration - 1);
        d.frames = Math.max(d.frames, last);
        for (const {
          ref,
          art,
          media,
          field,
          label: instance,
          first,
          mode,
          ...t
        } of items) {
          let symbol;
          if (media) {
            symbol = "bitmap" + references.get(media);
          } else if (ref) {
            symbol = "clip" + ref;
            if (!libraryIds.has(symbol)) {
              // Keep timing and transforms editable without inventing artwork.
              missing.set(ref, (missing.get(ref) ?? 0) + 1);
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              symbols[symbol] ??= {
                title: "Missing symbol " + ref,
                missingReference: ref,
                left: 0,
                top: 0,
                w: 1,
                h: 1,
                frames: 1,
                art: [],
                children: [],
              };
            } else if (!build(symbol, depth + 1)) {
              unresolved.push({
                owner: id,
                frame,
                duration,
                symbol,
                layer: label,
                first,
                mode,
                instance,
                ...t,
              });
              omitted++;
              continue;
            }
          } else if (field) {
            symbol = "text" + ++serial;
            symbols[symbol] = {
              ...field,
              title: instance || (simple ? label : title) + " Text " + frame,
            };
          } else {
            const cost = art.reduce((n, a) => n + a[6].length + 54, 0);
            if (
              points + cost > (limits.vectorBytes ?? 64 * 1024 * 1024) ||
              cost > 16 * 1024 * 1024
            ) {
              omitted++;
              continue;
            }
            points += cost;
            symbol = "drawing" + ++serial;
            const shape = (symbols[symbol] = {
              title: (simple ? label : title) + " Artwork " + frame,
              frames: 1,
              inlineArt: true,
              art,
            });
            measure(shape);
            if (art.some((op) => op.tile)) {
              // Apply a tile only to its own contour. Other colors and
              // outlines in the same Flash shape keep their drawing order.
              shape.children = [];
              shape.art = [];
              for (const op of art) {
                const tile = op.tile;
                delete op.tile;
                const part = "drawing" + ++serial;
                const def = (symbols[part] = {
                  title: shape.title + " Part",
                  inlineArt: true,
                  frames: 1,
                  art: [op],
                });
                measure(def);
                if (tile) {
                  const image = images.get(references.get(tile.media));
                  if (image && tile.scaleY > 0) {
                    def.bitmapFill = {
                      source: "bitmap" + references.get(tile.media),
                      x: tile.x,
                      y: tile.y,
                      w: (image.w * tile.scaleX) / 20,
                      h: (image.h * tile.scaleY) / 20,
                      rotation: tile.rotation,
                      skew: tile.skew,
                      locked: false,
                    };
                  } else {
                    omitted++;
                    def.art = [];
                  }
                }
                shape.children.push({
                  name: "instance" + serial,
                  symbol: part,
                  x: 0,
                  y: 0,
                });
              }
            }
          }
          const child = symbols[symbol];
          const size = child.complexity || 1;
          if (
            complexity + size > (limits.placements ?? 250000) ||
            d.children.length >= 4096
          ) {
            omitted++;
            continue;
          }
          complexity += size;
          const placement = {
            name: instance || "instance" + ++serial,
            symbol,
            ...t,
            show: [frame, last],
          };
          if (ref && child.frames > 1) {
            placement.sync = ["loop", "once", "single"][mode] || "loop";
            placement.start = Math.min(first + 1, child.frames);
          }
          const next = row[ri + 1]?.items[0];
          if (
            tween &&
            duration > 1 &&
            items.length === 1 &&
            ref &&
            next?.ref === ref &&
            frame + duration <= 2000
          ) {
            const transform = ({ x, y, scaleX, scaleY, alpha, rotation }) => ({
              x,
              y,
              scaleX,
              scaleY,
              alpha,
              rotation,
            });
            const end = transform(next);
            end.rotation -= 360 * Math.round((end.rotation - t.rotation) / 360);
            const start = transform(t);
            for (const key in end)
              end[key] -= (end[key] - start[key]) / duration;
            placement.keys = {
              [frame]: { ...start, visible: true, tween: true },
              [last]: { ...end, visible: true },
              [last + 1]: { visible: false },
            };
          }
          if (simple) placement.layerName = label;
          if (!timeline) {
            if (hidden && !mask) placement.hidden = true;
            if (locked) placement.locked = true;
          }
          d.children.push(placement);
        }
      }
      // Keep long exposure sheets in linked layer timelines, avoiding a full
      // grid of a separate row for every placement in the document timeline.
      if (timeline || (d.children.length - base) * d.frames > 1400) {
        const children = d.children.splice(base);
        const symbol = "layer" + ++serial;
        const layer = (symbols[symbol] = {
          title: label || title + " Layer",
          children,
          frames: d.frames,
          art: [],
          left: 0,
          top: 0,
          w: width,
          h: height,
        });
        if (children.length) bounds(layer, symbols);
        const track = {
          symbol,
          name: "instance" + serial,
          x: 0,
          y: 0,
          sync: "once",
          start: 1,
        };
        if (timeline) {
          track.layerName = label || layer.title;
          track.keys = {};
          for (const { frame, items } of row)
            if (frame <= d.frames)
              track.keys[frame] = {
                x: 0,
                y: 0,
                scaleX: 1,
                scaleY: 1,
                alpha: 1,
                rotation: 0,
                visible: items.length > 0,
              };
          if (locked) track.locked = true;
          if (hidden && !mask) track.hidden = true;
          if (mask) {
            // First masked layer is serialized just before its parent.
            activeMask = track.name;
            maskParent = undefined;
            if (d.children.length) d.children.at(-1).mask = activeMask;
          } else if (
            activeMask &&
            parent &&
            (!maskParent || parent === maskParent)
          ) {
            maskParent = parent;
            track.mask = activeMask;
          } else activeMask = undefined;
        }
        d.children.push(track);
      }
    }
    visiting.delete(id);
    if (
      !d.children.length &&
      id !== "scene" &&
      layers.length &&
      layers.every((layer) => layer.row.every((key) => !key.items.length)) &&
      index.get(id).blank
    ) {
      // Blank symbols can have a real duration and be targeted by scripts.
      emptySymbols.push(id);
      Object.assign(d, { left: 0, top: 0, w: 1, h: 1 });
      return (symbols[id] = d);
    }
    if (!d.children.length) {
      index.delete(id);
      return null;
    }
    d.complexity = complexity;
    bounds(d, symbols);
    return (symbols[id] = d);
  }
  const root = build("scene");
  for (const id of index.keys()) if (id !== "scene") build(id);
  const defs = Object.values(symbols);
  if (linked.length)
    warnings.push(linked.reduce((n, item) => n + item.placements, 0) +
      " placements linked from a matching companion FLA.");
  else if (limits.companion)
    warnings.push("No matching missing symbols found in the companion FLA.");
  const importReport = {
    linked,
    stageSource: meta.stageSource,
    hiddenLayers: [...index.values()].reduce(
      (n, d) => n + d.layers.filter((l) => l.hidden).length,
      0,
    ),
    missingReferences: Object.fromEntries(missing),
    layers: index.get("scene")?.layers.length ?? 0,
    frames: root?.frames ?? 1,
    expanded: root?.complexity ?? 0,
    bitmaps: images.size,
    drawings: defs.filter((d) => d.inlineArt).length,
    symbols: [...libraryIds].filter((k) => k !== "scene" && symbols[k]).length,
    omitted: omitted + allowance.skips,
  };
  for (const d of defs) delete d.complexity;
  if (!root) {
    const best = Object.entries(symbols)
      .filter(([, d]) => d.art.length || d.bitmap || d.text)
      .sort((a, b) => b[1].art.length - a[1].art.length)[0];
    if (!best) throw Error("No readable artwork in binary FLA.");
    const [symbol, d] = best,
      scale = Math.min(width / d.w, height / d.h) * 0.85;
    symbols.scene = {
      frames: 1,
      children: [
        {
          name: "instance1",
          symbol,
          x: width / 2 - (d.left + d.w / 2) * scale,
          y: height / 2 - (d.top + d.h / 2) * scale,
          scaleX: scale,
          scaleY: scale,
        },
      ],
      art: [],
    };
    warnings.push("Library preview only. Original stage unavailable.");
  }
  Object.assign(symbols.scene, {
    title: name,
    labels: symbols.scene.labels ?? {},
    scripts: {},
    art: [["rect", 0, 0, width, height, meta.bg]],
  });
  const sounds = {},
    videos = [];
  let soundBytes = 0;
  // Media IDs are the numeric part of the stream name. Newer files
  // append a timestamp. Keep unused library sounds as well as stage cues.
  let candidates = 0;
  for (const [key, raw] of files) {
    const match = /^(?:Media|M) (\d+)/.exec(key);
    if (!match) continue;
    // A valid PCM header and matching sample count take precedence over
    // signatures that can occur by chance in the first sample.
    if (++candidates > (limits.media ?? 512)) {
      omitted++;
      continue;
    }
    const asset = readPcm(files.get("Contents"), key, raw);
    if (asset) {
      if (
        soundBytes + asset.bytes.length >
        (limits.audioBytes ?? 32 * 1024 * 1024)
      ) {
        omitted++;
        continue;
      }
      sounds["sound" + match[1]] = asset;
      soundBytes += asset.bytes.length;
    } else if (raw[0] === 3 && raw[1] === 4) {
      const source = readBinaryVideo(raw);
      if (!source) {
        omitted++;
        continue;
      }
      const { flv, ...info } = source;
      videos.push({ ...info, id: match[1], bytes: encodeBytes(flv) });
    }
  }
  const fragments = [];
  let remaining = 16 * 1024 * 1024;
  for (const [key, raw] of files) {
    if (!key.startsWith("S")) continue;
    const id = "clip" + key.split(" ")[1];
    if (
      (!symbols[id] || unresolved.some((p) => p.owner === id)) &&
      raw.length <= remaining
    ) {
      fragments.push({ id, stream: key, bytes: encodeBytes(raw) });
      remaining -= raw.length;
    }
  }
  const slots = [...files.keys()]
    .filter((k) => k.startsWith("M "))
    .map((k) => k.split(" ")[1]);
  const videoPlacements = [];
  for (const placement of allowance.videoPlacements) {
    const match =
      videos.find((v) => v.id === String(placement.id)) ??
      videos.find((v) => v.id === slots[placement.id - 1]);
    if (
      match &&
      match.width === placement.width &&
      match.height === placement.height &&
      symbols[placement.symbol]
    )
      videoPlacements.push({ ...placement, id: match.id });
    else omitted++;
  }
  const cueRecords = [];
  for (const [symbol, { layers }] of index) {
    const target = symbols[symbol];

    for (const { row, label } of layers)
      for (const { sound, frame } of row) {
        if (!sound || frame > target.frames) continue;
        const id = "sound" + sound;
        cueRecords.push({ symbol, layer: label, frame, id });
        if (!sounds[id]) {
          omitted++;
          continue;
        }
        target.cues ??= {};
        if (target.cues[frame]) {
          omitted++;
          continue;
        }
        target.cues[frame] = {
          id,
          mode: "event",
          start: 0,
          end: sounds[id].duration,
          volume: 1,
          plays: 1,
        };
      }
  }
  warnings.push(
    "Binary FLA recovery · approximate vectors and timing. Text uses the first run style and local fonts. Scripts are inactive. Some media and effects excluded.",
  );

  if (videos.length)
    warnings.push(
      "Use Extract media for embedded FLV video. It is not on the Stage.",
    );
  importReport.omitted = omitted + allowance.skips;
  if (meta.stageSource !== "document")
    warnings.push(
      "Stage size inferred from " +
        (meta.stageSource === "publish" ? "publish settings." : "defaults."),
    );
  if (unresolved.length)
    warnings.push(
      unresolved.length + " placements have unresolved symbol references.",
    );
  if (fragments.length)
    warnings.push(
      "Extract media includes unresolved symbol streams for inspection.",
    );
  if (omitted || allowance.skips)
    warnings.push(omitted + allowance.skips + " records omitted.");
  // Start on a populated exposure when early frames contain only
  // unsupported media. Leave the timeline and its original indices intact.
  let first = 1,
    bestScore = -1;
  for (let n = 1; n <= symbols.scene.frames; n++) {
    let score = 0;
    for (const c of symbols.scene.children) {
      if (c.hidden) continue;
      const placements = c.symbol.startsWith("layer")
        ? symbols[c.symbol].children
        : [c];
      for (const p of placements)
        if (!p.show || (n >= p.show[0] && n <= p.show[1])) score++;
    }
    if (score > bestScore) {
      first = n;
      bestScore = score;
    }
    if (score >= 8) break;
  }
  return {
    name,
    main,
    actions: {},
    initialFrame: first,
    scene: {
      version: 1,
      includeHidden: false,
      sounds,
      width,
      height,
      fps,
      root: "scene",
      symbols,
    },
    legacy: {
      warnings,
      importReport,
      scripts,
      videos,
      fragments,
      cueRecords,
      videoPlacements,
      unresolved,
      emptySymbols,
      recovery: {
        videos: videos.length,
        symbolStreams: [...files.keys()].filter((key) => key.startsWith("S"))
          .length,
        recoveredSymbols: importReport.symbols,
        unresolvedPlacements: unresolved.length,
        bitmaps: images.size,
        blankSymbols: emptySymbols.length,
        fields: Object.keys(symbols).filter((key) => key.startsWith("text"))
          .length,
        sounds: Object.keys(sounds).length,
        scriptCount: scripts.length,
        cues: cueRecords.length,
        omitted: omitted + allowance.skips,
      },
    },
  };
}

function encodeBytes(bytes) {
  let encoded = "";
  for (let j = 0; j < bytes.length; j += 32768)
    encoded += String.fromCharCode(...bytes.subarray(j, j + 32768));
  return btoa(encoded);
}

// ZIP entry paths are generated locally. Original names and inactive source
// stay in the manifest, never in executable files or archive paths.
export function recoveredFiles({ legacy, scene }) {
  const { videos, fragments, ...report } = legacy;
  const files = [],
    assets = [];
  function add(category, extension, data, info) {
    const path = category + "/" + (files.length + 1) + "." + extension;
    files.push([path, Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
    assets.push({ path, ...info });
  }
  for (const [id, d] of Object.entries(scene.symbols))
    if (d.bitmap && /^bitmap\d+$/.test(id))
      add("images", d.bitmap.startsWith("/9j/") ? "jpg" : "png", d.bitmap, {
        id,
        title: d.title,
        width: d.w,
        height: d.h,
      });
  for (const [id, s] of Object.entries(scene.sounds))
    if (/^sound\d+$/.test(id))
      add("audio", "wav", s.bytes, { id, title: s.name, duration: s.duration });
  for (const { bytes, ...info } of videos) add("video", "flv", bytes, info);
  for (const { bytes, ...info } of fragments)
    add("unresolved", "bin", bytes, info);
  const manifest = JSON.stringify({ ...report, assets }, null, 2);
  files.push(["recovery.json", new TextEncoder().encode(manifest)]);
  return files;
}

export {
  matrix,
  geometry,
  metadata,
  records,
  measure,
  bounds,
  readPcm,
  streams,
};
