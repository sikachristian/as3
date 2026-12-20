import { soundPlayer } from "../audio.js";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { instrument, runtimeFiles } from "../collect.js";
import { serve } from "../../packages/preview/server.js";
import { once } from "node:events";

export async function exercise(coverage) {
  const server = serve().listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    console.log("Chrome", browser.version());
    const errors = [];
    assert.equal((await fetch(origin + "/unknown")).status, 404);
    for (const file of ["", "bundled.html", "index.html"]) {
      const page = await browser.newPage();
      page.on("pageerror", (e) => errors.push(e.message));
      const measured = file === "index.html";
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) {
          errors.push(url.href);
          return route.abort();
        }
        const name = url.pathname.split("/").pop();
        if (measured && runtimeFiles.includes(name))
          return route.fulfill({
            contentType: "text/javascript",
            body: instrument("dist/" + name, "packages/runtime/" + name),
          });
        if (measured && ["app.js", "player.js", "project.js"].includes(name)) {
          const id =
            name === "player.js" ? "packages/runtime/index.js" : "dist/" + name;
          return route.fulfill({
            contentType: "text/javascript",
            body: instrument("dist/" + name, id),
          });
        }
        return route.continue();
      });
      await page.addInitScript(() => {
        window.tones = [];
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (...args) {
          window.tones.push(this.frequency.value);
          return start.apply(this, args);
        };
      });
      await page.goto(origin + "/embed/" + file);
      assert.deepEqual(errors, []);
      const module = file === "bundled.html" ? "./bundle.js" : "./app.js";
      await page.evaluate(async (m) => {
        window.p = (await import(m)).player;
      }, module);
      await page.waitForFunction(() => p.root.ticks >= 4, null, {
        timeout: 3000,
      });
      const state = () =>
        page.evaluate(() => {
          const r = p.root;
          return [
            r.currentFrame,
            r.ticks,
            r.east.currentFrame,
            r.west.currentFrame,
            r.east.hand.currentFrame,
            r.signal.x,
          ];
        });
      const [frame, ticks, east, west, hand, x] = await state();
      assert.deepEqual(
        [frame, east, west, hand, x],
        [
          1,
          (ticks % 24) + 1,
          ((ticks + 6) % 24) + 1,
          (ticks % 12) + 1,
          55 + (ticks % 24) * 3,
        ],
      );
      assert.equal(
        await page.evaluate(
          () =>
            document
              .querySelector("canvas")
              .getContext("2d")
              .getImageData(60, 166, 1, 1).data[0],
        ),
        255,
      );
      await page.getByRole("button", { name: "Depart" }).click();
      await page.waitForFunction(() => p.root.train.x > 48);
      assert((await state())[0] >= 25);
      await page.evaluate(() => p.pause());
      assert.deepEqual(await page.evaluate(() => window.tones), [660]);
      await page.evaluate(() => {
        p.setMuted(true);
        p.setMuted(false);
      });
      const frozen = await state();
      await page.waitForTimeout(100);
      assert.deepEqual(await state(), frozen);
      await page.evaluate((fast) => {
        if (fast) p.root.gotoAndPlay(287);
        p.resume();
      }, file !== "");
      await page.waitForFunction(() => p.root.currentFrame === 288, null, {
        timeout: 20000,
      });
      assert.equal(await page.evaluate(() => p.root.playing), false);
      await page
        .getByRole("button", { name: "Replay" })
        .press("Enter", { timeout: 3000 });
      assert.equal((await state())[0], 1);
      if (measured) {
        await soundPlayer(page);
        await (await import("./audio-cues.js")).checkCueButtons(page);
        await page.evaluate(async () => {
          const { createPlayer } = await import("./player.js");
          const { default: project } = await import("./project.js");
          const container = document.querySelector("main");
          const make = (override = {}) =>
            createPlayer({ container, project: { ...project, ...override } });
          async function fails(fn, re) {
            try {
              await fn();
            } catch (e) {
              if (re.test(e.message)) return;
              throw e;
            }
            throw Error("Expected " + re);
          }
          let Timer, language;
          const isolated = await make({
            link: (bindings) => {
              Timer = bindings.flash.utils.Timer;
              language = bindings.org.apache.royale.utils.Language;
              return project.link(bindings);
            },
          });
          await fails(() => new Timer(-1), /Invalid delay/);
          const {
            Shape,
            GraphicsPathCommand: cmd,
            GraphicsPathWinding: rule,
          } = await import("./player.js");
          const pathShape = new Shape(),
            pen = pathShape.graphics;
          const square = [
            cmd.MOVE_TO,
            cmd.LINE_TO,
            cmd.LINE_TO,
            cmd.LINE_TO,
            cmd.LINE_TO,
          ];
          const both = [...square, ...square];
          const coords = [
            0, 0, 40, 0, 40, 40, 0, 40, 0, 0, 10, 10, 30, 10, 30, 30, 10, 30,
            10, 10,
          ];
          pen.beginFill(0xff0000);
          pen.drawPath(both, coords);
          if (
            !pathShape.hitTestPoint(5, 5, true) ||
            pathShape.hitTestPoint(20, 20, true)
          )
            throw Error("evenOdd hole");
          pen.clear();
          pen.beginFill(0x00ffaa);
          pen.drawPath(both, coords, rule.NON_ZERO);
          if (!pathShape.hitTestPoint(20, 20, true))
            throw Error("nonZero center");
          pen.clear();
          if (pathShape.hitTestPoint(20, 20, true)) throw Error("clear path");
          const overlapping = [
            0, 0, 40, 0, 40, 40, 0, 40, 0, 0, 20, 20, 60, 20, 60, 60, 20, 60,
            20, 20,
          ];
          const pixels = new OffscreenCanvas(64, 64).getContext("2d");
          for (const winding of [rule.EVEN_ODD, rule.NON_ZERO]) {
            pen.clear();
            pen.beginFill(0x113355);
            pen.drawPath(both, overlapping, winding);
            pixels.clearRect(0, 0, 64, 64);
            pen._paint(pixels);
            for (const point of [10, 30, 50]) {
              const expected = point !== 30 || winding === rule.NON_ZERO;
              if (
                !!pixels.getImageData(point, point, 1, 1).data[3] !==
                  expected ||
                pathShape.hitTestPoint(point, point, true) !== expected
              )
                throw Error("overlap winding " + winding);
            }
          }
          pen.clear();
          pen.beginFill(0x332211);
          pen.drawPath(
            [0, 4, 5, 3, 6],
            [99, 99, 0, 0, 99, 99, 40, 0, 40, 40, 20, 40, 10, 40, 0, 30, 0, 0],
          );
          if (!pathShape.hitTestPoint(20, 10, true))
            throw Error("wide and curved path");
          await fails(() => pen.drawPath([1], [0]), /Invalid path/);
          await fails(() => pen.drawPath([9], []), /Invalid path/);
          await fails(() => pen.drawPath([], [], "invalid"), /winding/);
          const Vector = language.synthVector("uint");
          if (Vector !== language.synthVector("uint"))
            throw Error("vector identity");
          await fails(
            () => language.synthVector("UnknownClass"),
            /Unsupported vector/,
          );
          const vector = new Vector();
          vector.push(-1);
          vector.length = 3;
          if (vector[0] !== 4294967295 || vector[2] !== 0)
            throw Error("vector conversion");
          vector.fixed = true;
          vector.length = 3;
          await fails(() => (vector.length = 2), /Fixed/);
          await fails(() => (vector[3] = 9), /bounds/);
          await fails(() => vector[language.CHECK_INDEX](-1), /bounds/);
          await fails(() => vector[language.CHECK_INDEX](1.5), /bounds/);
          await fails(() => (vector[5] = 9), /bounds/);
          if (language.synthVector("int").coerce([3.7])[0] !== 3)
            throw Error("int vector");
          const repeatTimer = new Timer(30, 3);
          const ticks = [];
          repeatTimer.addEventListener("timer", () =>
            ticks.push(repeatTimer.currentCount),
          );
          repeatTimer.addEventListener("timerComplete", () =>
            ticks.push(repeatTimer.running ? "running" : "done"),
          );
          repeatTimer.start();
          repeatTimer.advance(29);
          repeatTimer.start();
          repeatTimer.advance(1);
          repeatTimer.advance(18);
          repeatTimer.stop();
          repeatTimer.start();
          repeatTimer.advance(12);
          if (repeatTimer.currentCount !== 1)
            throw Error("restart reused elapsed time");
          repeatTimer.delay = 20;
          repeatTimer.advance(19);
          if (repeatTimer.currentCount !== 1)
            throw Error("delay change reused elapsed time");
          repeatTimer.advance(1);
          repeatTimer.advance(20);
          if (ticks.join(",") !== "1,2,3,done" || repeatTimer.running)
            throw Error("completion order");
          repeatTimer.reset();
          repeatTimer.start();
          repeatTimer.advance(20);
          if (repeatTimer.currentCount !== 1 || !repeatTimer.running)
            throw Error("reset playback");
          repeatTimer.stop();
          const firstTimer = new Timer(0, 1),
            canceled = new Timer(0, 1);
          firstTimer.addEventListener("timer", () => canceled.stop());
          firstTimer.start();
          canceled.start();
          // A compositor timestamp can predate play() when the player starts mid-frame.
          const raf = window.requestAnimationFrame;
          let initial;
          window.requestAnimationFrame = (cb) => {
            initial = cb;
            return 0;
          };
          isolated.play();
          window.requestAnimationFrame = raf;
          initial(performance.now() - 100);
          await new Promise(requestAnimationFrame);
          if (canceled.currentCount || firstTimer.currentCount !== 1)
            throw Error("timer order");
          const timer = new Timer(100);
          timer.start();
          timer.advance(1);
          if (!timer.running || timer.currentCount !== 0)
            throw Error("timer early");
          timer.advance(100);
          timer.repeatCount = 1;
          if (timer.running) throw Error("repeat cap");
          timer.reset();
          timer.delay = 25;
          if (timer.currentCount !== 0 || timer.delay !== 25)
            throw Error("timer reset");
          timer.start();
          isolated.destroy();
          if (timer.running) throw Error("timer cleanup");
          const bitmapScene = structuredClone(project.scene);
          const swatch = document.createElement("canvas");
          swatch.width = swatch.height = 16;
          swatch.getContext("2d").fillRect(0, 0, 8, 8);
          bitmapScene.symbols.light = {
            frames: 1,
            bitmap: swatch.toDataURL().split(",")[1],
            w: 16,
            h: 16,
          };
          const imagePlayer = await make({ scene: bitmapScene });
          if (
            !imagePlayer.root.signal.hitTestPoint(57, 89, true) ||
            imagePlayer.root.signal.hitTestPoint(66, 98, true)
          )
            throw Error("bitmap alpha");
          imagePlayer.destroy();
          const { contour } = await import("./player.js");
          const rigPlayer = await createPlayer({
            container: document.createElement("div"),
            project: {
              scene: {
                version: 1,
                root: "body",
                fps: 24,
                width: 200,
                height: 200,
                symbols: {
                  body: {
                    frames: 2,
                    children: [
                      {
                        name: "upper",
                        symbol: "bone",
                        ik: { lower: "lower", target: "hand", a: 60, b: 60 },
                      },
                      { name: "lower", symbol: "bone" },
                      {
                        name: "hand",
                        symbol: "bone",
                        keys: { 1: { x: 60, y: 60 }, 2: { x: 180, y: 0 } },
                      },
                    ],
                  },
                  bone: { frames: 1, art: [["rect", 0, 0, 60, 4, "red"]] },
                },
              },
              link: ({ flash }) => flash.display.MovieClip,
            },
          });
          const arm = rigPlayer.root;
          const checkArm = (x, y, angle) => {
            const end = arm.lower.localToGlobal({ x: 60, y: 0 });
            if (
              Math.hypot(end.x - x, end.y - y) > 0.001 ||
              Math.abs(arm.upper.rotation - angle) > 0.001
            )
              throw Error("rig " + JSON.stringify([end, arm.upper.rotation]));
          };
          arm.gotoAndStop(1);
          checkArm(60, 60, 0);
          arm.upper.placement.ik.reverse = true;
          rigPlayer.resize();
          checkArm(60, 60, 90);
          arm.gotoAndStop(2);
          checkArm(120, 0, 0);
          arm.hand.x = 0;
          rigPlayer.resize();
          checkArm(0, 0, 90);
          arm.gotoAndStop(1);
          arm.upper.placement.keys = {
            1: { fk: true, shoulder: 0, flex: 0, tween: true },
            3: { visible: true, fk: true, shoulder: 180, flex: -180 },
          };
          arm.gotoAndStop(2);
          checkArm(60, 60, 90);
          if (Math.hypot(arm.hand.x - 60, arm.hand.y - 60) > 0.001)
            throw Error("FK target");
          const skin = {
            source: "@solid",
            color: "#ff4411",
            width: 24,
            tip: 18,
            softness: 18,
          };
          arm.upper.placement.ik.skin = skin;
          rigPlayer.resize();
          if (
            !arm.upper.hitTestPoint(30, 65, true) ||
            arm.lower.hitTestPoint(30, 61, true) ||
            arm.upper.hitTestPoint(40, 30, true)
          )
            throw Error("bent skin hit");
          rigPlayer.destroy();
          const textureCache = new Map();
          for (const source of ["fabric", "swatch", "swatch"]) {
            const container = document.createElement("div");
            const player = await createPlayer({
              container,
              images: textureCache,
              project: {
                scene: {
                  version: 1,
                  root: "body",
                  fps: 24,
                  width: 160,
                  height: 160,
                  symbols: {
                    body: {
                      frames: 1,
                      children: [
                        {
                          name: "upper",
                          symbol: "bone",
                          x: 20,
                          y: 20,
                          ik: {
                            a: 60,
                            b: 60,
                            lower: "lower",
                            target: "hand",
                            skin: { ...skin, source },
                          },
                        },
                        { name: "lower", symbol: "bone" },
                        { name: "hand", symbol: "bone", x: 80, y: 80 },
                      ],
                    },
                    bone: { frames: 1 },
                    fabric: {
                      frames: 1,
                      w: 120,
                      h: 20,
                      art: [
                        ["rect", 0, 0, 60, 20, "red"],
                        ["rect", 60, 0, 60, 20, "blue"],
                      ],
                    },
                    swatch: bitmapScene.symbols.light,
                  },
                },
                link: ({ flash }) => flash.display.MovieClip,
              },
            });
            const canvas = container.querySelector("canvas").getContext("2d");
            if (!player.root.upper.hitTestPoint(42, 15, true))
              throw Error("texture missing " + source);
            if (source === "fabric") {
              if (
                canvas.getImageData(42, 15, 1, 1).data[0] < 120 ||
                canvas.getImageData(82, 54, 1, 1).data[2] < 120
              )
                throw Error("skin colors");
            } else if (player.root.upper.hitTestPoint(82, 54, true))
              throw Error("skin alpha");
            player.destroy();
          }
          const buttonHost = document.createElement("div");
          buttonHost.style.width = "100px";
          document.body.append(buttonHost);
          const symbolPlayer = await createPlayer({
            container: buttonHost,
            autoplay: true,
            project: {
              scene: {
                version: 1,
                width: 100,
                height: 100,
                fps: 24,
                root: "scene",
                symbols: {
                  scene: {
                    frames: 1,
                    children: [{ name: "press", symbol: "states" }],
                  },
                  states: {
                    frames: 4,
                    stateButton: true,
                    children: [
                      {
                        name: "face",
                        symbol: "box",
                        keys: {
                          1: { x: 0 },
                          2: { x: 5 },
                          3: { x: 10 },
                          4: { x: 20 },
                        },
                      },
                    ],
                  },
                  box: { frames: 1, art: [["rect", 0, 0, 20, 20, "blue"]] },
                },
              },
              link: ({ flash }) => flash.display.MovieClip,
            },
          });
          const node = buttonHost.querySelector("canvas");
          const press = symbolPlayer.root.press;
          const send = (type, buttons = 0, x = 0.3) => {
            const box = node.getBoundingClientRect();
            node.dispatchEvent(
              new MouseEvent(type, {
                buttons,
                detail: 1,
                clientX: box.x + box.width * x,
                clientY: box.y + box.height * 0.1,
              }),
            );
          };
          const activation = buttonHost.querySelector("button");
          const keySignal = (type, key, repeat = false) =>
            activation.dispatchEvent(
              new KeyboardEvent(type, {
                key,
                bubbles: true,
                cancelable: true,
                repeat,
              }),
            );
          let clicks = 0;
          press.addEventListener("click", () => clicks++);
          activation.focus();
          keySignal("keydown", " ");
          if (press.currentFrame !== 3) throw Error("Space press");
          activation.blur();
          if (press.currentFrame !== 1) throw Error("Blur reset");
          keySignal("keydown", "Enter");
          if (keySignal("keydown", "Enter", true))
            throw Error("Repeated activation");
          keySignal("keyup", "Enter");
          keySignal("keydown", "Tab");
          activation.click();
          if (clicks !== 1) throw Error("Keyboard activation");
          if (press.hitTestPoint(4, 4, true) || press.face.x !== 0)
            throw Error("Hit frame leaked");
          send("mousemove");
          symbolPlayer.step();
          if (press.currentFrame !== 2 || press.face.x !== 5)
            throw Error("Over state");
          send("mousedown", 1);
          if (press.currentFrame !== 3 || press.face.x !== 10)
            throw Error("Down state");
          let releases = 0;
          press.addEventListener("releaseOutside", (e) => {
            if (
              e.buttonDown ||
              !e.bubbles ||
              e.cancelable ||
              e.target !== press
            )
              throw Error("Release outside payload");
            releases++;
          });
          send("mouseup", 0, 0.8);
          send("click", 0, 0.8);
          send("mousedown", 1, 0.8);
          send("mouseup");
          send("click");
          if (releases !== 1 || clicks !== 1) throw Error("Cross-target click");
          send("mousedown", 1);
          document.body.dispatchEvent(new MouseEvent("mouseup"));
          if (releases !== 2 || press.currentFrame !== 1)
            throw Error("Offstage mouse release");
          send("mousedown", 1);
          send("mouseup");
          send("click");
          if (releases !== 2 || clicks !== 2) throw Error("Matched click");
          send("mousedown", 1);
          press.enabled = false;
          send("mouseup");
          if (press.currentFrame !== 1 || press.face.x !== 0)
            throw Error("Disabled state");
          activation.dispatchEvent(new MouseEvent("click"));
          if (clicks !== 2 || !activation.disabled)
            throw Error("Disabled activation");
          symbolPlayer.root.removeChild(press);
          symbolPlayer.resize();
          if (!activation.hidden) throw Error("Detached button");
          symbolPlayer.root.addChild(press);
          symbolPlayer.resize();
          if (activation.hidden) throw Error("Reattached button");
          symbolPlayer.destroy();
          buttonHost.remove();
          const morphContainer = document.createElement("div");
          const changing = await createPlayer({
            container: morphContainer,
            project: {
              scene: {
                version: 1,
                root: "main",
                fps: 24,
                width: 100,
                height: 100,
                symbols: {
                  main: {
                    frames: 3,
                    children: [
                      {
                        name: "tile",
                        symbol: "tile",
                        keys: {
                          1: {
                            visible: true,
                            tween: true,
                            shape: { points: contour("rect"), fill: "#ff0000" },
                          },
                          3: {
                            visible: true,
                            shape: {
                              points: contour("ellipse"),
                              fill: "#0000ff",
                            },
                          },
                        },
                      },
                    ],
                  },
                  tile: { frames: 1, w: 100, h: 100, art: [] },
                },
              },
              link: ({ flash }) => flash.display.MovieClip,
            },
          });
          const tile = changing.root.tile;
          if (!tile.hitTestPoint(4, 4, true)) throw Error("square hit");
          changing.root.gotoAndStop(2);
          changing.resize();
          const rgb = morphContainer
            .querySelector("canvas")
            .getContext("2d")
            .getImageData(50, 50, 1, 1).data;
          if (rgb[0] !== 128 || rgb[2] !== 128) throw Error("midpoint color");
          changing.root.gotoAndStop(3);
          if (tile.hitTestPoint(4, 4, true)) throw Error("ellipse hit");
          tile._shape = undefined;
          Object.assign(tile.def, {
            kind: "rect",
            gradient: "linear",
            fill: "#ff0000",
            endColor: "#0000ff",
            angle: 0,
            outline: 4,
            art: [["rect", 0, 0, 100, 100, "#ff0000"]],
          });
          changing.resize();
          const pixel = (x) =>
            morphContainer
              .querySelector("canvas")
              .getContext("2d")
              .getImageData(x, 50, 1, 1).data;
          if (pixel(10)[0] < 210 || pixel(90)[2] < 210 || pixel(0)[0] > 10)
            throw Error("gradient and outline");
          changing.destroy();
          const other = await make();
          const multi = structuredClone(project.scene);
          multi.symbols.station.sceneStarts = {
            1: "Lobby",
            25: "Travel",
            270: "Arrive",
          };
          multi.symbols.station.labels.halt = 282;
          const trip = await make({ scene: multi });
          const doc = trip.root;
          doc.prevScene();
          if (
            doc.currentScene.name !== "Lobby" ||
            doc.currentScene.numFrames !== 24
          )
            throw Error("scene metadata");
          doc.nextScene();
          if (
            doc.currentFrame !== 1 ||
            doc.currentLabel !== "departure" ||
            doc.currentScene.name !== "Travel" ||
            !doc.isPlaying
          )
            throw Error("next scene");
          doc.prevFrame();
          if (doc.currentFrame !== 24) throw Error("back across scene");
          doc.nextFrame();
          doc.gotoAndStop("halt", "Arrive");
          if (
            doc.currentFrame !== 13 ||
            doc.currentFrameLabel !== "halt" ||
            doc.isPlaying ||
            doc.totalFrames !== 288
          )
            throw Error("named scene jump");
          doc.nextScene();
          doc.prevScene();
          doc.gotoAndPlay(8, "Travel");
          if (doc.currentFrame !== 8 || doc.train.x <= 48)
            throw Error("scene offset");
          await fails(() => doc.gotoAndPlay(3, "Missing"), /Unknown scene/);
          await fails(() => doc.gotoAndStop(25, "Lobby"), /Unknown frame/);
          await fails(() => doc.gotoAndStop(0), /Unknown frame/);
          await fails(() => doc.enter(0), /Unknown frame/);
          await fails(() => doc.enter(1.2), /Unknown frame/);
          await fails(() => doc.enter(290), /Unknown frame/);
          trip.destroy();
          const r = other.root;
          for (const [key, binding] of Object.entries(
            r.ROYALE_REFLECTION_INFO().variables(),
          )) {
            if (binding.get_set(r) !== r[key]) throw Error("binding read");
            const copy = {};
            binding.get_set(copy, r[key]);
            if (copy[key] !== r[key]) throw Error("binding write");
          }
          const receiver = {};
          const again = ({ org }) => {
            const { closure } = org.apache.royale.utils.Language;
            const lang = org.apache.royale.utils.Language;
            if (
              !lang.is(0, Number) ||
              !lang.is(false, Boolean) ||
              !lang.is("", String) ||
              !lang.is([], Object) ||
              lang.is(null, Object)
            )
              throw Error("type tests");
            if (
              lang.as(null, Array) !== null ||
              lang.as([1], Array)[0] !== 1 ||
              lang.as({}, Array) !== null
            )
              throw Error("safe cast");
            let rejected = false;
            try {
              lang.as({}, Array, true);
            } catch (e) {
              rejected = e instanceof TypeError;
            }
            if (!rejected) throw Error("strict cast");
            function probe() {
              return this;
            }
            const first = closure(probe, receiver);
            if (first !== closure(probe, receiver) || first() !== receiver)
              throw Error("method identity");
            throw Error("verified closure");
          };
          await fails(() => make({ link: again }), /verified closure/);
          if (!r.ROYALE_REFLECTION_INFO().methods().Main)
            throw Error("reflection");
          await fails(() => make({ scene: { version: 99 } }), /version/);
          await fails(
            () => make({ link: ({ goog }) => goog.require("foo") }),
            /import/,
          );
          await fails(
            () => make({ link: ({ goog }) => goog.provide("foo") }),
            /document/,
          );
          const sync = structuredClone(project.scene);
          const children = sync.symbols.station.children;
          children[1].sync = "loop";
          children[2].sync = "once";
          children[2].show = [2, 288];
          const linked = await make({ scene: sync });
          linked.root.gotoAndStop(30);
          if (
            linked.root.east.currentFrame !== 6 ||
            linked.root.west.currentFrame !== 24 ||
            linked.root.east.isPlaying
          )
            throw Error("sync end");
          linked.root.gotoAndStop(3);
          if (
            linked.root.east.currentFrame !== 3 ||
            linked.root.west.currentFrame !== 8
          )
            throw Error("backward sync");
          linked.destroy();
          // Touch drawing is opt-in and must preserve ordinary mouse input.
          const touchPlayer = await make({
            scene: { ...project.scene, touchDrawing: true },
          });
          const surface = container.lastElementChild.querySelector("canvas");
          if (surface.style.touchAction !== "none") throw Error("touch scrolling");
          const events = [];
          for (const type of ["mouseDown", "mouseMove", "mouseUp", "releaseOutside"])
            touchPlayer.root.addEventListener(type, (e) => events.push(e.type));
          touchPlayer.play();
          const { left, top } = surface.getBoundingClientRect();
          const touch = (type, pointerType = "touch", isPrimary = true) =>
            surface.dispatchEvent(new PointerEvent(type, {
              pointerType, isPrimary, cancelable: true,
              clientX: left + 12, clientY: top + 12,
              buttons: ["pointerdown", "pointermove"].includes(type) ? 1 : 0,
            }));
          touch("pointerdown", "mouse");
          touch("pointerdown", "touch", false);
          if (touch("pointerdown")) throw Error("duplicate compatibility press");
          touch("pointermove");
          touch("pointerup");
          touch("pointerdown");
          touch("pointercancel");
          if (events.join() !== "mouseDown,mouseMove,mouseUp,mouseDown,releaseOutside")
            throw Error("touch sequence " + events);
          touchPlayer.destroy();
          if (!touch("pointerdown")) throw Error("retained touch handler");
          const custom = structuredClone(project.scene);
          custom.symbols.clock.labels = { late: 23, noon: 12 };
          const sample = await make({ scene: custom });
          const clock = sample.root.east;
          clock.gotoAndPlay("noon");
          if (!clock.isPlaying || clock.currentFrameLabel !== "noon")
            throw Error("named playback");
          clock.nextFrame();
          if (
            clock.isPlaying ||
            clock.currentFrameLabel !== null ||
            clock.currentLabel !== "noon"
          )
            throw Error("label carry");
          clock.prevFrame();
          if (clock.currentFrame !== 12 || clock.framesLoaded !== 24)
            throw Error("step back");
          const removed = sample.root.removeChild(sample.root.departButton);
          sample.resize();
          if (removed.button.style.display !== "none") throw Error("detached");
          sample.root.addChild(removed);
          removed.enabled = false;
          sample.resize();
          if (
            !removed.button.disabled ||
            removed.button.style.cursor !== "default"
          )
            throw Error("disabled button");
          removed.enabled = true;
          sample.resize();
          if (removed.button.style.display === "none")
            throw Error("reattached");
          // Timeline buttons can move or change keyboard order off stage.
          // Restore the latest geometry on the first visible frame.
          sample.root.gotoAndStop(2);
          sample.redraw();
          removed.x = 80;
          removed.tabIndex = 7;
          removed.useHandCursor = false;
          sample.redraw();
          if (!removed.button.hidden || removed.button.tabIndex !== 7)
            throw Error("hidden button keyboard state");
          sample.root.gotoAndStop(1);
          sample.redraw();
          if (
            removed.button.hidden ||
            removed.button.style.left !== "10%" ||
            removed.button.style.cursor !== "default"
          )
            throw Error("stale button after backward seek");
          sample.destroy();
          const scene = structuredClone(project.scene);
          scene.symbols.station.art.push(["invalid"]);
          await fails(() => make({ scene }), /artwork/);
          scene.symbols.station.children[0].name = "stop";
          await fails(() => make({ scene }), /Reserved/);
          await fails(() => r.gotoAndPlay("bad"), /Unknown frame/);
          if (r.hasEventListener("missing")) throw Error("unexpected listener");
          r.removeEventListener("click", () => {});
          const handler = () => {
            throw Error("removed listener");
          };
          r.addEventListener("click", () =>
            r.removeEventListener("click", handler),
          );
          r.addEventListener("click", handler);
          r.dispatch({ type: "click" });
          r.frame1 = () => r.gotoAndPlay(1);
          await fails(() => r.gotoAndPlay(1), /Recursive/);
          other.resize();
          p.pause();
          p.root.departButton.button.onclick();
          if (p.root.currentFrame !== 1) throw Error("paused input");
          other.setMuted(true);
          other.play();
          window.other = other;
        });
        await page.waitForFunction(() => other.root.ticks >= 2);
        await page.evaluate(async () => {
          const n = other.root.ticks;
          p.destroy();
          p.destroy();
          await new Promise((resolve) => setTimeout(resolve, 130));
          if (other.root.ticks <= n) throw Error("player isolation");
          other.destroy();
          try {
            other.setMuted(true);
            other.play();
          } catch (e) {
            if (/Destroyed/.test(e.message)) return;
          }
          throw Error("destroy");
        });
        coverage.merge(await page.evaluate(() => window.__coverage__));
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}
