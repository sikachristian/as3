import assert from "node:assert/strict";
import { checkFlaSize, readBinaryFla, streams } from "../apps/desktop/binary-fla.js";

import { readXfl } from "../apps/desktop/xfl.js";

const gib = 1024 ** 3;
checkFlaSize({ size: gib });
const tooLarge = { size: gib + 1 };
await assert.rejects(readXfl(tooLarge, ""), /1 GiB/);
await assert.rejects(readBinaryFla(tooLarge, ""), /1 GiB/);
await assert.rejects(readBinaryFla({ size: 512 }, "", tooLarge), /1 GiB/);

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
// A compacted file may retain more than 16 spare FAT pages. Make them
// distinct and physically present, just as in older resaved binary FLAs.
{
  const { bytes } = fixture();
  const spare = 35;
  // The reader takes an entire ArrayBuffer. Buffer.concat can share a pool
  // with unrelated bytes before the CFB header on recent Node versions.
  const saved = Buffer.alloc(bytes.length + spare * 512, 255);
  saved.set(bytes);
  saved.writeUInt32LE(spare + 1, 44);
  for (let index = 0; index < spare; index++) {
    const id = bytes.length / 512 - 1 + index;
    saved.writeUInt32LE(id, 80 + index * 4);
    saved.writeUInt32LE(FAT, 512 + id * 4);
  }
  assert.equal(streams(saved.buffer).get("Page 1").length, 4096);
  saved.writeUInt32LE(1000, 44);
  assert.throws(() => streams(saved.buffer), /Damaged or unsupported/);
}

// Opt in to reserve a full GiB of address space. Only FAT pages, directory
// entries and the last eight sectors need physical backing.
if (process.env.AS3_TEST_GIB === "1") {
  const bytes = Buffer.alloc(gib);
  const sector = (id) => bytes.subarray((id + 1) * 512, (id + 2) * 512);
  const small = fixture().bytes;
  bytes.set(small.subarray(0, 5 * 512));
  const first = gib / 512 - 9;
  const pages = gib / 512 / 128;
  const extra = Math.ceil((pages - 109) / 127);
  sector(-1).writeUInt32LE(pages, 44);
  sector(-1).writeUInt32LE(pages + 3, 68);
  sector(-1).writeUInt32LE(extra, 72);
  const link = (id, value) =>
    sector(id < 128 ? 0 : (id >>> 7) + 3).writeUInt32LE(value, (id % 128) * 4);
  for (let i = 0; i < extra; i++) {
    const id = pages + 3 + i;
    sector(id).fill(255);
    sector(id).writeUInt32LE(i + 1 === extra ? END : id + 1, 508);
  }
  for (let i = 1; i < pages; i++) {
    sector(i + 3).fill(255);
    if (i < 109) sector(-1).writeUInt32LE(i + 3, 76 + i * 4);
    else sector(pages + 3 + Math.floor((i - 109) / 127))
      .writeUInt32LE(i + 3, ((i - 109) % 127) * 4);
    link(i + 3, FAT);
  }
  for (let i = 0; i < extra; i++) link(pages + 3 + i, DIFAT);
  sector(1).writeUInt32LE(first, 2 * 128 + 116);
  for (let j = 0; j < 8; j++) link(first + j, j === 7 ? END : first + j + 1);
  bytes.set(small.subarray(5 * 512), (first + 1) * 512);
  assert.equal(streams(bytes.buffer).get("Page 1").at(-1), 8);
  console.log("1 GiB CFB final sector and extended DIFAT passed");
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
