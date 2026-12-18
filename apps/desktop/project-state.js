import { publishedCues, frameLabels } from "./player.js";
import { $, clone, note } from "./project-chooser.js";

export function createProjectState({ setPlaybackRange }) {
  const session = {
    path: [],
    contexts: [],
    projectSession: 0,
    archiveEntry: null,
    bindingIndex: 0,
    editMotion: false,
    allMotion: false,
    drawGradient: false,
    warpMode: "",
    property: "x",
    previewMuted: false,
    boneDrag: undefined,
    zoom: undefined,
    guideDrag: undefined,
    displayedFrame: undefined,
    scrubEnabled: false,
    guideSource: undefined,
    keySelection: [],
    selectedRows: [],
    frameClipboard: undefined,
    folderSelection: undefined,
    layerClipboard: undefined,
    selectedLayers: undefined,
    selectionGesture: undefined,
    stagePicked: undefined,
  };
  const symbol = (p) => session.scene.symbols[p.symbol];
  const current = () => session.items[session.selected];
  const snapshot = () =>
    clone({
      doc: session.doc,
      selected: session.selected,
      frame: session.frame,
      path: session.path,
      contexts: session.contexts,
    });
  function restoreSnapshot(before) {
    Object.assign(session, {
      doc: before.doc,
      selected: before.selected,
      frame: before.frame,
      path: before.path,
      contexts: before.contexts,
    });
    bind();
  }
  function bind() {
    setPlaybackRange(null);
    $("paint").value = session.doc.paintDefaults?.fill ?? "#60d8c9";
    session.scene = session.doc.scene;
    session.root = session.scene.symbols[session.path.at(-1)];
    session.root.labels ??= {};
    session.items = session.root.children ??= [];
    session.actions =
      session.path.length > 1
        ? (session.root.actions ??= {})
        : session.doc.actions;
  }
  // Local links are names only. Never resolve a project-supplied path or URL.
  // The working document keeps decoded frame data for playback and publishing.
  function serializeProject(space) {
    return JSON.stringify(
      session.doc,
      function (key, value) {
        if (key === "video" && this.videoSource) return undefined;
        return value;
      },
      space,
    );
  }
  function missingVideo() {
    const absent = Object.values(session.scene.symbols).find(
      (d) => d.videoSource && !d.video.length,
    );
    if (!absent) return false;
    note(
      "Missing linked video " +
        absent.videoSource +
        ". Right-click it in the Library to relink.",
    );
    return true;
  }
  function canvasScene(exporting = false, preview = false) {
    // Imported vectors and embedded images can be tens of megabytes. During
    // playback share their immutable data, copying only mutable placements.
    const source = { ...session.scene, sounds: undefined };
    const copy = preview
      ? {
          ...source,
          symbols: Object.fromEntries(
            Object.entries(source.symbols).map(([id, d]) => [id, { ...d }]),
          ),
        }
      : clone(source);
    for (const data of Object.values(copy.symbols)) {
      delete data.scripts;
      if (exporting) data.labels = frameLabels(data);
      delete data.rulerGuides;
      if (exporting && data.cues) data.cues = publishedCues(data);
      if (data.videoSource && !data.video.length)
        data.art = [["rect", 0, 0, data.w, data.h, "#983f46"]];
      if (data.children)
        data.children = data.children.filter((c) =>
          exporting
            ? !c.guide && (!c.hidden || session.scene.includeHidden !== false)
            : !c.hidden,
        );
    }
    return copy;
  }
  return {
    session,
    symbol,
    current,
    snapshot,
    restoreSnapshot,
    bind,
    serializeProject,
    missingVideo,
    canvasScene,
  };
}
