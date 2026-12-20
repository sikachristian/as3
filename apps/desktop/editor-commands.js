import { $ } from "./project-chooser.js";
import { pose } from "./player.js";

export function setupCommands(
  session,
  {
    choose,
    editInPlace,
    symbol,
    current,
    button,
    mergeDrawing,
    refresh,
    openSymbolDialog,
    point,
    stageMenu,
    showContext,
    stageIndex,
    controlPlayback,
    stop,
    checkpoint,
    canUndo,
    canRedo,
    shiftAfter,
    removeFrame,
    clearKey,
    folderTree,
    renderGuides,
    layerCommand,
    combineMenu,
    finishSelection,
    openActions,
    compile,
  },
) {
  function insert(mode) {
    if (session.root.stateButton && mode === "extend") return;
    if (mode !== "extend" && current()?.locked) return;
    if (mode === "convert") {
      if (!current()) return;
      stop();
      $("clipName").value = current().name + " clip";
      $("clipType").value = "";
      $("registration").firstElementChild.click();
      $("groupBox").hidden = session.items.length === 1;
      $("groupBox").open = false;

      $("groupError").textContent = "";
      $("members").replaceChildren();
      for (const layer of session.items) {
        const label = document.createElement("label"),
          check = document.createElement("input");
        check.type = "checkbox";
        check.checked =
          layer === current() ||
          (session.selectedLayers.has(layer) && !layer.locked);
        check.disabled = layer === current() || !!layer.locked;
        label.append(check, layer.name);
        $("members").append(label);
      }
      openSymbolDialog();
      return;
    }
    checkpoint(
      {
        extend: "Insert frame",
        key: "Insert keyframe",
        empty: "Insert blank keyframe",
        tween: "Create tween",
      }[mode],
    );
    if (mode === "extend") {
      session.root.frames++;
      for (const p of session.items) {
        if (p.drawings) shiftAfter(p.drawings);
        if (p.syncOffsets) shiftAfter(p.syncOffsets);
        if (p.keys) shiftAfter(p.keys);
        if (p.frameMarkers) shiftAfter(p.frameMarkers);
        if (p.show) p.show = p.show.map((f) => (f > session.frame ? f + 1 : f));
        if (p.track)
          for (const i of [1, 2]) if (p.track[i] > session.frame) p.track[i]++;
      }
      if (session.root.sceneStarts) shiftAfter(session.root.sceneStarts);
      shiftAfter(session.actions);
      if (session.root.cues) shiftAfter(session.root.cues);
      for (const n in session.root.labels)
        if (session.root.labels[n] > session.frame) session.root.labels[n]++;
      session.frame++;
    } else if (current()) {
      const p = current(),
        v = pose(p, session.frame);
      if (!p.keys) {
        const [first, last] = p.show ?? [1, session.root.frames];
        const keys = { [first]: pose(p, first) };
        if (last < session.root.frames) keys[last + 1] = pose(p, last + 1);
        p.keys = keys;
      }
      delete p.track;
      delete v.channels;
      p.keys[session.frame] = {
        ...v,
        visible: mode !== "empty",
        tween: mode === "tween",
      };
    }
    refresh();
  }
  for (const id of ["extend", "key", "empty", "convert", "tween"])
    $(id).onclick = () => insert(id);

  document.onkeydown = (e) => {
    if (
      !$("work").hidden &&
      !document.querySelector("dialog[open]") &&
      (e.metaKey || e.ctrlKey) &&
      e.key.toLowerCase() === "s"
    ) {
      e.preventDefault();
      if ($("save").disabled) return;
      e.target.blur?.();
      return $(e.shiftKey ? "saveAs" : "save").click();
    }
    if (
      $("work").hidden ||
      document.querySelector("dialog[open]") ||
      e.target.matches("input,textarea")
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      return $("findReplace").click();
    }
    if (session.guideDrag && e.key === "Escape") return renderGuides();
    if ((e.ctrlKey || e.metaKey) && e.key === "'") {
      e.preventDefault();
      return $("grid").click();
    }
    if (session.tool === "bone" && e.key === "Escape") return choose("select");
    if (session.drag?.pull && e.key === "Escape")
      return $("surface").onpointercancel();
    if (session.selectionGesture && e.key === "Escape") return choose("select");
    if (session.selectionGesture?.polygon && e.key === "Enter") {
      e.preventDefault();
      return finishSelection();
    }
    if (session.pen && ["Escape", "Enter"].includes(e.key)) {
      e.preventDefault();
      return choose("select");
    }
    if (
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !e.target.matches("select,[contenteditable=true]")
    ) {
      if (e.key === "l") choose("lasso");
      if (e.key === "p") choose("pen");
      if (e.key === "b") choose("brush");
      if (e.key === "e") choose("eraser");
      if (e.key === "s") choose("inkBottle");
      if (e.key === "k") choose("bucket");
      if (e.key === "i") choose("eyedropper");
      const transport = {
        Home: "rewind",
        End: "last",
        ",": "back",
        ".": "forward",
        Enter: "once",
      }[e.key];
      if (transport && !(e.key === "Enter" && e.target.closest("button,a"))) {
        e.preventDefault();
        if (!e.repeat || transport !== "once") controlPlayback(transport);
        return;
      }
    }
    if (e.key === "j" && !e.ctrlKey && !e.metaKey && !e.altKey)
      mergeDrawing.click();
    if (e.key === "q" && !e.ctrlKey && !e.metaKey && !e.altKey)
      $("freeTransform")?.click();
    if (e.key === "y") choose("pencil");
    if (e.key === "v") choose("select");
    const mode = { F5: "extend", F6: "key", F7: "empty", F8: "convert" }[e.key];
    if (mode) {
      e.preventDefault();
      if (mode === "convert" && (e.ctrlKey || e.metaKey))
        $("newSymbol").click();
      else if (mode === "extend" && e.shiftKey) removeFrame();
      else if (mode === "key" && e.shiftKey) clearKey();
      else insert(mode);
    }
  };

  $("mat").oncontextmenu = (e) => {
    e.preventDefault();
    stop();
    const { x, y } = point(e, false);
    session.selected = $("surface").contains(e.target) ? stageIndex(x, y) : -1;
    const p = current();
    const chosen = session.selectedRows.includes(session.selected)
      ? new Set(session.selectedRows.map((i) => session.items[i]))
      : session.selectedLayers;
    refresh();
    stageMenu.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = p?.name ?? "Stage";
    stageMenu.append(heading);
    function command(label, fn, disabled = false) {
      button(stageMenu, label, () => {
        stageMenu.close();
        fn();
      }).disabled = disabled;
    }
    const tree = folderTree();
    function find(node) {
      if (node.value === p) return node;
      for (const c of node.children ?? []) {
        const match = find(c);
        if (match) return match;
      }
    }
    const node = p ? find(tree) : tree;
    function edit(op) {
      session.folderSelection = { tree, node, branches: p ? [node] : [] };
      layerCommand(op);
    }
    if (p) {
      const d = symbol(p);
      if (!d.field && !d.button && !d.video && !d.inlineArt)
        command("Edit in place", editInPlace);
      command("Convert to symbol", () => insert("convert"));
      command("Copy", () => edit("Copy"));
      command("Cut", () => edit("Cut"));
      command("Duplicate", () => edit("Duplicate"));
      command("Delete", () => edit("Delete"));
      if (chosen.has(p) && chosen.size > 1)
        combineMenu(stageMenu, () => chosen);
    } else {
      command("Undo", () => $("undo").click(), !canUndo());
      command("Redo", () => $("redo").click(), !canRedo());
      command("New symbol", () => $("newSymbol").click());
    }
    command("Paste", () => edit("Paste"), !session.layerClipboard);
    command("Actions", () => openActions(false));
    command("Test Movie", () => compile(false));
    showContext(stageMenu, e);
  };
}
