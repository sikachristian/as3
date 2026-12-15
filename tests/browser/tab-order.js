import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { reveal } from "./inspector.js";
export async function checkTabOrder(page, upload, click, download) {
  const project = {
    name: "Nested access",
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    scene: {
      version: 1,
      width: 340,
      height: 220,
      fps: 24,
      root: "app",
      symbols: {
        app: {
          frames: 1,
          art: [["rect", 0, 0, 340, 220, "#ffffff"]],
          children: [
            {
              name: "endField",
              symbol: "input",
              accessibleName: "Last name",
              x: 10,
              y: 175,
              tabIndex: 7,
            },
            { name: "panel", symbol: "form", x: 10, y: 60 },
            {
              name: "message",
              symbol: "status",
              x: 160,
              y: 10,
              accessibleName: "Selection",
              tabIndex: 2,
            },
            { name: "hint", symbol: "classic", x: 160, y: 50, tabIndex: 3 },
            { name: "skipMe", symbol: "input", x: 160, y: 90, tabIndex: 4 },
            { name: "ignored", symbol: "skip", x: 160, y: 145 },
            {
              name: "beginField",
              symbol: "input",
              x: 10,
              y: 10,
              tabIndex: 1,
              accessibleName: "First name",
            },
          ],
        },
        form: {
          frames: 1,
          children: [
            {
              name: "commit",
              symbol: "submit",
              tabIndex: 6,
              accessibleName: "Submit form",
              y: 72,
            },
            {
              name: "hidden",
              symbol: "input",
              tabIndex: 2,
              decorative: true,
              y: 35,
            },
          ],
        },
        skip: {
          frames: 1,
          children: [{ name: "skipInner", symbol: "input", tabIndex: 2 }],
        },
        input: { frames: 1, w: 130, h: 28, field: "input", text: "" },
        status: { frames: 1, w: 130, h: 28, field: "output", text: "Ready" },
        classic: {
          frames: 1,
          w: 130,
          h: 28,
          field: "output",
          canvasText: true,
          text: "Offline",
          weight: 400,
          size: 14,
          ink: "#101010",
          align: "left",
        },
        submit: { frames: 1, w: 130, h: 28, button: "Send", fill: "#2196ff" },
      },
    },
    actions: {
      1: `import flash.accessibility.AccessibilityProperties;
import fl.controls.ComboBox;
import flash.events.Event;
var city:ComboBox = new ComboBox();
city.name = "destination";
city.addItem({label:"Oslo"});
city.addItem({label:"Rome"});
city.tabIndex = 5;
var access:AccessibilityProperties = new AccessibilityProperties();
access.name = "Destination city";
access.description = "Select a delivery area";
city.accessibilityProperties = access;
panel.addChild(city);
city.addEventListener(Event.CHANGE,changed);
function changed(e:Event):void {
  message.text = city.selectedLabel;
  hint.text = "Updated";
  access.name = "Shipping city";
  access.description="";
  city.tabEnabled=false;
}`,
    },
  };
  // Runtime properties can change without rebuilding the display list.
  const snapshots = await page.evaluate(async (scene) => {
    const { createPlayer } = await import("/player.js");
    const container = document.createElement("div");
    let fields;
    const player = await createPlayer({
      container,
      project: {
        scene,
        link: ({ flash, fl }) => {
          fields = {
            props: new flash.accessibility.AccessibilityProperties(),
            list: new fl.controls.ComboBox(),
          };
          return flash.display.MovieClip;
        },
      },
    });
    try {
      const { props, list } = fields;
      const panel = player.root.panel;
      panel.addChild(list);
      list.accessibilityProperties = props;
      list.tabIndex = 5;
      props.name = "Cities";
      props.description = "Choose";
      const snapshot = () => {
        player.redraw();
        const select = container.querySelector("select");
        return [
          select.getAttribute("aria-label"),
          select.getAttribute("aria-description"),
          select.getAttribute("aria-hidden"),
          select.tabIndex,
        ];
      };
      const result = [snapshot()];
      props.silent = true;
      result.push(snapshot());
      list.accessibilityProperties = null;
      panel.accessibilityProperties = props;
      props.silent = false;
      props.forceSimple = true;
      result.push(snapshot());
      panel.accessibilityProperties = null;
      list.name = "Town";
      list.tabEnabled = false;
      result.push(snapshot());
      return result;
    } finally {
      player.destroy();
    }
  }, project.scene);
  assert.deepEqual(snapshots, [
    ["Cities", "Choose", null, 5],
    ["Cities", "Choose", "true", -1],
    ["ComboBox", null, "true", -1],
    ["Town", null, null, -1],
  ]);
  await upload(project);
  const select = (name) =>
    page.getByTitle(name + " · 1", { exact: true }).click();
  const control = (label) =>
    reveal(page, page.getByLabel(label, { exact: true }));
  await select("skipMe");
  await (await control("Keyboard focus")).selectOption("skip");
  await select("ignored");
  await (await control("Tab children")).selectOption("skip");
  await select("hint");
  const field = await control("Accessible name");
  await field.fill("Connection");
  await field.press("Tab");
  const app = await download("publish");
  const offline = await page.context().browser().newPage();
  try {
    await app.saveAs("coverage/tab-order.html");
    await offline.goto(pathToFileURL("coverage/tab-order.html").href);
    const lookup = (role, name) =>
      offline.getByRole(role, { name, exact: true });
    const first = lookup("textbox", "First name"),
      last = lookup("textbox", "Last name"),
      commit = lookup("button", "Submit form"),
      city = lookup("combobox", "Destination city");
    await first.waitFor({ timeout: 4000 });
    assert.equal(
      await city.getAttribute("aria-description"),
      "Select a delivery area",
    );
    const status = lookup("status", "Selection"),
      classic = lookup("status", "Connection");
    assert.equal(await status.textContent(), "Ready");
    assert.equal(await classic.textContent(), "Offline");
    assert.equal(await city.inputValue(), "Oslo");
    const focus = async (key, next) => {
      await offline.keyboard.press(key);
      assert.ok(
        await next.evaluate((node) => node === document.activeElement),
        await offline.evaluate(() =>
          document.activeElement.outerHTML.slice(0, 140),
        ),
      );
    };
    await first.focus();
    await focus("Tab", city);
    await focus("Tab", commit);
    await focus("Tab", last);
    await focus("Shift+Tab", commit);
    await focus("Shift+Tab", city);
    await focus("Shift+Tab", first);
    await focus("Tab", city);
    await offline.keyboard.press("r");
    await lookup("combobox", "Shipping city").waitFor({ timeout: 2000 });
    assert.equal(
      await lookup("combobox", "Shipping city").getAttribute(
        "aria-description",
      ),
      null,
    );
    assert.equal(await status.textContent(), "Rome");
    assert.equal(await classic.textContent(), "Updated");
    await first.focus();
    await focus("Tab", commit);
    await focus("Shift+Tab", first);
  } finally {
    await offline.close();
  }
  await click("projects");
}
