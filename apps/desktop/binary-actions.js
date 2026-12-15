// Flash 8, CS3 and CS4 authoring records. Decode only the archive fields.
// Keep BOM, leading/trailing whitespace and line endings verbatim.
const utf16 = new TextDecoder("utf-16le", { fatal: true, ignoreBOM: true });
function field(v, p, limit) {
  if (v.getUint16(p, true) !== 0xfeff || v.getUint8(p + 2) !== 255) return null;
  let length = v.getUint8(p + 3);
  p += 4;
  if (length === 255) {
    length = v.getUint16(p, true);
    p += 2;
    if (length === 65535) {
      length = v.getUint32(p, true);
      p += 4;
    }
  }
  if (length > limit) return null;
  const end = p + length * 2;
  if (end > v.byteLength) return null;
  return {
    text: utf16.decode(new Uint8Array(v.buffer, v.byteOffset + p, length * 2)),
    end,
  };
}

export function frameMetadata(v, i) {
  try {
    const version = v.getUint8(i);
    const old = version === 24;
    const flags = v.getUint8(i + 4);
    if (
      old
        ? flags !== 6 && flags !== 30
        : (version !== 26 && version !== 29) || ![38, 70, 94].includes(flags)
    )
      return null;
    const duration = v.getUint16(i + 1, true);
    if (!duration || duration > 4000 || v.getUint8(i + 3) > 2) return null;
    const p = i + (v.getUint16(i + 7, true) ? 26 : 18);
    if (
      v.getUint32(p, true) !== 0x3fffffff ||
      v.getUint16(p + 4, true) !== 65535
    )
      return null;
    const label = field(v, p + 6, 4096);
    if (
      !label ||
      v.getUint32(label.end, true) !== (old ? 4 : 5) ||
      v.getUint32(label.end + 4, true) !== 1
    )
      return null;
    const action = field(v, label.end + (old ? 16 : 20), 1048576);
    if (!action) return null;
    return {
      duration,
      label: label.text,
      source: action.text,
      end: action.end,
    };
  } catch {
    return null;
  }
}

// An instance action is attached to the current exposure, never its frame script.
export function instanceAction(v, i) {
  try {
    if (
      i < 20 ||
      v.getUint32(i - 20, true) !== 0x0b000001 ||
      v.getUint32(i - 16, true) !== 4 ||
      v.getUint32(i - 12, true) !== 1
    )
      return null;
    const action = field(v, i, 1048576);
    if (
      !action ||
      !action.text ||
      v.getUint32(action.end, true) !== 0xfffeff00 ||
      v.getUint8(action.end + 4) !== 0
    )
      return null;
    return action;
  } catch {
    return null;
  }
}
