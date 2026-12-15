// CPicText records observed in Flash 8 / CS3 (13) and CS4 (14).
// Leave script bindings, hyperlinks and font data inactive. Adjacent runs
// share the first run's style because a Studio field has a single format.
const utf16 = new TextDecoder("utf-16le", { fatal: true });
function valid(ok) {
  if (!ok) throw Error("Unsupported binary FLA text record.");
}
export function readBinaryText(bytes, offset) {
  const v = new DataView(
    bytes.buffer,
    bytes.byteOffset + offset,
    bytes.length - offset,
  );
  const rev = v.getUint8(14);
  valid(rev === 13 || rev === 14);
  const twip = (k) => v.getInt32(k, true) / 20;
  const left = twip(39),
    top = twip(47),
    w = twip(43) - left,
    h = twip(51) - top;
  valid(w > 0 && h > 0 && w <= 8192 && h <= 8192);
  let at = 63;
  const byte = () => v.getUint8(at++);
  const word = () => {
    const n = v.getUint16(at, true);
    at += 2;
    return n;
  };
  function run(length) {
    valid(length <= 16384 && at + 2 * length <= v.byteLength);
    const start = at;
    at += 2 * length;
    return utf16.decode(bytes.subarray(offset + start, offset + at));
  }
  function string() {
    valid(byte() === 255 && byte() === 254 && byte() === 255);
    const length = byte();
    return run(length === 255 ? word() : length);
  }
  string();
  if (
    v.getUint8(at) === 255 &&
    v.getUint8(at + 1) === 254 &&
    v.getUint8(at + 2) === 255
  )
    string();
  if (rev === 14) at++;
  let length = v.getUint8(58) & 64 ? 0 : word();
  let text = "",
    style,
    alpha;
  for (let index = 0; ; index++) {
    valid(index < 128 && text.length + length <= 16384);
    valid(byte() === (rev === 13 ? 12 : 15));
    const size = word() / 20;
    valid(size > 0 && size <= 1024);
    const face = rev === 13 ? run(byte()) : string();
    if (rev === 14) {
      string();
      at += 4;
    }
    if (!index) {
      const ink =
        "#" + v.getUint32(at).toString(16).padStart(8, "0").slice(0, 6);
      alpha = v.getUint8(at + 3) / 255;
      const align = ["left", "right", "center", "justify"][v.getUint8(at + 11)];
      valid(align);
      const font = /^[\p{L}\p{N} ._-]{1,128}$/u.test(face)
        ? '"' + face + '", sans-serif'
        : "sans-serif";
      style = {
        size,
        ink,
        font,
        align,
        weight: /bold/i.test(face) ? 700 : 400,
      };
    }
    at += rev === 13 ? 39 : 48;
    text += run(length);
    length = word();
    if (!length) break;
  }
  const instance = string();
  return {
    end: offset + at,
    label: /^[A-Za-z_]\w*$/.test(instance) ? instance : "",
    alpha,
    dx: (v.getInt32(15, true) * left + v.getInt32(23, true) * top) / 65536,
    dy: (v.getInt32(19, true) * left + v.getInt32(27, true) * top) / 65536,
    definition: {
      frames: 1,
      field: "output",
      canvasText: true,
      selectable: false,
      text: text.replace(/\r\n?/g, "\n"),
      left: 0,
      top: 0,
      w,
      h,
      art: [],
      ...style,
    },
  };
}
