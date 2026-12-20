import { icon } from "./workspace.js";
import { $, clone, note } from "./project-chooser.js";
import { instanceName } from "./import-names.js";
import { setupLibraryTransfer } from "./library-transfer.js";
import { libraryFolders, symbolKind, sortLibrary } from "./library-folders.js";
import { setupLibraryOrganizer } from "./library-organizer.js";
import { createComponentPlacement } from "./library-components.js";

export function createLibrary(
  session,
  {
    symbol,
    current,
    checkpoint,
    bind,
    choose,
    serializeProject,
    canvasScene,
    editInPlace,
    button,
    refresh,
    stop,
    point,
    showContext,
    previewCell,
    soundType,
    showAudio,
    hasSoundtrack,
    soundtrackHint,
    chooseVideo,
  },
) {
  let libraryDrag;
  $("surface").ondragover = (e) => e.preventDefault();
  $("surface").ondrop = (e) => {
    e.preventDefault();
    if (!libraryDrag) return;
    const pos = point(e);
    place(libraryDrag, true, pos.x, pos.y);
    libraryDrag = null;
  };
  $("surface").ondblclick = () => {
    const p = current();
    if (p && !symbol(p).button && !symbol(p).field && !symbol(p).video)
      editInPlace();
    else if (!p && session.contexts[session.path.length - 1])
      navigate(session.path.slice(0, -1));
  };
  function place(id, save = true, x = 32, y = 32, start = 1, guide = false) {
    if (save) checkpoint("Place library item");
    const name = instanceName(
      session.scene.symbols[id].title || "Artwork",
      session.items,
    );
    session.items.push({
      name,
      symbol: id,
      x,
      y,
      ...session.scene.symbols[id].registration,
      ...(guide ? { guide: true, locked: true } : {}),
      ...(start > 1 ? { show: [start, session.root.frames] } : {}),
    });
    session.selected = session.items.length - 1;
    refresh();
  }

  function navigate(next) {
    stop();
    $("anchorOnion").classList.remove("active");
    const parent =
      next.length < session.path.length && session.contexts[next.length];
    session.contexts = session.contexts.slice(0, next.length);
    session.path = next;
    session.selected = parent ? parent.selected : -1;
    session.frame = parent ? parent.frame : 1;
    bind();
    choose("select");
    refresh();
  }
  // Several library entries can share the same nested definitions. Keep
  // results local to one listing so edits and navigation are immediately visible.
  function recursive(id, seen = new Map()) {
    if (seen.has(id)) return seen.get(id);
    seen.set(id, true);
    const blocked =
      session.path.includes(id) ||
      (session.scene.symbols[id].children ?? []).some((child) =>
        recursive(child.symbol, seen),
      );
    seen.set(id, blocked);
    return blocked;
  }
  function libraryAssets() {
    const seen = new Map();
    return Object.keys(session.scene.symbols).filter(
      (id) => !session.scene.symbols[id].inlineArt && !recursive(id, seen),
    );
  }
  function duplicateDefinition(source) {
    const d = session.scene.symbols[source],
      id = "copy" + crypto.randomUUID().slice(0, 8);
    session.scene.symbols[id] = {
      ...clone(d),
      title: (d.title ?? source) + " copy",
    };
    delete session.scene.symbols[id].linkage;
    return id;
  }
  let librarySource;
  $("libraryEdit").onclick = () => {
    $("libraryMenu").close();
    if (session.scene.symbols[librarySource].videoSource)
      return chooseVideo(librarySource);
    navigate([...session.path, librarySource]);
  };
  $("libraryVideoSound").onclick = () => {
    $("libraryMenu").close();
    chooseVideo(librarySource, true);
  };
  $("libraryDuplicate").onclick = () => {
    $("libraryMenu").close();
    checkpoint("Duplicate library item");
    duplicateDefinition(librarySource);
    refresh();
  };
  // Keep library paths separate from stable symbol IDs and AS3 instance names.
  const assetList = $("assetList");
  const assetScope = $("assetScope");
  const assetLabel = (id) => session.scene.symbols[id].title ?? id;
  const assetPath = (id) => session.scene.symbols[id].libraryPath ?? "";
  const assetRefs = (id) =>
    Object.values(session.scene.symbols).flatMap((d) =>
      (d.children ?? []).filter((p) => p.symbol === id),
    );
  const organizeAssets = setupLibraryOrganizer(session, {
    checkpoint,
    canvasScene,
    refresh,
    stop,
    previewCell,
    libraryAssets,
    assetList,
    assetScope,
    assetLabel,
    assetPath,
    assetRefs,
  });
  const copyAsset = setupLibraryTransfer(session, {
    checkpoint,
    serializeProject,
    refresh,
    assetList,
    assetScope,
    assetLabel,
    assetPath,
    organizeAssets,
  });
  const placeComponent = createComponentPlacement(session, {
    symbol,
    checkpoint,
    refresh,
    place,
    recursive,
  });
  $("libraryCopy").onclick = () => {
    $("libraryMenu").close();
    copyAsset(librarySource, note);
  };
  const folders = libraryFolders(session);
  const switches = [$("libraryByType"), $("organizeByType")];
  for (const toggle of switches) {
    toggle.onchange = () => {
      stop();
      checkpoint("Auto-sort Library by type");
      session.doc.libraryByType = toggle.checked;
      refresh();
      if ($("organizer").open) {
        assetScope.selectedIndex = 0;
        organizeAssets(assetList.value);
      }
    };
  }
  function renderLibrary() {
    sortLibrary(session.doc);
    for (const toggle of switches) toggle.checked = !!session.doc.libraryByType;
    folders.reset();
    for (const id of libraryAssets()) {
      const def = session.scene.symbols[id];
      const item = button(folders.parent(assetPath(id)), assetLabel(id), () => place(id));
      item.dataset.kind = def.videoSource
        ? def.video.length ? "Linked" : "Missing"
        : symbolKind(def);
      item.prepend(icon(item.dataset.kind === "Button" ? "rectangle-horizontal" : "box"));
      item.title = "Place a linked instance";
      item.oncontextmenu = (event) => {
        event.preventDefault();
        stop();
        librarySource = id;
        const d = session.scene.symbols[id];
        $("libraryEdit").textContent = d.videoSource ? "Relink video…" : "Edit";
        $("libraryEdit").disabled = !!(
          d.field ||
          d.button ||
          (d.video && !d.videoSource)
        );
        $("libraryVideoSound").hidden = !hasSoundtrack(d);
        if (hasSoundtrack(d)) $("libraryVideoSound").title = soundtrackHint(d);
        $("libraryTitle").textContent = item.textContent;
        showContext($("libraryMenu"), event);
      };
      item.draggable = true;
      item.ondragstart = (e) => {
        libraryDrag = id;
        e.dataTransfer.setData("text/plain", id);
        item.addEventListener("dragend", () => (libraryDrag = null), {
          once: true,
        });
      };
    }
    for (const [id, sound] of Object.entries(session.scene.sounds ?? {})) {
      const entry = button(folders.parent(sound.libraryPath), sound.name, () => {
        $("audio").click();
        $("sounds").value = id;
        showAudio(id);
      });
      entry.dataset.kind = "Sound";
      entry.prepend(icon("volume-2"));
      entry.title = "Edit sound at current frame or drag to a frame";
      entry.draggable = true;
      entry.ondragstart = (e) => e.dataTransfer.setData(soundType, id);
    }
    $("figmaMode").hidden = !session.doc.kit?.length;
    for (const component of session.doc.kit ?? [])
      button(folders.parent(component.libraryPath), component.title, () =>
        placeComponent(component),
      ).dataset.kit = "true";
    folders.filter();
  }
  return {
    place,
    navigate,
    recursive,
    duplicateDefinition,
    assetRefs,
    renderLibrary,
  };
}
