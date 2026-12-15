import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { pack } from "../xfl.js";
import { wave } from "../audio.js";

export async function checkXflDat(page) {
  const count = 4410;
  const pcm = Buffer.alloc(count * 2);
  for (let i = 0; i < count; i++)
    pcm.writeInt16LE(Math.round(8000 * Math.sin(i * 0.1)), i * 2);
  const stereo = Buffer.concat([pcm, pcm]);
  const mp3 = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-f",
      "s16le",
      "-ar",
      "44100",
      "-ac",
      "1",
      "-i",
      "pipe:0",
      "-id3v2_version",
      "0",
      "-f",
      "mp3",
      "pipe:1",
    ],
    { input: pcm },
  );
  const files = [];
  let items = "";
  const add = (
    name,
    content,
    attrs = 'format="44kHz 16bit Mono" sampleCount="4410"',
    ext = "wav",
  ) => {
    items +=
      '<DOMSoundItem name="' +
      name +
      '" href="' +
      name +
      "." +
      ext +
      '" soundDataHRef="' +
      name +
      '.dat" ' +
      attrs +
      "/>";
    files.push(["bin/" + name + ".dat", content]);
  };
  add("Mono", pcm);
  add("Stereo", stereo, 'format="44kHz 16bit Stereo" sampleCount="4410"');
  const cache = Buffer.concat([mp3, Buffer.alloc(15, 128)]);
  const info =
    'dataLength="' +
    mp3.length +
    '" cachedSampleCount="7" cacheFormat="5kHz 8bit Stereo"';
  add("Tune", cache, info, "mp3");
  add("Source", pcm);
  files.push(["LIBRARY/Source.wav", wave()]);
  for (const [name, attrs] of [
    ["Empty", ""],
    ["MissingRate", 'sampleCount="4410"'],
    ["Zero", 'format="44kHz 16bit Mono" sampleCount="0"'],
    ["Fraction", 'format="44kHz 16bit Mono" sampleCount="1.1"'],
    ["Mismatch", 'format="44kHz 16bit Mono" sampleCount="2"'],
  ])
    add(name, pcm, attrs);
  add("Other", pcm, "", "au");
  add("Broken", pcm, "", "mp3");
  add("Partial", mp3, info, "mp3");
  add("Invalid", Buffer.alloc(cache.length), info, "mp3");
  add(
    "Wrong",
    Buffer.concat([Buffer.from([255, 1]), cache.subarray(2)]),
    info,
    "mp3",
  );
  add("Oversize", pcm);
  add("NoAudio", Buffer.alloc(0));
  const xml =
    '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24"><media>' +
    items +
    '</media><timelines><DOMTimeline><layers><DOMLayer><frames><DOMFrame index="0" duration="10" soundName="Mono"/></frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>';
  files.push(["DOMDocument.xml", xml]);
  const packed = pack(
    files.map(([key, v]) => [
      key,
      key === "bin/Oversize.dat" ? Buffer.alloc(16 * 1024 * 1024 + 1) : v,
      key === "bin/Mono.dat",
    ]),
  );
  const result = await page.evaluate(
    async ({ records, zip }) => {
      const { readFolder, readXfl } = await import("/xfl.js");
      const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
      const archive = await readXfl(new File([bytes(zip)], "Stored.fla"), "");
      const files = records.map(([key, data]) =>
        Object.assign(new Blob([bytes(data)]), {
          webkitRelativePath: "Source/" + key,
        }),
      );
      const ignored = files.find((f) =>
        f.webkitRelativePath.endsWith("/Oversize.dat"),
      );
      Object.defineProperty(ignored, "size", { value: 16 * 1024 * 1024 + 1 });
      for (let i = 0; i < 513; i++)
        files.push({
          webkitRelativePath: "Source/bin/unused" + i + ".dat",
          size: 10,
        });
      const folder = await readFolder(files, "");
      return { archive, folder };
    },
    {
      records: files.map(([name, buffer]) => [
        name,
        Buffer.from(buffer).toString("base64"),
      ]),
      zip: packed.toString("base64"),
    },
  );
  assert.deepEqual(result.archive.scene, result.folder.scene);
  const { scene, legacy } = result.archive;
  assert.ok(legacy.warnings.some((w) => w.includes("44.1 kHz")));
  assert.equal(scene.symbols.scene.cues[1].id, "sound1");
  assert.deepEqual(
    Object.values(scene.sounds).map((a) => a.name),
    ["Mono", "Stereo", "Tune", "Source"],
  );
  for (const [key, ch, raw] of [
    ["sound1", 1, pcm],
    ["sound2", 2, stereo],
  ]) {
    const asset = scene.sounds[key];
    const wav = Buffer.from(asset.bytes, "base64");
    assert.equal(wav.readUInt16LE(22), ch);
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt32LE(40), raw.length);
    assert.deepEqual(wav.subarray(44), raw);
    assert.equal(asset.duration, 0.1);
  }
  assert.equal(scene.sounds.sound3.bytes, mp3.toString("base64"));
  assert.equal(scene.sounds.sound4.bytes, wave().toString("base64"));
}
