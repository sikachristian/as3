import { symbolKind, typedPath } from "./library-folders.js";
import { readImage } from "./media-import.js";
import { $ } from "./project-chooser.js";

export function setupLibraryOrganizer(
  session,
  {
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
  },
) {
  const assetFrame = $("assetFrame");
  function organizeAssets(selectedId) {
    const ids = libraryAssets();
    const paths = [...new Set(ids.map(assetPath).filter(Boolean))].sort();
    const previous = assetScope.value;
    assetScope.replaceChildren(
      new Option("All folders", ""),
      new Option("Top level", "/"),
    );
    $("assetPaths").replaceChildren();
    for (const path of paths) {
      assetScope.add(new Option(path));
      $("assetPaths").append(new Option(path));
    }
    if (previous === "/" || paths.includes(previous))
      assetScope.value = previous;
    const uses = new Map(ids.map((id) => [id, 0]));
    for (const d of Object.values(session.scene.symbols))
      for (const p of d.children ?? [])
        if (uses.has(p.symbol)) uses.set(p.symbol, uses.get(p.symbol) + 1);
    const byUses = $("assetSort").value === "Uses";
    ids.sort(
      (a, b) =>
        (byUses && uses.get(b) - uses.get(a)) ||
        assetLabel(a).localeCompare(assetLabel(b), undefined, {
          numeric: true,
        }),
    );
    assetList.replaceChildren();
    for (const id of ids) {
      const folder = assetPath(id);
      if (assetScope.value && assetScope.value !== (folder || "/")) continue;
      const name = (folder && folder + "/") + assetLabel(id);
      assetList.add(new Option(name + " · " + uses.get(id), id));
    }
    assetList.value = selectedId;
    if (assetList.selectedIndex < 0) assetList.selectedIndex = 0;
    selectAsset();
  }
  function sampleAsset() {
    const d = session.scene.symbols[assetList.value];
    $("assetSample").replaceChildren();
    if (d.button || (d.field && !d.canvasText)) {
      const caption = document.createElement("span");
      caption.textContent = d.button || d.text || "Input field";
      caption.title = caption.textContent;
      $("assetSample").append(caption);
      return;
    }
    previewCell(
      $("assetSample"),
      canvasScene(false, true),
      { name: "sample", symbol: assetList.value },
      Number(assetFrame.value),
      "symbol",
    );
  }
  function selectAsset() {
    $("assetMessage").textContent = "";
    const id = assetList.value;
    $("assetCopy").disabled = !id;
    $("assetDetails").hidden = !id;
    if (!id) {
      $("assetMessage").textContent = "No symbols in this folder.";
      return;
    }
    const d = session.scene.symbols[id];
    $("assetName").value = assetLabel(id);
    $("assetFolder").value = assetPath(id);
    assetFrame.max = d.frames;
    assetFrame.value = 1;
    sampleAsset();
    $("assetImage").hidden = !d.bitmap;
    if (d.bitmap) {
      const image = session.images.get(d.bitmap);
      $("assetSmooth").checked = d.smoothing !== false;
      $("assetSize").textContent = image.width + " × " + image.height + " px";
    }
    const refs = assetRefs(id);
    const skin = Object.values(session.scene.symbols).some((s) =>
      s.children?.some((p) => p.ik?.skin?.source === id),
    );
    const fill = Object.values(session.scene.symbols).some(
      (s) => s.bitmapFill?.source === id,
    );
    $("assetUses").textContent =
      refs.length +
      (refs.length === 1 ? " placement" : " placements") +
      (fill ? " · bitmap fill" : "") +
      (d.linkage ? " · " + d.linkage : "") +
      (skin ? " · armature texture" : "");
    $("assetRemove").disabled = !!(refs.length || fill || skin || d.linkage);
    const swap = $("assetSwap");
    swap.replaceChildren();
    // Replacing every occurrence with a definition containing the old one
    // would create a cycle, even if it is nested several levels deep.
    // Shared subtrees can represent exponentially many paths to the same
    // symbol. Inspect each definition at most once for this substitution.
    const blocked = new Map([[id, true]]);
    function contains(key) {
      if (!blocked.has(key)) {
        blocked.set(key, true);
        blocked.set(key, session.scene.symbols[key].children?.some((p) => contains(p.symbol)));
      }
      return blocked.get(key);
    }
    for (const key of libraryAssets()) {
      const target = session.scene.symbols[key];
      if (
        contains(key) ||
        target.kind !== d.kind ||
        target.linkage !== d.linkage ||
        !!target.bitmap !== !!d.bitmap ||
        !!target.video !== !!d.video ||
        !!target.field !== !!d.field ||
        !!target.button !== !!d.button ||
        !!target.stateButton !== !!d.stateButton ||
        target.frames !== d.frames
      )
        continue;
      swap.add(
        new Option(
          [assetPath(key), assetLabel(key)].filter(Boolean).join("/"),
          key,
        ),
      );
    }
    $("assetReplace").disabled = !refs.length || !swap.length;
  }
  $("manageAssets").onclick = () => {
    stop();
    assetScope.selectedIndex = 0;
    organizeAssets("");
    $("organizer").showModal();
  };
  assetScope.onchange = $("assetSort").onchange = () =>
    organizeAssets(assetList.value);
  assetList.onchange = selectAsset;
  assetFrame.oninput = sampleAsset;
  $("assetSave").onclick = () => {
    const id = assetList.value;
    const title = $("assetName").value.trim();
    let folder = $("assetFolder")
      .value.split("/")
      .map((s) => s.trim())
      .filter(Boolean)
      .join("/");
    if (session.doc.libraryByType)
      folder = typedPath(symbolKind(session.scene.symbols[id]), folder);
    if (
      !title ||
      title.includes("/") ||
      libraryAssets().some(
        (key) =>
          key !== id && assetPath(key) === folder && assetLabel(key) === title,
      )
    ) {
      $("assetMessage").textContent =
        "Use a unique name without slashes in this folder.";
      return;
    }
    checkpoint("Edit asset name and folder");
    session.scene.symbols[id].title = title;
    session.scene.symbols[id].libraryPath = folder;
    refresh();
    assetScope.selectedIndex = 0;
    organizeAssets(id);
  };
  $("assetSmooth").onchange = () => {
    checkpoint("Toggle bitmap smoothing");
    session.scene.symbols[assetList.value].smoothing = $("assetSmooth").checked;
    refresh();
    sampleAsset();
  };
  $("assetUpdate").onclick = () => $("assetFile").click();
  $("assetFile").onchange = async (event) => {
    const id = assetList.value;
    const target = session.scene.symbols[id];
    const file = event.target.files[0];
    event.target.value = "";
    try {
      if (file.size > 48 * 1024 * 1024)
        throw Error("Choose a file under 48 MiB.");
      const { bitmap, image } = await readImage(file);
      if (
        !$("organizer").open ||
        session.scene.symbols[assetList.value] !== target
      ) {
        image.close();
        return;
      }
      checkpoint("Replace image");
      session.images.set(bitmap, image);
      target.bitmap = bitmap;
      refresh();
      selectAsset();
    } catch (e) {
      $("assetMessage").textContent = "Image update failed. " + e.message;
    }
  };
  $("assetRemove").onclick = () => {
    checkpoint("Remove unused asset");
    delete session.scene.symbols[assetList.value];
    refresh();
    organizeAssets("");
  };
  $("assetReplace").onclick = () => {
    const id = assetList.value;
    checkpoint("Swap library asset");
    for (const p of assetRefs(id)) p.symbol = $("assetSwap").value;
    refresh();
    organizeAssets(id);
  };
  return organizeAssets;
}
