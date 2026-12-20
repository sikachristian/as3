import { symbolKind, typedPath } from "./library-folders.js";
import { $, clone } from "./project-chooser.js";

export function setupLibraryTransfer(
  session,
  {
    checkpoint,
    serializeProject,
    refresh,
    assetList,
    assetScope,
    assetLabel,
    assetPath,
    organizeAssets,
  },
) {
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
  $("assetCopy").onclick = () =>
    copyAsset(assetList.value, (message) => {
      $("assetMessage").textContent = message;
    });
  function takenNames() {
    const names = new Set();
    for (const id of Object.keys(session.scene.symbols))
      names.add(assetPath(id) + "/" + assetLabel(id));
    for (const asset of Object.values(session.scene.sounds ?? {}))
      names.add((asset.libraryPath ?? "") + "/" + asset.name);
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
    const destination = (asset, kind) => session.doc.libraryByType
      ? typedPath(kind, asset.libraryPath)
      : (asset.libraryPath ?? "");
    for (const [key, d] of symbols)
      row(key, destination(d, symbolKind(d)), d.title ?? key, false);
    for (const [key, asset] of sounds)
      row(key, destination(asset, "Sound"), asset.name, true);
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
  return copyAsset;
}
