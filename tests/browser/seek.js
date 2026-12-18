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
    const input = document.querySelector("#frame");
    const rows = [...document.querySelectorAll("#rows .track")];
    const cells = rows.map((row) => row.children[2]);
    input.value = 2;
    input.dispatchEvent(new Event("change"));
    return {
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
    fits: true,
    moved: true,
    colors: [
      ["linear", "#404040"],
      ["linear", "#404040"],
    ],
  });
  await page.click("#fitTimeline");
}
