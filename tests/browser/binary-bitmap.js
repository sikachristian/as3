import assert from "node:assert/strict";

export async function checkBinaryBitmap(page) {
  await checkArchiveStore(page);
  const result = await page.evaluate(async () => {
    const { readBinaryFla } = await import("/binary-fla.js");
    const { readLegacyBitmaps, bitmapPlacement } =
      await import("/binary-bitmap.js");
    const data = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
    const u16 = (b, i, n) => data(b).setUint16(i, n, true);
    const u32 = (b, i, n) => data(b).setUint32(i, n, true);
    const stream = new Blob([
      Uint8Array.of(255, 240, 10, 15, 128, 0, 128, 0, 0, 0, 0, 0),
    ])
      .stream()
      .pipeThrough(new CompressionStream("deflate"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const media = new Uint8Array(4096);
    media.set([3, 5, 12, 0, 3, 0, 1, 0]);
    media.set([1, 1], 24);
    u16(media, 26, 4);
    media.set(bytes.subarray(0, 4), 28);
    u16(media, 32, bytes.length - 4);
    media.set(bytes.subarray(4), 34);
    // One FAT sector, one directory sector and three ordinary 4096-byte streams.
    const file = new Uint8Array(27 * 512);
    file.set([208, 207, 17, 224, 161, 177, 26, 225]);
    file.set([254, 255, 9, 0, 6], 28);
    u32(file, 44, 1);
    u32(file, 48, 1);
    const end = 0xfffffffe;
    u32(file, 60, end);
    u32(file, 68, end);
    u32(file, 512, 0xfffffffd);
    u32(file, 516, end);
    for (let i = 2; i < 26; i++)
      u32(file, 512 + i * 4, (i - 1) % 8 ? i + 1 : end);
    const wide = (s) =>
      Uint8Array.from([...s].flatMap((c) => [c.charCodeAt(0), 0]));
    ["Root Entry", "Contents", "P 1", "M 7 456"].forEach((name, i) => {
      const pos = 1024 + i * 128;
      file.set(wide(name), pos);
      u16(file, pos + 64, 2 + 2 * name.length);
      file[pos + 66] = i ? 2 : 5;
      u32(file, pos + 116, i ? 2 + (i - 1) * 8 : end);
      u32(file, pos + 120, i ? 4096 : 0);
    });
    const text = (s) => [255, 254, 255, s.length, ...wide(s)];
    file.set([...text("M 7 456"), ...text("folder/grid.png")], 1536);
    const timeline = file.subarray(11 * 512, 19 * 512);
    timeline.set(new TextEncoder().encode("CPicBitmap"));
    for (const [i, x] of [
      [10, 2],
      [80, 10],
    ]) {
      if (i === 80) timeline.set([5, 128], i - 2);
      timeline[i] = 5;
      timeline[i + 14] = 2;
      u32(timeline, i + 15, 65536);
      u32(timeline, i + 27, 65536);
      u32(timeline, i + 31, x * 20);
      u32(timeline, i + 35, -20);
      u16(timeline, i + 39, 7);
    }
    file.set(media, 19 * 512);
    const doc = await readBinaryFla(new File([file], "synthetic.fla"), "");
    const { scene, bitmap7 } = doc.scene.symbols;
    const image = await createImageBitmap(
      new Blob([Uint8Array.from(atob(bitmap7.bitmap), (c) => c.charCodeAt(0))]),
    );
    const canvas = new OffscreenCanvas(3, 1),
      ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    image.close();
    const pixels = Array.from(ctx.getImageData(0, 0, 3, 1).data);
    const jpeg = new Uint8Array(
      await (await canvas.convertToBlob({ type: "image/jpeg" })).arrayBuffer(),
    );
    const truncated = media.slice();
    u16(truncated, 4, 2);
    u16(truncated, 2, 8);
    const { images, skipped } = await readLegacyBitmaps(
      new Map([
        ["Contents", Uint8Array.from(text("Media 2"))],
        ["Media 1", jpeg],
        ["M 2 456", Uint8Array.of(...jpeg, ...Array(16).fill(0))],
        ["M 3", truncated],
        ["M 4", Uint8Array.of(255, 216)],
        ["M 5", Uint8Array.of(0, 0)],
        ["M 6", media.subarray(0, 31)],
      ]),
    );
    // A compacted directory uses unresolved one-based slots, counting
    // intervening non-image records, with exact media IDs taking priority.
    const palette = new Uint8Array(128);
    palette.set([3, 3, 4, 0, 3, 0, 2, 0]);
    palette.set([2, 0, 255, 0, 0, 255, 255, 255, 0, 0, 1], 25);
    const indices = Uint8Array.of(0, 1, 0, 99, 1, 0, 1, 99);
    const packed = new Uint8Array(
      await new Response(
        new Blob([indices])
          .stream()
          .pipeThrough(new CompressionStream("deflate")),
      ).arrayBuffer(),
    );
    u16(palette, 36, packed.length);
    palette.set(packed, 38);
    const recovered = await readLegacyBitmaps(
      new Map([
        ["Contents", new Uint8Array()],
        ["M 80 30", palette],
        ["M 40 31", Uint8Array.of(3, 4)],
        ["M 91 32", media],
        ["M 4 33", jpeg],
      ]),
    );
    const indexed = recovered.images.get(80);
    const grid = await createImageBitmap(
      new Blob([Uint8Array.from(atob(indexed.bitmap), (c) => c.charCodeAt(0))]),
    );
    canvas.height = 2;
    ctx.drawImage(grid, 0, 0);
    const gridColors = Array.from(ctx.getImageData(0, 0, 3, 2).data).filter(
      (_, i) => !(i % 4),
    );
    grid.close();
    file.fill(0, 1536, 1536 + 4096);
    u16(timeline, 10 + 39, 1);
    const compact = await readBinaryFla(new File([file], "synthetic.fla"), "");
    const invalid = new Uint8Array(44);
    invalid[2] = 5;
    invalid[16] = 2;
    return {
      gridColors,
      mapped: [1, 2, 3, 4, 80].map((id) => recovered.references.get(id) ?? 0),
      compact: compact.scene.symbols.scene.children.map((p) => p.symbol),
      jpegSample: images.get(1).bitmap,
      title: bitmap7.title,
      w: bitmap7.w,
      h: bitmap7.h,
      pixels,
      placements: scene.children.map((p) => [p.symbol, p.x, p.y]),
      jpeg: images.get(1).bitmap === images.get(2).bitmap,
      dimensions: [images.get(1).w, images.get(2).h],
      skipped,
      rejected: [0, 2, 8].map((i) =>
        bitmapPlacement(invalid, i, data(invalid)),
      ),
    };
  });
  // The same JPEG must be recoverable in headless project imports.
  const { readLegacyBitmaps } =
    await import("../../apps/desktop/binary-bitmap.js");
  const headless = await readLegacyBitmaps(
    new Map([
      ["Contents", new Uint8Array()],
      ["Media 3", Buffer.from(result.jpegSample, "base64")],
    ]),
  );
  assert.equal(headless.images.get(3).bitmap, result.jpegSample);
  delete result.jpegSample;
  assert.deepEqual(result, {
    gridColors: [0, 255, 0, 255, 0, 255],
    mapped: [80, 0, 91, 4, 80],
    compact: ["bitmap7", "bitmap7"],
    title: "grid.png",
    w: 3,
    h: 1,
    pixels: [240, 10, 15, 255, 0, 255, 0, 128, 0, 0, 0, 0],
    placements: [
      ["bitmap7", 2, -1],
      ["bitmap7", 10, -1],
    ],
    jpeg: true,
    dimensions: [3, 1],
    skipped: 3,
    rejected: [0, 0, 0],
  });
}

async function checkArchiveStore(page) {
  const result = await page.evaluate(async () => {
    // Use a separate module instance and storage namespace for the test.
    const { saveDraft, restoreDraft } = await import("/archive-store.js#test");
    const key = "test-" + crypto.randomUUID();
    const size = 6 * 1024 * 1024;
    const large = JSON.stringify({ text: "x".repeat(size) });
    const notes = [],
      restored = [];
    const note = (message) => notes.push(message);
    const resume = () =>
      restoreDraft(key, (doc) => restored.push(doc.text.length), note);
    const open = indexedDB.open.bind(indexedDB);
    let abort = false;
    indexedDB.open = (name, version) => {
      if (name !== "as3-studio-draft") return open(name, version);
      const request = open(key, version);
      if (abort)
        request.addEventListener("success", () => {
          const db = request.result;
          const transaction = db.transaction.bind(db);
          db.transaction = (...args) => {
            const tx = transaction(...args);
            queueMicrotask(() => tx.abort());
            return tx;
          };
        });
      return request;
    };
    try {
      saveDraft(key, large, note);
      await resume();
      const marker = localStorage.getItem(key);
      abort = true;
      await resume();
      abort = false;

      // The first resume waits on the transaction. Its completion must
      // not replace the smaller, newer localStorage draft with a marker.
      saveDraft(key, large, note);
      const waiting = resume();
      saveDraft(key, JSON.stringify({ text: "new" }), note);
      await waiting;
      await resume();

      // A newer database version makes the v1 open fail.
      await new Promise((resolve, reject) => {
        const request = open(key, 2);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      });
      saveDraft(key, large, note);
      await resume();
      return { marker, restored, notes };
    } finally {
      delete indexedDB.open;
      localStorage.removeItem(key);
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(key);
        request.onsuccess = resolve;
        request.onerror = () => reject(request.error);
      });
    }
  });
  assert.deepEqual(result, {
    marker: "indexed",
    restored: [6 * 1024 * 1024, 3, 3, 3],
    notes: [
      "Autosave unavailable. Open a saved project.",
      "Browser storage unavailable. Use Save to keep a local copy.",
    ],
  });
}
