import assert from "node:assert/strict";

export async function checkSceneFlow(page) {
  const log = await page.evaluate(async () => {
    const { MovieClip, Sprite, Rectangle, Event, createPlayer } =
      await import("/player.js");
    const frames = [];
    function record() {
      frames.push([
        this.name || "root",
        this.currentScene.name,
        this.currentFrame,
        this.currentLabel,
        this.currentFrameLabel,
      ]);
    }
    class Root extends MovieClip {}
    class Dial extends MovieClip {}
    Root.symbols = new Map([["dial", Dial]]);
    const scripts = (Type, count) => {
      const table = {};
      for (let n = 1; n <= count; n++) {
        table[n] = "frame" + n + ".as";
        Type.prototype["frame" + n] = record;
      }
      return table;
    };
    const scene = {
      version: 1,
      width: 300,
      height: 180,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 6,
          sceneStarts: { 1: "Intro", 4: "Finale" },
          labels: { home: 1, arrive: 5 },
          scripts: scripts(Root, 6),
          children: [{ name: "dial", symbol: "dial" }],
        },
        dial: {
          frames: 3,
          labels: { tick: 1, tock: 3 },
          scripts: scripts(Dial, 3),
        },
      },
    };
    const container = document.createElement("div");
    container.style.cssText =
      "position:fixed;left:20px;top:20px;width:300px;z-index:2147483647";
    document.body.append(container);
    const player = await createPlayer({
      container,
      project: { scene, link: () => Root },
    });
    const { root } = player,
      dial = root.dial;
    root.gotoAndPlay("arrive", "Finale");
    player.step();
    root.gotoAndStop("home", "Intro");
    player.step();
    root.gotoAndStop(1, "Finale");
    player.step();
    dial.stop();

    const token = new Sprite(),
      low = new Sprite(),
      high = new Sprite();
    const box = (clip, name, x, y, w) => {
      clip.name = name;
      clip.x = x;
      clip.y = y;
      clip.graphics.beginFill(0x277ba7);
      clip.graphics.drawRect(0, 0, w, w);
      clip.graphics.endFill();
      dial.addChild(clip);
    };
    Object.assign(dial, {
      x: 160,
      y: 20,
      rotation: 90,
      scaleX: 1.5,
      scaleY: 2,
    });
    box(low, "lower", 36, 20, 44);
    box(high, "upper", 36, 20, 16);
    box(token, "token", 12, 8, 10);
    const events = [];
    for (const clip of [root, dial, token]) {
      for (const capture of [true, false])
        clip.addEventListener(
          "probe",
          (e) => {
            if (clip === token) e.preventDefault();
            events.push([
              e.eventPhase,
              e.target.name,
              e.currentTarget.name || "root",
              e.isDefaultPrevented(),
            ]);
          },
          capture,
        );
    }
    const delivered = token.dispatchEvent(new Event("probe", true, true));
    const start = () => token.startDrag(false, new Rectangle(10, 6, 40, 25));
    const state = () => [
      Math.round(token.x),
      Math.round(token.y),
      token.dropTarget?.name ?? null,
    ];
    const releases = [];
    token.addEventListener("mouseDown", start);
    token.addEventListener("releaseOutside", (e) => {
      token.stopDrag();
      releases.push([
        e.target.name,
        e.buttonDown,
        e.stageX,
        e.stageY,
        ...state(),
      ]);
    });
    window.dragFixture = {
      state,
      releases,
      dispose() {
        player.destroy();
        container.remove();
        delete window.dragFixture;
      },
    };
    player.play();
    return { frames, events, delivered };
  });
  try {
    assert.deepEqual(log.frames, [
      ["dial", "Scene 1", 1, "tick", "tick"],
      ["root", "Intro", 1, "home", "home"],
      ["root", "Finale", 2, "arrive", "arrive"],
      ["root", "Finale", 3, "arrive", null],
      ["dial", "Scene 1", 2, "tick", null],
      ["root", "Intro", 1, "home", "home"],
      ["dial", "Scene 1", 3, "tock", "tock"],
      ["root", "Finale", 1, null, null],
      ["dial", "Scene 1", 1, "tick", "tick"],
    ]);
    assert.equal(log.delivered, false);
    assert.deepEqual(log.events, [
      [1, "token", "root", false],
      [1, "token", "dial", false],
      [2, "token", "token", true],
      [3, "token", "dial", true],
      [3, "token", "root", true],
    ]);
    // Stage is at (20,20). The dial rotates the local axes by 90°.
    const move = (x, y) => page.mouse.move(20 + 160 - 2 * y, 20 + 20 + 1.5 * x);
    const state = () => page.evaluate(() => window.dragFixture.state());
    await move(14, 10);
    await page.mouse.down();
    await move(42, 24);
    assert.deepEqual(await state(), [40, 22, "upper"]);
    await move(64, 34);
    assert.deepEqual(await state(), [50, 31, "lower"]);
    await page.mouse.move(400, 260);
    assert.deepEqual(await state(), [50, 6, null]);
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => window.dragFixture.releases), [
      ["token", false, 380, 240, 50, 6, null],
    ]);
    await move(12, 8);
    assert.deepEqual(await state(), [50, 6, null]);
  } finally {
    await page.evaluate(() => window.dragFixture.dispose());
  }
}
