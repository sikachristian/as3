import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reveal } from "./inspector.js";

export async function checkStylus(page, upload, click, download) {
  const project = {
    name: "Tablet",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
    scene: {
      version: 1,
      width: 240,
      height: 180,
      root: "app",
      fps: 24,
      symbols: {
        app: {
          frames: 2,
          art: [["rect", 0, 0, 240, 180, "#ffffff"]],
          children: [
            {
              name: "clip",
              symbol: "nested",
              x: 220,
              y: 20,
              scaleX: -2,
              scaleY: 0.5,
            },
          ],
        },
        nested: {
          frames: 2,
          w: 100,
          h: 280,
          art: [["rect", 0, 0, 100, 280, "#ffffff"]],
          children: [],
        },
      },
    },
  };
  const save = async () =>
    JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const field = async (name) =>
    reveal(page, page.locator("#properties").getByLabel(name, { exact: true }));
  const pick = async (name, value) => (await field(name)).selectOption(value);
  const original = await page.inputValue("#paint");
  await upload(project);
  await page.getByTitle("clip · 1", { exact: true }).click();
  await (
    await reveal(
      page,
      page.locator("#properties").getByText("Edit in place", { exact: true }),
    )
  ).click();
  await page.click('[data-tool="brush"]');
  await pick("Brush sizing", "stage");
  await pick("Pen pressure", "on");
  await pick("Pen tilt", "on");
  const size = await field("Brush size");
  await size.fill("40");
  await size.press("Tab");
  const color = await field("Brush color");
  await color.fill("#0000ff");
  await color.dispatchEvent("change");
  const pen = await page.context().newCDPSession(page);
  const surface = page.locator("#surface");
  const send = async (type, force, x) => {
    const b = await surface.boundingBox();
    await pen.send("Input.dispatchMouseEvent", {
      type,
      pointerType: "pen",
      button: "left",
      buttons: force ? 1 : 0,
      force,
      x: b.x + (x * b.width) / 240,
      y: b.y + (80 * b.height) / 180,
    });
  };
  try {
    await send("mousePressed", 0.25, 40);
    // Chrome can combine multiple pen samples into one event on a busy frame.
    // A single dispatch must keep the high-pressure vertical intermediate tip.
    const cursor = await surface.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const make = (x, pressure, tiltX, tiltY) =>
        new PointerEvent("pointermove", {
          pointerType: "pen",
          pressure,
          tiltX,
          tiltY,
          clientX: b.left + (x * b.width) / 240,
          clientY: b.top + (80 * b.height) / 180,
        });
      const last = make(140.25, 0.5, 60, 0);
      Object.defineProperty(last, "getCoalescedEvents", {
        value: () => [make(80.25, 1, 0, 60), last],
      });
      el.dispatchEvent(last);
      const rect = document
        .getElementById("brushCursor")
        .getBoundingClientRect();
      return [
        rect.width,
        rect.height,
        rect.left - b.left,
        rect.top - b.top,
      ].map((n) => (n * 240) / b.width);
    });
    await send("mouseReleased", 0, 140);
    for (const [i, value] of [20, 10, 130.25, 75].entries())
      assert.ok(Math.abs(cursor[i] - value) < 0.1, String(cursor));
    const saved = await save();
    const { symbols } = saved.scene;
    const stroke = symbols[symbols.nested.children[0].symbol];
    assert.deepEqual(
      stroke.penSamples.map((p) => p.slice(2)),
      [
        [0.25, 0, 0],
        [1, 0, 60],
        [0.5, 60, 0],
      ],
    );
    assert.ok(Math.abs(stroke.h - 80) < 0.1);
    await upload(saved);
    await click("zoomIn");
    const reopened = await save();
    assert.deepEqual(
      reopened.scene.symbols[symbols.nested.children[0].symbol],
      stroke,
    );
    const expected = [255, 0, 255, 0, 255];
    const pixels = await page.evaluate(async (scene) => {
      const { createPlayer } = await import("/player.js");
      const container = document.createElement("div");
      const player = await createPlayer({
        container,
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      try {
        function sample(canvas) {
          const g = canvas.getContext("2d");
          return [
            [40, 88],
            [80, 96],
            [80, 102],
            [140, 83],
            [140, 88],
          ].map(
            ([x, y]) =>
              g.getImageData(
                (x * canvas.width) / 240,
                (y * canvas.height) / 180,
                1,
                1,
              ).data[0],
          );
        }
        return [
          sample(document.querySelector("#art canvas")),
          sample(container.querySelector("canvas")),
        ];
      } finally {
        player.destroy();
      }
    }, reopened.scene);
    assert.deepEqual(pixels, [expected, expected]);
    await click("zoomIn");
    await page.click('[data-tool="eraser"]');
    await pick("Eraser sizing", "stage");
    await pick("Pen pressure", "on");
    await send("mousePressed", 0.5, 80);
    assert.ok(
      Math.abs(
        (await page
          .locator("#brushCursor")
          .evaluate((el) => el.getBBox().width)) - 12,
      ) < 0.1,
    );
    await send("mouseReleased", 0, 80);
    assert.equal((await save()).eraser.sizing, "stage");
  } finally {
    await pen.detach();
    await page.locator("#paint").evaluate((el, c) => (el.value = c), original);
  }
  await click("projects");
}
