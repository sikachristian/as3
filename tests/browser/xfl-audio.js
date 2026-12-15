import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pack } from "../xfl.js";
import { wave } from "../audio.js";

export async function checkXflAudio(page, upload, click, download) {
  const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
  const layer = (content, attributes = "") =>
    '<DOMLayer name="Beat" ' +
    attributes +
    "><frames>" +
    content +
    "</frames></DOMLayer>";
  const frame = (index, attrs, points = "") =>
    '<DOMFrame index="' +
    index +
    '" ' +
    attrs +
    "><elements/>" +
    points +
    "</DOMFrame>";
  const timeline = (layers) =>
    "<DOMTimeline><layers>" + layers + "</layers></DOMTimeline>";
  const point = (mark, l, r) =>
    '<SoundEnvelopePoint mark44="' +
    mark +
    '" level0="' +
    l +
    '" level1="' +
    r +
    '"/>';
  const envelope = (values) => "<SoundEnvelope>" + values + "</SoundEnvelope>";
  const song = 'soundName="Beat" ';
  const main = layer(
    frame(
      0,
      song +
        'soundSync="stream" soundLoop="2" inPoint44="11025" outPoint44="33075" duration="10"',
      envelope(
        point(0, 32768, 0) + point(22050, 0, 32768) + point(44100, 32768, 0),
      ),
    ) +
      frame(10, song + 'soundSync="stop"') +
      frame(
        11,
        song + 'soundSync="start" soundLoopMode="loop" soundEffect="fade out"',
      ) +
      frame(
        12,
        song + 'soundLoop="32767"',
        envelope('<SoundEnvelopePoint level0="16384" level1="0"/>'),
      ) +
      frame(13, song + 'soundSync="stop" soundLoopMode="loop"') +
      frame(14, song + 'soundSync="bad"') +
      frame(15, song + 'inPoint44="50000"') +
      frame(16, song, envelope(point(1, 0, 0) + point(1, 0, 0))) +
      frame(
        17,
        song,
        envelope(
          Array.from({ length: 7 }, (_, i) => point(i + 1, 1, 1)).join(""),
        ),
      ) +
      frame(18, 'soundName="Lost"'),
  );
  const guide = layer(
    frame(0, 'soundName="Alias" soundEffect="left channel"'),
    'layerType="guide"',
  );
  const doc =
    "<DOMDocument " +
    ns +
    ' frameRate="10"><media><DOMSoundItem name="long.wav"/><DOMSoundItem name="Beat" href="Audio/beat.WAV"/><DOMSoundItem name="Alias" href="Audio/beat.WAV"/><DOMSoundItem name="Tune.mp3"/><DOMSoundItem name="bad.mp3"/><DOMSoundItem name="Lost" sourceExternalFilepath="file:///missing.wav"/></media><symbols><Include href="Clip.xml"/></symbols><timelines>' +
    timeline(guide + main) +
    "</timelines></DOMDocument>";
  const clip =
    "<DOMSymbolItem " +
    ns +
    ' name="Clip"><timeline>' +
    timeline(layer(frame(2, 'soundName="Tune.mp3" soundEffect="fade in"'))) +
    "</timeline></DOMSymbolItem>";
  const audio = wave();
  const mp3 = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", "pipe:0", "-ar", "44100", "-f", "mp3", "pipe:1"],
    { input: audio },
  );
  const files = [
    ["LIBRARY/Tune.mp3", mp3],
    ["LIBRARY/Audio/beat.WAV", audio],
    ["DOMDocument.xml", doc],
    ["LIBRARY/Clip.xml", clip],
    ["LIBRARY/bad.mp3", "not audio"],
    ["ignore.txt", "not XML"],
  ];
  // A recording larger than the audio budget must not displace small
  // clips or cause the whole drawing to be rejected.
  const archive = pack([["LIBRARY/long.wav", Buffer.alloc(16 * 1024 * 1024 + 1)], ...files]);
  const folder = await page.evaluate(
    async (list) => {
      const { readFolder } = await import("/xfl.js");
      const data = list.map(([name, base64]) =>
        Object.assign(
          new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]),
          { webkitRelativePath: "Test/" + name },
        ),
      );
      data.unshift({
        webkitRelativePath: "Test/LIBRARY/long.wav",
        size: 16 * 1024 * 1024 + 1,
      });
      return readFolder(data, "unused");
    },
    files.map(([name, bytes]) => [name, Buffer.from(bytes).toString("base64")]),
  );
  assert.deepEqual(Object.keys(folder.scene.sounds), ["sound1", "sound2"]);
  const asset = folder.scene.sounds.sound1;
  assert.equal(asset.name, "Beat");
  assert.equal(asset.bytes, audio.toString("base64"));
  assert.equal(asset.duration, 1);
  assert.equal(asset.peaks.length, 128);
  assert.ok(Math.max(...asset.peaks) > 0.2);
  const warnings = folder.legacy.warnings;
  assert.ok(warnings.includes("Missing sound: Lost"));
  assert.ok(warnings.includes("Could not decode bad.mp3"));
  assert.equal(
    warnings.filter((m) => m.startsWith("Invalid sound cue")).length,
    4,
  );
  const tracks = folder.scene.symbols.scene.cues;
  const [voice, guideVoice] = tracks[1];
  assert.deepEqual(voice, {
    id: "sound1",
    mode: "stream",
    plays: 2,
    volume: 1,
    start: 0.25,
    end: 0.75,
    layer: "Beat · audio 1",
    envelope: [
      [0, 0.5, 0.5],
      [0.5, 0, 1],
      [1, 0.5, 0.5],
    ],
  });
  assert.equal(guideVoice.guide, true);
  assert.notEqual(voice.layer, guideVoice.layer);
  assert.deepEqual(guideVoice.envelope, [
    [0, 1, 0],
    [1, 1, 0],
  ]);
  assert.equal(tracks[11].mode, "stop");
  assert.equal(tracks[12].mode, "start");
  assert.equal(tracks[12].loop, true);
  assert.deepEqual(tracks[12].envelope, [
    [0, 1, 1],
    [1, 0, 0],
  ]);
  assert.equal(tracks[13].loop, true);
  assert.deepEqual(tracks[13].envelope, [
    [0, 0.5, 0],
    [1, 0.5, 0],
  ]);
  assert.equal(tracks[14].loop, undefined);
  const nested = folder.scene.symbols.clip1.cues[3];
  assert.equal(nested.mode, "event");
  assert.equal(nested.id, "sound2");
  assert.equal(folder.scene.sounds.sound2.bytes, mp3.toString("base64"));
  assert.ok(nested.end > 0.95);
  const level = await page.evaluate(async (scene) => {
    const { movieAudio } = await import("/movie-audio.js");
    const pcm = await movieAudio(scene, 1, 5);
    return pcm.some((value) => value !== 0);
  }, folder.scene);
  assert.equal(level, true);
  assert.deepEqual(nested.envelope, [
    [0, 0, 0],
    [1, 1, 1],
  ]);
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  await page.setInputFiles("#file", {
    name: "Audio.fla",
    mimeType: "application/zip",
    buffer: archive,
  });
  await page.waitForFunction(() => !document.getElementById("file").disabled);
  const opened = await save();
  assert.deepEqual(opened.scene.sounds, folder.scene.sounds);
  assert.deepEqual(opened.scene.symbols.scene.cues, tracks);
  await click("audio");
  assert.equal(await page.inputValue("#sound-mode"), "stream");
  assert.equal(await page.inputValue("#sound-start"), "0.25");
  assert.equal(await page.inputValue("#sound-plays"), "2");
  await page.getByLabel("Left percent 2", { exact: true }).fill("25");
  await click("assignSound");
  const edited = await save();
  assert.equal(edited.scene.symbols.scene.cues[1][0].envelope[1][1], 0.25);
  await click("undo");
  assert.deepEqual((await save()).scene.symbols.scene.cues, tracks);
  await click("projects");
  await upload(edited);
  await click("audio");
  assert.equal(
    await page.getByLabel("Left percent 2", { exact: true }).inputValue(),
    "25",
  );
  await page.keyboard.press("Escape");
  await click("projects");
}
