import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { instrument } from "../collect.js";
import { serve } from "../../packages/preview/server.js";
import { once } from "node:events";

export async function nested(map) {
  const server = serve().listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage();
    const errors = [];
    const messages = [];
    page.on("console", (msg) => messages.push(msg.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/player.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: instrument("dist/player.js", "packages/runtime/index.js"),
      }),
    );
    await page.route("**/index.html", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()).replace(
          "<title>",
          '<meta name="as3-preview"><title>',
        ),
      });
    });
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/index.html",
    );
    await page.evaluate(async () => {
      window.samplePlayer = (await import("./app.js")).player;
    });
    await page.waitForFunction(
      () => samplePlayer.root.signal.scaleY === 2,
      null,
      { timeout: 4000 },
    );
    assert.equal(
      await page.evaluate(() => samplePlayer.root.signal.rotation),
      20,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(
      messages.filter((m) => /^(caught |cleanup |finished )/.test(m)),
      [
        "caught eof empty 2030",
        "cleanup 1",
        "finished 1",
        "cleanup 2",
        "caught arg ArgumentError 12",
        "finished 2",
        "cleanup 3",
        "caught range RangeError 32",
        "finished 3",
        "cleanup 4",
        "caught other TypeError 0",
        "finished 4",
        "cleanup 5",
        "caught arg ArgumentError 0",
        "finished 5",
        "cleanup 6",
        "caught other Error 10",
        "finished 6",
      ],
    );
    assert.ok(
      messages.includes("dispatch Hello Ada 1 true true true false true"),
      "interface dispatch",
    );
    for (const output of [
      "words zero|two||last one|first last zero true",
      "flags false true true 42",
      "fixed 8 1|2|3 2 1|7|3",
      "nested 1,7,3,7,3 3,7 1 3",
      "initial true",
      "types 8 Hi Ada 1 Hi Sam 1",
      "callbacks 2,8,4 7,3 false true",
      "safe 2 1 true 8,4",
      "numeric 2,3,11",
      "extended 2 Hi Sam 1",
    ])
      assert.ok(messages.includes(output), output);
    assert.ok(messages.includes("path true"), "AS3 vector drawing");
    assert.ok(
      messages.includes("packet 17"),
      "AS3 ByteArray round trip and EOF",
    );
    const cities = page.getByRole("combobox", { name: "Cities" });
    const eventLog = () => messages.filter((m) => m.startsWith("cities "));
    await cities.focus();
    await page.keyboard.press("b");
    await page.waitForFunction(
      () => document.querySelector("select").selectedIndex === 1,
      null,
      { timeout: 1800 },
    );
    await cities.selectOption({ label: "Madrid" });
    await page.locator("canvas").focus();
    assert.deepEqual(eventLog(), [
      "cities focusIn",
      "cities Boston BOS false",
      "cities Madrid MAD false",
      "cities focusOut",
    ]);
    await page.evaluate(() => {
      const { root } = samplePlayer;
      const list = root.getChildByName("Cities");
      const provider = list.dataProvider;
      const peer = new list.constructor();
      peer.dataProvider = provider;
      root.addChild(peer);
      samplePlayer.resize();
      if (peer.button.tabIndex !== 0 || peer.length !== 2)
        throw Error("shared list");
      list.selectedIndex = 1;
      provider.addItemAt({ label: "Paris", data: "CDG" }, 0);
      if (
        list.selectedLabel !== "Boston" ||
        list.selectedIndex !== 2 ||
        peer.selectedLabel !== "Madrid"
      )
        throw Error("insert selection");
      list.selectedItem = list.getItemAt(0);
      if (list.value !== "CDG") throw Error("select item");
      provider.replaceItemAt({ label: "Tokyo", data: "HND" }, 0);
      if (list.value !== "HND") throw Error("replace item");
      list.removeItemAt(0);
      if (list.selectedLabel !== "Madrid") throw Error("removed selection");
      const copy = new provider.constructor(provider);
      peer.dataProvider = copy;
      list.removeAll();
      if (list.value !== null || list.selectedLabel !== "" || peer.length !== 2)
        throw Error("empty provider");
      list.labelField = "title";
      list.addItem({ title: "Paris", data: "CDG" });
      list.addItem("Rome");
      if (list.selectedLabel !== "Paris") throw Error("label override");
      list.selectedIndex = 1;
      if (list.selectedLabel !== "Rome") throw Error("primitive label");
      let invalid = 0;
      for (const op of [
        () => provider.getItemAt(-1),
        () => list.getItemAt(2),
        () => provider.addItemAt("a", -1),
        () => list.removeItemAt(2),
      ]) {
        try {
          op();
        } catch (e) {
          if (e instanceof RangeError) invalid++;
        }
      }
      if (invalid !== 4) throw Error("list bounds");
      root.removeChild(peer);
      samplePlayer.resize();
      if (peer.button.isConnected) throw Error("detached list");
      list.enabled = false;
      samplePlayer.resize();
      if (!list.button.disabled) throw Error("disabled list");
    });
    assert.equal(eventLog().length, 4, "programmatic changes are silent");
    const state = await page.evaluate(async () => {
      const { player } = await import("./app.js");
      const { Point, MovieClip, GradientType, Matrix, Graphics } =
        await import("./player.js");
      const { createPlayer } = await import("./player.js");
      let Card, api;
      const stage = await createPlayer({
        container: document.createElement("div"),
        project: {
          scene: {
            version: 1,
            root: "r",
            fps: 24,
            width: 100,
            height: 80,
            symbols: {
              r: { frames: 1 },
              card: {
                frames: 2,
                linkage: "Card",
                children: [{ name: "inside", symbol: "inner" }],
              },
              inner: { frames: 1 },
            },
          },
          link: ({ goog, libraryClass, flash, org }) => {
            const casts = org.apache.royale.utils.Language;
            if (
              casts._int(9.9) !== 9 ||
              casts._uint(-1) !== 4294967295 ||
              casts.string(null) !== null ||
              casts.string(42) !== "42"
            )
              throw Error("Royale casts");
            api = flash;
            goog.provide("Card");
            goog.require("Card");
            Card = libraryClass("card", flash.display.MovieClip);
            return flash.display.MovieClip;
          },
        },
      });
      const simulated = [];
      for (const Type of [
        api.events.AccelerometerEvent,
        api.events.GeolocationEvent,
        api.events.TouchEvent,
      ]) {
        if (new Type("sample").clone().type !== "sample")
          throw Error("sensor clone");
      }
      const accel = new api.sensors.Accelerometer(),
        gps = new api.sensors.Geolocation();
      accel.addEventListener("update", (e) =>
        simulated.push(e.clone().accelerationY),
      );
      gps.addEventListener("update", (e) => simulated.push(e.clone().latitude));
      stage.root.addEventListener("keyUp", (e) => simulated.push(e.keyCode));
      stage.root.addEventListener("touchMove", (e) =>
        simulated.push(e.clone().touchPointID),
      );
      const send = (kind, ...values) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: { as3Simulation: { kind, values } },
          }),
        );
      send("touch", 20, 30);
      send("key", 13);
      send("motion", 0, 1, 0);
      send("location", 22, 33);
      api.ui.Multitouch.inputMode = "touchPoint";
      send("touch", 20, 30);
      if (simulated.join() !== "13,1,22,1,2")
        throw Error("bad simulation " + simulated);
      const one = new Card(),
        two = new Card();
      stage.root.addChild(one);
      one.gotoAndStop(2);
      if (
        one.inside === two.inside ||
        two.currentFrame !== 1 ||
        one.currentFrame !== 2
      )
        throw Error("shared library state");
      stage.destroy();
      const canvas = document.querySelector("canvas");
      canvas.dispatchEvent(
        new MouseEvent("click", { clientX: -10, clientY: -10 }),
      );
      const emblem = player.root.getChildByName("libraryInstance");
      if (emblem.currentFrame !== 2 || emblem.stamp.parent !== emblem)
        throw Error("compiled linkage");
      player.root.removeChild(emblem);
      const badge = player.root.getChildByName("badge");
      if (
        badge.x !== 760 ||
        badge.y !== 320 ||
        badge.stage !== player.root ||
        !badge.hitTestPoint(760, 320, true)
      )
        throw Error("sprite");
      const dot = badge.removeChildAt(0);
      if (dot.stage !== null) throw Error("detached stage");
      badge.addChild(dot);
      const { SimpleButton, Shape } = await import("./player.js");
      const blankButton = player.root.getChildByName("emptyButton");
      if (
        !(blankButton instanceof SimpleButton) ||
        blankButton.hitTestPoint(20, 20, true)
      )
        throw Error("empty button");
      const block = (color, w = 20) => {
        const graphic = new Shape();
        graphic.graphics.beginFill(color);
        graphic.graphics.drawRect(0, 0, w, w);
        return graphic;
      };
      const area = block(0, 40);
      const control = new SimpleButton(
        block(0xff0000),
        block(0x00ff00),
        block(0x0000ff),
        area,
      );
      control.x = 300;
      control.y = 100;
      player.root.addChild(control);
      player.resize();
      const primary = () =>
        Array.from(
          canvas.getContext("2d").getImageData(310, 110, 1, 1).data,
        ).indexOf(255);
      if (
        primary() !== 0 ||
        !control.hitTestPoint(335, 135, true) ||
        control.hitTestPoint(345, 145, true)
      )
        throw Error("up/hit");
      const pointAt = canvas.getBoundingClientRect();
      const overControl = (type, buttons = 0) =>
        canvas.dispatchEvent(
          new MouseEvent(type, {
            buttons,
            clientX: pointAt.left + (335 * pointAt.width) / 800,
            clientY: pointAt.top + (135 * pointAt.height) / 360,
          }),
        );
      overControl("mousemove");
      if (primary() !== 1 || canvas.style.cursor !== "pointer")
        throw Error("over");
      overControl("mousedown", 1);
      if (primary() !== 2) throw Error("down");
      overControl("mouseup");
      control.enabled = false;
      overControl("mousemove");
      if (primary() !== 0 || control.hitTestPoint(310, 110, true))
        throw Error("disabled");
      control.enabled = true;
      control.hitTestState = control;
      if (control.hitTestPoint(310, 110, true)) throw Error("recursive");
      player.root.removeChild(control);
      {
        const { Sprite, InteractiveObject } = await import("./player.js");
        if (
          !(badge instanceof InteractiveObject) ||
          !badge.buttonMode ||
          badge.mouseChildren ||
          badge.useHandCursor
        )
          throw Error("compiled interaction properties");
        const pad = new Sprite(),
          child = new Sprite(),
          zone = new Sprite();
        const boxSprite = (node) => {
          node.graphics.beginFill(0xff3300);
          node.graphics.drawRect(0, 0, 42, 42);
        };
        boxSprite(child);
        boxSprite(zone);
        pad.x = 300;
        pad.y = 100;
        player.root.addChild(pad);
        pad.addChild(child);
        const picks = [];
        pad.addEventListener("click", (e) => picks.push(e.target));
        overControl("click");
        if (picks.pop() !== child) throw Error("child click");
        pad.mouseChildren = false;
        pad.buttonMode = true;
        overControl("click");
        if (picks.pop() !== pad || canvas.style.cursor !== "pointer")
          throw Error("button mode");
        pad.mouseEnabled = false;
        overControl("click");
        pad.mouseChildren = true;
        overControl("click");
        if (picks.pop() !== child || picks.length)
          throw Error("disabled container");
        child.mouseEnabled = false;
        overControl("click");
        if (picks.length || !child.hitTestPoint(335, 135, true))
          throw Error("disabled geometry");
        pad.removeChild(child);
        const artwork = block(0, 42);
        pad.addChild(artwork);
        overControl("click");
        if (picks.length) throw Error("disabled shape");
        pad.mouseEnabled = true;
        pad.useHandCursor = false;
        overControl("click");
        if (picks.pop() !== pad || canvas.style.cursor !== "default")
          throw Error("shape targeting");
        pad.removeChild(artwork);
        zone.visible = false;
        zone.mouseEnabled = false;
        pad.hitArea = zone;
        overControl("click");
        if (picks.pop() !== pad) throw Error("detached hit area");
        player.root.addChild(zone);
        overControl("click");
        zone.x = 300;
        zone.y = 100;
        overControl("click");
        if (picks.pop() !== pad || picks.length) throw Error("global hit area");
        player.root.removeChild(zone);
        player.root.removeChild(pad);
      }
      canvas.dispatchEvent(
        new MouseEvent("click", { clientX: -10, clientY: -10 }),
      );
      const hoverLog = [];
      const train = player.root.east;
      for (const type of [
        "mouseOver",
        "rollOver",
        "mouseOut",
        "rollOut",
        "doubleClick",
        "mouseWheel",
      ])
        train.addEventListener(type, (e) =>
          hoverLog.push([
            e.type,
            e.relatedObject === player.root,
            e.delta,
            e.shiftKey,
          ]),
        );
      const trace = [];
      const record = (e) =>
        trace.push([
          e.type,
          e.target.name,
          Math.round(e.localX),
          Math.round(e.localY),
        ]);
      for (const type of ["mouseDown", "mouseUp", "mouseMove", "click"])
        player.root.addEventListener(type, record);
      const box = canvas.getBoundingClientRect();
      for (const type of ["mousemove", "mousedown", "mouseup", "click"])
        canvas.dispatchEvent(
          new MouseEvent(type, {
            clientX: box.left + (624 * box.width) / 800,
            clientY: box.top + (98 * box.height) / 360,
          }),
        );
      const coords = {
        clientX: box.left + (624 * box.width) / 800,
        clientY: box.top + (98 * box.height) / 360,
      };
      canvas.dispatchEvent(new MouseEvent("dblclick", coords));
      train.doubleClickEnabled = true;
      canvas.dispatchEvent(new MouseEvent("dblclick", coords));
      canvas.dispatchEvent(
        new WheelEvent("wheel", { ...coords, shiftKey: true, deltaY: 80 }),
      );
      canvas.dispatchEvent(
        new MouseEvent("mouseleave", { relatedTarget: canvas.parentNode }),
      );
      canvas.dispatchEvent(new MouseEvent("mouseleave"));
      if (
        JSON.stringify(hoverLog) !==
        JSON.stringify([
          ["rollOver", true, 0, false],
          ["mouseOver", true, 0, false],
          ["doubleClick", false, 0, false],
          ["mouseWheel", false, -1, true],
          ["mouseOut", false, 0, false],
          ["rollOut", false, 0, false],
        ])
      )
        throw Error("mouse transitions " + JSON.stringify(hoverLog));
      player.root.removeEventListener("mouseMove", record);
      const { Rectangle } = await import("./player.js");
      const parentClip = new MovieClip(),
        child = new MovieClip();
      child.startDrag();
      child.stopDrag();
      if (child.mouseX !== 0 || child.mouseY !== 0)
        throw Error("detached mouse");
      parentClip.x = 100;
      parentClip.scaleX = parentClip.scaleY = 2;
      parentClip.addChild(child);
      child.startDrag();
      player.root.addChild(parentClip);
      const moveTo = (x, y) =>
        canvas.dispatchEvent(
          new MouseEvent("mousemove", {
            clientX: box.left + (x * box.width) / 800,
            clientY: box.top + (y * box.height) / 360,
          }),
        );
      const near = (a, b) => Math.abs(a - b) < 1.5;
      const dropZone = new MovieClip(),
        token = new MovieClip();
      dropZone.x = 110;
      dropZone.y = 70;
      const bottom = block(0xff0000, 50),
        top = block(0x0000ff, 20);
      dropZone.addChild(bottom);
      dropZone.addChild(top);
      token.addChild(block(0x00ff00, 20));
      player.root.addChild(dropZone);
      player.root.addChild(token);
      const targets = dropZone.getObjectsUnderPoint(new Point(120, 80));
      if (
        targets.length !== 2 ||
        targets[0] !== bottom ||
        targets[1] !== top ||
        token.dropTarget !== null
      )
        throw Error("stage point order");
      moveTo(-40, -40);
      token.startDrag(true);
      if (token.dropTarget !== null) throw Error("empty drop");
      moveTo(120, 80);
      if (token.dropTarget !== top) throw Error("drop depth");
      top.visible = false;
      moveTo(121, 81);
      token.stopDrag();
      moveTo(300, 200);
      if (token.dropTarget !== bottom) throw Error("retained drop");
      player.root.removeChild(token);
      player.root.removeChild(dropZone);
      moveTo(120, 80);
      if (!near(child.mouseX, 10) || !near(child.mouseY, 40))
        throw Error("local mouse");
      child.startDrag();
      moveTo(160, 100);
      if (!near(child.x, 20) || !near(child.y, 10)) throw Error("offset drag");
      child.stopDrag();
      moveTo(320, 160);
      if (!near(child.x, 20)) throw Error("stopped drag");
      child.startDrag(true, new Rectangle(10, 15, 40, 50));
      if (child.x !== 50 || child.y !== 65) throw Error("bounded snap");
      moveTo(50, 10);
      if (child.x !== 10 || child.y !== 15) throw Error("bounded drag");
      player.root.removeChild(parentClip);
      moveTo(120, 80);
      if (child.x !== 10 || child.y !== 15) throw Error("detached drag");
      player.pause();
      const m = new Matrix(),
        brush = new Graphics();
      m.createBox(2, 3);
      m.translate(3, 4);
      const point = new Point(3, 5);
      const matrixPos = m.transformPoint(point);
      if (
        matrixPos.x !== 9 ||
        matrixPos.y !== 19 ||
        m.deltaTransformPoint(point).y !== 15
      )
        throw Error("matrix transform");
      m.invert();
      if (Math.abs(m.transformPoint(matrixPos).y - 5) > 1e-6)
        throw Error("matrix inverse");
      m.scale(0, 0);
      m.invert();
      if (m.a !== 0) throw Error("singular matrix");
      const colors = [0xff0000, 0x0000ff];
      const stops = [colors, [1, 1], [0, 255]];
      let rejected = 0;
      for (const args of [
        ["repeat", ...stops],
        ["linear", colors, [], []],
        ["linear", colors, [1, 1], []],
        ["linear", [], [], []],
      ])
        try {
          brush.beginGradientFill(...args);
        } catch {
          rejected++;
        }
      if (rejected !== 4) throw Error("gradient validation");
      brush.beginGradientFill("linear", ...stops);
      m.createGradientBox(100, 80);
      brush.beginGradientFill(GradientType.LINEAR, ...stops, m);
      brush.drawRect(0, 0, 100, 80);
      m.createGradientBox(100, 80, 0, 100, 0);
      brush.beginGradientFill(
        GradientType.RADIAL,
        ...stops,
        m,
        "pad",
        "rgb",
        0.4,
      );
      brush.drawRect(100, 0, 100, 80);
      m.identity();
      const surface = new OffscreenCanvas(200, 80).getContext("2d");
      brush._paint(surface);
      const redAt = (x) => surface.getImageData(x, 40, 1, 1).data[0];
      if (
        redAt(5) < 220 ||
        redAt(95) > 30 ||
        redAt(170) < 230 ||
        redAt(102) > 30
      )
        throw Error("gradient transform");
      const { draw } = await import("./player.js");
      surface.clearRect(0, 0, 200, 80);
      draw(surface, [
        "stroke",
        0,
        0,
        [
          [10, 20],
          [190, 20],
        ],
        20,
        "red",
        0,
        "pressure",
        [
          [0.1, 0],
          [1, 0],
        ],
      ]);
      draw(surface, [
        "stroke",
        0,
        0,
        [
          [30, 60],
          [30, 60],
        ],
        16,
        "blue",
        0,
        "brush",
      ]);
      if (
        redAt(0) !== 0 ||
        surface.getImageData(15, 26, 1, 1).data[3] ||
        !surface.getImageData(180, 26, 1, 1).data[3]
      )
        throw Error("pressure stroke");
      const origin = new Point();
      const clip = new MovieClip();
      clip.graphics.beginFill(0);
      clip.graphics.drawCircle(3, 4, 2);
      if (!clip.hitTestPoint(3, 4, true) || clip.hitTestPoint(10, 8))
        throw Error("graphics hit");
      clip.def = { w: 8, h: 10 };
      if (!clip.hitTestPoint(7, 9) || clip.hitTestPoint(9, 9))
        throw Error("bounds");
      clip.def = { w: 8, h: 10, left: -4, top: -5 };
      if (!clip.hitTestPoint(-2, -2) || clip.hitTestPoint(-6, 0))
        throw Error("offset bounds");
      clip.scaleX = 0;
      if (clip.hitTestPoint(0, 0)) throw Error("singular");
      clip.visible = false;
      if (clip.hitTestPoint(0, 0)) throw Error("invisible");
      const pos = new Point(3, 4);
      if (pos.clone().add(origin).subtract(origin).length !== 5)
        throw Error("point math");
      clip.visible = true;
      clip.scaleX = -2;
      clip.placement.pivotX = 3;
      clip.placement.pivotY = 4;
      clip.rotation = 32;
      clip.y = 40;
      if (clip.localToGlobal(pos).subtract(new Point(3, 44)).length > 1e-6)
        throw Error("pivot moved");
      player.root.west.addChild(clip);
      if (
        clip.globalToLocal(clip.localToGlobal(pos)).subtract(pos).length > 1e-6
      )
        throw Error("roundtrip");
      player.root.west.removeChild(clip);
      const { east, west } = player.root;
      const meta = document.createElement("meta");
      meta.name = "as3-preview";
      document.head.append(meta);
      east.gotoAndStop("hold");
      west.gotoAndStop(7);
      player.resize();

      const pixel = Array.from(
        canvas
          .getContext("2d")
          .getImageData(624 * devicePixelRatio, 98 * devicePixelRatio, 1, 1)
          .data,
      );
      const result = [
        trace,
        pixel,
        east.currentFrame,
        east.hand.x,
        east.hand.tip.alpha,
        east.hand.currentFrame,
        west.currentFrame,
        west.hand.x,
        west.hand.currentFrame,
        east.hand.parent === east,
        east.hand.root === player.root,
      ];
      east.graphics.clear();
      east.graphics.lineStyle(0);
      east.graphics.drawCircle(20, 20, 6);
      player.resize();
      if (
        canvas
          .getContext("2d")
          .getImageData(624 * devicePixelRatio, 98 * devicePixelRatio, 1, 1)
          .data[0] === 17
      )
        throw Error("clear");
      const mask = new MovieClip();
      mask.x = 604;
      mask.y = 78;
      player.root.addChild(mask);
      east.mask = mask;
      mask.graphics.beginFill(0x111111);
      mask.graphics.drawRect(-5, -5, 10, 10);
      mask.graphics.endFill();
      mask.graphics.lineStyle(1);
      mask.graphics.drawCircle(8, 8, 1);
      if (!east.hitTestPoint(604, 78, true) || east.hitTestPoint(624, 98, true))
        throw Error("mask pick");
      if (mask.hitTestPoint(604, 78, true)) throw Error("mask selected");
      mask.def.art = [
        ["circle", 0, 0, 10],
        ["ellipse", -12, -12, 20, 20],
        ["rect", -2, -2, 4, 4, "#000", 1],
      ];
      player.resize();
      const sample = (x, y) =>
        canvas
          .getContext("2d")
          .getImageData(x * devicePixelRatio, y * devicePixelRatio, 1, 1)
          .data[0];
      if (sample(760, 320) !== 248) throw Error("add blend");
      badge.blendMode = "normal";
      badge.placement.effect = {
        type: "shadow",
        color: "#ff0000",
        x: 30,
        y: 0,
        radius: 0,
      };
      player.resize();
      if (sample(790, 320) !== 255 || sample(760, 320) !== 238)
        throw Error("shadow");
      badge.placement.effect = { type: "glow", radius: 6, color: "#ff0000" };
      player.resize();
      if (sample(772, 320) <= 10) throw Error("glow");
      badge.placement.effect = { type: "blur", radius: 6 };
      player.resize();
      if (sample(760, 320) >= 238 || sample(772, 320) <= 10)
        throw Error("blur");
      badge.placement.effect = {
        type: "color",
        brightness: 0,
        contrast: 100,
        saturation: 100,
        hue: 0,
      };
      player.resize();
      if (sample(760, 320) !== 0) throw Error("color adjust");
      delete badge.placement.effect;
      badge.blendMode = "multiply";
      const original = devicePixelRatio;
      Object.defineProperty(window, "devicePixelRatio", {
        value: original * 2,
        configurable: true,
      });
      player.resize();
      if (Math.abs(sample(760, 320) - 9) > 1) throw Error("multiply blend");
      Object.defineProperty(window, "devicePixelRatio", {
        value: original,
        configurable: true,
      });
      player.resize();
      if (sample(624, 98) !== 18 || sample(604, 84) !== 214)
        throw Error("mask pixels");
      mask._shown = false;
      player.resize();
      if (sample(604, 84) !== 18) throw Error("mask hidden");
      player.destroy();
      return result;
    });
    assert.deepEqual(state, [
      [
        ["mouseMove", "east", 20, 20],
        ["mouseDown", "east", 20, 20],
        ["mouseUp", "east", 20, 20],
        ["click", "east", 20, 20],
      ],
      [17, 51, 85, 255],
      1,
      36,
      0.75,
      3,
      7,
      52,
      4,
      true,
      true,
    ]);
    const log = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const entries = [];
          window.addEventListener("message", (e) => {
            if (e.data.as3Trace?.startsWith("Uncaught "))
              entries.push(e.data.as3Trace);
            if (entries.length === 3) resolve(entries.sort());
          });
          window.dispatchEvent(
            new ErrorEvent("error", { message: "script failure" }),
          );
          window.dispatchEvent(
            new PromiseRejectionEvent("unhandledrejection", {
              promise: Promise.resolve(),
              reason: "rejection",
            }),
          );
          setTimeout(() => samplePlayer.root.gotoAndStop(287));
        }),
    );
    assert.deepEqual(log, [
      "Uncaught TypeError: frame failure",
      "Uncaught rejection",
      "Uncaught script failure",
    ]);
    assert.deepEqual(errors, ["frame failure"]);
    map.merge(await page.evaluate(() => window.__coverage__));
  } finally {
    await browser.close();
    server.close();
  }
}
