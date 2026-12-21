import { compressedXfl, nestedXfl, timelineXfl } from "../xfl.js";
import { deflateSync, crc32 } from "node:zlib";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { soundEditor } from "../audio.js";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { instrument, runtimeFiles } from "../collect.js";
import { pathToFileURL } from "node:url";
const deferredModules = [
  "sound-tracks.js",
  "sound-audition.js",
  "sound-envelope.js",
  "xfl-shapes.js",
  "xfl-layers.js",
  "binary-companion.js",
  "binary-media.js",
  "binary-symbols.js",
  "color-effects.js",
  "eraser-tool.js",
  "fill-tools.js",
  "filter-controls.js",
  "motion-templates.js",
  "preset-library.js",
  "xfl-archive.js",
  "xfl-common.js",
  "xfl-vectors.js",
  "xfl-write.js",
  "library-transfer.js",
  "library-folders.js",
  "library-organizer.js",
  "library-components.js",
  "outline-geometry.js",
  "text-outlines.js",
  "stroke-tools.js",
  "binary-container.js",
  "binary-records.js",
  "legacy-actions.js",
  "context-menus.js",
  "editor-commands.js",
  "inspector-appearance.js",
  "inspector-document.js",
  "inspector-instance.js",
  "inspector-rig.js",
  "merge-drawing.js",
  "motion-guides.js",
  "primitive-editor.js",
  "property-fields.js",
  "stage-handles.js",
  "swatches.js",
  "symbol-conversion.js",
];

export async function editor(origin, map, capability) {
  const browser = await chromium.launch(
    process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: "chrome" },
  );
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  // Send Istanbul's large nested maps as one string across the browser boundary.
  async function collectCoverage() {
    const payload = await page.evaluate(() => JSON.stringify(window.__coverage__));
    map.merge(JSON.parse(payload));
  }
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const libraryTab = async () => {
    if (await page.locator("#assets").isHidden())
      await page.click("#libraryTab");
  };
  async function reveal(target) {
    if (await page.locator("#properties").isHidden())
      await page.click("#propertiesTab");
    const group = page
      .locator("#properties > details[name=inspector]")
      .filter({ has: target });
    if ((await group.count()) && !(await group.evaluate((el) => el.open)))
      await group.locator(":scope > summary").click();
    return target;
  }
  const inspectButton = async (label) =>
    (await reveal(page.getByText(label, { exact: true }))).click();
  const click = async (id) => {
    if (["convert", "newSymbol", "importImage"].includes(id))
      await libraryTab();
    if (
      ["svgExport", "sheet", "videoExport", "swfExport", "xflExport", "flaExport"].includes(
        id,
      )
    )
      await reveal(page.locator("#" + id));
    await page.click("#" + id);
    if (id === "blank") {
      await page.selectOption("#preset", "800x440");
      await page.click("#confirmnew");
    }
    if (id === "publish") await page.click("#confirmpublish");
    if (id === "aiApply") {
      await page.click("#undoDraft");
      await page.click("#aiApply");
      await page.click("#aiCancel");
    }
  };
  const set = async (target, v) => {
    await target.fill(String(v));
    await target.press("Tab");
  };
  const prop = async (label, v) =>
    set(await reveal(page.getByLabel(label, { exact: true })), v);
  const edit = async (text) => {
    await click("actions");
    await page.fill("#script", text);
    await click("apply");
  };
  const frame = (n) => set(page.locator("#frame"), n);
  const draw = async (tool, x, y, w, h) => {
    await page.click('[data-tool="' + tool + '"]');
    const b = await page.locator("#surface").boundingBox();
    const point = (a, c) =>
      page.mouse.move(b.x + (a * b.width) / 800, b.y + (c * b.height) / 440);
    await point(x, y);
    await page.mouse.down();
    await point(x + w, y + h);
    await page.mouse.up();
  };
  const download = async (id) => {
    if (id === "publish") {
      // Allow the compiler its 45-second deadline, but fail on an error response.
      const timeout = 50000;
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout }),
        page.waitForResponse(origin + "/compile", { timeout }).then(async (res) => {
          if (!res.ok()) assert.fail(await res.text());
        }),
        click(id),
      ]);
      return file;
    }
    const event = page.waitForEvent("download", { timeout: 20000 });
    if (id === "save") {
      await click("saveOptions");
      await click("downloadProject");
    } else await click(id);
    return await event;
  };
  const upload = async (data) => {
    await page.setInputFiles("#file", {
      name: "test.as3studio",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    // File selection precedes asynchronous reading and image decoding.
    await page.waitForFunction(() => !document.getElementById("file").disabled);
  };
  try {
    // Instrument each module once. Every reload still creates a new coverage
    // object in the page and contributes its own execution counts.
    for (const name of [
      "zip.js",
      "webm.js",
      "bitmap-trace.js",
      "sprite-export.js",
      ...runtimeFiles,
      "inspector.js",
      "stage-preview.js",
      "sound-editor.js",
      "motion-curves.js",
      "motion-presets.js",
      "bitmap-tools.js",
      "scene-order.js",
      "video-editor.js",
      "paint-tools.js",
      "pull-tool.js",
      "combine-objects.js",
      "shape-hints.js",
      "pen-tool.js",
      "motion-path.js",
      "gradient-tool.js",
      "width-tool.js",
      "warp-tool.js",
      "frame-ranges.js",
      "layer-tree.js",
      "armatures.js",
      "bone-tool.js",
      "stage-guides.js",
      "timeline-ruler.js",
      "timeline-playhead.js",
      "timeline-layers.js",
      "timeline-keys.js",
      "timeline-grid.js",
      "pencil-tool.js",
      "stage-selection.js",
      "stage-pointer.js",
      "transform-handles.js",
      "project-state.js",
      "project-history.js",
      "project-open.js",
      "project-save.js",
      "publishing.js",
      "library.js",
      "find-replace.js",
      "frame-markers.js",
      "transport.js",
      "video-import.js",
      "project-chooser.js",
      ...deferredModules,
      "actions.js",
      "media-import.js",
      "xfl-media.js",
      "workspace.js", "effects.js", "editor.js", "player.js", "xfl-timeline.js",
      "import-names.js", "movie-audio.js", "xfl-text.js", "xfl-shape.js", "primitives.js",
      "svg-export.js", "svg-import.js", "binary-bitmap.js", "archive-store.js", "xfl.js", "swf.js", "figma.js",
    ]) {
      const path = name === "player.js" ? "packages/runtime/index.js" :
        runtimeFiles.includes(name) ? "packages/runtime/" + name : "apps/desktop/" + name;
      const body = instrument(path, path);
      await page.route("**/" + name, (r) =>
        r.fulfill({ contentType: "text/javascript", body }),
      );
    }
    await page.addInitScript(() => {
      window.tones = 0;
      const original = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.tones++;
        return original.apply(this, args);
      };
    });
    await page.goto(origin + "/#" + capability);
    await page.waitForFunction(() => !document.body.inert);
    await page.waitForFunction(() =>
      performance.getEntriesByType("resource").some(entry =>
        new URL(entry.name).pathname === "/starter-projects"),
    );
    const startup = await page.evaluate(() =>
      performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname),
    );
    assert.ok(startup.includes("/starter-projects"));
    assert.ok(!startup.includes("/examples") && !startup.includes("/ink"));
    for (const file of ["/editor.js", "/player.js", "/inspector.js", "/publishing.js", ...deferredModules.map(name => "/" + name)])
      assert.ok(!startup.includes(file), file + " loaded before a project opened");
    await (await import("./palettes.js")).checkPalettes(page, click);
    for (const check of [
      (await import("./bone-tool.js")).checkBoneTool,
      (await import("./nine-slice.js")).checkNineSlice,
      (await import("./svg-export.js")).checkSvgExport,
      (await import("./svg-import.js")).checkSvgImport,
      (await import("./stage-selection.js")).checkStageSelection,
      (await import("./exposures.js")).checkExposures,
      (await import("./scene-order.js")).checkSceneOrder,
      (await import("./drawing-keys.js")).checkDrawingKeys,
      (await import("./onion-display.js")).checkOnionDisplay,
      (await import("./frame-markers.js")).checkFrameMarkers,
      (await import("./pull-path.js")).checkPullPath,
      (await import("./shared-edge.js")).checkSharedEdge,
      (await import("./booleans.js")).checkBooleans,
      (await import("./width-tool.js")).checkWidthTool,
      (await import("./multi-ease.js")).checkMultiEase,
      (await import("./strokes.js")).checkStrokes,
      (await import("./swatches.js")).checkSwatches,
      (await import("./gradient-stops.js")).checkGradientStops,
      (await import("./psd.js")).checkPsd,
      (await import("./text-outlines.js")).checkTextOutlines,
      (await import("./video-trim.js")).checkVideoTrim,
      (await import("./video-relink.js")).checkVideoRelink,
      (await import("./library-folders.js")).checkLibraryFolders,
      (await import("./library-organizer.js")).checkLibraryOrganizer,
      (await import("./button-sounds.js")).checkButtonSounds,
      (await import("./trace-bitmap.js")).checkTraceBitmap,
      (await import("./scrub-sound.js")).checkScrubSound,
      (await import("./nested-preview.js")).checkNestedPreview,
      (await import("./armature-branches.js")).checkArmatureBranches,
      (await import("./recognition.js")).checkRecognition,
      (await import("./tint.js")).checkTint,
      (await import("./free-transform.js")).checkFreeTransform,
      (await import("./shape-envelope.js")).checkShapeEnvelope,
      (await import("./library-transfer.js")).checkLibraryTransfer,
      (await import("./guide-style.js")).checkGuideStyle,
      (await import("./xfl-paint.js")).checkXflPaint,
      (await import("./xfl-mask.js")).checkXflMask,
      (await import("./xfl-turns.js")).checkXflTurns,
      (await import("./xfl-audio.js")).checkXflAudio,
      (await import("./xfl-images.js")).checkXflImages,
      (await import("./xfl-morph.js")).checkXflMorph,
      (await import("./xfl-video.js")).checkXflVideo,
      (await import("./xfl-soundtrack.js")).checkXflSoundtrack,
      (await import("./xfl-dat.js")).checkXflDat,
      (await import("./audio-budget.js")).checkAudioBudget,
      (await import("./xfl-marks.js")).checkXflMarks,
      (await import("./xfl-cache.js")).checkXflCache,
      (await import("./publish-audio.js")).checkPublishAudio,
      (await import("./motion-plus.js")).checkMotionPlus,
      (await import("./tween-spin.js")).checkTweenSpin,
      (await import("./pen-join.js")).checkPenJoin,
      (await import("./history.js")).checkHistory,
      (await import("./find-replace.js")).checkFindReplace,
      (await import("./perspective.js")).checkPerspective,
      (await import("./roving.js")).checkRoving,
      (await import("./ruler-guides.js")).checkRulerGuides,
      (await import("./wav-export.js")).checkWavExport,
      (await import("./gif.js")).checkGIF,
      (await import("./gif-import.js")).checkGifImport,
      (await import("./webm-audio.js")).checkWebMAudio,
      (await import("./bevel.js")).checkBevel,
      (await import("./joint-controls.js")).checkJointControls,
      (await import("./pose-timing.js")).checkPoseTiming,
      (await import("./image-sequence.js")).checkImageSequence,
      (await import("./shape-more.js")).checkShapeMore,
      (await import("./sound-layers.js")).checkSoundLayers,
      (await import("./paint-tools.js")).checkPaintTools,
      (await import("./motion-graph.js")).checkMotionGraph,
      (await import("./video-controls.js")).checkVideoControls,
      (await import("./eraser.js")).checkEraser,
      (await import("./motion-path.js")).checkMotionPath,
      (await import("./sound-import.js")).checkSoundImport,
      (await import("./brush.js")).checkBrush,
      (await import("./stylus.js")).checkStylus,
      (await import("./pen.js")).checkPen,
      (await import("./video-cues.js")).checkVideoCues,
      (await import("./sound-edit.js")).checkSoundEdit,
      (await import("./sound-frames.js")).checkSoundFrames,
      (await import("./wave-precision.js")).checkWavePrecision,
      (await import("./presets.js")).checkPresets,
      (await import("./transport.js")).checkTransport,
      (await import("./realtime.js")).checkRealtime,
      (await import("./nested-audio.js")).checkNestedAudio,
      (await import("./pencil.js")).checkPencil,
      (await import("./animation-more.js")).checkAnimationMore,
      (await import("./envelope.js")).checkEnvelope,
      (await import("./video-more.js")).checkVideoMore,
      (await import("./movie-range.js")).checkMovieRange,
      (await import("./movie-duration.js")).checkMovieDuration,
      (await import("./linear-export.js")).checkLinearExport,
      (await import("./sound-more.js")).checkSoundMore,
      (await import("./drawing-more.js")).checkDrawingMore,
      (await import("./timeline-more.js")).checkTimelineMore,
    ]) {
      await check(page, upload, click, download);
      await collectCoverage();
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForFunction(() => !document.body.inert);
    }
    await (await import("./fonts.js")).checkFonts(page);
    await (await import("./xfl-more.js")).checkXflMore(page);
    await (await import("./format.js")).checkFormatting(page, upload, click);
    await (await import("./stage-menu.js")).checkStageMenu(page, upload, click);
    // Start the standard workflows without prior menu items or autosaves.
    await collectCoverage();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => !document.body.inert);
    await (await import("./xfl-animation.js")).checkAnimatedXfl(page);
    await (await import("./xfl-text.js")).checkXflText(page);
    await (await import("./xfl-shape.js")).checkXflShape(page);
    await page.screenshot({ path: "coverage/home.png" });
    await (await import("./scene-flow.js")).checkSceneFlow(page);
    await (await import("./devices.js")).checkDevices(page, upload, click);
    await (
      await import("./symbols.js")
    ).checkSymbols(page, upload, click, download, draw, inspectButton, prop);
    await (await import("./debug.js")).checkDebug(page, upload, click);
    await (
      await import("./source-files.js")
    ).checkSourceFiles(page, upload, click, download);
    await (
      await import("./effects.js")
    ).checkEffects(page, upload, click, download);
    await (
      await import("./motion.js")
    ).checkMotion(page, upload, click, download);
    await (
      await import("./guides.js")
    ).checkGuides(page, upload, click, download);
    await (
      await import("./bitmap-fill.js")
    ).checkBitmapFill(page, upload, click, download);
    await (
      await import("./classic-text.js")
    ).checkClassicText(page, upload, click, download);
    await (
      await import("./reshape.js")
    ).checkReshape(page, upload, click, download);
    await (
      await import("./merge-drawing.js")
    ).checkMergeDrawing(page, upload, click, download);
    await (await import("./previews.js")).checkPreviews(page, upload, click);
    await (
      await import("./transfer.js")
    ).checkTransfer(page, upload, click, download);
    await (await import("./frame-menu.js")).checkFrameMenu(page, upload, click);
    await (
      await import("./reverse.js")
    ).checkReverse(page, upload, click, download);
    await (
      await import("./ranges.js")
    ).checkRanges(page, upload, click, download);
    await (
      await import("./onion-layers.js")
    ).checkOnionLayers(page, upload, click, download);
    await (
      await import("./property-keys.js")
    ).checkPropertyKeys(page, upload, click, download);
    await (
      await import("./mask-export.js")
    ).checkMaskExport(page, upload, click, download);
    await (
      await import("./limits.js")
    ).checkLimits(page, upload, click, download);
    await (
      await import("./chain.js")
    ).checkChain(page, upload, click, download);
    await (
      await import("./hints.js")
    ).checkHints(page, upload, click, download);
    await (
      await import("./accessibility.js")
    ).checkAccessibility(page, upload, click, download);
    await (
      await import("./tab-order.js")
    ).checkTabOrder(page, upload, click, download);
    await (
      await import("./binary-text.js")
    ).checkBinaryTextImport(page, click, download);
    await (await import("./binary-bitmap.js")).checkBinaryBitmap(page);
    await (
      await import("./folders.js")
    ).checkFolders(page, upload, click, download);
    await (
      await import("./layer-copy.js")
    ).checkLayerCopy(page, upload, click, download);
    for (const [id, title] of [
      ["timing", "Timing Lab"],
      ["reach", "Reach"],
      ["posing", "Pose Lab"],
      ["airtime", "Air Time"],
      ["workshop", "Symbol workshop"],
      ["pip", "Pip"],
      ["peek", "Peek"],
      ["relay", "Relay"],
      ["switchboard", "Switchboard"],
      ["clockbloom", "Clockbloom"],
      ["petalpost", "Petal Post"],
      ["cutroom", "Cutroom"],
    ]) {
      if (id === "pip") await page.selectOption("#collection", "motion");
      await click(id);
      await page.waitForSelector("#work:visible");
      assert.equal(await page.inputValue("#name"), title);
      if (id === "cutroom") {
        await click("test");
        await page.route("**/cutroom-sample", route => route.fulfill({ status: 404 }), { times: 1 });
        await page.click("#openSample", { timeout: 50000 });
        await page.locator("#error").filter({ hasText: "Could not load Studio.cutroom" }).waitFor();
        await click("openSample");
        const movie = page.frameLocator("#movie iframe");
        await movie.getByLabel("statusLine").filter({ hasText: "Project opened" }).waitFor({ state: "attached" });
        assert.equal(await movie.getByLabel("pgmLength").textContent(), "00:00:08:00");
        await page.waitForSelector("#openSample", { state: "hidden" });
        await page.click("#movie [data-close]");
      }
      await click("projects");
    }
    await page.selectOption("#collection", "studio");
    await page.click("#blank");
    await page.fill("#projectTitle", "  ");
    await click("confirmnew");
    assert.equal(await page.inputValue("#name"), "Untitled");
    await click("projects");
    await click("blank");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const summary = page.locator("#properties summary").first();
    await summary.click();
    assert.equal(await page.locator("#properties details[open]").count(), 0);
    await summary.click();
    await click("dockToggle");
    assert.equal(
      await page.locator("aside").evaluate((el) => el.offsetWidth),
      48,
    );
    await click("libraryTab");
    assert.ok(await page.isVisible("#assets"));
    await click("propertiesTab");
    const grip = page.locator("#dockGrip");
    await grip.press("ArrowLeft");
    await grip.press("ArrowRight");
    await grip.press("Home");
    const gripBounds = await grip.boundingBox();
    await page.mouse.move(gripBounds.x + 2, gripBounds.y + 40);
    await page.mouse.down();
    await page.mouse.move(gripBounds.x - 38, gripBounds.y + 40);
    await page.mouse.up();
    assert.ok(
      await page.locator("aside").evaluate((el) => el.offsetWidth > 340),
    );
    await grip.dblclick();
    await click("timeToggle");
    assert.ok(await page.isHidden("#rows"));
    await click("timeToggle");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("F8");
    assert.equal(await page.locator("#symbolDialog").isVisible(), false);
    await page.keyboard.press("Control+F8");
    await page.fill("#newSymbolName", "Free symbol");
    await page.check('#newSymbolForm [value="loop"]');
    await click("createSymbol");
    await draw("rect", 368, 200, 64, 40);
    await page.locator("#crumbs button").first().click();
    await libraryTab();
    const free = page
      .locator("#library")
      .getByText("Free symbol", { exact: true });
    await free.click({ button: "right" });
    await click("libraryDuplicate");
    assert.equal(await page.locator("#rows .track").count(), 1);
    await page
      .locator("#library")
      .getByText("Free symbol copy", { exact: true })
      .click({ button: "right" });
    await click("libraryEdit");
    assert.equal(await page.locator("#rows .track").count(), 2);
    await page.locator("#crumbs button").first().click();
    await free.click();
    assert.equal(
      await page.getByLabel("Playback", { exact: true }).inputValue(),
      "loop",
    );
    await click("newSymbol");
    await page.check('#newSymbolForm [value="button"]');
    await click("createSymbol");
    assert.equal(
      await page.getByTitle("Scene · 4", { exact: true }).innerText(),
      "Hit",
    );
    await click("projects");
    await click("blank");
    await page.dispatchEvent("#surface", "drop");
    const surface = page.locator("#surface");
    await surface.dblclick();
    await draw("circle", 400, 80, 24, 24);
    await draw("rect", 80, 80, 128, 64);
    await click("convert");
    await click("makeClip");
    await prop("Rotation", 90);
    await prop("Scale X %", 0);
    const inPlace = page.getByText("Edit in place", { exact: true });
    await (await reveal(inPlace)).click();
    assert.match(await page.innerText("#note"), /flattened/);
    await prop("Scale X %", 100);
    await frame(7);
    await (await reveal(inPlace)).click();
    await click("onion");
    await click("onion");
    await draw("rect", 64, 112, -16, 32);
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "32",
    );
    assert.equal(
      await page.getByLabel("Y", { exact: true }).inputValue(),
      "16",
    );
    await (await reveal(inPlace)).click();
    assert.equal(await page.locator("#crumbs button").count(), 3);
    await surface.dblclick();
    await surface.dblclick();
    assert.equal(await page.inputValue("#frame"), "7");
    await click("projects");
    await click("blank");
    for (const tool of [
      "rect",
      "circle",
      "input",
      "output",
      "button",
      "pencil",
      "line",
    ]) {
      await draw(tool, 80, 80, 128, 64);
      await page.getByLabel("Outline · all layers").click();
      await click("key");
      await click("convert");
      await page.fill("#clipName", "Wrapped " + tool);
      await page.getByLabel("Middle center").click();
      if (tool === "circle") await page.selectOption("#clipType", "loop");
      await click("makeClip");
      assert.equal(
        await page.getByLabel("Playback", { exact: true }).inputValue(),
        tool === "circle" ? "loop" : "",
      );
      if (tool === "circle") {
        await click("convert");
        await click("makeClip");
        assert.equal(
          await page.getByLabel("Playback", { exact: true }).inputValue(),
          "",
        );
        await click("undo");
      }
      assert.equal(await page.getByLabel("Pivot X").inputValue(), "64");
      if (tool === "rect") {
        const source = page
          .locator("#library")
          .getByText("Wrapped rect", { exact: true });
        await libraryTab();
        await source.dragTo(surface, { targetPosition: { x: 265, y: 120 } });
        assert.equal(await page.getByLabel("Pivot X").inputValue(), "64");
        await click("undo");
        const b = await surface.boundingBox();
        await surface.dblclick({
          position: { x: (b.width * 110) / 800, y: (b.height * 105) / 440 },
        });
        assert.equal(await page.locator("#crumbs button").count(), 2);
        await page.locator("#crumbs button").first().click();
      }
      await click("projects");
      await click("blank");
    }
    await click("projects");
    await click("posing");
    const outlines = () => page.getByLabel("Outline · all layers").click();
    await outlines();
    await outlines();
    await click("test");
    await page
      .frameLocator("iframe")
      .locator("canvas")
      .waitFor({ timeout: 15000 });
    await page.click("#movie [data-close]");
    const visibility = page.getByLabel("Visibility · rigLeftArm", {
      exact: true,
    });
    const lockAll = page.getByLabel("Lock · all layers", { exact: true });
    await visibility.click();
    assert.equal(await page.locator("#joints circle").count(), 9);
    await visibility.click();
    await visibility.click({ modifiers: ["Alt"] });
    assert.equal(
      await page.locator(".track:not(:first-child) .hidden:checked").count(),
      12,
    );
    await visibility.click({ modifiers: ["Alt"] });
    await lockAll.click();
    assert.equal(await page.locator("#joints circle").count(), 0);
    await lockAll.click();
    const swipe = async (cancel) => {
      const b = await visibility.boundingBox();
      await page.mouse.move(b.x + 10, b.y + 10);
      await page.mouse.down();
      await page.mouse.move(b.x + 10, b.y + 64, { steps: 3 });
      if (cancel) await visibility.dispatchEvent("pointercancel");
      await page.mouse.up();
    };
    await page.click('[title="rigLeftArm · 1"]');
    await (await reveal(page.getByLabel("Layer height"))).selectOption("2");
    await swipe(false);
    assert.equal(
      await page.locator(".track:not(:first-child) .hidden:checked").count(),
      2,
    );
    await click("undo");
    await click("undo");
    await swipe(true);
    await visibility.click({ modifiers: ["Alt"] });
    await visibility.click({ modifiers: ["Alt"] });
    await swipe(false);
    assert.equal(
      await page.locator(".track:not(:first-child) .hidden:checked").count(),
      3,
    );
    await click("undo");
    assert.equal(await page.locator("#joints circle").count(), 12);
    await page.click('[title="rigRightArm · 1"]');
    await click("convert");
    await page.click("#groupBox summary");
    await page
      .locator("#members")
      .getByText("rigRightForearm", { exact: true })
      .click();
    await click("makeClip");
    assert.match(await page.innerText("#groupError"), /entire rig/);
    await page
      .locator("#members")
      .getByText("rigRightHand", { exact: true })
      .click();
    await click("makeClip");
    await inspectButton("Edit symbol");
    assert.equal(await page.locator("#joints circle").count(), 3);
    assert.equal(
      await page.getByTitle("rigRightArm · 13", { exact: true }).innerText(),
      "◆",
    );
    await click("undo");
    assert.equal(await page.locator("#joints circle").count(), 12);
    await click("projects");
    await click("blank");
    await draw("rect", 80, 80, 128, 64);
    await click("convert");
    await page.selectOption("#clipType", "button");
    await click("makeClip");
    await inspectButton("Edit symbol");
    await page.keyboard.press("F5");
    await page.keyboard.press("Shift+F5");
    assert.equal(
      await page.getByTitle("Scene · 4", { exact: true }).innerText(),
      "Hit",
    );
    for (const [f, alpha] of [
      [2, 60],
      [3, 25],
      [4, 100],
    ]) {
      await page.getByTitle("face · " + f, { exact: true }).click();
      await prop("Opacity %", alpha);
    }
    await prop("X", 48);
    await page.locator("#crumbs button").first().click();
    await click("test");
    const previewButton = page.frameLocator("iframe").locator("canvas");
    await previewButton.waitFor({ timeout: 15000 });
    const rectButton = await previewButton.boundingBox();
    const overButton = (x) =>
      page.mouse.move(
        rectButton.x + (x * rectButton.width) / 800,
        rectButton.y + (100 * rectButton.height) / 440,
      );
    const shade = () =>
      previewButton.evaluate(
        (c) => c.getContext("2d").getImageData(160, 100, 1, 1).data[0],
      );
    await overButton(100);
    const upColor = await shade();
    await overButton(240);
    const overColor = await shade();
    assert.notEqual(upColor, overColor);
    await page.mouse.down();
    assert.notEqual(await shade(), overColor);
    await page.mouse.up();
    await overButton(100);
    assert.equal(await shade(), upColor);
    await page.click("#movie [data-close]");
    await click("projects");
    await click("blank");
    const keyCell = (name, n) =>
      page.getByTitle(name + " · " + n, { exact: true });
    const op = (value) => page.selectOption("#frameOps", value);
    await op("paste");
    await op("span");
    await draw("rect", 80, 80, 128, 64);
    await prop("Instance", "rangeBox");
    const resizePanel = async (id, x, y, cancel = false) => {
      const node = page.locator("#" + id),
        b = await node.boundingBox();
      await page.mouse.move(b.x + 2, b.y + 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 2 + x, b.y + 2 + y);
      if (cancel) await node.dispatchEvent("pointercancel");
      await page.mouse.up();
    };
    const panelSize = async () =>
      (await page.locator(".timeline").boundingBox()).height;
    const heightBefore = await panelSize();
    await resizePanel("timelineGrip", 0, -40);
    assert.equal(await panelSize(), heightBefore + 40);
    await resizePanel("timelineGrip", 0, 40);
    await resizePanel("namesGrip", 50, 0, true);
    const namesWidth = async () =>
      (await page.locator(".layerHead").first().boundingBox()).width;
    assert.equal(await namesWidth(), 180);
    await resizePanel("namesGrip", 42, 0);
    assert.equal(await namesWidth(), 222);
    await resizePanel("namesGrip", -42, 0);
    await keyCell("Scene", 1).click();
    await slideKey("Scene", 1, 2);
    await slideKey("Scene", 2, 7);
    assert.equal(await page.inputValue("#frame"), "7");
    await slideKey("Scene", 7, 2, "", true);
    assert.equal(await page.inputValue("#frame"), "7");
    await page.selectOption("#frameWidth", "44");
    await frame(25);
    await click("centerFrame");
    const mid = await keyCell("Scene", 25).boundingBox();
    const rowRect = await page.locator("#rows").boundingBox();
    assert.ok(
      Math.abs(
        mid.x + mid.width / 2 - (rowRect.x + (rowRect.width + 180) / 2),
      ) < 12,
    );
    await frame(1);
    await click("centerFrame");
    await keyCell("rangeBox", 1).click();
    const sizeOfRow = async () => {
      const { width, height } = await keyCell("rangeBox", 1).boundingBox();
      return [width, height];
    };
    for (const width of [10, 15, 30, 44, 2, 6, 4]) {
      await page.selectOption("#frameWidth", String(width));
      assert.deepEqual(await sizeOfRow(), [width, 26]);
    }
    await click("fitTimeline");
    assert.equal(await page.inputValue("#frameWidth"), "fit");
    assert.ok(await page.locator("#rows").evaluate(
      (rows) => rows.scrollWidth <= rows.clientWidth + 1,
    ));
    await click("fitTimeline");
    assert.equal(await page.inputValue("#frameWidth"), "4");
    await page.selectOption("#frameWidth", "20");
    assert.deepEqual(await sizeOfRow(), [20, 26]);
    await click("shortRows");
    await (await reveal(page.getByLabel("Layer height"))).selectOption("3");
    assert.deepEqual(await sizeOfRow(), [20, 54]);
    await click("undo");
    assert.deepEqual(await sizeOfRow(), [20, 18]);
    await click("shortRows");
    await op("copy");
    await op("span");
    await op("copy");
    await click("tween");
    await frame(5);
    await click("key");
    await prop("X", 240);
    await frame(3);
    await click("onion");
    await page.selectOption("#onionSize", "2");
    const opacity = (x) =>
      page
        .locator("#ghosts")
        .evaluate(
          (el, x) => el.getContext("2d").getImageData(x, 96, 1, 1).data[3],
          x,
        );
    await keyCell("Scene", 1).click();
    await keyCell("rangeBox", 3).click();
    const tint = () =>
      keyCell("rangeBox", 2).evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
    const normalTint = await tint();
    await click("tintRows");
    assert.notEqual(await tint(), normalTint);
    await click("tintRows");
    assert.equal(await tint(), normalTint);
    await slideKey("Scene", 1, 2);
    assert.equal(await page.locator(".ghostSpan").count(), 4);
    await slideKey("Scene", 5, 6);
    assert.equal(await page.locator(".ghostSpan").count(), 5);
    await page.selectOption("#onionSize", "2");
    await click("editRange");
    await draw("select", 176, 96, 32, 8);
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "192",
    );
    await frame(5);
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "272",
    );
    await frame(6);
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "240",
    );
    await click("undo");
    await frame(3);
    await click("editRange");
    assert.ok((await opacity(90)) > 0);
    assert.ok((await opacity(345)) > 0);
    assert.equal(await opacity(15), 0);
    await click("onionLines");
    assert.equal(await opacity(90), 0);
    assert.ok((await opacity(80)) > 0);
    await click("onionLines");
    const wire = page.getByLabel("Outline · rangeBox");
    await wire.click();
    await (
      await reveal(page.getByLabel("Layer outline color"))
    ).fill("#ff0000");
    const wirePixel = (x) =>
      page
        .locator("#art canvas")
        .evaluate(
          (el, x) =>
            Array.from(el.getContext("2d").getImageData(x, 96, 1, 1).data),
          x,
        );
    const edge = await wirePixel(160);
    assert.equal(edge[0], 255);
    assert.ok(edge[1] < 100 && edge[2] < 100);
    assert.deepEqual(await wirePixel(175), [255, 255, 255, 255]);
    await wire.click();
    assert.notDeepEqual(await wirePixel(175), [255, 255, 255, 255]);
    await click("anchorOnion");
    await slideKey("Scene", 5, 6);
    await page.selectOption("#onionSize", "2");
    await frame(12);
    assert.ok((await opacity(90)) > 0);
    assert.equal(await page.locator(".ghostSpan").count(), 5);
    await page.getByLabel("Lock · rangeBox").click();
    assert.equal(await opacity(90), 0);
    await page.getByLabel("Lock · rangeBox").click();
    await click("anchorOnion");
    await page.selectOption("#onionSize", "5");
    assert.equal(await page.locator(".ghostSpan").count(), 11);
    await page.selectOption("#onionSize", "all");
    assert.equal(await page.locator(".ghostSpan").count(), 48);
    await page.selectOption("#onionSize", "2");
    await click("onion");
    const rangeCell = (n) => keyCell("rangeBox", n);
    await rangeCell(2).click();
    await op("reverse");
    await rangeCell(2).dblclick();
    assert.equal(await page.locator(".keySelected").count(), 4);
    await op("span");
    assert.equal(await page.locator(".keySelected").count(), 4);
    await op("reverse");
    assert.match(await page.innerText("#note"), /both ends/);
    await op("all");
    assert.equal(await page.locator(".keySelected").count(), 48);
    await rangeCell(1).click();
    await rangeCell(5).click({ modifiers: ["Meta"] });
    await op("copy");
    assert.match(await page.innerText("#note"), /contiguous/);
    await rangeCell(5).click({ modifiers: ["Shift"] });
    await op("copy");
    await op("reverse");
    const xval = () => page.getByLabel("X", { exact: true }).inputValue();
    assert.equal(await xval(), "240");
    await rangeCell(5).click();
    assert.equal(await xval(), "80");
    await click("undo");
    await rangeCell(9).click();
    await op("paste");
    await rangeCell(11).click();
    assert.equal(await xval(), "160");
    await rangeCell(10).click();
    await rangeCell(12).click({ modifiers: ["Shift"] });
    await op("cut");
    assert.match(await rangeCell(10).getAttribute("class"), /blank/);
    await rangeCell(13).click();
    assert.equal(await xval(), "240");
    await draw("circle", 48, 48, 40, 40);
    await op("paste");
    assert.equal(await xval(), "120");
    await click("undo");
    await click("newSymbol");
    await page.check('#newSymbolForm [value="button"]');
    await click("createSymbol");
    await frame(4);
    await op("paste");
    assert.match(await page.innerText("#note"), /enough frames/);
    await frame(1);
    await op("paste");
    assert.equal(await xval(), "120");
    await page.locator("#crumbs button").first().click();
    await rangeCell(1).click();
    await op("copy");
    await inspectButton("Edit symbol");
    await op("paste");
    assert.match(await page.innerText("#note"), /recursive/);
    await click("projects");
    await click("blank");
    async function slideKey(name, from, to, mod = "", cancel = false) {
      const cell = keyCell(name, from);
      await cell.scrollIntoViewIfNeeded();
      const b = await cell.boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      if (mod) await page.keyboard.down(mod);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + (to - from) * b.width, y, { steps: 3 });
      if (cancel) await cell.dispatchEvent("pointercancel");
      await page.mouse.up();
      if (mod) await page.keyboard.up(mod);
    }
    await draw("rect", 80, 80, 128, 64);
    const label = await page
      .getByLabel("Instance", { exact: true })
      .inputValue();
    await keyCell(label, 1).click();
    await keyCell(label, 1).click({ modifiers: ["Shift"] });
    await slideKey(label, 1, 4);
    assert.equal(await keyCell(label, 4).textContent(), "◆");
    assert.match(await keyCell(label, 1).getAttribute("class"), /blank/);
    await slideKey(label, 4, 5, "", true);
    assert.equal(await keyCell(label, 5).textContent(), "");
    await slideKey(label, 4, 8, "Alt");
    await slideKey(label, 4, 8);
    assert.match(await page.innerText("#note"), /already exists/);
    await keyCell(label, 4).click();
    await keyCell(label, 8).click({ modifiers: ["Meta"] });
    assert.match(await keyCell(label, 8).getAttribute("class"), /keySelected/);
    await keyCell(label, 8).click({ modifiers: ["Meta"] });
    await keyCell(label, 8).click({ modifiers: ["Shift"] });
    await slideKey(label, 4, 6);
    assert.equal(await keyCell(label, 10).textContent(), "◆");
    await click("undo");
    await click("undo");
    await click("undo");
    await click("undo");
    await click("ask");
    await page.fill("#aiPrompt", "");
    await page.selectOption("#provider", "local");
    await click("aiGenerate");
    await page.fill("#aiPrompt", "stop");
    await page.selectOption("#provider", "local");
    await click("aiGenerate");
    await page
      .locator("#aiStatus")
      .filter({ hasText: "Local recipe supports" })
      .waitFor();
    await page.selectOption("#provider", "openai");
    await page.locator("#aiPrompt").press("Control+Enter");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#aiApply:enabled", { timeout: 45000 });
    assert.equal(await page.inputValue("#aiCode"), "stop();");
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (value) => {
        window.copied = value;
      };
    });
    await click("copyDraft");
    assert.equal(await page.evaluate(() => window.copied), "stop();");
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error("Denied");
      };
    });
    await click("copyDraft");
    assert.equal(await page.innerText("#copyDraft"), "Select all");
    await page.evaluate(() => {
      delete navigator.clipboard.writeText;
    });
    await page.locator("#aiPrompt").press("a");
    await page.locator("#aiPrompt").press("Shift+Enter");
    assert.ok(await page.isHidden("#review"));
    await page.locator("#aiPrompt").fill("");
    await click("aiCancel");
    await click("actions");
    assert.equal(await page.inputValue("#script"), "");
    await page.click("#code [data-close]");
    await click("ask");
    await click("rigExample");
    await page.selectOption("#provider", "local");
    await click("aiGenerate");
    await page.waitForSelector("#aiApply:enabled", { timeout: 45000 });
    assert.match(await page.inputValue("#aiCode"), /startDrag/);
    await click("aiApply");
    await page
      .locator('[title="rigRightHand · 1"]')
      .waitFor({ state: "attached" });
    const joint = (part) => page.getByLabel("rigRightArm " + part);
    const dragBone = async (part, dx, dy, cancel = false) => {
      const b = await joint(part).boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      if (cancel) await page.dispatchEvent("#joints", "pointercancel");
      await page.mouse.up();
    };
    await click("bones");
    assert.equal(await joint("tip").isVisible(), false);
    await click("bones");
    const tip = () => joint("tip").getAttribute("cx");
    const original = await tip();
    await dragBone("tip", 35, -14, true);
    assert.equal(await tip(), original);
    await dragBone("root", 24, -8);
    assert.equal(Number(await tip()), Number(original) + 24);
    await click("undo");
    await dragBone("tip", -32, 8);
    assert.equal(Number(await tip()), Number(original) - 32);
    const kinematics = page.getByLabel("Kinematics");
    assert.equal(await kinematics.inputValue(), "ik");
    const deformation = page.getByLabel("Deformation");
    await (await reveal(deformation)).selectOption("@solid");
    await prop("Root width", 36);
    await prop("Tip width", 14);
    await prop("Bend radius", 27);
    await (await reveal(page.getByLabel("Skin color"))).fill("#ab4512");
    await (await reveal(deformation)).selectOption({ index: 2 });
    assert.equal(await page.getByLabel("Bend radius").inputValue(), "27");
    await (await reveal(deformation)).selectOption("");
    for (let i = 0; i < 7; i++) await click("undo");
    await (await reveal(kinematics)).selectOption("fk");
    assert.ok(Math.abs(Number(await tip()) - Number(original) + 32) < 0.001);
    await prop("Upper angle", 0);
    await prop("Bend angle", -90);
    const fkTip = Number(await tip());
    await dragBone("tip", 32, 0);
    assert.ok(Number(await tip()) > fkTip);
    await dragBone("bend", 0, 32);
    assert.ok(Number(await page.getByLabel("Upper angle").inputValue()) > 0);
    await (await reveal(kinematics)).selectOption("ik");
    assert.equal(await kinematics.inputValue(), "ik");
    await frame(2);
    await dragBone("bend", -16, 24);
    assert.equal(await kinematics.inputValue(), "fk");
    await frame(1);
    assert.equal(await kinematics.inputValue(), "ik");
    for (let i = 0; i < 8; i++) await click("undo");
    assert.equal(await tip(), original);
    await click("test");
    const bones = page.frameLocator("iframe").locator("canvas");
    await bones.waitFor({ timeout: 15000 });
    const stageRect = await bones.boundingBox();
    const atJoint = (x, y) =>
      page.mouse.move(
        stageRect.x + (x * stageRect.width) / 800,
        stageRect.y + (y * stageRect.height) / 440,
      );
    await atJoint(512, 205);
    await page.mouse.down();
    await atJoint(550, 150);
    await page.mouse.up();
    await atJoint(678, 189);
    assert.equal(
      await bones.evaluate(
        (c) => c.getContext("2d").getImageData(557, 150, 1, 1).data[0],
      ),
      255,
    );
    assert.equal(
      await bones.evaluate(
        (c) => c.getContext("2d").getImageData(557, 150, 1, 1).data[1],
      ),
      171,
    );
    await page.click("#movie [data-close]");
    await click("undo");
    assert.equal(await page.locator('[title="rigRightHand · 1"]').count(), 0);
    await click("ask");
    await click("aiCancel");
    for (const [name, y] of [
      ["leftUpperArm", 80],
      ["leftForearm", 144],
      ["leftHand", 208],
    ]) {
      await draw("rect", 110, y, 16, 64);
      await prop("Instance", name);
    }
    await click("ask");
    await click("rigExample");
    await page.selectOption("#provider", "local");
    await click("aiGenerate");
    await page.waitForSelector("#aiApply:enabled", { timeout: 45000 });
    assert.match(await page.innerText("#aiStatus"), /leftHand/);
    await click("editDraft");
    assert.ok(await page.isDisabled("#mainSource"));
    await click("apply");
    await page.click('[title="leftUpperArm · 1"]');
    assert.equal(
      await page.getByLabel("Lower bone").inputValue(),
      "leftForearm",
    );
    assert.equal(await page.getByLabel("IK target").inputValue(), "leftHand");
    assert.equal(await page.getByLabel("Upper length").inputValue(), "64");
    await click("test");
    await bones.waitFor({ timeout: 15000 });
    const sampleHand = (x, y) =>
      bones.evaluate(
        (c, [x, y]) =>
          Array.from(c.getContext("2d").getImageData(x, y, 1, 1).data),
        [x, y],
      );
    const handColor = await sampleHand(120, 245);
    assert.notDeepEqual(handColor, await sampleHand(216, 184));
    await atJoint(120, 245);
    await page.mouse.down();
    await atJoint(220, 160);
    await page.mouse.up();
    assert.deepEqual(await sampleHand(216, 184), handColor);
    await page.click("#movie [data-close]");
    await click("undo");
    await page.click('[title="leftUpperArm · 1"]');
    assert.equal(await page.getByLabel("Lower bone").inputValue(), "");
    await click("projects");
    await click("blank");
    await click("ask");
    await click("orbExample");
    await page.selectOption("#provider", "local");
    await click("aiGenerate");
    await page.waitForSelector("#aiApply:enabled", { timeout: 45000 });
    assert.match(await page.inputValue("#aiCode"), /gotoAndPlay/);
    await click("aiApply");
    await click("test");
    const generated = page.frameLocator("iframe").locator("canvas");
    await generated.waitFor({ timeout: 15000 });
    const orbPixel = () =>
      generated.evaluate(
        (c) => c.getContext("2d").getImageData(544, 220, 1, 1).data[0],
      );
    assert.equal(await orbPixel(), 255);
    // Wait for the preview iframe to finish layout before hit testing.
    const rect = await generated.boundingBox();
    await generated.click({
      position: { x: rect.width * 0.22, y: rect.height * 0.5 },
    });
    assert.equal(await orbPixel(), 23);
    await page.click("#movie [data-close]");
    await click("undo");
    await click("actions");
    assert.equal(await page.inputValue("#script"), "");
    await page.click("#code [data-close]");
    await click("projects");
    await click("blank");
    await (await import("./stacking.js")).checkStacking(page, click, download);
    await click("kit");
    await page.setInputFiles("#kitFile", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await click("confirmkit");
    await page.getByText(/No supported visible/).waitFor();
    await page.setInputFiles("#kitFile", "coverage/selection.json");
    await page.evaluate(async () => {
      const file = document.querySelector("#kitFile").files[0];
      const body = await file.text();
      file.text = () =>
        new Promise((resolve) => {
          window.finishImport = () => resolve(body);
        });
      document.querySelector("#confirmkit").click();
      document.querySelector("#kitDialog").close();
      window.finishImport();
    });
    await click("kit");
    await page.setInputFiles("#kitFile", "coverage/selection.json");
    await click("confirmkit");
    await page.getByText(/Library updated/).waitFor();
    const library = async (title) => {
      await libraryTab();
      await page
        .locator("#library")
        .getByText(title, { exact: true })
        .last()
        .click();
    };
    await libraryTab();
    await page.check("#linkedKit");
    await library("Avatar");
    await inspectButton("Edit symbol");
    await library("Avatar");
    await page.getByText("A symbol cannot contain itself.").waitFor();
    await page.locator("#crumbs button").first().click();
    await library("Avatar");
    assert.equal(
      await page.getByLabel("Library name").inputValue(),
      "Avatar · clip",
    );
    await inspectButton("Break apart");
    await library("Avatar");
    await inspectButton("Break apart");
    await libraryTab();
    await page.uncheck("#linkedKit");
    await library("Avatar");
    await prop("Width", 85);
    await library("Button / Save");
    await prop("Text", "Edited");
    await library("Input / Email · control");
    await prop("X", 240);
    await library("Button / Save · control");
    await prop("Y", 130);
    await prop("Caption", "Send");
    await click("test");
    await page
      .frameLocator("iframe")
      .getByText("Send")
      .waitFor({ timeout: 15000 });
    await page
      .frameLocator("iframe")
      .getByRole("textbox")
      .fill("user@example.com");
    await page.click("#movie [data-close]");
    await click("projects");
    await click("station");
    await (await import("./seek.js")).checkSeek(page);
    await frame(1);
    await click("zoomIn");
    assert.equal(await page.innerText("#zoomFit"), "125%");
    await click("zoomOut");
    assert.equal(await page.innerText("#zoomFit"), "100%");
    await click("zoomFit");
    await click("ask");
    await click("departExample");
    await page.route("**/assistant", (route) => {
      setTimeout(() => route.abort().catch(() => {}), 700);
    });
    await click("aiGenerate");
    await click("stopGeneration");
    await page.getByText("Generation stopped.").waitFor();
    await page.unroute("**/assistant");
    await click("newChat");
    await click("aiCancel");
    await frame(25);
    await soundEditor(page);
    await frame(25);
    assert.equal(await page.evaluate(() => window.tones), 0);
    await frame(1);
    await page.click('[title="east · 1"]');
    await (
      await reveal(page.getByLabel("Playback", { exact: true }))
    ).selectOption("loop");
    await click("onion");
    await click("onion");
    await prop("First frame", 7);
    await click("convert");
    await click("makeClip");
    assert.equal(await page.getByLabel("First frame").inputValue(), "1");
    await click("undo");
    await prop("Library name", "Clock face");
    await libraryTab();
    await page.fill("#search", "FACE");
    assert.equal(await page.locator("#library button:visible").count(), 1);
    await page.fill("#search", "");
    await (await reveal(page.getByLabel("Swap symbol"))).selectOption("light");
    assert.equal(await page.getByLabel("First frame").inputValue(), "1");
    assert.equal(
      await page.getByLabel("Instance", { exact: true }).inputValue(),
      "east",
    );
    await click("undo");
    await frame(10);
    await (
      await reveal(page.getByLabel("Playback", { exact: true }))
    ).selectOption("single");
    await (
      await reveal(page.getByLabel("Playback", { exact: true }))
    ).selectOption("");
    await frame(1);
    await inspectButton("Edit symbol");
    await page.click('[title="hand · 1"]');
    await prop("Rotation", -15);
    await click("cutFrame");
    await click("undo");
    await inspectButton("Edit symbol");
    assert.equal(await page.getByLabel("Symbol name").inputValue(), "needle");
    await page.locator("#crumbs button").first().click();
    await click("extend");
    assert.equal(
      await page.locator(".track:first-child button").nth(26).innerText(),
      "♪",
    );
    await click("undo");
    await click("cutFrame");
    assert.equal(
      await page.locator(".track:first-child button").nth(24).innerText(),
      "♪",
    );
    await click("undo");
    await frame(25);
    await click("cutFrame");
    assert.equal(await page.inputValue("#label"), "");
    await click("undo");
    await frame(27);
    await click("extend");
    await click("undo");
    await click("projects");
    await click("restore");
    await click("projects");
    await click("open");
    page.once("dialog", (d) => d.accept());
    await upload({ scene: { version: 2, symbols: {} } });
    const small = (
      await (await page.request.get(origin + "/examples")).json()
    )[1];
    const placement = small.scene.symbols.app.children[0];
    placement.track = ["x", 1, 2, 20, 60, "linear"];
    placement.show = [1, 2];
    const tracked = structuredClone(small);
    tracked.scene.symbols.app.children[1].track = ["y", 1, 2, 31, 41, "linear"];
    await upload(tracked);
    await page.click('[title="titleField · 1"]');
    await click("convert");
    await page.click("#groupBox summary");
    await page.locator("#members input").nth(1).check();
    await click("makeClip");
    await inspectButton("Edit symbol");
    assert.equal(await page.locator("#rows .track").count(), 3);
    await click("projects");
    await upload(small);
    await click("sheet");
    await page.getByText(/Use Publish for text fields/).waitFor();
    await click("videoExport");
    await page.getByText(/WebM needs canvas layers/).waitFor();
    await click("exportMp4");
    await page.getByText(/MP4 needs canvas layers/).waitFor();
    await page.click('[title="titleField · 1"]');
    await click("cutFrame");
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "60",
    );
    await click("undo");
    await frame(2);
    await click("cutFrame");
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "20",
    );
    await click("projects");
    await click("blank");
    await prop("Frames", 2000);
    await click("sheet");
    await page.getByText(/Sprite sheet too large/).waitFor();
    await click("projects");
    await (
      await import("./sprites.js")
    ).checkSprites(page, upload, click, download);
    await (await import("./createjs.js")).checkCreateJS(page, upload, click);
    const sprites = structuredClone(small);
    sprites.scene.width = 80;
    sprites.scene.height = 40;
    sprites.scene.symbols = {
      app: {
        frames: 2,
        art: [["rect", 0, 0, 80, 40, "blue"]],
        children: [
          {
            name: "box",
            symbol: "tile",
            keys: { 1: { x: 0, visible: true }, 2: { x: 40, visible: true } },
          },
        ],
      },
      tile: { frames: 2, art: [["rect", 0, 0, 20, 20, "red"]] },
    };
    sprites.actions = {};
    const vectorDoc = structuredClone(sprites);
    const stage = vectorDoc.scene.symbols.app;
    stage.art[0][5] = "#ffffff";
    stage.sceneStarts = { 1: "Before & after", 2: 'Say "Go" <2>' };
    stage.labels = { "Go & run": 2 };
    Object.assign(vectorDoc.scene.symbols.tile, {
      kind: "rect",
      w: 20,
      h: 20,
      fill: "#ff0000",
      frames: 1,
      art: [["rect", 0, 0, 20, 20, "#ff0000"]],
    });
    stage.children.push({
      symbol: "tile",
      name: "second",
      x: 32,
      y: 20,
      show: [2, 2],
      rotation: 30,
      alpha: 0.5,
    });
    await upload(vectorDoc);
    const xfl = await download("xflExport"),
      fla = await download("flaExport");
    await xfl.saveAs("coverage/Boxes.xfl");
    await fla.saveAs("coverage/Boxes.fla");
    await click("projects");
    const chooseLegacy = (name, buffer) =>
      page.setInputFiles("#file", {
        name,
        mimeType: "application/octet-stream",
        buffer,
      });
    const rejected = page.waitForEvent("dialog");
    const badArchive = chooseLegacy("bad.xfl", Buffer.alloc(8));
    const warning = await rejected;
    assert.match(warning.message(), /Unsupported XFL/);
    await warning.accept();
    await badArchive;
    const folder = "coverage/XFL-Project";
    await mkdir(folder + "/LIBRARY", { recursive: true });
    await writeFile(folder + "/project.xfl", "marker");
    const chooseFolder = async () => {
      const picker = page.waitForEvent("filechooser");
      await click("folderOpen");
      await (await picker).setFiles(folder);
    };
    const badFolder = page.waitForEvent("dialog");
    const invalidFolder = chooseFolder();
    const missing = await badFolder;
    assert.match(missing.message(), /Unsupported XFL/);
    await missing.accept();
    await invalidFolder;
    const packed = await readFile(await xfl.path());
    let index = 0;
    while (packed.readUInt32LE(index) === 0x04034b50) {
      const size = packed.readUInt32LE(index + 18),
        base = index + 30,
        start = base + packed.readUInt16LE(index + 26);
      const name = packed.toString("utf8", base, start);
      assert.ok(["DOMDocument.xml", "LIBRARY/Artwork1.xml"].includes(name));
      await writeFile(
        folder + "/" + name,
        packed.subarray(start, start + size),
      );
      index = start + size;
    }
    await chooseFolder();
    await page.waitForSelector("#work:visible");
    assert.equal(await page.inputValue("#name"), "XFL-Project");
    await page.getByTitle("box · 2", { exact: true }).click();
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "40",
    );
    await click("projects");
    packed[60] ^= 1;
    const corrupt = page.waitForEvent("dialog");
    const attempt = chooseLegacy("corrupt.xfl", packed);
    const notice = await corrupt;
    assert.match(notice.message(), /Unsupported XFL/);
    await notice.accept();
    await attempt;
    await chooseLegacy("Nested.fla", nestedXfl());
    await page.waitForSelector("#work:visible");
    assert.match(await page.textContent("#note"), /Embedded fonts replaced/);
    const nested = JSON.parse(
      await readFile(await (await download("save")).path(), "utf8"),
    );
    const defs = nested.scene.symbols;
    assert.equal(nested.scene.height, 400);
    assert.deepEqual(nested.actions, {});
    // The nested drawing "Icon 0 Shape" is not a library symbol.
    assert.deepEqual(
      Object.values(defs)
        .map((d) => d.title)
        .filter((title) => /^Icon [0-9]+$/.test(title))
        .sort(),
      Array.from({ length: 20 }, (_, i) => "Icon " + i).sort(),
    );
    const [first, second] = defs.scene.children;
    assert.equal(first.name, "button1");
    assert.equal(first.x, 12);
    assert.equal(first.scaleY, -1);
    const shared = defs[first.symbol].children[0];
    assert.equal(shared.alpha, 0.5);
    assert.equal(shared.symbol, defs[second.symbol].children[0].symbol);
    const paintDef = defs[defs[shared.symbol].children[0].symbol];
    assert.equal(paintDef.art[0][0], "vector");
    assert.match(paintDef.art[0][6], /Q/);
    assert.equal(paintDef.art[0][7].stops.length, 2);
    assert.equal(await page.locator("#library button").count(), 20);
    assert.equal(defs[defs.scene.children.at(-1).symbol].text, "Title");
    await click("projects");
    await chooseLegacy("Timeline.fla", timelineXfl());
    await page.waitForSelector("#work:visible");
    const importedGame = JSON.parse(
      await readFile(await (await download("save")).path(), "utf8"),
    );
    const gameDefs = importedGame.scene.symbols;
    assert.equal(gameDefs.scene.frames, 3);
    assert.equal(gameDefs.scene.labels.menu, 2);
    const group = gameDefs.scene.children[0];
    assert.deepEqual(group.show, [2, 3]);
    const member = gameDefs[group.symbol].children[0];
    assert.equal(group.x + member.x, 12);
    assert.equal(group.y + member.y, 18);
    assert.equal(gameDefs[member.symbol].kind, "paint");
    assert.equal(importedGame.legacy.scripts[0].source, "stop();");
    assert.deepEqual(importedGame.actions, {});
    assert.deepEqual(gameDefs.scene.scripts, {});
    await click("projects");
    await chooseLegacy("Square.fla", compressedXfl());
    await page.getByTitle("actor · 4", { exact: true }).click();
    assert.equal(await page.getByLabel("X", { exact: true }).inputValue(), "0");
    await click("projects");
    for (const archive of [xfl, fla]) {
      await chooseLegacy(
        archive.suggestedFilename(),
        await readFile(await archive.path()),
      );
      await page.waitForSelector("#work:visible");
      assert.equal(await page.locator("#library button").count(), 1);
      await page.getByTitle("box · 2", { exact: true }).click();
      assert.equal(
        await page.getByLabel("X", { exact: true }).inputValue(),
        "40",
      );
      const reopened = JSON.parse(
        await readFile(await (await download("save")).path(), "utf8"),
      );
      assert.deepEqual(
        reopened.scene.symbols.scene.sceneStarts,
        stage.sceneStarts,
      );
      assert.deepEqual(reopened.scene.symbols.scene.labels, stage.labels);
      await prop("X", 42);
      await page.getByTitle("second · 2", { exact: true }).click();
      assert.equal(Number(await page.getByLabel("Opacity %", { exact: true }).inputValue()), 50);
      assert.ok(
        Math.abs(
          Number(
            await page.getByLabel("Rotation", { exact: true }).inputValue(),
          ) - 30,
        ) < 0.1,
      );
      await click("projects");
    }
    await upload(sprites);
    await click("xflExport");
    await page.getByText(/Unsupported XFL/).waitFor();
    await click("projects");
    const guides = structuredClone(sprites);
    guides.scene.symbols.cross = {
      frames: 1,
      art: [["rect", 0, 0, 20, 20, "green"]],
    };
    guides.scene.symbols.nest = {
      frames: 1,
      children: [{ name: "inside", symbol: "tile", hidden: true }],
    };
    guides.scene.symbols.app.children.push(
      { name: "gridReference", symbol: "cross", x: 20 },
      { name: "folder", symbol: "nest", x: 60 },
    );
    await upload(guides);
    const guideRow = page
      .locator(".layerHead button")
      .filter({ hasText: "gridReference" });
    await guideRow.click({ button: "right" });
    await click("guideCommand");
    assert.match(await guideRow.innerText(), /⌖/);
    await guideRow.click({ button: "right" });
    await click("guideCommand");
    await guideRow.click();
    await inspectButton("Make guide");
    const guidePixels = async () => {
      await click("test");
      const c = page.frameLocator("iframe").locator("canvas");
      await c.waitFor({ timeout: 15000 });
      const colors = await c.evaluate((el) =>
        [25, 65].map((x) =>
          Array.from(el.getContext("2d").getImageData(x, 4, 1, 1).data).slice(
            0,
            3,
          ),
        ),
      );
      await page.click("#movie [data-close]");
      return colors;
    };
    assert.deepEqual(await guidePixels(), [
      [0, 0, 255],
      [255, 0, 0],
    ]);
    await page.locator(".track:first-child button:first-child").click();
    await (
      await reveal(page.getByLabel("Publish hidden layers"))
    ).selectOption("exclude");
    assert.deepEqual(await guidePixels(), [
      [0, 0, 255],
      [0, 0, 255],
    ]);
    await download("sheet");
    await (
      await reveal(page.getByLabel("Publish hidden layers"))
    ).selectOption("include");
    await download("sheet");
    await click("projects");
    const videoDoc = structuredClone(sprites);
    videoDoc.scene.symbols.app.frames = 12;
    videoDoc.scene.fps = 12;
    await upload(videoDoc);
    await click("projects");
    const wide = structuredClone(sprites);
    wide.scene.width = 7000;
    await upload(wide);
    await click("swfExport");
    await page.getByText(/Sprite sheet too large/).waitFor();
    await click("projects");
    await upload(videoDoc);
    const swf = await download("swfExport");
    await swf.saveAs("coverage/animation.swf");
    const dataSWF = await readFile(await swf.path());
    assert.equal(dataSWF.toString("ascii", 0, 3), "FWS");
    assert.equal(dataSWF.readUInt32LE(4), dataSWF.length);
    assert.equal(dataSWF.readUInt16LE(20), 12);
    assert.equal(dataSWF.readUInt16LE(22) >>> 6, 69);
    const swfFile = (buffer) =>
      page.setInputFiles("#file", {
        name: "Legacy.swf",
        mimeType: "application/x-shockwave-flash",
        buffer,
      });
    await click("projects");
    const invalidSWF = async (buffer) => {
      const event = page.waitForEvent("dialog");
      const input = swfFile(buffer);
      const dialog = await event;
      assert.match(dialog.message(), /unsupported SWF|SWF images exceed/);
      await dialog.accept();
      await input;
    };
    await invalidSWF(Buffer.alloc(1));
    await invalidSWF(Buffer.alloc(20));
    await invalidSWF(dataSWF.subarray(0, 28));
    const bad = Buffer.from(dataSWF);
    bad.writeUInt32LE(0xfffffff, 30);
    await invalidSWF(bad);
    const oversizedSWF = Buffer.from(dataSWF),
      pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    let pngAt = 0,
      pngCount = 0;
    while ((pngAt = oversizedSWF.indexOf(pngSignature, pngAt)) !== -1) {
      oversizedSWF.writeUInt32BE(4000, pngAt + 16);
      oversizedSWF.writeUInt32BE(4000, pngAt + 20);
      pngAt += pngSignature.length;
      pngCount++;
    }
    assert.equal(pngCount, 12);
    await page.evaluate(() => {
      window.realDecoder = window.createImageBitmap;
      window.bitmapDecodeCalls = 0;
      window.createImageBitmap = (...args) => {
        window.bitmapDecodeCalls++;
        return window.realDecoder(...args);
      };
    });
    await invalidSWF(oversizedSWF);
    assert.equal(await page.evaluate(() => window.bitmapDecodeCalls), 0);
    await page.evaluate(() => {
      window.createImageBitmap = window.realDecoder;
    });
    await page.evaluate(() => {
      window.realDecoder = window.createImageBitmap;
      window.createImageBitmap = async () => ({
        width: 8200,
        height: 1,
        close() {},
      });
    });
    await invalidSWF(dataSWF);
    await page.evaluate(() => {
      window.createImageBitmap = window.realDecoder;
    });
    const header = Buffer.from(dataSWF.subarray(0, 8));
    header[0] = 67;
    for (const bytes of [
      dataSWF,
      Buffer.concat([header, deflateSync(dataSWF.subarray(8))]),
    ]) {
      await swfFile(bytes);
      await page.getByText(/SWF images placed/).waitFor();
      assert.equal(await page.locator("#library button").count(), 12);
      const rgb = () =>
        page
          .locator("#art canvas")
          .evaluate((el) =>
            Array.from(el.getContext("2d").getImageData(10, 10, 1, 1).data),
          );
      assert.deepEqual(await rgb(), [255, 0, 0, 255]);
      await frame(2);
      assert.deepEqual(await rgb(), [0, 0, 255, 255]);
      await click("projects");
    }
    const longMovie = structuredClone(videoDoc);
    longMovie.scene.symbols.app.frames = 601;
    longMovie.scene.fps = 1;
    await upload(longMovie);
    await click("exportMp4");
    await page.getByText(/Reduce the MP4 length/).waitFor();
    await click("projects");
    await upload(videoDoc);
    await (await import("./movie-audio.js")).checkMovieAudio(page);
    await (await import("./mp4.js")).checkMP4(page, download);
    const sequence = await download("sheet");
    const batch = await readFile(await sequence.path());
    assert.equal(batch.readUInt16LE(batch.length - 12), 14);
    const movie = await download("videoExport");
    await movie.saveAs("coverage/animation.webm");
    await (await import("./webm-seek.js")).checkWebMSeek(page, movie);
    await page.evaluate(() => {
      window.originalEncoder = VideoEncoder;
      window.VideoEncoder = class {
        constructor({ error }) {
          error(new Error("codec unavailable"));
        }
        configure() {
          throw Error("closed");
        }
        state = "closed";
      };
    });
    await click("videoExport");
    await page.getByText(/WebM export failed. codec unavailable/).waitFor();
    await page.evaluate(
      () =>
        (window.VideoEncoder = class {
          configure() {}
          encode() {}
          flush() {}
          close() {}
        }),
    );
    await click("videoExport");
    await page.getByText(/Reduce the video length/).waitFor();
    await page.evaluate(() => {
      window.VideoEncoder = window.originalEncoder;
      delete window.originalEncoder;
    });
    await click("projects");
    await (
      await import("./video.js")
    ).checkVideo(page, upload, click, download);
    await (
      await import("./audio-runtime.js")
    ).checkSound(page, upload, click, download);
    await upload(sprites);
    const archive = await download("sheet");
    await archive.saveAs("coverage/frames.zip");
    await page.click('[title="box · 1"]');
    await inspectButton("Pick frame");
    await page.getByTitle("Choose frame 2", { exact: true }).click();
    assert.equal(await page.getByLabel("First frame").inputValue(), "2");
    const bytes = await readFile(await archive.path());
    const entries = {};
    let off = 0;
    while (bytes.readUInt32LE(off) === 0x04034b50) {
      const len = bytes.readUInt32LE(off + 18),
        start = off + 30 + bytes.readUInt16LE(off + 26);
      entries[bytes.toString("utf8", off + 30, start)] = bytes.subarray(
        start,
        start + len,
      );
      assert.equal(
        crc32(bytes.subarray(start, start + len)),
        bytes.readUInt32LE(off + 14),
      );
      off = start + len;
    }
    assert.equal(bytes.readUInt32LE(off), 0x02014b50);
    assert.equal(bytes.readUInt16LE(bytes.length - 12), 4);
    const meta = JSON.parse(entries["sheet.json"]);
    assert.equal(meta.frames[1].time, 1 / sprites.scene.fps);
    assert.equal(meta.frames[1].y, 40);
    for (const [name, expected] of [
      ["sheet.png", [255, 0, 0, 255]],
      ["frames/0002.png", [0, 255]],
    ]) {
      assert.deepEqual(
        await page.evaluate(
          async (data) => {
            const img = await createImageBitmap(
              await (await fetch(data)).blob(),
            );
            const ctx = new OffscreenCanvas(img.width, img.height).getContext(
              "2d",
            );
            ctx.drawImage(img, 0, 0);
            const result = [];
            for (let y = 5; y < img.height; y += 40)
              for (let x = 5; x < img.width; x += 40)
                result.push(ctx.getImageData(x, y, 1, 1).data[3]);
            return result;
          },
          "data:image/png;base64," + entries[name].toString("base64"),
        ),
        expected,
      );
    }
    await click("projects");
    await click("blank");
    await set(page.locator("#name"), "Motion");
    await prop("Width", 810);
    await prop("Width", 800);
    await prop("Height", 450);
    await prop("Height", 440);
    await prop("FPS", 25);
    await prop("Frames", 49);
    await prop("Scene start", "Opening");
    await frame(46);
    await prop("Scene start", "Opening");
    await prop("Scene start", "Credits");
    await (await reveal(page.getByLabel("Go to scene"))).selectOption("1");
    await click("extend");
    await (await reveal(page.getByLabel("Go to scene"))).selectOption("47");
    assert.equal(await page.inputValue("#frame"), "47");
    await click("cutFrame");
    await prop("Scene start", "");
    await prop("Scene start", "Finish");
    await frame(1);
    await prop("Frames", 44);
    await click("undo");
    await frame(28);
    await prop("Scene start", "Second");
    await frame(1);
    const color = async (label, value) =>
      page.getByLabel(label, { exact: true }).evaluate((el, v) => {
        el.value = v;
        el.dispatchEvent(new Event("change"));
      }, value);
    await color("Background", "#fffefa");
    await click("empty");
    await page.keyboard.press("a");
    await draw("select", 55, 55, 0, 0);
    await page.keyboard.press("y");
    assert(
      await page
        .locator('[data-tool="pencil"]')
        .evaluate((b) => b.classList.contains("active")),
    );
    await page.keyboard.press("v");
    await page.click('[data-tool="pencil"]');
    const penBox = await page.locator("#surface").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    for (const [type, x, force] of [
      ["mousePressed", 80, 0.1],
      ["mouseMoved", 125, 0.7],
      ["mouseMoved", 160, 1],
      ["mouseReleased", 160, 0],
    ])
      await cdp.send("Input.dispatchMouseEvent", {
        type,
        pointerType: "pen",
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        x: penBox.x + x,
        y: penBox.y + 15,
        force,
        tiltX: 45,
        tiltY: 20,
      });
    await cdp.detach();
    const profile = page.getByLabel("Width profile");
    assert.equal(await profile.inputValue(), "pressure");
    await (await reveal(profile)).selectOption("tilt");
    await prop("Stroke width", 12);
    await draw("pencil", 460, 200, 100, 48);
    await (await reveal(profile)).selectOption("taper");
    await (await reveal(profile)).selectOption("brush");
    await (await reveal(profile)).selectOption("");
    await prop("Stroke width", 8);
    await (await reveal(page.getByLabel("Line style"))).selectOption("dot");
    await (await reveal(page.getByLabel("Paint style"))).selectOption("radial");
    await prop("Height", 85);
    await color("Fill", "#aabbcc");
    await draw("line", 450, 350, 100, 0);
    await page.dispatchEvent("#surface", "pointercancel");
    await draw("rect", 40, 48, 144, 80);
    await prop("Instance", "1invalid");
    await prop("Instance", "panel");
    await prop("Width", 160);
    await prop("Height", 88);
    await color("Fill", "#ed8833");
    await prop("Corner radius", 16);
    await prop("Outline", 3);
    await color("Outline color", "#aabbcc");
    const paint = page.getByLabel("Paint style");
    await (await reveal(paint)).selectOption("linear");
    await prop("Angle", 45);
    await color("End color", "#ff00ff");
    await (await reveal(page.getByLabel("Line style"))).selectOption("dash");
    await draw("select", 72, 72, 32, 32);
    await page.keyboard.press("F8");
    await click("makeClip");
    await inspectButton("Edit symbol");
    await prop("Symbol name", "Card");
    await prop("Frames", 12);
    await keyCell("content", 1).click();
    await click("tween");
    await slideKey("content", 1, 3);
    assert.match(await keyCell("content", 3).getAttribute("class"), /motion/);
    await click("undo");
    await click("undo");
    await frame(6);
    await set(page.locator("#label"), "idle");
    await edit("stop(); content.x=12;");
    await frame(1);
    await draw("circle", 280, 180, 40, 40);
    await inspectButton("Make unique");
    await inspectButton("Edit symbol");
    assert.equal(await page.locator("#crumbs button").count(), 3);
    await page.locator("#crumbs button").nth(1).click();
    await page.locator("#crumbs button").first().click();
    await page.click('[title="panel · 1"]');
    await prop("AS3 class", "bad name");
    await prop("AS3 class", "FirstCard");
    await prop("AS3 class", "");
    await prop("AS3 class", "PanelCard");
    await inspectButton("Pick frame");
    await page.getByText("Later", { exact: true }).click();
    await page.getByText("Earlier", { exact: true }).click();
    const idle = page.getByTitle("Choose frame 6 · idle");
    assert.ok(
      await idle
        .locator("canvas")
        .evaluate(
          (el) => el.getContext("2d").getImageData(72, 48, 1, 1).data[3] > 0,
        ),
    );
    await idle.click();
    assert.equal(await page.getByLabel("First frame").inputValue(), "6");
    await click("undo");
    assert.equal(await page.getByLabel("First frame").inputValue(), "1");
    await inspectButton("Duplicate");
    await inspectButton("Delete");
    await libraryTab();
    await page.locator("#library button").first().click();
    await click("undo");
    await click("redo");
    await click("undo");
    await page.click('[title="panel · 1"]');
    await page.keyboard.press("F6");
    await click("tween");
    await frame(21);
    await click("key");
    await prop("X", 400);
    await prop("Y", 180);
    await prop("Rotation", 90);
    await prop("Scale X %", 200);
    await prop("Scale Y %", 50);
    await prop("Opacity %", 40);
    await inspectButton("Copy pose");
    await frame(9);
    await inspectButton("Paste pose");
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "400",
    );
    await page.keyboard.press("Shift+F6");
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "203.2",
    );
    await page.keyboard.press("Shift+F6");
    await frame(11);
    for (const [label, n] of [
      ["Rotation", 45],
      ["Opacity %", 70],
      ["Scale X %", 150],
      ["Scale Y %", 75],
    ])
      assert.equal(
        await page.getByLabel(label, { exact: true }).inputValue(),
        String(n),
      );
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "236",
    );
    await frame(1);
    await (await reveal(page.getByLabel("Easing"))).selectOption("in");
    await prop("Bend X", 10);
    await prop("Bend Y", -20);
    await (
      await reveal(page.getByLabel("Motion channel"))
    ).selectOption("rotation");
    const curve = page.getByLabel("Channel curve");
    await (await reveal(curve)).selectOption("custom");
    await prop("Time 1", 0.5);
    await prop("Value 1", 0);
    await prop("Time 2", 0.5);
    await prop("Value 2", 0);
    await frame(11);
    assert.equal(
      await page.getByLabel("Rotation", { exact: true }).inputValue(),
      "11.25",
    );
    await frame(1);
    await (await reveal(curve)).selectOption("out");
    await frame(11);
    assert.equal(
      await page.getByLabel("Rotation", { exact: true }).inputValue(),
      "67.5",
    );
    await frame(1);
    await (await reveal(curve)).selectOption("");
    await frame(11);
    assert.equal(
      await page.getByLabel("X", { exact: true }).inputValue(),
      "161.5",
    );
    assert.equal(
      await page.getByLabel("Y", { exact: true }).inputValue(),
      "90",
    );
    await click("cutFrame");
    await click("undo");
    await click("onion");
    await click("grid");
    await click("snap");
    await frame(25);
    await page.selectOption("#cue", "440");
    await page.selectOption("#cue", "0");
    await page.keyboard.press("F7");
    await frame(33);
    await click("key");
    await edit("stop();");
    await set(page.locator("#label"), "outro");
    await set(page.locator("#label"), "ending");
    await frame(2);
    await draw("circle", 560, 280, 50, 50);
    await frame(1);
    await edit("stop();");
    await set(page.locator("#label"), "start");
    await set(page.locator("#label"), "");
    await set(page.locator("#label"), "begin");
    await draw("rect", 650, 310, 65, 80);
    await inspectButton("Shape key");
    await color("Key fill", "#ff0000");
    await click("tween");
    await frame(21);
    await inspectButton("Shape key");
    await (await reveal(page.getByLabel("Key shape"))).selectOption("ellipse");
    await color("Key fill", "#0000ff");
    await frame(11);
    await inspectButton("Shape key");
    assert.equal(await page.getByLabel("Key fill").inputValue(), "#800080");
    await (await reveal(page.getByLabel("Key shape"))).selectOption("diamond");
    await click("undo");
    await frame(1);
    await page.click(".track:first-child button:first-child");
    await page.keyboard.press("F5");
    await click("play");
    await page.waitForTimeout(160);
    await click("play");
    await frame(1);
    await draw("circle", 240, 16, 80, 80);
    await prop("Width", 88);
    await (await reveal(paint)).selectOption("linear");
    await inspectButton("Paste pose");
    await inspectButton("Clear key · ⇧F6");
    const layer = inspectButton;
    await layer("Lower layer");
    await layer("Raise layer");
    await layer("Hide layer");
    await layer("Show layer");
    await layer("Lock layer");
    await page.keyboard.press("F6");
    await draw("select", 261, 55, 0, 0);
    assert.equal(await page.getByLabel("Instance", { exact: true }).count(), 0);
    await page.locator(".track").last().locator("button").first().click();
    await layer("Unlock layer");
    await prop("Library name", "");
    await (
      await reveal(page.getByLabel("Swap symbol"))
    ).selectOption({ label: "Card" });
    await click("undo");
    await prop("Rotation", 90);
    await draw("select", 210, 40, 0, 0);
    assert.equal(
      await page.getByLabel("Rotation", { exact: true }).inputValue(),
      "90",
    );
    await (
      await reveal(page.getByLabel("Blend mode"))
    ).selectOption("multiply");
    await prop("Pivot X", 21);
    await prop("Pivot Y", 32);
    await layer("Center pivot");
    assert.equal(await page.getByLabel("Pivot X").inputValue(), "44");
    await draw("select", 282, 54, 0, 0);
    assert.equal(await page.getByLabel("Pivot Y").inputValue(), "44");
    await layer("Reset pivot");
    const effect = page.getByLabel("Effect", { exact: true });
    await (await reveal(effect)).selectOption("shadow");
    await prop("Softness", 0);
    await prop("Offset X", 12);
    await prop("Offset Y", 7);
    await color("Effect color", "#dd0044");
    await (await reveal(effect)).selectOption("glow");
    await (await reveal(effect)).selectOption("blur");
    await (await reveal(effect)).selectOption("color");
    await prop("Brightness %", 120);
    await prop("Contrast %", 110);
    await prop("Saturation %", 30);
    await prop("Hue", 40);
    await (await reveal(effect)).selectOption("");
    await click("undo");
    assert.equal(await effect.inputValue(), "color");
    await inspectButton("Shape key");
    await prop("Outline", 4);
    await (await reveal(paint)).selectOption("radial");
    await prop("Instance", "aperture");
    await page.click('[title="panel · 1"]');
    await (
      await reveal(page.getByLabel("Mask layer"))
    ).selectOption("aperture");
    await page.click('[title="aperture · 1"]');
    await prop("Instance", "windowShape");
    await layer("Delete");
    await click("undo");
    await page.click('[title="panel · 1"]');
    assert.equal(
      await page.getByLabel("Mask layer").inputValue(),
      "windowShape",
    );
    await draw("rect", 40, 300, 80, 10);
    await prop("Instance", "lowerBone");
    await draw("circle", 180, 300, 10, 10);
    await prop("Instance", "goal");
    await draw("rect", 40, 330, 80, 10);
    await prop("Instance", "upperBone");
    const lower = page.getByLabel("Lower bone");
    await (await reveal(lower)).selectOption("lowerBone");
    await (await reveal(lower)).selectOption("");
    await (await reveal(lower)).selectOption("lowerBone");
    await (await reveal(page.getByLabel("IK target"))).selectOption("goal");
    await (
      await reveal(page.getByLabel("Elbow", { exact: true }))
    ).selectOption("reverse");
    await prop("Upper length", 90);
    await prop("Lower length", 70);
    await page.click('[title="lowerBone · 1"]');
    await prop("Instance", "forearm");
    await page.click('[title="goal · 1"]');
    await prop("Instance", "wrist");
    await layer("Delete");
    await page.click('[title="upperBone · 1"]');
    assert.equal(await lower.inputValue(), "");
    await click("undo");
    await page.click('[title="forearm · 1"]');
    await layer("Delete");
    await click("undo");
    await page.click('[title="upperBone · 1"]');
    assert.equal(await lower.inputValue(), "forearm");
    assert.equal(await page.getByLabel("IK target").inputValue(), "wrist");
    await draw("output", 400, 40, 220, 50);
    await prop("Text", "Hello");
    for (const [title, v] of [
      ["Alignment", "center"],
      ["Direction", "rtl"],
      ["Typeface", "monospace"],
      ["Weight", "700"],
    ])
      await (
        await reveal(page.getByLabel(title, { exact: true }))
      ).selectOption(v);
    await prop("Tracking", 2);
    await prop("Type size", 26);
    await color("Text color", "#212121");
    await draw("input", 400, 120, 220, 48);
    await prop("Max characters", 5);
    const mode = page.getByLabel("Entry mode");
    await (await reveal(mode)).selectOption("password");
    await (await reveal(mode)).selectOption("multiline");
    await draw("button", 400, 200, 150, 50);
    await prop("Caption", "");
    await prop("Caption", "Start");
    await (
      await reveal(page.getByLabel("Effect", { exact: true }))
    ).selectOption("shadow");
    await color("Over", "#987654");
    await color("Down", "#654321");
    await prop("Hit padding", 10);
    await prop("Instance", "startButton");
    await page.evaluate(() =>
      window.postMessage({ as3Trace: "unrelated" }, "*"),
    );
    await edit("missingAPI();");
    await click("test");
    await page
      .getByText("Build failed", { exact: true })
      .waitFor({ timeout: 15000 });
    assert.match(await page.innerText("#error"), /frame1.as/);
    await page.click("#movie [data-close]");
    await edit("");
    await edit(
      'import flash.events.MouseEvent;\nstop();\nvar card:PanelCard=new PanelCard();\ncard.gotoAndStop(6);\ncard.y=250;\naddChild(card);\ntrace("Library",card.content.x,panel.currentFrame);\nstartButton.addEventListener(MouseEvent.CLICK,go);\nfunction go(e:MouseEvent):void {trace("Jump to", 2);gotoAndPlay(1,"Second");}',
    );
    await click("actions");
    await click("mainSource");
    await click("apply");
    await click("actions");
    await click("frameSource");
    await page.click("#code [data-close]");
    const saved = await download("save");
    await click("projects");
    await page.setInputFiles("#file", await saved.path());
    await page.waitForSelector("#work:visible");
    assert.equal(await page.inputValue("#name"), "Motion");
    await click("test");
    const preview = page.frameLocator("iframe");
    const entry = preview.getByRole("textbox");
    await entry.fill("S\nky", { timeout: 15000 });
    await entry.pressSequentially("123");
    assert.equal(await entry.inputValue(), "S\nky1");
    await page.getByText("Library 12 1", { exact: true }).waitFor();
    await preview.locator("body").evaluate(() => {
      parent.postMessage({ as3Export: new Blob(["movie"]), name: "Sequence.mp4" }, "*");
    });
    assert.equal((await download("saveResult")).suggestedFilename(), "Sequence.mp4");
    assert.equal(await page.isVisible("#saveResult"), false);
    await preview.getByText("Start").click({ timeout: 15000 });
    await page.locator("#outputLog").filter({ hasText: "Jump to 2" }).waitFor({ timeout: 15000 });
    await page.click("#movie [data-close]");
    await click("projects");
    await click("form");
    await click("extend");
    assert.equal(await page.inputValue("#frame"), "2");
    await click("undo");
    await page.keyboard.press("Shift+F5");
    assert.equal(await page.inputValue("#label"), "complete");
    await click("cutFrame");
    await click("undo");
    await page.screenshot({ path: "coverage/studio.png" });
    await click("importImage");
    const uploadImage = (buffer) =>
      page.setInputFiles("#imageFile", {
        name: "Tile.png",
        mimeType: "image/png",
        buffer,
      });
    await uploadImage(Buffer.alloc(2800000));
    await page.getByText(/Image exceeds/).waitFor();
    await uploadImage(Buffer.alloc(10));
    await page.getByText(/Image import failed. (?!Image exceeds)/).waitFor();
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 20;
      const c = canvas.getContext("2d");
      c.fillStyle = "#fd1234";
      c.fillRect(0, 0, 20, 20);
      return canvas.toDataURL().split(",")[1];
    });
    await uploadImage(Buffer.from(png, "base64"));
    await library("Tile.png");
    await click("convert");
    await click("makeClip");
    await prop("X", 66);
    await outlines();
    const withImages = await download("save");
    await click("projects");
    await page.setInputFiles("#file", await withImages.path());
    await page.waitForSelector("#work:visible");
    const published = await download("publish");
    await published.saveAs("coverage/Welcome.html");
    const offline = await browser.newPage();
    await offline.context().setOffline(true);
    await offline.goto(pathToFileURL("coverage/Welcome.html").href);
    await offline.locator("canvas").waitFor();
    assert.deepEqual(
      await offline.evaluate(() =>
        [32, 66].map(
          (x) =>
            document
              .querySelector("canvas")
              .getContext("2d")
              .getImageData(x + 3, 35, 1, 1).data[0],
        ),
      ),
      [253, 253],
    );
    await offline.getByRole("textbox").fill("Sky", { timeout: 4000 });
    await offline.getByText("Continue").click();
    await offline.getByText("Welcome, Sky").waitFor({ timeout: 4000 });
    await offline.context().setOffline(false);
    await click("projects");
    await click("ink");
    await click("cutFrame");
    const app = await download("publish");
    await app.saveAs("coverage/Ink.html");
    await (await import("./ink.js")).checkInk(browser, "coverage/Ink.html");
    await page.waitForTimeout(1100);
    assert.deepEqual(errors, []);
    await collectCoverage();
  } catch (e) {
    await page.screenshot({ path: "coverage/failure.png" }).catch(console.warn);
    throw e;
  } finally {
    await browser.close();
  }
}
