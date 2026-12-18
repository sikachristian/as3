import { readImage } from "./media-import.js";
import { icon } from "./workspace.js";
import { $, clone, note } from "./project-chooser.js";
import { instanceName } from "./import-names.js";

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
  function recursive(id) {
    return (
      session.path.includes(id) ||
      (session.scene.symbols[id].children ?? []).some((child) =>
        recursive(child.symbol),
      )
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
  const assetFrame = $("assetFrame");
  const assetLabel = (id) => session.scene.symbols[id].title ?? id;
  const assetPath = (id) => session.scene.symbols[id].libraryPath ?? "";
  const assetRefs = (id) =>
    Object.values(session.scene.symbols).flatMap((d) =>
      (d.children ?? []).filter((p) => p.symbol === id),
    );
  // Author-time Library transfer (CS6 pp. 260–261). Capture just the reachable
  // definitions. Each paste creates an independent graph with fresh IDs.
  let libraryClipboard;
  function remapAsset(d, symbol, sound) {
    for (const p of d.children ?? []) {
      p.symbol = symbol(p.symbol);
      const skin = p.ik?.skin;
      if (skin && skin.source !== "@solid") skin.source = symbol(skin.source);
    }
    if (d.bitmapFill) d.bitmapFill.source = symbol(d.bitmapFill.source);
    if (d.soundtrack) d.soundtrack = sound(d.soundtrack);
    for (const cue of Object.values(d.cues ?? {}).flat())
      if (cue.id) cue.id = sound(cue.id);
  }
  function copyAsset(id, status) {
    const symbols = new Map(),
      sounds = new Map(),
      cache = new Map();
    function capture(key) {
      if (symbols.has(key)) return key;
      const d = clone(session.scene.symbols[key]);
      if (
        d.videoSource ||
        d.linkage ||
        d.scripts ||
        Object.keys(d.actions ?? {}).length
      )
        throw Error(
          "Embed linked video and remove class links and frame scripts before copying.",
        );
      symbols.set(key, d);
      if (d.bitmap) cache.set(d.bitmap, session.images.get(d.bitmap));
      for (const data of d.video ?? [])
        cache.set(data, session.images.get(data));
      remapAsset(d, capture, (name) => {
        const audio = session.scene.sounds?.[name];
        if (!audio?.bytes)
          throw Error("Restore the missing sound before copying.");
        sounds.set(name, clone(audio));
        return name;
      });
      return key;
    }
    try {
      capture(id);
      // Release the previous paste handler and its captured media.
      $("acceptTransfer").onclick = null;
      libraryClipboard = { id, symbols, sounds, cache };
      $("assetPaste").disabled = false;
      status(
        "Copied " +
          assetLabel(id) +
          ". Paste in Organize in this or another open project.",
      );
    } catch (error) {
      status(error.message);
    }
  }
  $("libraryCopy").onclick = () => {
    $("libraryMenu").close();
    copyAsset(librarySource, note);
  };
  $("assetCopy").onclick = () =>
    copyAsset(assetList.value, (message) => {
      $("assetMessage").textContent = message;
    });
  function takenNames() {
    const names = new Set();
    for (const id of Object.keys(session.scene.symbols))
      names.add(assetPath(id) + "/" + assetLabel(id));
    for (const asset of Object.values(session.scene.sounds ?? {}))
      names.add("/" + asset.name);
    return names;
  }
  $("assetPaste").onclick = () => {
    const { id, symbols, sounds, cache } = libraryClipboard;
    const proposed = takenNames(),
      rows = [],
      keys = new Map(),
      audioKeys = new Map();
    $("transferNames").replaceChildren();
    $("transferStatus").textContent = "";
    function row(source, folder, original, sound) {
      const key = crypto.randomUUID();
      (sound ? audioKeys : keys).set(source, key);
      const label = document.createElement("label"),
        input = document.createElement("input");
      const prefix = folder + "/";
      label.append(
        (sound ? "Sound · " : "") + (folder && prefix) + original,
        input,
      );
      input.maxLength = 120;
      const base = original.replaceAll("/", "∕").slice(0, 110);
      let title = base,
        n = 1;
      while (proposed.has(prefix + title)) title = base + " copy " + n++;
      input.value = title;
      proposed.add(prefix + title);
      $("transferNames").append(label);
      rows.push({ source, key, prefix, input, sound });
    }
    for (const [key, d] of symbols)
      row(key, d.libraryPath ?? "", d.title ?? key, false);
    for (const [key, asset] of sounds) row(key, "", asset.name, true);
    $("acceptTransfer").onclick = () => {
      const used = takenNames(),
        additions = {},
        audio = {};
      for (const { source, key, prefix, input, sound } of rows) {
        const title = input.value.trim();
        if (!title || title.includes("/") || used.has(prefix + title)) {
          input.focus();
          $("transferStatus").textContent =
            "Choose a unique name without slashes in each folder.";
          return;
        }
        used.add(prefix + title);
        if (sound) {
          audio[key] = { ...clone(sounds.get(source)), name: title };
        } else {
          const d = (additions[key] = { ...clone(symbols.get(source)), title });
          remapAsset(
            d,
            (k) => keys.get(k),
            (k) => audioKeys.get(k),
          );
        }
      }
      if (
        new Blob([serializeProject(), JSON.stringify([additions, audio])])
          .size >
        64 * 1024 * 1024
      ) {
        $("transferStatus").textContent =
          "These assets exceed the 64 MiB project limit.";
        return;
      }
      checkpoint("Paste library symbol");
      for (const [data, image] of cache) session.images.set(data, image);
      Object.assign(session.scene.symbols, additions);
      if (sounds.size) Object.assign((session.scene.sounds ??= {}), audio);
      $("transferDialog").close();
      refresh();
      assetScope.selectedIndex = 0;
      organizeAssets(keys.get(id));
      $("assetMessage").textContent =
        "Pasted an independent copy with its dependencies.";
    };
    $("transferDialog").showModal();
  };
  function libraryAssets() {
    return Object.keys(session.scene.symbols).filter(
      (id) => !session.scene.symbols[id].inlineArt && !recursive(id),
    );
  }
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
    const contains = (key) =>
      key === id ||
      session.scene.symbols[key].children?.some((p) => contains(p.symbol));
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
    const folder = $("assetFolder")
      .value.split("/")
      .map((s) => s.trim())
      .filter(Boolean)
      .join("/");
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
  function filterLibrary() {
    const q = $("search").value.trim().toLowerCase();
    for (const item of $("library").children)
      item.hidden = !item.textContent.toLowerCase().includes(q);
    const count = $("library").querySelectorAll("button:not([hidden])").length;
    $("libraryCount").textContent =
      "Library　 /　 " + String(count).padStart(2, "0");
    $("emptyLibrary").hidden = !!count;
    $("emptyLibrary").textContent = q
      ? "No results. Try another name."
      : "Import an image or create your first symbol.";
  }
  $("search").oninput = filterLibrary;
  function renderLibrary() {
    $("library").replaceChildren();
    for (const id of Object.keys(session.scene.symbols))
      if (!session.scene.symbols[id].inlineArt && !recursive(id)) {
        const item = button(
          $("library"),
          session.scene.symbols[id].title ?? id,
          () => place(id),
        );
        const def = session.scene.symbols[id];
        item.dataset.kind = def.button
          ? "Button"
          : def.field
            ? "Input"
            : def.video
              ? def.videoSource
                ? def.video.length
                  ? "Linked"
                  : "Missing"
                : "Video"
              : def.bitmap
                ? "Image"
                : def.kind
                  ? "Graphic"
                  : "MovieClip";
        item.prepend(icon(def.button ? "rectangle-horizontal" : "box"));
        item.title = "Place a linked instance";
        if (def.libraryPath) item.prepend(String(def.libraryPath) + "/");
        item.oncontextmenu = (event) => {
          event.preventDefault();
          stop();
          librarySource = id;
          const d = session.scene.symbols[id];
          $("libraryEdit").textContent = d.videoSource
            ? "Relink video…"
            : "Edit";
          $("libraryEdit").disabled = !!(
            d.field ||
            d.button ||
            (d.video && !d.videoSource)
          );
          $("libraryVideoSound").hidden = !hasSoundtrack(d);
          if (hasSoundtrack(d))
            $("libraryVideoSound").title = soundtrackHint(d);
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
      const entry = button($("library"), sound.name, () => {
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
      button($("library"), component.title, () =>
        placeComponent(component),
      ).dataset.kit = "true";
    filterLibrary();
  }
  function placeComponent(component) {
    const linked = $("linkedKit").checked;
    const inset =
      component.width === session.scene.width &&
      component.height === session.scene.height
        ? 0
        : 32;
    if (linked && component.link) {
      if (recursive(component.link))
        return note("A symbol cannot contain itself.");
      return place(component.link, true, inset, inset);
    }
    checkpoint("Place component");
    const children = [];
    const target = linked ? {} : session.root;
    target.frontFirst = true;
    const folders = new Map();
    for (const layer of component.layers) {
      let folder;
      for (const group of layer.groups ?? []) {
        if (!folders.has(group.key)) {
          const header = {
            id: crypto.randomUUID(),
            name: group.name,
            folder,
            at: linked ? children.length : session.items.length,
          };
          (target.layerFolders ??= []).push(header);
          folders.set(group.key, header.id);
        }
        folder = folders.get(group.key);
      }
      const id = "ui" + crypto.randomUUID().slice(0, 8);
      session.scene.symbols[id] = clone(layer.definition);
      session.scene.symbols[id].title ||= layer.layerName || component.title;
      const entry = {
        name: instanceName(
          layer.layerName || session.scene.symbols[id].title,
          linked ? children : session.items,
        ),
        symbol: id,
        folder,
        layerName: layer.layerName ?? component.title,
      };
      if (linked) children.push({ ...entry, x: layer.x, y: layer.y });
      else
        session.items.push({
          ...entry,
          x: inset + layer.x,
          y: inset + layer.y,
        });
    }
    if (linked) {
      const id = "kit" + crypto.randomUUID().slice(0, 8);
      component.link = id;
      const left = Math.min(...children.map((c) => c.x)),
        top = Math.min(...children.map((c) => c.y));
      const w = Math.max(...children.map((c) => c.x + symbol(c).w)) - left;
      const h = Math.max(...children.map((c) => c.y + symbol(c).h)) - top;
      session.scene.symbols[id] = {
        ...target,
        title: component.title + " · clip",
        frames: 1,
        w,
        h,
        left,
        top,
        children,
      };
      return place(id, false, inset, inset);
    }
    session.selected = session.items.length - 1;
    refresh();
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
