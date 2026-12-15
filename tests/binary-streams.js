import assert from "node:assert/strict";
import { streams } from "../apps/desktop/binary-fla.js";

// Build CFB v3 in memory. The large fixture places a whole stream beyond
// sector 13951, so reading it requires the FAT page in the extra DIFAT.
const END = 0xfffffffe,
  FREE = 0xffffffff,
  FAT = 0xfffffffd,
  DIFAT = 0xfffffffc;
function fixture(extended = false) {
  const first = extended ? 109 * 128 : 4;
  const bytes = Buffer.alloc((first + 9) * 512);
  const sector = (i) => bytes.subarray((i + 1) * 512, (i + 2) * 512);
  const h = sector(-1);
  h.set(Buffer.from("d0cf11e0a1b11ae1", "hex"));
  h.writeUInt16LE(0x3e, 24);
  h.writeUInt16LE(3, 26);
  h.writeUInt32LE(0x0009fffe, 28);
  h.writeUInt16LE(6, 32);
  const pages = extended
    ? [0, ...Array.from({ length: 109 }, (_, i) => 4 + i)]
    : [0];
  h.writeUInt32LE(pages.length, 44);
  h.writeUInt32LE(1, 48);
  h.writeUInt32LE(4096, 56);
  h.writeUInt32LE(2, 60);
  h.writeUInt32LE(1, 64);
  h.writeUInt32LE(extended ? 113 : END, 68);
  h.writeUInt32LE(extended ? 1 : 0, 72);
  h.fill(255, 76);
  const link = (id, next) =>
    sector(pages[id >>> 7]).writeUInt32LE(next, (id % 128) * 4);
  if (extended) {
    sector(113).fill(255);
    sector(113).writeUInt32LE(END, 508);
  }
  pages.forEach((page, i) => {
    sector(page).fill(255);
    if (i < 109) h.writeUInt32LE(page, 76 + i * 4);
    else sector(113).writeUInt32LE(page, 0);
  });
  for (const page of pages) link(page, FAT);
  if (extended) link(113, DIFAT);
  for (const i of [1, 2, 3]) link(i, END);
  const dir = sector(1);
  function entry(index, name, type, start, length) {
    const d = dir.subarray(index * 128);
    d.write(name, 0, "utf16le");
    d.writeUInt16LE(2 * (name.length + 1), 64);
    d[66] = type;
    d[67] = 1;
    d.writeUInt32LE(FREE, 68);
    d.writeUInt32LE(FREE, 72);
    d.writeUInt32LE(FREE, 76);
    d.writeUInt32LE(start, 116);
    d.writeUInt32LE(length, 120);
  }
  entry(0, "Root Entry", 5, 3, 192);
  entry(1, "Contents", 2, 2, 71);
  entry(2, "Page 1", 2, first, 4096);
  if (!extended) entry(3, "Ignored", 2, FREE, 999999);
  dir.writeUInt32LE(1, 76);
  dir.writeUInt32LE(2, 128 + 68);
  if (!extended) dir.writeUInt32LE(3, 128 + 72);
  const mini = sector(2);
  mini.fill(255);
  mini.writeUInt32LE(0, 8);
  mini.writeUInt32LE(END, 0);
  sector(3).fill(0x5a, 128, 192);
  sector(3).write("trailer");
  for (let j = 0; j < 8; j++) {
    link(first + j, j === 7 ? END : first + j + 1);
    sector(first + j).fill(j + 1);
  }
  return { bytes, dir, mini, link, h };
}
for (const extended of [false, true]) {
  const { bytes } = fixture(extended);
  const files = streams(bytes.buffer);
  assert.deepEqual([...files.keys()], ["Contents", "Page 1"]);
  assert.equal(
    Buffer.from(files.get("Contents")).toString(),
    "Z".repeat(64) + "trailer",
  );
  assert.deepEqual(
    Buffer.from(files.get("Page 1")),
    Buffer.concat(
      Array.from({ length: 8 }, (_, j) => Buffer.alloc(512, j + 1)),
    ),
  );
}
function reject(edit) {
  const f = fixture();
  edit(f);
  assert.throws(
    () => streams(f.bytes.buffer),
    /Damaged or unsupported binary FLA/,
  );
}
reject(({ h }) => (h[0] = 0));
reject(({ h }) => h.writeUInt32LE(65, 72));
reject(({ h }) => h.writeUInt32LE(999, 76));
reject(({ link }) => link(1, 1)); // circular directory
reject(({ link }) => link(5, 4)); // circular regular stream
reject(({ mini }) => mini.writeUInt32LE(2, 8)); // circular mini stream
reject(({ mini }) => mini.writeUInt32LE(END, 8)); // short mini stream
reject(({ dir }) => dir.writeUInt32LE(3, 128 + 116)); // outside the root pool
reject(({ dir }) => dir.writeUInt32LE(99999, 256 + 120)); // impossible stream length
reject(({ dir }) => (dir[128 + 66] = 0)); // missing Contents
console.log("Binary FLA CFB v3 stream, MiniFAT, DIFAT and cycle checks passed");
