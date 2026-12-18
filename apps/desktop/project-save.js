import { seekArtwork } from "./stage-preview.js";
import { bundle } from "./zip.js";
import { requestArchive, thumbnail } from "./gallery.js";
import { icon } from "./workspace.js";
import { createPlayer } from "./player.js";
import { $, note, storage } from "./project-chooser.js";
import { saveDraft } from "./archive-store.js";

export function createProjectSave(
  session,
  { checkpoint, serializeProject, canvasScene, refresh, stop },
) {
  function download(content, extension, name = session.doc.name) {
    const link = document.createElement("a");
    const type =
      extension === ".html"
        ? "text/html;charset=utf-8"
        : extension === ".wav"
          ? "audio/wav"
          : extension === ".svg"
            ? "image/svg+xml;charset=utf-8"
            : "application/octet-stream";
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  $("recoverAssets").onclick = async () => {
    const { recoveredFiles } = await import("./binary-fla.js");
    download(bundle(recoveredFiles(session.doc)), "-recovery.zip");
  };
  function autosave() {
    const data = serializeProject();
    saveDraft(
      storage,
      session.archiveEntry
        ? '{"archiveEntry":' +
            JSON.stringify(session.archiveEntry) +
            ',"project":' +
            data +
            "}"
        : data,
      note,
    );
  }
  $("saveOptions").append(icon("chevron-down"));
  $("saveMenu").addEventListener("beforetoggle", () => {
    const rect = $("save").getBoundingClientRect();
    $("saveMenu").style.left = rect.left + "px";
    $("saveMenu").style.top = rect.bottom + 6 + "px";
  });

  $("save").onclick = () => saveProject();
  $("saveAs").onclick = () => {
    $("saveMenu").hidePopover();
    $("copyName").value = session.doc.name + " copy";
    $("copyDialog").showModal();
    $("copyName").select();
  };
  $("copyForm").onsubmit = (event) => {
    event.preventDefault();
    $("copyDialog").close();
    saveProject($("copyName").value.trim() || "Untitled");
  };
  async function saveProject(copyName) {
    if ($("save").disabled) return;
    stop();
    $("save").disabled =
      $("saveOptions").disabled =
      $("projects").disabled =
        true;
    const generation = session.projectSession;
    const target = copyName ? null : session.archiveEntry;
    try {
      const project = JSON.parse(serializeProject());
      if (copyName) project.name = copyName;
      const at =
        session.path.length === 1
          ? session.frame
          : (session.contexts[1]?.frame ?? 1);
      let preview;
      if (session.path.length === 1)
        preview = thumbnail($("art").querySelector("canvas"));
      else {
        // A symbol editor can be isolated or dim its siblings. Capture the stage.
        const container = document.createElement("div");
        container.inert = true;
        container.style.cssText =
          "position:fixed;left:-20000px;top:0;width:" +
          session.scene.width +
          "px";
        document.body.append(container);
        let player;
        try {
          const copy = canvasScene();
          player = await createPlayer({
            container,
            images: session.images,
            project: {
              scene: copy,
              link: ({ flash }) => flash.display.MovieClip,
            },
          });
          seekArtwork(player.root, at);
          player.resize();
          preview = thumbnail(container.querySelector("canvas"));
        } catch {
          preview = null;
        } finally {
          player?.destroy();
          container.remove();
        }
      }
      const entry = await requestArchive({
        action: "save",
        ...target,
        project,
        frame: at,
        preview,
      });
      if (generation !== session.projectSession) return;
      session.archiveEntry = entry;
      if (copyName) $("name").value = session.doc.name = copyName;
      session.doc.initialFrame = at;
      autosave();
      note(
        preview ? "Saved to projects" : "Saved to projects without a preview",
      );
    } catch (error) {
      note("Save failed. " + error.message);
    } finally {
      $("save").disabled =
        $("saveOptions").disabled =
        $("projects").disabled =
          false;
    }
  }
  $("downloadProject").onclick = () => {
    $("saveMenu").hidePopover();
    download(serializeProject(2), ".as3studio");
    note("Saved locally as .as3studio. Choose Publish for browser HTML.");
  };
  $("name").onchange = (e) => {
    checkpoint("Rename project");
    session.doc.name = e.target.value;
    refresh();
  };
  return { download, autosave };
}
