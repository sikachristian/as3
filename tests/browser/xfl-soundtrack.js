import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { pack } from "../xfl.js";
import { wave } from "../audio.js";

function film(sound) {
  return execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=green:s=32x16:r=10:d=0.4",
    ...(sound
      ? [
          // Leave one Opus packet of lead-in. FFmpeg 5 otherwise shifts the
          // WebM timeline for negative audio timestamps and adds a video frame.
          "-itsoffset",
          "0.020",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=440:duration=" + sound,
          "-c:a",
          "libopus",
        ]
      : []),
    "-c:v",
    "libvpx",
    "-threads",
    "1",
    "-f",
    "webm",
    "pipe:1",
  ]);
}
export async function checkXflSoundtrack(page, upload, click, download) {
  const source = film(0.4),
    silent = film(false);
  const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
  const frame = (i, n, content = "", attrs = "") =>
    `<DOMFrame index="${i}" duration="${n}" ${attrs}><elements>${content}</elements></DOMFrame>`;
  const layer = (frames, attrs = "") =>
    `<DOMLayer ${attrs}><frames>${frames}</frames></DOMLayer>`;
  const video = (name, attrs = "", item = "Film") =>
    `<DOMVideoInstance name="${name}" libraryItemName="${item}" ${attrs}/>`;
  const xml = (
    layers,
    extra = "",
  ) => `<DOMDocument ${ns} frameRate="10" width="64" height="32">
    <media><DOMVideoItem name="Film" href="video.webm"/>${extra}</media>
    <timelines><DOMTimeline><layers>${layers}</layers></DOMTimeline></timelines></DOMDocument>`;
  const doc = xml(
    layer(
      frame(1, 2, video("audible", 'firstFrame="1"')) +
        frame(4, 6, video("repeat", 'loop="loop" firstFrame="1"')) +
        frame(10, 1, video("still", 'loop="single frame"')),
    ) +
      layer(frame(1, 2, video("alias", 'firstFrame="1"', "Copy"))) +
      layer(frame(0, 1, video("hidden")), 'visible="false"') +
      layer(frame(0, 1, video("tooLate", 'firstFrame="8"', "Short"))) +
      layer(frame(0, 1, video("muted", "", "Silent"))) +
      layer(
        '<DOMFrame index="0"><Actionscript><script>stop();</script></Actionscript></DOMFrame>',
      ),
    '<DOMVideoItem name="Copy" href="video.webm"/><DOMVideoItem name="Silent" href="silent.webm"/><DOMVideoItem name="Short" href="short.webm"/>',
  );
  const files = [
    ["DOMDocument.xml", doc],
    ["LIBRARY/video.webm", source],
    ["LIBRARY/silent.webm", silent],
    ["LIBRARY/short.webm", film(0.1)],
  ];
  const option = page.getByLabel("Import XFL video soundtracks", {
    exact: true,
  });
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const open = async () => {
    await page.setInputFiles("#file", {
      name: "Footage.fla",
      mimeType: "application/zip",
      buffer: pack(files),
    });
    await page.waitForFunction(() => !document.getElementById("file").disabled);
    return save();
  };
  assert.equal(await option.isChecked(), false);
  const initial = await open();
  assert.equal(initial.scene.sounds, undefined);
  assert.equal(initial.scene.symbols.scene.cues, undefined);
  await click("projects");
  await option.check();
  const imported = await open();
  assert.deepEqual(imported.actions, {});
  assert.equal(imported.legacy.scripts[0].source, "stop();");
  assert(imported.legacy.warnings.includes("No usable soundtrack for Silent"));
  assert.equal(imported.scene.symbols.video2.video.length, 4);
  const { sounds, symbols } = imported.scene;
  assert.deepEqual(Object.keys(sounds), ["video1Audio", "video3Audio"]);
  assert.equal(
    symbols.scene.children.find((p) => p.symbol === "video3").start,
    4,
  );
  assert.equal(symbols.video1.soundtrack, "video1Audio");
  assert.equal(symbols.video2.soundtrack, undefined);
  const audio = sounds.video1Audio;
  assert.equal(audio.name, "Film.wav");
  const bytes = Buffer.from(audio.bytes, "base64");
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt16LE(22), 2);
  assert.equal(bytes.readUInt32LE(24), 44100);
  assert(audio.duration > 0.39 && audio.duration <= 0.4);
  const cues = symbols.scene.cues;
  assert.deepEqual(Object.keys(cues), ["2", "5"]);
  assert.equal(cues[2].mode, "stream");
  assert.equal(cues[2].id, "video1Audio");
  // Both placements reference the same bytes. Put one stream on frame 2.
  assert.equal(cues[5].plays, 2);
  assert.deepEqual(cues[5].segment, [0.1, 0.7]);
  const audible = await page.evaluate(async (scene) => {
    const { movieAudio } = await import("/movie-audio.js");
    const pcm = await movieAudio(scene);
    return Array.from({ length: 11 }, (_, i) =>
      pcm.subarray((i * 4410 + 500) * 4, (i * 4410 + 3800) * 4).some((v) => v),
    );
  }, imported.scene);
  assert.deepEqual(audible, [
    false,
    true,
    true,
    false,
    true,
    true,
    true,
    true,
    true,
    true,
    false,
  ]);
  await click("projects");
  assert.equal(await option.isChecked(), false);
  await upload(imported);
  assert.deepEqual((await save()).scene.symbols.scene.cues, cues);
  await click("projects");

  const withSound = xml(
    layer(
      frame(0, 3, video("occluded")) +
        frame(4, 2, video("after", 'firstFrame="1"')),
    ) +
      layer(
        frame(
          1,
          1,
          "",
          'soundName="Beat" soundSync="stream" outPoint44="4410"',
        ) +
          frame(4, 1, "", 'soundName="Beat" soundSync="stop"') +
          frame(6, 1, "", 'soundName="Beat" soundLoopMode="loop"'),
      ),
    '<DOMSoundItem name="Beat" href="beat.wav"/>',
  );
  const folder = async (entries) => {
    await page.evaluate(
      async (list) => {
        const transfer = new DataTransfer();
        for (const [name, data] of list) {
          const f = new File(
            [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
            name.split("/").pop(),
          );
          Object.defineProperty(f, "webkitRelativePath", {
            value: "Film/" + name,
          });
          transfer.items.add(f);
        }
        const el = document.getElementById("folderInput");
        el.files = transfer.files;
        await el.onchange({ target: el });
      },
      entries.map(([name, data]) => [
        name,
        Buffer.from(data).toString("base64"),
      ]),
    );
    return save();
  };
  await option.check();
  const active = await folder([
    ["DOMDocument.xml", withSound],
    ["LIBRARY/beat.wav", wave()],
    ["LIBRARY/video.webm", source],
  ]);
  const result = active.scene.symbols.scene.cues;
  assert.equal(result[1], undefined);
  assert.equal(result[2].id, "sound1");
  assert(
    active.legacy.warnings.some((w) =>
      w.startsWith("Kept existing audio over occluded"),
    ),
  );
  assert.equal(result[5][0].mode, "stop");
  assert.equal(result[5][1].start, 0.1);
  assert(Math.abs(result[5][1].end - 0.3) < 1e-6);
  await click("projects");
  assert.equal(await option.isChecked(), false);

  // Supply oversized metadata without allocating a huge WAV. Valid
  // picture data must survive exhaustion of the optional sound budget.
  const limited = await page.evaluate(
    async (xml) => {
      const { readFolder } = await import("/xfl.js");
      const original = window.fetch;
      try {
        const tracks = [{ bytes: { length: 33554424 } }];
        window.fetch = async () => ({
          ok: true,
          json: async () => ({
            video: ["png"],
            w: 1,
            h: 1,
            sound: tracks.shift(),
          }),
        });
        const file = (name, contents) =>
          Object.assign(new Blob([contents]), {
            webkitRelativePath: "Test/" + name,
          });
        return await readFolder(
          [
            file("DOMDocument.xml", xml),
            file("LIBRARY/video.webm", "source"),
            file("LIBRARY/next.webm", "next"),
          ],
          "unused",
          true,
        );
      } finally {
        window.fetch = original;
      }
    },
    xml("", '<DOMVideoItem name="Next" href="next.webm"/>'),
  );
  assert(
    limited.legacy.warnings.includes("Soundtrack exceeds project budget: Film"),
  );
  assert.equal(limited.scene.sounds, undefined);
  assert.equal(limited.scene.symbols.video1.frames, 1);
  assert.equal(limited.scene.symbols.video2.frames, 1);
}
