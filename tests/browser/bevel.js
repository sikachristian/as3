import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { reveal } from "./inspector.js";

export async function checkBevel(page, upload, click, download) {
  const scene = {
    version: 1,
    width: 160,
    height: 100,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 2,
        art: [["rect", 0, 0, 160, 100, "#ffffff"]],
        children: [
          { name: "tile", symbol: "square", x: 20, y: 20 },
          { name: "widget", symbol: "control", x: 90, y: 20 },
        ],
      },
      square: {
        frames: 1,
        kind: "rect",
        w: 40,
        h: 40,
        fill: "#808080",
        art: [["rect", 0, 0, 40, 40, "#808080"]],
      },
      control: { frames: 1, w: 56, h: 24, button: "Test" },
    },
  };
  await upload({
    scene,
    name: "Relief",
    actions: {},
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
  });
  const select = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const prop = page.locator("#properties");
  const input = (label) =>
    reveal(page, prop.getByLabel(label, { exact: true }));
  const action = async (text) =>
    (await reveal(page, prop.getByText(text, { exact: true }))).click();
  const pick = async (label, value) => (await input(label)).selectOption(value);
  const set = async (label, value) => {
    const control = await input(label);
    await control.fill(String(value));
    await control.dispatchEvent("change");
  };
  const pixels = (canvas = page.locator("#art canvas").last()) =>
    canvas.evaluate((c) => {
      const g = c.getContext("2d");
      return [18, 21, 40, 58, 61].map((x) =>
        Array.from(g.getImageData(x, 40, 1, 1).data).slice(0, 3),
      );
    });
  const white = [255, 255, 255],
    base = [128, 128, 128],
    black = [0, 0, 0];
  await select("tile");
  // With zero vertical radius only the left/right edges may soften.
  const axes = () => page.locator("#art canvas").last().evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    return [[17,40],[40,17]].map(([x,y]) => ctx.getImageData(x,y,1,1).data[0]);
  });
  await pick("Effect", "blur");
  await action("Separate blur axes");
  await set("Softness X", 5);
  await set("Softness Y", 0);
  const horizontal = await axes();
  assert(horizontal[0] < 255 && horizontal[1] === 255);
  await set("Softness X", 0);
  await set("Softness Y", 5);
  assert.deepEqual(await axes(), horizontal.reverse());
  const separate = JSON.parse(await readFile(await (await download("save")).path(), "utf8"));
  const [unlinked] = separate.scene.symbols.app.children[0].effect;
  assert.deepEqual([unlinked.radius,unlinked.radiusY],[0,5]);
  await action("Link blur axes");
  for (const type of ["shadow","glow"]) {
    await pick("Effect", type);
    if (type === "shadow") {
      await set("Offset X", 0);
      await set("Offset Y", 0);
    }
    await set("Effect color", "#000000");
    await action("Separate blur axes");
    await set("Softness Y", 0);
    const shadow = await axes();
    assert(shadow[0] < 255 && shadow[1] === 255);
  }
  await pick("Effect", "shadow");
  await set("Effect color","#000000");
  await set("Softness",0);
  await set("Offset X",10);
  await set("Offset Y",0);
  await set("Effect opacity %",25);
  await set("Effect strength %",200);
  const gray = async () => (await pixels()).map(rgb => rgb[0]);
  const sample = await gray();
  assert.equal(sample[2],128);
  assert(Math.abs(sample[4]-127) <= 1);
  await action("Hide shadow source");
  assert.equal((await gray())[1],255);
  assert(Math.abs((await gray())[2]-127)<=1);
  await action("Show shadow source");
  await pick("Effect region","inner");
  assert.deepEqual(await gray(), [255,64,128,128,255]);
  await action("Knockout effect");
  assert.equal((await gray())[2],255);
  await action("Restore effect source");
  await pick("Effect region","outer");
  await pick("Effect", "glow");
  await set("Effect color", "#ffff00");
  await pick("Effect", "bevel");
  await set("Effect angle °", 0);
  await set("Effect distance", 5);
  await set("Softness", 0);
  assert.deepEqual(await pixels(), [white, white, base, black, white]);
  await set("Effect shadow", "#0000ff");
  await set("Effect highlight", "#ff0000");
  await set("Effect shadow %", 50);
  await set("Effect highlight %", 50);
  await set("Effect strength %", 200);
  await pick("Effect quality", "3");
  await pick("Effect region", "full");
  const red = [255, 0, 0],
    blue = [0, 0, 255];
  assert.deepEqual(await pixels(), [red, red, base, blue, blue]);
  await pick("Effect region", "outer");
  await action("Knockout effect");
  assert.deepEqual(await pixels(), [red, white, white, white, blue]);
  await action("Restore effect source");
  await pick("Effect", "gradientBevel");
  await set("Softness", 0);
  await set("Effect angle °", 0);
  await action("Effect Add stop");
  await set("Effect Stop color", "#00ff00");
  await set("Effect Stop alpha %", 75);
  await set("Effect Stop position %", 35);
  await action("Effect Remove stop");
  assert.deepEqual(await pixels(), [white, white, base, black, white]);
  await pick("Add effect", "gradientGlow");
  await pick("Effect quality", "1");
  await set("Softness", 4);
  await set("Effect strength %", 300);
  const outer = await pixels();
  assert(outer[0][1] > outer[0][2]);
  assert.deepEqual(outer[2], base);
  await pick("Effect region", "inner");
  const inner = await pixels();
  assert.deepEqual(inner[0], white);
  assert(inner[1][0] > inner[1][2]);
  await pick("Effect region", "full");
  const expected = await pixels();
  assert.deepEqual(expected[0], outer[0]);
  assert.deepEqual(expected[1], inner[1]);
  await action("Copy all effects");
  await select("widget");
  await action("Paste effects");
  assert.equal(
    await page
      .locator("#art button")
      .evaluate((b) => b.style.filter.match(/drop-shadow/g).length),
    3,
  );
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  const fx = saved.scene.symbols.app.children[0].effect;
  assert.deepEqual(
    fx.map((f) => f.type),
    ["gradientBevel", "gradientGlow"],
  );
  const panel = prop.locator('details[aria-label="Filter presets"]');
  await (await reveal(page, panel)).locator("summary").click();
  const preset = (source) =>
    panel.locator("input[type=file]").setInputFiles({
      name: "edge.xml",
      mimeType: "text/xml",
      buffer: Buffer.from(
        '<StudioPreset type="Filter" name="Edge test">' +
          JSON.stringify(source) +
          "</StudioPreset>",
      ),
    });
  await preset([{ ...fx[0], gradientStops: [] }]);
  await page.getByText("Invalid Filter preset XML.").waitFor();
  await preset([...fx,unlinked]);
  await panel
    .getByRole("option", { name: "Edge test" })
    .waitFor({ state: "attached" });
  await panel.getByText("Delete preset", { exact: true }).click();
  await upload(saved);
  assert.deepEqual(await pixels(), expected);
  const fallback = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("./player.js");
    const proto = CanvasRenderingContext2D.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "filter");
    delete proto.filter;
    const container = document.createElement("div");
    try {
      const player = await createPlayer({
        container,
        project: { scene, link: ({ flash }) => flash.display.MovieClip },
      });
      const g = container.querySelector("canvas").getContext("2d");
      const result = [18, 21, 40, 58, 61].map((x) =>
        Array.from(g.getImageData(x, 40, 1, 1).data).slice(0, 3),
      );
      player.destroy();
      return result;
    } finally {
      if (desc) Object.defineProperty(proto, "filter", desc);
    }
  }, saved.scene);
  assert.deepEqual(fallback, expected);
  await click("test");
  const canvas = page.frameLocator("iframe").locator("canvas");
  await canvas.waitFor({ timeout: 30000 });
  assert.deepEqual(await pixels(canvas), expected);
  await page.click("#movie [data-close]");
  const html = await download("publish");
  await html.saveAs("coverage/Bevel.html");
  const offline = await page.context().browser().newPage();
  try {
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/Bevel.html").href);
    assert.deepEqual(await pixels(offline.locator("canvas")), expected);
  } finally {
    await offline.close();
  }
  await click("projects");
}
