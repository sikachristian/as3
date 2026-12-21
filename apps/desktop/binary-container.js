import { check } from "./binary-geometry.js";

// Read-only CFB (MS-CFB v3) reader for Flash 8 / CS3 / CS4 document streams.
// All offsets are in the supplied buffer. Never resolve linked paths or code.
const utf16 = new TextDecoder("utf-16le");
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const MAX_FLA_BYTES = 1024 ** 3;
export function checkFlaSize(file) {
  if (file.size > MAX_FLA_BYTES)
    throw Error("FLA files must be 1 GiB (1,073,741,824 bytes) or smaller.");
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
  // Resaved FLAs can retain spare allocation pages from a larger revision.
  // Allow up to 32 KiB of slack, still bounded by the physical sector count.
  const maxFat = Math.min(limit, Math.ceil(limit / 128) + 64);
  check(
    u(44) <= maxFat && u(72) <= Math.max(0, Math.ceil((maxFat - 109) / 127)),
  );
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
    let count = 0,
      contiguous = true;
    chain++;
    for (
      let id = first;
      id !== 0xfffffffe && count * unit < len;
      id = links[id]
    ) {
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
      result.set(
        source.subarray(pos, pos + Math.min(unit, size - offset)),
        offset,
      );
      id = links[id];
    }
    return result;
  }
  const dir = read(u(48), Infinity, false),
    d = view(dir);
  const pool = read(d.getUint32(116, true), d.getUint32(120, true), false);
  const miniBytes = read(u(60), u(64) * 512, false);
  const miniFat = new Uint32Array(
    miniBytes.buffer,
    miniBytes.byteOffset,
    miniBytes.length / 4,
  );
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

export { utf16, view, streams };
