import { check, matrix, geometry } from "./binary-geometry.js";
import { utf16, view } from "./binary-container.js";
import { frameMetadata, instanceAction } from "./binary-actions.js";
import { bitmapPlacement } from "./binary-bitmap.js";
import { readBinaryText } from "./binary-text.js";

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
      if (key === "Vector::ActionScriptVersion")
        settings.set("language", +stringAt(b, i + 4 + 2 * b[i + 3]));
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
    ...(settings.has("language") && { actionScriptVersion: settings.get("language") }),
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
        // Bind only to the immediately preceding symbol on this exposure.
        const item = items.at(-1);
        if (item?.ref) item.actionSource = action.text;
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

export { stringAt, metadata, records };
