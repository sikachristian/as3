import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { bitmapMovie } from "../../apps/desktop/swf.js";

// A tiny AVM1 movie, generated without an Adobe toolchain. A visible canvas
// alone does not establish that DoAction ran.
function movie(version, compressed) {
  return bitmapMovie(200, 100, 12, [])
    .arrayBuffer()
    .then((data) => {
      const header = Buffer.from(data).subarray(0, 22);
      header[3] = version;
      header.writeUInt16LE(1, 20);
      const msg = Buffer.from("AVM1 version " + version);
      const action = Buffer.from([
        0x96,
        msg.length + 2,
        0,
        0,
        ...msg,
        0,
        0x26,
        0x07,
        0,
      ]);
      const tags = Buffer.from([action.length, 3, ...action, 64, 0, 0, 0]);
      header.writeUInt32LE(header.length + tags.length, 4);
      if (!compressed) return Buffer.concat([header, tags]);
      header[0] = 67;
      return Buffer.concat([
        header.subarray(0, 8),
        deflateSync(Buffer.concat([header.subarray(8), tags])),
      ]);
    });
}
export async function checkSwf(p) {
  const info = (text) =>
    p.locator("#swfInfo").filter({ hasText: text }).waitFor();
  const close = async () => {
    await p.click("#closeSwf");
    await p.waitForSelector("#swfScreen iframe", { state: "detached" });
  };
  async function play(buffer) {
    const event = p.waitForEvent("filechooser");
    await p.click("#playSwf");
    await (
      await event
    ).setFiles({
      name: "movie.swf",
      mimeType: "application/x-shockwave-flash",
      buffer,
    });
  }
  await p.setInputFiles("#swfFile", []);
  await play(Buffer.from("bad"));
  await info("valid FWS");
  await close();
  for (const version of [5, 8]) {
    await play(await movie(version, version === 8));
    await info("AVM1 version " + version);
    assert.equal(
      await p.getAttribute("#swfScreen iframe", "sandbox"),
      "allow-scripts",
    );
    await p.click("#pauseSwf");
    await info("Paused");
    await p.click("#pauseSwf");
    await info("Playing locally");
    await p.click("#restartSwf");
    await info("AVM1 version " + version);
    await close();
  }
  if (process.env.ORIGINAL_SWF) {
    await p.setInputFiles("#swfFile", process.env.ORIGINAL_SWF);
    await info("Playing locally");
    const frame = p.frameLocator("#swfPreview iframe");
    await frame.locator("ruffle-player canvas").first().waitFor();
    await p.click("#pauseSwf");
    await info("Paused");
    await close();
    console.log("Local SWF started, drew a canvas, paused and closed.");
  }
  console.log(
    "SWF playback: generated FWS and CWS AVM1 actions, trace, pause, resume, restart and close passed.",
  );
}
