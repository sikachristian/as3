// Exercise the packaged editor with no npm, no symlinks and a disposable archive.
// On Windows the second pass drives the installed WinForms WebView2 window.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { checkSwf } from "./browser/swf-preview.js";
import { binaryAS1, zippedAS2 } from "./language-fixtures.js";

const windows = process.platform === "win32";
const root = resolve(process.argv[2] || ".tools/windows/payload");
const studio = join(root, "Studio");
const scratch = mkdtempSync(join(tmpdir(), "flashERAS test-"));
const home = windows
  ? join(root, "Java")
  : readFileSync(".tools/java-home", "utf8").trim();
const esbuild = windows
  ? join(root, "esbuild.exe")
  : resolve(
      "node_modules/@esbuild",
      process.platform + "-" + process.arch,
      "bin/esbuild",
    );

async function exercise(page, native) {
  const errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", async (dialog) => {
    errors.push(dialog.message());
    await dialog.dismiss();
  });
  await page.waitForFunction(
    () => !document.body.inert && !!window.flashERASCommand,
  );
  // The native WebView2 shell uses the real Windows file-selection dialog.
  if (!native) await checkSwf(page);
  const command = (id) =>
    page.evaluate((id) => window.flashERASCommand(id), id);
  const click = (id) => page.click("#" + id);
  const editor = async () => page.locator("#art canvas").first().waitFor();
  const frame = page.frameLocator("#movie iframe");
  async function testMovie() {
    const response = page.waitForResponse((r) => r.url().endsWith("/compile"), {
      timeout: 60000,
    });
    await command("test");
    const result = await response;
    if (!result.ok()) assert.fail((await result.text()).slice(-1500));
    await frame.locator("canvas").first().waitFor();
  }

  console.log(
    "Checking projects, library, formatter, archive and AS3 playback",
  );
  await command("blank");
  await page.fill("#projectTitle", "Windows café");
  await click("confirmnew");
  await editor();
  if (await page.isHidden("#assets")) await click("libraryTab");
  await page.check("#libraryByType");
  await click("newSymbol");
  await page.keyboard.press("Escape");
  await page.locator("#newSymbolForm").waitFor({ state: "hidden" });
  await page.keyboard.press("Control+F8");
  await page.fill("#newSymbolName", "Bluebird");
  await page.keyboard.press("Enter");
  await page.click("#crumbs button:first-child");
  await click("actions");
  await click("frameSource");
  await page.fill("#script", 'if(true){trace("Studio ok");}');
  const formatted = page.waitForResponse((r) => r.url().endsWith("/format"));
  await click("formatScript");
  const result = await formatted;
  if (!result.ok()) assert.fail(await result.text());
  await page.waitForFunction(() =>
    document.getElementById("script").value.includes("if (true)"),
  );
  await click("apply");
  await command("save");
  await page
    .locator("#note")
    .filter({ hasText: "Saved to projects" })
    .waitFor({ state: "attached" });
  await command("projects");
  await page.click("#archiveGrid button:has-text('Windows café')");
  await editor();
  await testMovie();
  await page
    .locator("#outputLog")
    .filter({ hasText: "Studio ok" })
    .waitFor({ state: "attached" });
  await page.click("#movie [data-close]");
  await command("renderVideo");
  await page.waitForSelector("#movieOptions[open]");
  await page.keyboard.press("Escape");

  if (!native) {
    console.log("Exporting, importing and publishing a standalone HTML player");
    const exported = page.waitForEvent("download");
    await command("downloadProject");
    const bytes = readFileSync(await (await exported).path());
    assert.equal(
      Object.values(JSON.parse(bytes).scene.symbols).find(
        (symbol) => symbol.title === "Bluebird",
      ).libraryPath,
      "MovieClips",
    );
    await command("projects");
    const pick = page.waitForEvent("filechooser");
    await click("open");
    await (
      await pick
    ).setFiles({
      name: "Windows café.as3studio",
      mimeType: "application/json",
      buffer: bytes,
    });
    await editor();
    assert.equal(await page.inputValue("#name"), "Windows café");
    await command("publish");
    const published = page.waitForEvent("download", { timeout: 60000 });
    await click("confirmpublish");
    const output = join(scratch, "Offline.html");
    await (await published).saveAs(output);
    const player = await page.context().newPage();
    await player.goto(pathToFileURL(output).href);
    await player.waitForSelector("canvas");
    await player.close();
  }

  for (const [name, buffer, message] of [
    ["Caption.fla", binaryAS1(), "AS1 binary"],
    ["Buttons.fla", zippedAS2(), "frame ready"],
  ]) {
    console.log("Importing and running " + name);
    await command("projects");
    await page.setInputFiles("#file", {
      name, buffer, mimeType: "application/octet-stream",
    });
    await editor();
    await testMovie();
    await page.locator("#outputLog")
      .filter({ hasText: message })
      .waitFor({ state: "attached" });
    await page.click("#movie [data-close]");
  }

  console.log("Opening the bundled Cutroom sample");
  await command("projects");
  await click("examplesToggle");
  await page.selectOption("#collection", "motion");
  await click("cutroom");
  await editor();
  await testMovie();
  await click("openSample");
  await frame
    .getByLabel("statusLine", { exact: true })
    .filter({ hasText: "Project opened" })
    .waitFor({ state: "attached", timeout: 45000 });
  assert.equal(
    await frame.getByLabel("assetCount", { exact: true }).textContent(),
    "03",
  );
  if (process.env.DESKTOP_PROOF)
    await page.screenshot({
      path: join(
        process.env.DESKTOP_PROOF,
        native ? "webview2.png" : "studio.png",
      ),
    });
  assert.deepEqual(errors, []);
}

async function packaged() {
  const child = spawn(
    windows ? join(root, "node.exe") : process.execPath,
    ["tools/start-desktop.mjs"],
    {
      cwd: studio,
      stdio: ["pipe", "pipe", "inherit"],
      env: {
        ...process.env,
        PATH: root,
        JAVA_HOME: home,
        ESBUILD_BINARY_PATH: esbuild,
        AS3_ARCHIVE_DIR: join(scratch, "archive"),
        AS3_STUDIO_LAUNCH_FILE: "",
        AS3_ARCHIVE_KEY: "",
        AS3_ARCHIVE_URL: "",
        OPENAI_API_KEY: "",
        TMPDIR: scratch,
        TEMP: scratch,
        TMP: scratch,
      },
    },
  );
  const exit = once(child, "exit");
  let browser;
  try {
    const lines = createInterface({ input: child.stdout });
    const [url] = await once(lines, "line", {
      signal: AbortSignal.timeout(30000),
    });
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/#[\w-]{43}$/);
    browser = await chromium.launch({
      channel: "chrome",
      executablePath: process.env.CHROME_BIN,
    });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(url);
    await exercise(page, false);
    assert.ok(existsSync(join(scratch, "archive", "projects.sqlite")));
  } finally {
    child.stdin.end();
    await browser?.close();
    const exited = await Promise.race([
      exit,
      pause(5000, null, { ref: false }),
    ]);
    if (!exited) child.kill();
    assert.equal(
      exited?.[0],
      0,
      "The server should shut down on launcher exit",
    );
  }
}

async function nativeWindow() {
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const child = spawn(join(root, "flashERAS.exe"), [], {
    cwd: scratch,
    env: {
      ...process.env,
      USERPROFILE: scratch,
      WEBVIEW2_USER_DATA_FOLDER: join(scratch, "WebView2"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=" + port,
    },
  });
  let browser;
  try {
    const remote = "http://127.0.0.1:" + port;
    for (let i = 0; i < 120; i++) {
      assert.equal(child.exitCode, null, "Native launcher stopped");
      const pages = await fetch(remote + "/json/list")
        .then((r) => r.json())
        .catch(() => []);
      if (pages.some((p) => p.url.startsWith("http://127.0.0.1:"))) break;
      await pause(500);
    }
    browser = await chromium.connectOverCDP(remote, { timeout: 15000 });
    const page = browser
      .contexts()[0]
      .pages()
      .find((p) => p.url().startsWith("http://127.0.0.1:"));
    assert.ok(page, "WebView2 should show the private loopback editor");
    await exercise(page, true);
  } finally {
    await browser?.close();
    if (child.exitCode === null) {
      // Exercise loss of the launcher without interacting with a user's desktop.
      child.kill();
      await once(child, "exit");
    }
    await pause(1500);
    const running = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "(Get-Process node -ErrorAction Ignore | Where-Object Path -eq $env:FLASH_TEST_NODE | Measure-Object).Count",
      ],
      {
        encoding: "utf8",
        env: { ...process.env, FLASH_TEST_NODE: join(root, "node.exe") },
      },
    );
    assert.equal(running.trim(), "0", "Launcher left its local server running");
  }
}

try {
  await packaged();
  if (windows) await nativeWindow();
  console.log("Desktop package checks passed");
} finally {
  rmSync(scratch, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 300,
  });
}
