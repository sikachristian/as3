import assert from "node:assert/strict";
export async function checkStageMenu(page, upload, click) {
  const project = {
    name: "Stage commands",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip { public function Main(){} } }",
    actions: {},
    legacy: {
      warnings: ["Some layers skipped"],
      importReport: {
        frames: 4,
        layers: 1,
        symbols: 1,
        bitmaps: 0,
        omitted: 2,
      },
    },
    scene: {
      version: 1,
      width: 400,
      height: 240,
      fps: 12,
      root: "app",
      symbols: {
        app: {
          frames: 4,
          art: [["rect", 0, 0, 400, 240, "#ffffff"]],
          children: [
            { name: "early", symbol: "tile", x: 40, y: 40, show: [1, 2] },
            { name: "late", symbol: "tile", x: 130, y: 40, show: [2, 4] },
            { name: "box", symbol: "tile", x: 210, y: 40, sync: "loop" },
            {
              name: "other",
              symbol: "tile",
              x: 310,
              y: 40,
              show: [1, 1],
              keys: { 1: { visible: true }, 2: { visible: false } },
            },
          ],
        },
        tile: {
          frames: 1,
          w: 60,
          h: 60,
          art: [["rect", 0, 0, 60, 60, "#223355"]],
          children: [],
        },
      },
    },
  };
  const escape = () => page.keyboard.press("Escape");
  const menu = async (name, x = 235) => {
    await page.evaluate((x) => {
      const el = document.getElementById("surface"),
        r = el.getBoundingClientRect();
      el.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: r.x + (r.width * x) / 400,
          clientY: r.y + (r.height * 65) / 240,
        }),
      );
    }, x);
    const popup = page.locator("#stageMenu");
    await popup.waitFor();
    if (name) await popup.getByRole("button", { name, exact: true }).click();
  };
  const header = page.locator("#rows .track").first();
  const ruler = header.locator(":scope > button").first();
  project.kit = [
    {
      title: "Legacy kit",
      layers: [
        {
          x: 0,
          y: 0,
          definition: {
            frames: 1,
            w: 10,
            h: 20,
            art: [["rect", 0, 0, 10, 20, "red"]],
          },
        },
      ],
    },
  ];
  project.scene.symbols.tile.children = [{ name: "detail", symbol: "detail" }];
  project.scene.symbols.detail = { frames: 1, art: [] };
  await upload(project);
  assert.match(await page.locator("#note").textContent(), /1 layer ·/);
  await page.keyboard.press("Control+Shift+s");
  await page.locator("#copyDialog").waitFor();
  await escape();
  await page.evaluate(() => {
    const save = document.getElementById("save");
    save.disabled = true;
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
    );
    save.disabled = false;
  });
  // Fit may be calculated before the header finishes layout.
  await header.evaluate((el) => (el.style.display = "none"));
  await page.selectOption("#frameWidth", "2");
  await header.evaluate((el) => el.style.removeProperty("display"));
  await page.selectOption("#framePreview", "fit");
  assert.equal(await page.inputValue("#frameWidth"), "20");
  await page.selectOption("#frameWidth", "fit");
  await page.fill("#frame", "2");
  await page.press("#frame", "Tab");
  await page.selectOption("#framePreview", "stage");
  await page.selectOption("#framePreview", "");
  await page.fill("#frame", "1");
  await page.press("#frame", "Tab");
  await page
    .locator("#mat")
    .dispatchEvent("pointerdown", { ctrlKey: true, button: 2 });
  await page.locator("#rows").dispatchEvent("pointerdown", { ctrlKey: true });
  await ruler.dispatchEvent("contextmenu");
  await page.locator("#frameMenu").waitFor();
  await page.locator("#spanSelection").dispatchEvent("contextmenu");
  await escape();
  await ruler.dispatchEvent("contextmenu");
  await escape();
  await page.locator(".layerHead").nth(1).dispatchEvent("contextmenu");
  await page.locator("#layerMenu").waitFor();
  await page.locator("#layerMenu").dispatchEvent("contextmenu");
  await menu();
  const keys = ["Home", "ArrowDown", "ArrowUp", "End"];
  for (const k of keys) await page.keyboard.press(k);
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "Test Movie",
  );
  await page.evaluate(() => {
    const el = document.getElementById("stageMenu"),
      b = el.getBoundingClientRect();
    el.dispatchEvent(
      new MouseEvent("click", { clientX: b.left + 1, clientY: b.top + 1 }),
    );
    el.dispatchEvent(new MouseEvent("click"));
    for (const b of el.querySelectorAll("button")) b.disabled = true;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Home" }));
  });
  await page.locator(".layerHead").nth(1).locator("button").first().click();
  await click("key");
  await menu("Copy");
  await menu("Paste", 380);
  await menu("Duplicate");
  await menu("Delete");
  await menu("Cut");
  await menu("Undo", 380);
  await menu("Redo", 380);
  await menu("Undo", 380);
  await menu("New symbol", 380);
  await escape();
  await menu("Convert to symbol");
  await escape();
  await menu("Actions");
  await escape();
  await page.route(
    "**/compile",
    (r) => r.fulfill({ body: "<title>Preview</title>" }),
    { times: 1 },
  );
  await menu("Test Movie");
  await page.locator("#movie").waitFor();
  await page.click("#movie [data-close]");
  await page.locator("#mat").dispatchEvent("contextmenu");
  await escape();
  await menu("Edit in place");
  await click("projects");
  project.scene.symbols.app.children = [];
  await upload(project);
  await ruler.dispatchEvent("contextmenu");
  await page.locator("#timelineMenu").waitFor();
  await escape();
  await click("libraryTab");
  await page.locator("#library [data-kit]").click();
  await menu(null, 4);
  await escape();
  await click("projects");
  project.scene.symbols.app.frames = 410;
  project.scene.symbols.app.children = Array.from({ length: 100 }, (_, n) => ({
    name: "track" + n,
    symbol: "tile",
    x: n,
    y: 40,
  }));
  // Deliver intersecting, repeated, offscreen and stale records deterministically.
  await page.evaluate(() => {
    const Observer = window.IntersectionObserver;
    window.IntersectionObserver = class extends Observer {
      constructor(fn, options) {
        super(fn, options);
        window.observedRows = fn;
        window.IntersectionObserver = Observer;
      }
    };
  });
  project.scene.symbols.tile.inlineArt = true;
  await upload(project);
  const tracked = page.locator("#rows .track").nth(1);
  await tracked.evaluate((row) => {
    const send = (target, isIntersecting) =>
      window.observedRows([{ target, isIntersecting }]);
    send(document.createElement("div"), false);
    send(row, true);
    send(row, true);
    row.children[1].dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
  });
  await escape();
  await page.selectOption("#framePreview", "fit");
  const cells = await tracked.evaluate((row) => {
    const send = (isIntersecting) =>
      window.observedRows([{ target: row, isIntersecting }]);
    // Opening the context menu rebuilt the rows. Render this replacement
    // before hiding it, even if Chrome hasn't delivered a visibility event.
    send(true);
    const rendered = row.children.length;
    send(false);
    send(false);
    const n = row.children.length;
    send(true);
    return [
      rendered,
      n,
      row.children.length,
      row.children[1].classList.contains("keySelected"),
    ];
  });
  assert.deepEqual(cells, [411, 1, 411, true]);
  await page.selectOption("#framePreview", "");
  await menu(null, 120);
  assert.equal(
    await page.locator("#stageMenu").getByText("Edit in place").count(),
    0,
  );
  await escape();
  await click("projects");
}
