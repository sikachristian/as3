import { publishAudio } from "../../tools/publish-audio.js";
import { importVideo } from "../../tools/import-video.js";
import { fontFiles, families, fontSheet, embeddedFonts } from "./fonts.js";
import { proxyArchive } from "./archive.js";
import { encodeMP4 } from "../../tools/export-mp4.js";
import { generate } from "./agent.js";
import { formatAS3 } from "./format.js";
import { brotliCompress, constants, gzip } from "node:zlib";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import * as fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { validateScene } from "../../packages/scene/validate.js";
import { prepareClassic } from "./local-scripts.js";
import { classicBundle } from "../../packages/compiler/classic.js";

function example(name) {
  const dir = "examples/" + name;
  const read = (p) => fs.readFileSync(dir + "/" + p, "utf8");
  const scene = JSON.parse(read("project.json"));
  const actions = {};
  for (const [f, file] of Object.entries(scene.symbols[scene.root].scripts))
    actions[f] = read("frames/" + file);
  return { name, scene, actions, main: read("src/Main.as") };
}

function encodePlayer(scene, player) {
  const fonts = embeddedFonts(scene);
  const bundle = fonts
    ? Buffer.from("await Promise.all([...document.fonts].map(face=>face.load()));\n" + player).toString("base64")
    : player.toString("base64");
  return { fonts, bundle };
}

// Standalone exports and the interactive proof of concept use the same player.
export async function compilePlayer(project) {
  const { scene, main, actions, sources = {}, debug, audioProfiles, actionScriptVersion = 3 } = project;
  const folder = fs.mkdtempSync(join(tmpdir(), "flashERAS-job-"));
  try {
    const root = scene.symbols[scene.root];
    root.scripts = {};
    validateScene(scene);
    if (audioProfiles) await publishAudio(scene, audioProfiles, folder);
    assert([1, 2, 3].includes(actionScriptVersion), "Unknown ActionScript version");
    if (actionScriptVersion !== 3) {
      const local = prepareClassic(project);
      return encodePlayer(scene, await classicBundle(scene, local.actions, actionScriptVersion, local.classes));
    }
    for (const src of [main, ...Object.values(actions)])
      assert(
        typeof src === "string" && !/\binclude\b|\[\s*Embed\b/i.test(src),
        "File inclusion is disabled",
      );
    fs.mkdirSync(folder + "/project/frames", { recursive: true });
    fs.mkdirSync(folder + "/project/src");
    for (const [f, body] of Object.entries(actions)) {
      assert(/^[1-9]\d*$/.test(f) && +f <= root.frames, "Invalid action frame");
      root.scripts[f] = "frame" + f + ".as";
      fs.writeFileSync(folder + "/project/frames/" + root.scripts[f], body);
    }
    if (debug)
      fs.writeFileSync(folder + "/project/debug.json", JSON.stringify(debug));
    fs.writeFileSync(folder + "/project/project.json", JSON.stringify(scene));
    for (const [name, source] of Object.entries(sources)) {
      assert(
        /^[A-Z]\w*$/.test(name) &&
          name !== "Main" &&
          typeof source === "string",
        "Invalid project source",
      );
      fs.writeFileSync(folder + "/project/src/" + name + ".as", source, {
        flag: "wx",
      });
    }
    fs.writeFileSync(folder + "/project/src/Main.as", main);
    const { OPENAI_API_KEY, ...env } = process.env;
    await promisify(execFile)(
      process.execPath,
      [resolve("packages/compiler/build.js"), "project", "--studio"],
      { cwd: folder, env, timeout: 45000, windowsHide: true },
    );
    return encodePlayer(scene, fs.readFileSync(folder + "/dist/bundle.js"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

export async function compile(project) {
  const { scene } = project;
  const { fonts, bundle } = await compilePlayer(project);
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src data:; font-src data:; media-src blob:; style-src &apos;unsafe-inline&apos;"><title>AS3 player</title>' + fonts + '<body style="margin:0;background:#121419;display:grid;min-height:100vh;place-items:center"><main style="width:min(100vw,' +
    (100 * scene.width) / scene.height +
    'vh)"></main><script type="module" src="data:text/javascript;base64,' +
    bundle +
    '"></script></body></html>'
  );
}
const files = {
  ...fontFiles,
  "/flashERAS.svg": "assets/flash-eras/Logo-Dark.svg",
  "/icon.svg": "assets/flash-eras/Icon.svg",
  "/orbit": "examples/Orbit Mixer.as3studio",
  "/pulse": "examples/Pulse Grid.as3studio",
  "/pwa.js": "apps/desktop/pwa.js",
  "/timing": "examples/Timing Lab.as3studio",
  "/workshop": "examples/Symbol workshop.as3studio",
  "/airtime.svg": "apps/desktop/airtime.svg",
  "/pip": "examples/Pip.as3studio",
  "/peek": "examples/Peek.as3studio",
  "/relay": "examples/Relay.as3studio",
  "/switchboard": "examples/Switchboard.as3studio",
  "/cutroom": "examples/Cutroom.as3studio",
  "/cutroom-sample": "demos/cutroom/Studio.cutroom",
  "/petalpost": "examples/Petal Post.as3studio",
  "/clockbloom": "examples/Clockbloom.as3studio",
  "/airtime": "examples/Air Time.as3studio",
  "/posing": "examples/Pose Lab.as3studio",
  "/reach": "examples/Reach.as3studio",
  "/workspace.js": "apps/desktop/workspace.js",
  "/inter.woff2": "apps/desktop/inter.woff2",
  "/help.js": "apps/desktop/help.js",
  "/gallery.js": "apps/desktop/gallery.js",
  "/svg-import.js": "apps/desktop/svg-import.js",
  "/svg-export.js": "apps/desktop/svg-export.js",
  "/movie-audio.js": "apps/desktop/movie-audio.js",
  "/bytes.js": "packages/runtime/bytes.js",
  "/keyframes.js": "packages/runtime/keyframes.js",
  "/tween-guides.js": "packages/runtime/tween-guides.js",
  "/shape-tween.js": "packages/runtime/shape-tween.js",
  "/skin-mesh.js": "packages/runtime/skin-mesh.js",
  "/library-transfer.js": "apps/desktop/library-transfer.js",
  "/library-folders.js": "apps/desktop/library-folders.js",
  "/library-organizer.js": "apps/desktop/library-organizer.js",
  "/library-components.js": "apps/desktop/library-components.js",
  "/outline-geometry.js": "apps/desktop/outline-geometry.js",
  "/text-outlines.js": "apps/desktop/text-outlines.js",
  "/stroke-tools.js": "apps/desktop/stroke-tools.js",
  "/motion.js": "packages/runtime/motion.js",
  "/audio-cues.js": "packages/runtime/audio-cues.js",
  "/zip.js": "apps/desktop/zip.js",
  "/webm.js": "apps/desktop/webm.js",
  "/bitmap-trace.js": "apps/desktop/bitmap-trace.js",
  "/sprite-export.js": "apps/desktop/sprite-export.js",
  "/actions.js": "apps/desktop/actions.js",
  "/media-import.js": "apps/desktop/media-import.js",
  "/xfl-media.js": "apps/desktop/xfl-media.js",
  "/binary-geometry.js": "apps/desktop/binary-geometry.js",
  "/graphics.js": "packages/runtime/graphics.js",
  "/canvas-filters.js": "packages/runtime/canvas-filters.js",
  "/native-controls.js": "packages/runtime/native-controls.js",
  "/clip-timeline.js": "packages/runtime/clip-timeline.js",
  "/list-controls.js": "packages/runtime/list-controls.js",
  "/rectangle.js": "packages/runtime/rectangle.js",
  "/sound-tracks.js": "apps/desktop/sound-tracks.js",
  "/sound-audition.js": "apps/desktop/sound-audition.js",
  "/sound-envelope.js": "apps/desktop/sound-envelope.js",
  "/xfl-shapes.js": "apps/desktop/xfl-shapes.js",
  "/xfl-layers.js": "apps/desktop/xfl-layers.js",
  "/player-audio.js": "packages/runtime/player-audio.js",
  "/player-clock.js": "packages/runtime/player-clock.js",
  "/player-images.js": "packages/runtime/player-images.js",
  "/player-input.js": "packages/runtime/player-input.js",
  "/binary-companion.js": "apps/desktop/binary-companion.js",
  "/binary-media.js": "apps/desktop/binary-media.js",
  "/binary-symbols.js": "apps/desktop/binary-symbols.js",
  "/renderer.js": "packages/runtime/renderer.js",
  "/inspector.js": "apps/desktop/inspector.js",
  "/stage-preview.js": "apps/desktop/stage-preview.js",
  "/events.js": "packages/runtime/events.js",
  "/network.js": "packages/runtime/network.js",
  "/errors.js": "packages/runtime/errors.js",
  "/sound.js": "packages/runtime/sound.js",
  "/devices.js": "packages/runtime/devices.js",
  "/artwork.js": "packages/runtime/artwork.js",
  "/text.js": "packages/runtime/text.js",
  "/media-deck.js": "packages/runtime/media-deck.js",
  "/bindings.js": "packages/runtime/bindings.js",
  "/sound-editor.js": "apps/desktop/sound-editor.js",
  "/motion-curves.js": "apps/desktop/motion-curves.js",
  "/motion-presets.js": "apps/desktop/motion-presets.js",
  "/bitmap-tools.js": "apps/desktop/bitmap-tools.js",
  "/scene-order.js": "apps/desktop/scene-order.js",
  "/video-editor.js": "apps/desktop/video-editor.js",
  "/paint-tools.js": "apps/desktop/paint-tools.js",
  "/pull-tool.js": "apps/desktop/pull-tool.js",
  "/combine-objects.js": "apps/desktop/combine-objects.js",
  "/display-list.js": "packages/runtime/display-list.js",
  "/shape-hints.js": "apps/desktop/shape-hints.js",
  "/pen-tool.js": "apps/desktop/pen-tool.js",
  "/motion-path.js": "apps/desktop/motion-path.js",
  "/gradient-tool.js": "apps/desktop/gradient-tool.js",
  "/width-tool.js": "apps/desktop/width-tool.js",
  "/warp-tool.js": "apps/desktop/warp-tool.js",
  "/frame-ranges.js": "apps/desktop/frame-ranges.js",
  "/layer-tree.js": "apps/desktop/layer-tree.js",
  "/armatures.js": "apps/desktop/armatures.js",
  "/bone-tool.js": "apps/desktop/bone-tool.js",
  "/stage-guides.js": "apps/desktop/stage-guides.js",
  "/timeline-ruler.js": "apps/desktop/timeline-ruler.js",
  "/timeline-playhead.js": "apps/desktop/timeline-playhead.js",
  "/timeline-layers.js": "apps/desktop/timeline-layers.js",
  "/timeline-keys.js": "apps/desktop/timeline-keys.js",
  "/timeline-grid.js": "apps/desktop/timeline-grid.js",
  "/pencil-tool.js": "apps/desktop/pencil-tool.js",
  "/stage-selection.js": "apps/desktop/stage-selection.js",
  "/stage-pointer.js": "apps/desktop/stage-pointer.js",
  "/transform-handles.js": "apps/desktop/transform-handles.js",
  "/project-state.js": "apps/desktop/project-state.js",
  "/project-history.js": "apps/desktop/project-history.js",
  "/project-open.js": "apps/desktop/project-open.js",
  "/project-save.js": "apps/desktop/project-save.js",
  "/publishing.js": "apps/desktop/publishing.js",
  "/library.js": "apps/desktop/library.js",
  "/find-replace.js": "apps/desktop/find-replace.js",
  "/frame-markers.js": "apps/desktop/frame-markers.js",
  "/transport.js": "apps/desktop/transport.js",
  "/video-import.js": "apps/desktop/video-import.js",
  "/project-chooser.js": "apps/desktop/project-chooser.js",
  "/binary-container.js": "apps/desktop/binary-container.js",
  "/binary-records.js": "apps/desktop/binary-records.js",
  "/context-menus.js": "apps/desktop/context-menus.js",
  "/editor-commands.js": "apps/desktop/editor-commands.js",
  "/inspector-appearance.js": "apps/desktop/inspector-appearance.js",
  "/inspector-document.js": "apps/desktop/inspector-document.js",
  "/inspector-instance.js": "apps/desktop/inspector-instance.js",
  "/inspector-rig.js": "apps/desktop/inspector-rig.js",
  "/merge-drawing.js": "apps/desktop/merge-drawing.js",
  "/motion-guides.js": "apps/desktop/motion-guides.js",
  "/primitive-editor.js": "apps/desktop/primitive-editor.js",
  "/property-fields.js": "apps/desktop/property-fields.js",
  "/stage-handles.js": "apps/desktop/stage-handles.js",
  "/swatches.js": "apps/desktop/swatches.js",
  "/symbol-conversion.js": "apps/desktop/symbol-conversion.js",
  "/color-effects.js": "apps/desktop/color-effects.js",
  "/eraser-tool.js": "apps/desktop/eraser-tool.js",
  "/fill-tools.js": "apps/desktop/fill-tools.js",
  "/filter-controls.js": "apps/desktop/filter-controls.js",
  "/motion-templates.js": "apps/desktop/motion-templates.js",
  "/preset-library.js": "apps/desktop/preset-library.js",
  "/xfl-archive.js": "apps/desktop/xfl-archive.js",
  "/xfl-common.js": "apps/desktop/xfl-common.js",
  "/xfl-vectors.js": "apps/desktop/xfl-vectors.js",
  "/xfl-write.js": "apps/desktop/xfl-write.js",
  "/editor.js": "apps/desktop/editor.js",
  "/player.js": "packages/runtime/index.js",
  "/xfl-text.js": "apps/desktop/xfl-text.js",
  "/effects.js": "apps/desktop/effects.js",
  "/xfl-shape.js": "apps/desktop/xfl-shape.js",
  "/primitives.js": "apps/desktop/primitives.js",
  "/import-names.js": "apps/desktop/import-names.js",
  "/preview-frames.js": "apps/desktop/preview-frames.js",
  "/archive-store.js": "apps/desktop/archive-store.js",
  "/binary-actions.js": "apps/desktop/binary-actions.js",
  "/binary-video.js": "apps/desktop/binary-video.js",
  "/binary-text.js": "apps/desktop/binary-text.js",
  "/binary-bitmap.js": "apps/desktop/binary-bitmap.js",
  "/binary-fla.js": "apps/desktop/binary-fla.js",
  "/legacy-actions.js": "apps/desktop/legacy-actions.js",
  "/xfl.js": "apps/desktop/xfl.js",
  "/xfl-timeline.js": "apps/desktop/xfl-timeline.js",
  "/ag-psd.js": "node_modules/ag-psd/dist/bundle.js",
  "/easeljs.min.js": "node_modules/easeljs/lib/easeljs.min.js",
  "/easeljs-license.txt": "node_modules/easeljs/LICENSE.txt",
  "/swf.js": "apps/desktop/swf.js",
  "/swf-preview.js": "apps/desktop/swf-preview.js",
  "/project-files.js": "apps/desktop/project-files.js",
  "/figma.js": "apps/desktop/figma.js",
};

// The preview has an opaque origin. Only the public player runtime can
// be fetched across origins. Never serve an arbitrary path from node_modules.
const ruffle = "node_modules/@ruffle-rs/ruffle/";
for (const file of fs.readdirSync(ruffle))
  if (file === "ruffle.js" || file.endsWith(".wasm"))
    files["/ruffle/" + file] = ruffle + file;

const compress = promisify(gzip);
const brotli = promisify(brotliCompress);

// Only public assets use compression. Keep project data and API replies private.
async function sendAsset(req, res, type, data) {
  res.setHeader("Content-Type", type);
  res.setHeader("Vary", "Accept-Encoding");
  if (type !== "font/woff2" && data.length >= 1024) {
    // Prefer Brotli for browsers that advertise it without a quality penalty.
    const accepted = req.headers["accept-encoding"] ?? "";
    if (/(?:^|,)\s*br\s*(?:,|$)/i.test(accepted)) {
      data = await brotli(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
      res.setHeader("Content-Encoding", "br");
    } else if (/(?:^|,)\s*gzip\s*(?:,|$)/i.test(accepted)) {
      data = await compress(data, { level: 4 });
      res.setHeader("Content-Encoding", "gzip");
    }
  }
  res.end(data);
}

function hasCapability(value, expected) {
  if (typeof value !== "string") return false;
  const supplied = Buffer.from(value),
    capability = Buffer.from(expected);
  return (
    supplied.length === capability.length &&
    timingSafeEqual(supplied, capability)
  );
}
export function studio(config = {}) {
  const capability = randomBytes(32).toString("base64url");
  const server = createServer(async (req, res) => {
    try {
      const host = "127.0.0.1:" + req.socket.localPort;
      assert.equal(req.headers.host, host);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Frame-Options", "DENY");
      if (req.method === "POST") {
        assert.equal(req.headers.origin, "http://" + host);
        assert(
          hasCapability(
            req.headers["x-as3-studio-capability"],
            capability,
          ),
          "Studio capability required",
        );
        if (req.url === "/import-video") {
          assert.equal(req.headers["content-type"], "application/octet-stream");
          assert(+req.headers["content-length"] <= 64 * 1024 * 1024, "Video exceeds 64 MiB");
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const result = await importVideo(
            Buffer.concat(chunks),
            Number(req.headers["x-frame-rate"]),
            req.headers["x-soundtrack"] === "optional" ? "optional" : req.headers["x-soundtrack"] === "true",
          );
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
          return;
        }
        if (req.url === "/export-mp4") {
          assert.equal(req.headers["content-type"], "application/octet-stream");
          assert(
            +req.headers["content-length"] <= 256 * 1024 * 1024,
            "MP4 input exceeds 256 MiB",
          );
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const alpha = req.headers["x-video-format"] === "MOV";
          const gif = req.headers["x-video-format"] === "GIF";
          const movie = await encodeMP4(Buffer.concat(chunks), alpha,
            gif ? {loop: req.headers["x-gif-loop"] === "true"} : null,
            req.headers["x-movie-milliseconds"]);
          res.writeHead(200, { "Content-Type": gif ? "image/gif" : alpha ? "video/quicktime" : "video/mp4" }).end(movie);
          return;
        }
        assert(["/compile", "/assistant", "/format", "/archive", "/chrome-render"].includes(req.url));
        assert.equal(req.headers["content-type"], "application/json");
        // Binary FLA imports include embedded bitmaps and expanded vector paths.
        const limit = req.url === "/archive" ? 128 : ["/compile","/chrome-render"].includes(req.url) ? 96 : 4;
        assert(
          +req.headers["content-length"] <= limit * 1024 * 1024,
          "Project exceeds " + limit + " MiB",
        );
        let body = "";
        for await (const chunk of req.setEncoding("utf8")) body += chunk;
        if (req.url === "/chrome-render") {
          const job = JSON.parse(body);
          validateScene(job.project.scene);
          const {first,count,format,ms} = job;
          assert(["mp4","webm","mov","gif"].includes(format));
          assert(Number.isInteger(first) && first > 0 && first <= job.project.scene.symbols[job.project.scene.root].frames);
          assert(Number.isInteger(count) && count > 0 && count <= 2000);
          assert(ms == null || (Number.isInteger(ms) && ms > 0 && ms <= 600000));
          const {renderInChrome} = await import("./headless.js");
          const bytes = await renderInChrome("http://" + host,job,capability);
          res.writeHead(200, {"Content-Type":"application/octet-stream"}).end(bytes);
          return;
        }
        if (req.url === "/archive") {
          await proxyArchive(body, config?.archive, res);
          return;
        }
        if (req.url === "/format") {
          const formatted = await formatAS3(JSON.parse(body).source);
          res
            .writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
            .end(formatted);
          return;
        }
        if (req.url === "/assistant") {
          const result = await generate(JSON.parse(body), compile, config);
          res
            .writeHead(200, { "Content-Type": "application/json" })
            .end(JSON.stringify(result));
          return;
        }
        const result = await compile(JSON.parse(body));
        res.writeHead(200, { "Content-Type": "text/plain" }).end(result);
        return;
      }
      // Blank documents and imports need the form template. Ink carries a
      // large drawing and is only needed when that example is opened.
      if (req.url === "/starter-projects") {
        await sendAsset(req, res, "application/json", JSON.stringify(["station", "form"].map(example)));
        return;
      }
      if (req.url === "/ink") {
        await sendAsset(req, res, "application/json", JSON.stringify(example("ink")));
        return;
      }
      if (req.url === "/examples") {
        await sendAsset(req, res, "application/json", JSON.stringify(["station", "form", "ink"].map(example)));
        return;
      }
      if (req.url === "/fonts.css") {
        await sendAsset(req, res, "text/css", fontSheet);
        return;
      }
      if (req.url === "/fonts.json") {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(families));
        return;
      }
      if (req.url === "/") {
        // Preserve cascade order without a separate blocking request per stylesheet.
        const [html, ...styles] = await Promise.all(
          ["index.html", "studio.css", "workspace.css", "panels.css", "commands.css", "library-tools.css"]
            .map(file => fs.promises.readFile("apps/desktop/" + file, "utf8")),
        );
        const css = [fontSheet, ...styles].join("\n");
        await sendAsset(req, res, "text/html; charset=utf-8",
          html.replace("<!-- studio styles -->", () => "<style>" + css + "</style>"));
        return;
      }
      if (!Object.hasOwn(files, req.url)) {
        res.writeHead(404).end();
        return;
      }
      const path = files[req.url];
      if (path.startsWith(ruffle))
        res.setHeader("Access-Control-Allow-Origin", "*");
      const data = await fs.promises.readFile(path);
      const type = {
        svg: "image/svg+xml",
        as3studio: "application/json",
        cutroom: "application/octet-stream",
        txt: "text/plain",
        woff2: "font/woff2",
        wasm: "application/wasm",
        js: "text/javascript",
      }[path.split(".").pop()];
      await sendAsset(req, res, type, data);
    } catch (error) {
      res
        .writeHead(400, { "Content-Type": "text/plain" })
        .end(error.message.slice(-3500));
    }
  });
  return Object.assign(server, { capability });
}
