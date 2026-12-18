import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { cpSync, writeFileSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { instrument } from "../collect.js";

export async function checkLoader(map, build) {
  cpSync("examples/station", "coverage/loader", { recursive: true });
  writeFileSync(
    "coverage/loader/frames/start.as",
    `
import flash.net.URLLoader;
import flash.net.URLRequest;
import flash.net.URLVariables;
import flash.net.URLLoaderDataFormat;
import flash.events.ProgressEvent;
import flash.events.HTTPStatusEvent;
import flash.events.SecurityErrorEvent;
import flash.events.IOErrorEvent;

stop();
var request:URLRequest=new URLRequest("echo?fixed=1");
var params:URLVariables=new URLVariables();
params.city="New York";
request.data=params;
var loader:URLLoader=new URLLoader();
loader.dataFormat=URLLoaderDataFormat.TEXT;
loader.addEventListener(Event.OPEN, began);
loader.addEventListener(ProgressEvent.PROGRESS, amount);
loader.addEventListener(HTTPStatusEvent.HTTP_STATUS, statusReceived);
loader.addEventListener(IOErrorEvent.IO_ERROR, missing);
loader.addEventListener(SecurityErrorEvent.SECURITY_ERROR, denied);
loader.addEventListener(Event.COMPLETE, finished);
function began(e:Event):void {trace("open");}
function amount(e:ProgressEvent):void {trace("progress",e.bytesLoaded,e.bytesTotal);}
function statusReceived(e:HTTPStatusEvent):void {trace("status",e.status);}
function missing(e:IOErrorEvent):void {trace("error",e.text);}
function denied(e:SecurityErrorEvent):void {trace("blocked",e.errorID);}
function finished(e:Event):void {trace("complete",loader.data);}
loader.load(request);
`,
  );
  build(["coverage/loader"]);
  const server = createServer((req, res) => {
    if (req.url === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'unsafe-inline'",
      });
      return res.end("<main></main>");
    }
    if (["/bytes.js", "/motion.js", "/audio-cues.js"].includes(req.url)) {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(instrument("dist" + req.url, "packages/runtime" + req.url));
    }
    if (["/project.js", "/player.js"].includes(req.url)) {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(
        req.url === "/player.js"
          ? instrument("dist/player.js", "packages/runtime/index.js")
          : readFileSync("dist/project.js"),
      );
    }
    if (req.url === "/echo?fixed=1&city=New+York") return res.end("café");
    if (req.url === "/data") return res.end(Buffer.from([0, 128, 255]));
    if (req.url === "/vars")
      return res.end("x=one&x=two&y=hello+world&__proto__=safe");
    if (req.url === "/empty") {
      res.writeHead(204);
      return res.end();
    }
    if (req.url === "/interrupt") {
      res.writeHead(200, { "Content-Length": 100 });
      res.write("start");
      return setTimeout(() => res.destroy(), 40);
    }
    if (req.url === "/slow") return setTimeout(() => res.end("late"), 200);
    if (req.url === "/reset") return res.destroy();
    res.writeHead(404);
    res.end();
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage();
    const messages = [],
      errors = [];
    page.on("console", (m) => {
      if (m.type() === "log") messages.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port);
    const result = await page.evaluate(async () => {
      const { createPlayer } = await import("./player.js");
      const { default: project } = await import("./project.js");
      let flash;
      const player = await createPlayer({
        container: document.querySelector("main"),
        project: {
          ...project,
          link(bindings) {
            flash = bindings.flash;
            return project.link(bindings);
          },
        },
      });
      const { URLLoader, URLRequest, URLVariables } = flash.net;
      const {
        IOErrorEvent,
        SecurityErrorEvent,
        HTTPStatusEvent,
        ProgressEvent,
      } = flash.events;
      const log = [];
      function listen(loader) {
        return new Promise((resolve) => {
          for (const type of ["complete", "ioError", "securityError"])
            loader.addEventListener(type, (e) => {
              if (e.target !== loader) throw Error("Wrong target");
              resolve([e.type, e.errorID, e.text]);
            });
        });
      }
      const binary = new URLLoader(new URLRequest("data"));
      binary.dataFormat = "binary";
      binary.addEventListener("progress", (e) =>
        log.push([e.clone().bytesLoaded, e.clone().bytesTotal, binary.data]),
      );
      binary.addEventListener("httpStatus", (e) => log.push(e.clone().status));
      await listen(binary);
      log.push([
        binary.data.position,
        binary.data.readUnsignedByte(),
        binary.data.readUnsignedByte(),
        binary.data.readUnsignedByte(),
      ]);
      const vars = new URLLoader();
      vars.dataFormat = "variables";
      vars.load(new URLRequest("vars"));
      await listen(vars);
      log.push([
        vars.data.x,
        vars.data.y,
        vars.data.__proto__,
        vars.data instanceof URLVariables,
        vars.data.toString(),
      ]);
      for (const url of [
        "empty",
        "missing",
        "reset",
        "interrupt",
        "data:text/plain,x",
        "https://example.invalid/",
      ]) {
        const loader = new URLLoader(new URLRequest(url));
        const [type, id, text] = await listen(loader);
        log.push([type, id ?? 0, loader.data, !!text]);
      }
      for (const type of ["httpStatus", "open", "progress"]) {
        const loader = new URLLoader(new URLRequest("data"));
        const cancel = new Promise((resolve) =>
          loader.addEventListener(type, () => {
            loader.close();
            resolve();
          }),
        );
        listen(loader).then(() => log.push("unexpected terminal event"));
        await cancel;
      }
      const reset = new URLLoader(new URLRequest("slow"));
      reset.load(new URLRequest("empty"));
      log.push((await listen(reset))[0]);
      const late = new URLLoader(new URLRequest("slow"));
      listen(late).then(() => log.push("late event"));
      const closed = new URLLoader();
      const blank = new URLRequest();
      const post = new URLRequest("data");
      post.method = "POST";
      const bad = new URLLoader();
      bad.dataFormat = "invalid";
      for (const fn of [
        () => closed.close(),
        () => closed.load(blank),
        () => closed.load(post),
        () => bad.load(new URLRequest("data")),
      ]) {
        try {
          fn();
        } catch (e) {
          log.push(e.message);
        }
      }
      log.push([
        new ProgressEvent("p").bytesLoaded,
        new HTTPStatusEvent("h").status,
        new IOErrorEvent("e").clone().errorID,
        new SecurityErrorEvent("s").clone().text,
      ]);
      await new Promise((r) => setTimeout(r, 20));
      player.destroy();
      await new Promise((r) => setTimeout(r, 230));
      return log;
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(messages, [
      "status 200",
      "open",
      "progress 5 5",
      "complete café",
    ]);
    assert.deepEqual(result, [
      200,
      [3, 3, null],
      [0, 0, 128, 255],
      [
        ["one", "two"],
        "hello world",
        "safe",
        true,
        "x=one&x=two&y=hello+world&__proto__=safe",
      ],
      ["complete", 0, "", false],
      ...Array(3).fill(["ioError", 2032, null, true]),
      ...Array(2).fill(["securityError", 2048, null, true]),
      "complete",
      "Invalid stream",
      "Missing request URL",
      "Only GET is supported",
      "Invalid data format",
      [0, 0, 0, ""],
    ]);
    map.merge(await page.evaluate(() => window.__coverage__));
  } finally {
    await browser.close();
    server.close();
  }
}
