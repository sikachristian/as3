import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { reveal } from "./inspector.js";
export async function checkAccessibility(page, upload, click, download) {
  const face = (name, frame, color, x, w) => ({
    name,
    symbol: name,
    show: [frame, frame],
    x,
    accessibleName: "internal " + name,
  });
  const states = [
    ["idle", 1, "#ff0000", 0, 25],
    ["over", 2, "#00ff00", 0, 35],
    ["down", 3, "#0000ff", 0, 45],
    ["area", 4, "#ffffff", 45, 15],
  ];
  const scene = {
    version: 1,
    width: 320,
    height: 200,
    fps: 24,
    root: "app",
    symbols: {
      app: {
        frames: 1,
        art: [["rect", 0, 0, 320, 200, "#ffffff"]],
        children: [
          {
            name: "entry",
            symbol: "input",
            y: 80,
            tabIndex: 2,
            accessibleName: "Customer name",
          },
          { name: "launch", symbol: "states", x: 10, y: 10 },
          { name: "badge", symbol: "card", x: 100, y: 10 },
          {
            name: "ornament",
            symbol: "idle",
            x: 100,
            y: 70,
            accessibleName: "Not content",
          },
          { name: "statusText", symbol: "readout", y: 140 },
        ],
      },
      states: {
        frames: 4,
        stateButton: true,
        w: 60,
        h: 40,
        children: states.map((s) => face(...s)),
      },
      card: {
        frames: 1,
        w: 20,
        h: 40,
        children: [
          { name: "tiny", symbol: "idle", accessibleName: "Hidden child" },
        ],
      },
      input: { frames: 1, w: 180, h: 30, field: "input", text: "" },
      readout: { frames: 1, w: 180, h: 30, field: "output", text: "Ready" },
      ...Object.fromEntries(
        states.map(([name, , color, , w]) => [
          name,
          {
            frames: 1,
            w,
            h: 40,
            art: [
              {
                idle: ["rect", 0, 0, w, 40, color],
                over: ["ellipse", 0, 0, w, 40, color],
                down: ["rect", 0, 0, w, 40, color, 6],
                area: ["circle", 7.5, 10, 7.5, color],
              }[name],
            ],
          },
        ]),
      ),
    },
  };
  const doc = {
    name: "Accessible",
    scene,
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {
      1: `import flash.events.MouseEvent;
launch.addEventListener(MouseEvent.CLICK, onLaunch);
launch.addEventListener(MouseEvent.RELEASE_OUTSIDE, onExit);
function onExit(e:MouseEvent):void {
 if(!e.buttonDown && e.stageX>180 && e.localX<e.stageX) statusText.text="Outside";
}
function onLaunch(e:MouseEvent):void {
  if(statusText.text=="Outside") statusText.text="First";
  else {statusText.text="Second";launch.enabled=false;}
}`,
    },
  };
  await upload(doc);
  const select = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const control = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  const set = async (label, value) => {
    const field = await control(label);
    await field.fill(value);
    await field.press("Tab");
  };
  await select("launch");
  await set("Accessible name", "Launch animation");
  await set("Description", "Starts playback");
  await set("Tab index", "1");
  await select("badge");
  await set("Accessible name", "Company seal");
  await (await control("Screen reader")).selectOption("self");
  await select("ornament");
  await (await control("Screen reader")).selectOption("hide");
  assert.equal(
    await page.getByLabel("Accessible name", { exact: true }).count(),
    0,
  );
  await click("undo");
  assert.equal(
    await (await control("Accessible name")).inputValue(),
    "Not content",
  );
  await click("redo");
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  await click("projects");
  await upload(saved);
  await select("launch");
  assert.equal(
    await (await control("Accessible name")).inputValue(),
    "Launch animation",
  );
  const app = await download("publish");
  const offline = await page.context().browser().newPage();
  try {
    await app.saveAs("coverage/Accessible.html");
    await offline.goto(pathToFileURL("coverage/Accessible.html").href);
    const key = offline.getByRole("button", { name: "Launch animation" });
    await key.waitFor({ timeout: 3500 });
    const tree = await offline.locator("main").ariaSnapshot();
    assert.match(tree, /button "Launch animation"/);
    assert.match(tree, /img "Company seal"/);
    assert.doesNotMatch(tree, /Not content|Hidden child|internal/);
    assert.equal(await key.getAttribute("aria-description"), "Starts playback");
    const stage = offline.locator("canvas");
    const box = await stage.boundingBox();
    const move = (x) =>
      offline.mouse.move(
        box.x + (x * box.width) / 320,
        box.y + (20 * box.height) / 200,
      );
    const color = () =>
      stage.evaluate((c) =>
        Array.from(
          c
            .getContext("2d")
            .getImageData(14 * devicePixelRatio, 20 * devicePixelRatio, 1, 1)
            .data,
        ).slice(0, 3),
      );
    await move(14);
    assert.deepEqual(await color(), [255, 0, 0]);
    // A browser click on the canvas can span two different display objects.
    const status = offline.locator("output");
    await offline.mouse.down();
    await move(64);
    await offline.mouse.up();
    assert.equal(await status.textContent(), "Ready");
    assert.deepEqual(await color(), [0, 255, 0]);
    await offline.mouse.down();
    assert.deepEqual(await color(), [0, 0, 255]);
    await move(210);
    await offline.mouse.up();
    assert.deepEqual(await color(), [255, 0, 0]);
    assert.equal(await status.textContent(), "Outside");
    await move(64);
    await offline.mouse.down();
    await offline.mouse.move(box.x + box.width + 8, box.y + 8);
    await offline.mouse.up();
    assert.deepEqual(await color(), [255, 0, 0]);
    await offline.getByRole("textbox").focus();
    await offline.keyboard.press("Shift+Tab");
    assert.ok(await key.evaluate((node) => node === document.activeElement));
    await offline.keyboard.down("Space");
    assert.deepEqual(await color(), [0, 0, 255]);
    await offline.keyboard.up("Space");
    assert.equal(await status.textContent(), "First");
    await offline.keyboard.press("Tab");
    assert.ok(
      await offline
        .getByRole("textbox", { name: "Customer name" })
        .evaluate((node) => node === document.activeElement),
    );
    await offline.keyboard.press("Shift+Tab");
    await offline.keyboard.press("Enter");
    assert.equal(await status.textContent(), "Second");
    assert.ok(await key.isDisabled());
    await move(64);
    await offline.mouse.down();
    await offline.mouse.up();
    assert.equal(await status.textContent(), "Second");
    assert.deepEqual(await color(), [255, 0, 0]);
  } finally {
    await offline.close();
  }
  await click("projects");
}
