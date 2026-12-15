import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pack } from "../xfl.js";
import { wave } from "../audio.js";

export async function checkAudioBudget(page, upload, click, download) {
  const project = (items) =>
    '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24"><media>' +
    items +
    '</media><timelines><DOMTimeline><layers><DOMLayer><frames><DOMFrame index="0" duration="10" soundName="long.wav"/></frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>';
  const media =
    '<DOMSoundItem name="long.wav" soundDataHRef="cache.dat" format="44kHz 16bit Stereo" sampleCount="3840000"/>';
  // 80 seconds of stereo PCM. Timing comes from the original 48 kHz WAV,
  // not the cache's inaccurate 44 kHz declaration.
  const bytes = Buffer.alloc(44 + 48000 * 4 * 80, 0x21);
  wave().copy(bytes, 0, 0, 44);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(48000, 24);
  bytes.writeUInt32LE(192000, 28);
  bytes.writeUInt16LE(4, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  const archive = pack([
    ["LIBRARY/unreferenced.wav", bytes],
    ["LIBRARY/invalid.wav", Buffer.alloc(8000001)],
    ["bin/cache.dat", bytes.subarray(44)],
    ["LIBRARY/long.wav", bytes],
    ["DOMDocument.xml", project(media + '<DOMSoundItem name="invalid.wav"/>')],
  ]);
  await page.setInputFiles("#file", {
    name: "Sound.fla",
    mimeType: "application/zip",
    buffer: archive,
  });
  const ready = () =>
    page.waitForFunction(() => !document.getElementById("file").disabled);
  await ready();
  await click("audio");
  assert.ok(
    Math.abs(Number(await page.inputValue("#sound-end")) - 80) < 2 / 44100,
  );
  await page.fill("#sound-start", "1.5");
  await click("assignSound");
  const filename = await (await download("save")).path();
  const saved = JSON.parse(await readFile(filename, "utf8"));
  assert.equal(
    saved.scene.sounds.sound1.bytes === bytes.toString("base64"),
    true,
  );
  assert.deepEqual(Object.keys(saved.scene.sounds), ["sound1"]);
  await click("projects");
  await page.setInputFiles("#file", filename);
  await ready();
  await click("audio");
  assert.equal(await page.inputValue("#sound-start"), "1.5");
  assert.ok(
    Math.abs(Number(await page.inputValue("#sound-end")) - 80) < 2 / 44100,
  );
  await page.keyboard.press("Escape");
  await click("projects");
  // Stub declared sizes to exercise aggregate limits without allocating
  // another large recording. Neither ignored member may be opened.
  const status = await page.evaluate(
    async (xml) => {
      const { readFolder } = await import("/xfl.js");
      const files = [
        Object.assign(new Blob([xml]), {
          webkitRelativePath: "Test/DOMDocument.xml",
        }),
      ];
      let reads = 0;
      for (const key of [
        "long",
        "second",
        "ignored",
        ...Array(512)
          .fill(0)
          .map((_, i) => "extra" + i),
      ])
        files.push({
          webkitRelativePath: "Test/LIBRARY/" + key + ".wav",
          size: 16 * 1024 * 1024,
          async arrayBuffer() {
            reads++;
            return new Uint8Array([5, 0, 0, 0]).buffer;
          },
        });
      const original = OfflineAudioContext.prototype.decodeAudioData;
      try {
        let overflow = true;
        OfflineAudioContext.prototype.decodeAudioData = async () => ({
          length: overflow ? 70000000 : 1,
          numberOfChannels: 1,
          getChannelData: () => [0],
          duration: 1,
        });
        const result = await readFolder(files, "");
        const firstReads = reads;
        overflow = false;
        const limited = await readFolder(files, "");
        return [
          firstReads,
          result.legacy.warnings,
          reads - firstReads,
          limited.legacy.warnings,
        ];
      } finally {
        OfflineAudioContext.prototype.decodeAudioData = original;
      }
    },
    project(
      media +
        '<DOMSoundItem name="second.wav"/><DOMSoundItem name="ignored.wav"/>',
    ),
  );
  assert.equal(status[0], 1);
  assert.ok(status[1].some((s) => s.includes("decoded audio")));
  assert.equal(status[2], 2);
  assert.ok(status[3].some((s) => s.includes("32 MiB")));
  assert.ok(status[1].includes("Could not decode long.wav"));
}
