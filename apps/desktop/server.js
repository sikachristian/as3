import { publishAudio } from "../../tools/publish-audio.js";
import { importVideo } from "../../tools/import-video.js";
import { fontFiles, families, fontSheet, embeddedFonts } from "./fonts.js";
import { proxyArchive } from "./archive.js";
import { encodeMP4 } from "../../tools/export-mp4.js";
import { generate } from "./agent.js";
import { formatAS3 } from "./format.js";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import * as fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { validateScene } from "../../packages/scene/validate.js";

function example(name) {
  const dir = "examples/" + name;
  const read = (p) => fs.readFileSync(dir + "/" + p, "utf8");
  const scene = JSON.parse(read("project.json"));
  const actions = {};
  for (const [f, file] of Object.entries(scene.symbols[scene.root].scripts))
    actions[f] = read("frames/" + file);
  return { name, scene, actions, main: read("src/Main.as") };
}

async function compile({ scene, main, actions, sources = {}, debug, audioProfiles }) {
  const folder = fs.mkdtempSync(".tools/job-");
  try {
    const root = scene.symbols[scene.root];
    root.scripts = {};
    validateScene(scene);
    if (audioProfiles) await publishAudio(scene, audioProfiles, folder);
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
    for (const path of ["packages", ".tools"])
      fs.symlinkSync(resolve(path), folder + "/" + path);
    const { OPENAI_API_KEY, ...env } = process.env;
    await promisify(execFile)(
      process.execPath,
      [resolve("packages/compiler/build.js"), "project"],
      { cwd: folder, env, timeout: 45000 },
    );
    const fonts = embeddedFonts(scene);
    const player = fs.readFileSync(folder + "/dist/bundle.js");
    const bundle = fonts
      ? Buffer.from("await Promise.all([...document.fonts].map(face=>face.load()));\n" + player).toString("base64")
      : player.toString("base64");
    return (
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; script-src data:; font-src data:; style-src &apos;unsafe-inline&apos;"><title>AS3 player</title>' + fonts + '<body style="margin:0;background:#121419;display:grid;min-height:100vh;place-items:center"><main style="width:min(100vw,' +
      (100 * scene.width) / scene.height +
      'vh)"></main><script type="module" src="data:text/javascript;base64,' +
      bundle +
      '"></script></body></html>'
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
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
      if (req.url === "/examples") {
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify(["station", "form", "ink"].map(example)));
        return;
      }
      if (req.url === "/fonts.css") {
        res.writeHead(200, { "Content-Type": "text/css" }).end(fontSheet);
        return;
      }
      if (req.url === "/fonts.json") {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(families));
        return;
      }
      const files = {
        ...fontFiles,
        "/": "apps/desktop/index.html",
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
        "/airtime": "examples/Air Time.as3studio",
        "/posing": "examples/Pose Lab.as3studio",
        "/reach": "examples/Reach.as3studio",
        "/workspace.css": "apps/desktop/workspace.css",
        "/workspace.js": "apps/desktop/workspace.js",
        "/inter.woff2": "apps/desktop/inter.woff2",
        "/studio.css": "apps/desktop/studio.css",
        "/help.js": "apps/desktop/help.js",
        "/gallery.js": "apps/desktop/gallery.js",
        "/svg-import.js": "apps/desktop/svg-import.js",
        "/svg-export.js": "apps/desktop/svg-export.js",
        "/movie-audio.js": "apps/desktop/movie-audio.js",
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
        "/xfl.js": "apps/desktop/xfl.js",
        "/xfl-timeline.js": "apps/desktop/xfl-timeline.js",
        "/ag-psd.js": "node_modules/ag-psd/dist/bundle.js",
        "/easeljs.min.js": "node_modules/easeljs/lib/easeljs.min.js",
        "/easeljs-license.txt": "node_modules/easeljs/LICENSE.txt",
        "/swf.js": "apps/desktop/swf.js",
        "/figma.js": "apps/desktop/figma.js",
      };
      if (!Object.hasOwn(files, req.url)) {
        res.writeHead(404).end();
        return;
      }
      const path = files[req.url];
      const data = fs.readFileSync(path);
      res
        .writeHead(200, {
          "Content-Type": {
            svg: "image/svg+xml",
            as3studio: "application/json",
            html: "text/html; charset=utf-8",
            css: "text/css",
            txt: "text/plain",
            woff2: "font/woff2",
            js: "text/javascript",
          }[path.split(".").pop()],
        })
        .end(data);
    } catch (error) {
      res
        .writeHead(400, { "Content-Type": "text/plain" })
        .end(error.message.slice(-3500));
    }
  });
  return Object.assign(server, { capability });
}
