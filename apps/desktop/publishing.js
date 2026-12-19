import { bundle } from "./zip.js";
import { movieAudio, timelineWav } from "./movie-audio.js";
import { sceneList, createPlayer, pose, placementMatrix } from "./player.js";
import { $, note } from "./project-chooser.js";

export function createPublishing(
  session,
  { serializeProject, missingVideo, openProject, canvasScene, download, stop },
) {
  async function saveLegacy(extension) {
    try {
      const { writeXfl } = await import("./xfl-write.js");
      download(
        bundle(
          writeXfl(
            session.doc,
            pose,
            placementMatrix,
            sceneList(session.doc.scene.symbols[session.doc.scene.root]),
          ),
        ),
        extension,
      );
      note(
        "Experimental XFL archive. Rectangles and transforms only. Keep your Studio project.",
      );
    } catch (error) {
      note(error.message);
    }
  }
  $("exportMp4").onclick = quickMovie;
  document.addEventListener("flashERAS-export", () => chooseMovie());
  function quickMovie() {
    return exportMovie(
      1,
      session.scene.symbols[session.scene.root].frames,
      true,
      false,
    );
  }
  function movieRange() {
    const first = $("movieFirst").valueAsNumber;
    if ($("movieRange").value === "end")
      return {
        first,
        count: session.scene.symbols[session.scene.root].frames - first + 1,
      };
    if ($("movieRange").value === "frames")
      return { first, count: $("movieCount").valueAsNumber };
    const ms = Math.round($("movieSeconds").valueAsNumber * 1000);
    let count = Math.ceil((ms * session.scene.fps) / 1000 - 1e-9);
    // A one-centisecond GIF frame is commonly displayed as a tenth of a
    // second. Extend the previous frame instead of flashing a short tail.
    if (
      $("movieFormat").value === "gif" &&
      count > 1 &&
      ms / 10 - Math.round(((count - 1) * 100) / session.scene.fps) < 2
    )
      count--;
    return { first, count, ms };
  }
  function movieSummary() {
    const mode = $("movieRange").value;
    const seconds = $("movieSeconds");
    seconds.parentElement.hidden = seconds.disabled = mode !== "seconds";
    $("movieCount").parentElement.hidden = $("movieCount").disabled =
      mode !== "frames";
    const audio = $("movieFormat").value === "wav";
    const gif = $("movieFormat").value === "gif";
    seconds.min = gif ? 0.02 : 0.001;
    seconds.step = gif ? 0.01 : 0.001;
    const { count, ms } = movieRange();
    $("movieRange").setCustomValidity(
      count > 2000 ? "Use 2,000 frames or fewer." : "",
    );
    $("gifOptions").hidden = !gif;
    $("chromeOption").hidden = audio;
    $("movieSound").parentElement.hidden = audio || gif;
    $("movieRender").textContent = audio
      ? "Export WAV"
      : gif
        ? "Export GIF"
        : "Export video";
    const format = audio
      ? "Stereo · 44.1 kHz · 16-bit PCM"
      : session.scene.width + " × " + session.scene.height;
    const duration = ms
      ? (ms / 1000).toFixed(3)
      : (count / session.scene.fps).toFixed(2);
    $("movieSummary").textContent =
      count > 0
        ? format +
          " · " +
          session.scene.fps +
          " fps · " +
          count +
          " frames · " +
          duration +
          " s"
        : "Choose a valid export range.";
  }
  function chooseMovie(format) {
    $("movieForm").reset();
    if (format === "wav") $("movieFormat").value = "wav";
    const length = session.scene.symbols[session.scene.root].frames;
    $("movieFirst").max = length;
    const [first, last] =
      session.path.length === 1 && session.playbackRange
        ? session.playbackRange
        : [1, length];
    $("movieFirst").value = first;
    $("movieCount").value = last - first + 1;
    $("movieSeconds").value = ((last - first + 1) / session.scene.fps).toFixed(
      3,
    );
    movieSummary();
    $("movieOptions").showModal();
  }
  $("exportMp4").oncontextmenu = (e) => {
    e.preventDefault();
    chooseMovie();
  };
  $("movieFormat").onchange = movieSummary;
  $("movieRange").onchange = movieSummary;
  $("movieFirst").oninput =
    $("movieSeconds").oninput =
    $("movieCount").oninput =
      movieSummary;
  $("movieForm").onsubmit = (event) => {
    event.preventDefault();
    $("movieOptions").close();
    const { first, count, ms } = movieRange();
    const format = $("movieFormat").value;
    if (format !== "wav" && $("chromeRender").checked) {
      if (missingVideo()) return;
      const name = session.doc.name;
      const project = JSON.parse(serializeProject());
      for (const [key, item] of Object.entries(project.scene.symbols)) {
        if (item.videoSource) {
          item.video = session.doc.scene.symbols[key].video;
          delete item.videoSource;
        }
      }
      const job = {
        project,
        first,
        count,
        format,
        ms,
        sound: $("movieSound").checked,
        alpha: $("gifAlpha").checked,
        loop: $("gifLoop").checked,
      };
      note("Rendering in headless Chrome…");
      fetch("/chrome-render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(job),
      })
        .then(async (res) => {
          if (!res.ok) throw Error(await res.text());
          download(await res.blob(), "." + format, name);
          note("Chrome render complete.");
        })
        .catch((error) => note("Chrome export failed. " + error.message));
      return;
    }
    if (format === "gif")
      return exportMovie(
        first,
        count,
        false,
        $("gifAlpha").checked,
        { loop: $("gifLoop").checked },
        ms,
      );
    if (format === "wav") return exportWav(first, count, ms);
    if (format === "webm")
      return renderMovie(first, count, $("movieSound").checked, ms);
    exportMovie(
      first,
      count,
      $("movieSound").checked,
      format === "mov",
      null,
      ms,
    );
  };
  let chromeJob = false;
  async function renderJob({
    project,
    first,
    count,
    format,
    ms,
    sound,
    alpha,
    loop,
  }) {
    chromeJob = true;
    await openProject(project);
    if (missingVideo()) throw Error("Relink missing video before exporting.");
    if (format === "webm") return renderMovie(first, count, sound, ms);
    const gif = format === "gif";
    return exportMovie(
      first,
      count,
      !gif && sound,
      format === "mov" || (gif && alpha),
      gif ? { loop } : null,
      ms,
    );
  }
  async function exportWav(first, count, ms) {
    const name = session.doc.name;
    try {
      note("Mixing WAV audio…");
      const audio = await timelineWav(session.scene, first, count, ms);
      download(audio, ".wav", name);
      note("WAV exported · " + count + " frames · stereo 44.1 kHz.");
    } catch (error) {
      note("WAV export failed. " + error.message);
    }
  }
  async function exportMovie(first, count, sound, alpha, gif, ms) {
    if (missingVideo()) return;
    const copy = canvasScene(true);
    const { width, height, fps } = copy;
    const main = copy.symbols[copy.root];
    const format = gif ? "GIF" : alpha ? "MOV" : "MP4";
    if (alpha && main.art?.[0]?.[0] === "rect") main.art.shift();
    const name = session.doc.name;
    const container = document.createElement("div");
    let player;
    try {
      if (
        Math.max(width, height) > 8192 ||
        width * height > 16777216 ||
        count > 2000 ||
        count * width * height > 2e9 ||
        (ms ? ms / 1000 : count / fps) > 600 ||
        fps > (gif ? 50 : 120)
      )
        throw Error(
          "Reduce the " + format + " length, dimensions or frame rate.",
        );
      const soundScene = { ...copy, sounds: session.scene.sounds };
      note("Preparing " + format + " audio…");
      player = await createPlayer({
        linearExport: true,
        container,
        images: session.images,
        project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
      });
      if (
        container.querySelector("input,textarea,output,button[data-as3-button]")
      )
        throw Error(
          format +
            " needs canvas layers. Use Publish for native text and buttons.",
        );
      const audio = sound
        ? await movieAudio(soundScene, first, count, 44100, ms)
        : new Uint8Array();
      for (let n = 1; n < first; n++) player.step();
      const header = new DataView(new ArrayBuffer(24));
      [width, height, count, audio.length].forEach((n, i) =>
        header.setUint32(i * 4, n),
      );
      header.setFloat64(16, fps);
      const parts = [header, audio];
      let size = 24 + audio.length;
      const tile = document.createElement("canvas");
      tile.width = width;
      tile.height = height;
      const ctx = tile.getContext("2d");
      for (let i = 0; i < count; i++) {
        if (i) player.step();
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(container.querySelector("canvas"), 0, 0, width, height);
        const png = await new Promise((resolve) => tile.toBlob(resolve));
        if (!png || (size += png.size) > 256 * 1024 * 1024)
          throw Error("Reduce the " + format + " render size or duration.");
        parts.push(png);
        note("Rendering " + format + " " + (i + 1) + " / " + count);
      }
      note("Encoding " + format + " with local FFmpeg…");
      const response = await fetch("/export-mp4", {
        method: "POST",
        headers: {
          "X-Video-Format": format,
          "X-GIF-Loop": String(!!gif?.loop),
          ...(ms && { "X-Movie-Milliseconds": String(ms) }),
        },
        body: new Blob(parts, { type: "application/octet-stream" }),
      });
      if (!response.ok) throw Error(await response.text());
      download(await response.blob(), "." + format.toLowerCase(), name);
      note(
        format +
          " exported · " +
          count +
          " frames" +
          (audio.length ? " with stereo sound." : " without sound."),
      );
    } catch (error) {
      if (chromeJob) throw error;
      note(format + " export failed. " + error.message);
    } finally {
      player?.destroy();
    }
  }
  async function renderMovie(first, count, sound, ms) {
    if (missingVideo()) return;
    const copy = canvasScene(true);
    const { width, height, fps } = copy;
    const name = session.doc.name;
    const soundScene = { ...copy, sounds: session.scene.sounds };
    const container = document.createElement("div");
    const player = await createPlayer({
      linearExport: true,
      container,
      images: session.images,
      project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
    });
    const frames = [];
    let encoder, problem;
    try {
      if (
        container.querySelector("input,textarea,output,button[data-as3-button]")
      )
        throw Error(
          "Use Publish for native text and buttons. WebM needs canvas layers.",
        );
      const { encodeOpus, webMovie } = await import("./webm.js");
      const audio = sound
        ? await encodeOpus(
            await movieAudio(soundScene, first, count, 48000, ms),
            ms ? ms / 1000 : count / fps,
          )
        : null;
      for (let n = 1; n < first; n++) player.step();
      encoder = new VideoEncoder({
        error: (e) => (problem = e),
        output: (chunk) => {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          frames.push({
            timestamp: chunk.timestamp,
            key: chunk.type === "key",
            data,
          });
        },
      });
      encoder.configure({
        codec: "vp8",
        width,
        height,
        framerate: fps,
        bitrate: Math.min(
          45000000,
          Math.max(500000, Math.round(width * height * fps * 0.18)),
        ),
      });
      const tile = document.createElement("canvas");
      tile.width = width;
      tile.height = height;
      const context = tile.getContext("2d");
      for (let i = 0; i < count; i++) {
        if (i) player.step();
        context.clearRect(0, 0, width, height);
        context.drawImage(
          container.querySelector("canvas"),
          0,
          0,
          width,
          height,
        );
        const frame = new VideoFrame(tile, {
          timestamp: Math.round((i * 1e6) / fps),
        });
        try {
          encoder.encode(frame, {
            keyFrame: Math.floor(i / fps) !== Math.floor((i - 1) / fps),
          });
        } finally {
          frame.close();
        }
        if (i % 8 === 7) await encoder.flush();
        note("Encoding WebM " + (i + 1) + " / " + count);
      }
      await encoder.flush();
      const file = webMovie(width, height, fps, frames, audio, ms);
      if (file.size > 250000000 || frames.length !== count)
        throw Error("Reduce the video length or dimensions.");
      download(file, ".webm", name);
      note(
        audio
          ? "WebM exported with stereo sound."
          : "WebM exported without sound.",
      );
    } catch (e) {
      const failure = problem ?? e;
      if (chromeJob) throw failure;
      note("WebM export failed. " + failure.message);
    } finally {
      player.destroy();
      if (encoder && encoder.state !== "closed") encoder.close();
    }
  }
  $("atlasOptions").onsubmit = (event) => {
    event.preventDefault();
    $("atlasDialog").close();
    rasterize(false, {
      trim: $("atlasTrim").checked,
      stack: $("atlasStack").checked,
      border: Number($("atlasBorder").value),
      padding: Number($("atlasPadding").value),
      extrude: Number($("atlasExtrude").value),
      packing: $("atlasPacking").value,
    });
  };
  async function rasterize(swf = false, settings = null, createJS = false) {
    if (missingVideo()) return;
    const copy = canvasScene(true);
    const timelineActions = session.doc.actions;
    const { renderSprites } = await import("./sprite-export.js");
    return renderSprites({
      copy,
      timelineActions,
      images: session.images,
      note,
      download,
      swf,
      settings,
      createJS,
    });
  }
  async function exportSvg() {
    stop();
    if (missingVideo()) return;
    const at = session.frame,
      name = session.doc.name;
    try {
      const { svgFrame } = await import("./svg-export.js");
      const { source, warning } = await svgFrame(
        canvasScene(true),
        at,
        session.images,
      );
      download(source, ".svg", name + "-frame-" + at);
      note("SVG exported · Frame " + at + ". " + warning);
    } catch (error) {
      note("SVG export failed. " + error.message);
    }
  }
  return {
    saveLegacy,
    quickMovie,
    chooseMovie,
    renderMovie,
    rasterize,
    exportSvg,
    renderJob,
  };
}
