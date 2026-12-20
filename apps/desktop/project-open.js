import { decodeBitmap, projectBitmaps } from "./player.js";
import { $, clone, note, showProjects } from "./project-chooser.js";

export function setupProjects(
  session,
  {
    typefaces,
    loadTypeface,
    showHistory,
    bind,
    choose,
    missingVideo,
    stagePreview,
    primitiveDefaults,
    refresh,
    stop,
    resetSound,
    resetHistory,
  },
) {
  async function openProject(data, entry = null) {
    const cache = new Map();
    for (const d of Object.values(data.scene.symbols)) {
      if (d.kind !== "video") continue;
      if (d.videoSource) d.video = [];
      else if (!Array.isArray(d.video) || d.video.length !== d.frames || !d.video.every(Boolean))
        throw Error("Missing video frames for " + d.title);
    }
    const bitmaps = projectBitmaps(data.scene.symbols);
    const text = Object.values(data.scene.symbols).filter((d) => typefaces.has(d.font));
    if (text.length) await Promise.all(text.map(loadTypeface));
    try {
      for (const bitmap of bitmaps)
        cache.set(bitmap, await decodeBitmap(bitmap));
    } catch (error) {
      for (const image of cache.values()) image.close();
      throw error;
    }
    // A drag or playback timer belongs to the previous timeline. A pending
    // pointerup must never apply its coordinates to the new document.
    stop();
    session.drag = null;
    session.editMotion = session.allMotion = false;
    $("sketch").setAttribute("hidden", "");
    resetSound();

    session.replacementVideo = undefined;
    $("linkVideo").checked = $("videoTrace").checked = false;
    $("xflVideoSound").checked = false;
    $("videoPlace").checked = $("videoExtend").checked = true;
    $("videoResize").checked =
      $("videoAtFrame").checked =
      $("videoAudio").checked =
        false;
    $("videoPlacement").disabled = false;
    $("videoMode").value = "once";
    session.zoom = null;
    session.images = cache;
    $("onionSize").value = "2";
    $("onionLines").classList.remove("active");
    $("editRange").classList.remove("active");
    $("onion").classList.remove("active");
    $("anchorOnion").classList.remove("active");
    primitiveDefaults.clear();
    session.polyTool = {
      style: "polygon",
      sides: 5,
      pointSize: 0.5,
      outline: 0,
      lineColor: "#000000",
    };
    session.copiedPose = null;
    session.frameClipboard = null;
    session.layerClipboard = null;
    $("linkedKit").checked = false;
    $("search").value = "";
    $("newSymbolForm").hidden = true;
    $("newSymbol").setAttribute("aria-expanded", "false");
    session.projectSession++;
    session.archiveEntry = entry;
    session.doc = clone(data);
    session.path = [session.doc.scene.root];
    session.contexts = [];
    bind();
    // The stage inspector uses the first rectangle for size and background.
    if (!session.root.art?.length)
      session.root.art = [
        ["rect", 0, 0, session.scene.width, session.scene.height, "#ffffff"],
      ];
    session.selected = -1;
    session.frame =
      Number.isInteger(data.initialFrame) &&
      data.initialFrame >= 1 &&
      data.initialFrame <= session.root.frames
        ? data.initialFrame
        : 1;
    $("recoverAssets").hidden = !session.doc.legacy?.recovery;
    resetHistory();
    $("home").hidden = true;
    $("work").hidden = false;
    choose("select");
    refresh();
    if (session.doc.legacy?.warnings?.length) {
      const report = session.doc.legacy.importReport;
      const summary = report
        ? [
            session.scene.width + " × " + session.scene.height,
            report.frames + " frames",
            (report.stageLayers ?? report.layers) +
              ((report.stageLayers ?? report.layers) === 1
                ? " layer"
                : " layers"),
            report.symbols + " symbols",
            report.bitmaps + " bitmaps",
            report.omitted === 0 ? "0 records omitted" : "",
          ].filter(Boolean)
        : [];
      note([...summary, ...session.doc.legacy.warnings].join(" · "));
    } else if (session.doc.importNotes?.length)
      note(session.doc.importNotes.join(" · "));
    else if (!missingVideo())
      note(
        "Select a layer or drag on the stage to draw. Click a library item to place it.",
      );
  }
  $("projects").onclick = () => {
    stop();
    stagePreview.dispose();
    resetHistory();
    showHistory(false);
    $("work").hidden = true;
    $("home").hidden = false;
    $("restore").hidden = false;
    showProjects();
  };
  return { openProject };
}
