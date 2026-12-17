import assert from "node:assert/strict";

export async function checkTransport(page, upload, click) {
  await upload({
    name: "Transport",
    scene: {
      version: 1, width: 120, height: 90, fps: 8, root: "main",
      symbols: {
        main: {
          frames: 6, children: [], cues: { 1: 220 },
          art: [["rect", 0, 0, 120, 90, "#ffffff"]],
        },
      },
    },
    main: "package { import flash.display.MovieClip; public class Main extends MovieClip {public function Main(){}} }",
    actions: {},
  });
  const command = async (label) => {
    await page.click("#play", { button: "right" });
    await page.getByRole("dialog", { name: "Playback controls" })
      .getByRole("button", { name: label }).click();
  };
  const key = async (key) => {
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press(key);
  };
  const at = async (n) => assert.equal(await page.inputValue("#frame"), String(n));
  const navigate = async (name, frame) => {
    await page.getByRole("group", { name: "Timeline playback" })
      .getByRole("button", { name }).click();
    await at(frame);
  };
  await navigate("Jump to end", 6);
  await navigate("Previous frame", 5);
  await navigate("Jump to start", 1);
  await navigate("Next frame", 2);
  await click("playbackOptions");
  await page.getByRole("dialog", { name: "Playback controls" })
    .getByRole("button", { name: "Rewind" }).click();
  await at(1);
  await key("End");
  await at(6);
  await command("Step forward");
  await at(6);
  await key(",");
  await at(5);
  await command("Rewind");
  await at(1);
  await key(".");
  await at(2);
  await page.focus("#frame");
  await page.keyboard.press("Home");
  await at(2);
  await key("Home");
  await at(1);
  await click("audio");
  await page.keyboard.press("End");
  await at(1);
  await page.keyboard.press("Escape");
  await page.focus("#play");
  await page.keyboard.press("Enter");
  await command("Mute preview");
  await command("Unmute preview");
  await command("Pause");
  await command("Mute preview");
  await key("End");
  await key("Enter");
  await page.waitForFunction(() => document.getElementById("play").textContent.includes("Play"));
  await at(6);
  await command("Unmute preview");
  await command("Step backward");
  await command("Play once");
  await page.waitForFunction(() => document.getElementById("play").textContent.includes("Play"));
  await at(6);
  await key("Home");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  assert.match(await page.textContent("#play"), /Pause/);
  await key("Enter");
  await click("projects");
}
