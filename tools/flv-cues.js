// FLV 10.1, Annex E. Read script-data tags as data only. Unknown AMF values
// invalidate their tag, never the following audio, video or cue tags.
function scriptData(data) {
  let pos = 0, remaining = 16384;
  const take = (n) => {
    pos += n;
    if (pos > data.length) throw Error("Truncated FLV metadata");
    return pos - n;
  };
  const number = (n) => data.readUIntBE(take(n), n);
  const string = (length) => data.toString("utf8", take(length), pos);
  function value(depth) {
    if (--remaining < 0 || depth > 12) throw Error("Oversized AMF object");
    const type = number(1);
    switch (type) {
      case 0: return data.readDoubleBE(take(8));
      case 1: return !!number(1);
      case 2: return string(number(2));
      case 12: return string(number(4));
      case 5:
      case 6: return null;
      case 8:
      case 3: {
        if (type === 8) take(4);
        const object = Object.create(null);
        while (true) {
          const key = string(number(2));
          if (!key && data[pos] === 9) {
            take(1);
            return object;
          }
          object[key] = value(depth + 1);
        }
      }
      case 10: {
        const list = [];
        for (let n = number(4); n; n--) list.push(value(depth + 1));
        return list;
      }
      case 11: take(10); return null;
      default: throw Error("Unsupported AMF data");
    }
  }
  let method = value(0);
  if (method === "@setDataFrame") method = value(0);
  if (method === "onCuePoint") return [value(0)];
  if (method === "onMetaData") return Object.values(value(0)?.cuePoints ?? {});
  return [];
}

export function flvCues(bytes, fps, frames) {
  const points = new Map();
  let budget = 4 * 1024 * 1024;
  for (let offset = bytes.readUInt32BE(5) + 4; offset + 11 <= bytes.length;) {
    const tag = offset;
    const n = bytes.readUIntBE(tag + 1, 3);
    const end = tag + 11 + n;
    offset = end + 4;
    if (bytes[tag] !== 18 || end > bytes.length || n > budget) continue;
    budget -= n;
    const stamp = bytes.readUIntBE(tag + 4, 3) + bytes[tag + 7] * 0x1000000;
    try {
      for (const cue of scriptData(bytes.subarray(tag + 11, end))) {
        if (typeof cue?.name !== "string" || !cue.name.trim()) continue;
        const time = cue.time ?? stamp / 1000;
        const frame = 1 + Math.round(time * fps);
        if (!Number.isFinite(time) || time < 0 || frame > frames) continue;
        const type = cue.type === "navigation" ? "navigation" : "event";
        const parameters = cue.parameters && typeof cue.parameters === "object"
          ? { ...cue.parameters } : {};
        const key = JSON.stringify([frame, type, cue.name]);
        points.set(key, { name: cue.name, frame, time, type, parameters });
        if (points.size >= 2048) break;
      }
    } catch {
      // Ignore a malformed tag. The next tag has its own length and offset.
    }
    if (points.size >= 2048) break;
  }
  return [...points.values()].sort((a, b) => a.time - b.time);
}
