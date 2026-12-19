import assert from "node:assert/strict";
import { get } from "node:http";

export async function checkUncompressed(origin) {
  // A minimal HTTP client sends no Accept-Encoding header.
  const response = await new Promise((resolve, reject) => {
    get(origin + "/player.js", resolve).on("error", reject);
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["content-encoding"], undefined);
  let source = "";
  for await (const chunk of response) source += chunk;
  assert.match(source, /export async function createPlayer/);
}

export async function checkSeek(page) {
  await checkRigSeek(page);
  await checkRotations(page);
  await page.click("#fitTimeline");
  // Selecting a layer rebuilds the fitted grid. Seeking should reuse that grid.
  await page.locator("#rows .track .layerHead > button").first().click();
  const result = await page.evaluate(async () => {
    const { pose, contour } = await import("/player.js");
    const style = { angle: 0, outline: 1, lineColor: "#000000" };
    const solid = { points: contour("rect"), fill: "#000000", style };
    const ramp = {
      ...solid,
      style: { ...style, gradient: "linear", endColor: "#ffffff" },
    };
    const sample = (a, b, n) =>
      pose(
        {
          keys: {
            1: { visible: true, tween: true, shape: a },
            5: { visible: true, shape: b },
          },
        },
        n,
      ).shape.style;
    // Two edits before either mount resolves must leave just the latest player.
    const select = () =>
      document.querySelector("#rows .track .layerHead > button").click();
    select();
    select();
    await new Promise(requestAnimationFrame);
    const canvas = document.querySelector("#art canvas");
    const input = document.querySelector("#frame");
    const rows = [...document.querySelectorAll("#rows .track")];
    const cells = rows.map((row) => row.children[2]);
    input.value = 2;
    input.dispatchEvent(new Event("change"));
    return {
      reused:
        canvas?.isConnected &&
        document.querySelectorAll("#art canvas").length === 1,
      fits: document.querySelector("#rows").scrollLeft === 0,
      moved:
        rows.length > 1 &&
        cells.every(
          (cell) =>
            cell.isConnected &&
            cell.classList.contains("active") &&
            !cell.previousElementSibling.classList.contains("active"),
        ),
      colors: [sample(solid, ramp, 2), sample(ramp, solid, 4)].map((value) => [
        value.gradient,
        value.endColor,
      ]),
    };
  });
  assert.deepEqual(result, {
    reused: true,
    fits: true,
    moved: true,
    colors: [
      ["linear", "#404040"],
      ["linear", "#404040"],
    ],
  });
  await page.click("#fitTimeline");
}

// Switching to FK moves an unkeyed goal. Returning to IK must be independent
// of seek order, even with another chain whose goal has been removed.
async function checkRigSeek(page) {
  const [initial, bent, restored] = await page.evaluate(async () => {
    const { createStagePreview } = await import("/stage-preview.js");
    const doc = await (await fetch("/posing")).json();
    const { scene } = doc;
    const children = scene.symbols[scene.root].children;
    const [arm, other] = children.filter((p) => p.ik);
    other.ik.target = "missingGoal";
    const goal = children.find((p) => p.name === arm.ik.target);
    delete goal.keys;
    arm.track = ["x", 1, 3, arm.x, arm.x + 40, "linear"];
    arm.keys = { 2: { fk: true, shoulder: 45, flex: 30 } };
    const art = document.createElement("div");
    const preview = createStagePreview({
      $: () => art,
      canvasScene: () => structuredClone(scene),
      contextStack: () => [],
      offset: () => 0,
    });
    const output = [];
    for (const frame of [1, 2, 1]) {
      preview.draw({
        doc,
        path: [scene.root],
        frame,
        moving: true,
        images: new Map(),
      });
      await new Promise(requestAnimationFrame);
      const canvas = art.querySelector("canvas");
      const scratch = new OffscreenCanvas(canvas.width, canvas.height);
      const ctx = scratch.getContext("2d");
      ctx.drawImage(canvas, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      output.push([
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", pixels.data)),
      ]);
    }
    preview.dispose();
    return output;
  });
  assert.notDeepEqual(initial, bent);
  assert.deepEqual(initial, restored);
}

// Repeat an angle with different scales, then collide in the same cache slot.
// Every submitted transform must still agree with the full placement matrix.
async function checkRotations(page) {
  const { actual, expected } = await page.evaluate(async () => {
    const { createPlayer, placementMatrix } = await import("/player.js");
    const container = document.createElement("div");
    const scene = {
      version: 1,
      width: 80,
      height: 80,
      fps: 24,
      root: "stage",
      symbols: {
        stage: { frames: 1, children: [{ symbol: "tile", name: "tile" }] },
        tile: { frames: 1, art: [["rect", 0, 0, 12, 6, "#ffffff"]] },
      },
    };
    const player = await createPlayer({
      container,
      project: { scene, link: ({ flash }) => flash.display.MovieClip },
    });
    const ctx = container.querySelector("canvas").getContext("2d");
    const transform = ctx.transform.bind(ctx);
    const actual = [],
      expected = [];
    let submitted;
    ctx.transform = (...args) => {
      submitted = args;
      transform(...args);
    };
    const clip = player.root.tile;
    for (const [i, angle] of [
      12.25, 12.25, 12.75, 268.25, -12.5, 12.25,
    ].entries()) {
      clip.x = 20 + i;
      clip.y = 35 - i;
      clip.rotation = angle;
      clip.scaleX = i % 2 ? -1.25 : 0.75;
      clip.scaleY = 0.5 + i;
      const { a, b, c, d, e, f } = placementMatrix(clip, clip.placement);
      expected.push([a, b, c, d, e, f]);
      player.redraw();
      actual.push(submitted);
    }
    player.destroy();
    return { actual, expected };
  });
  assert.deepEqual(actual, expected);
}
