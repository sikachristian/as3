export function createTimelineLayers(
  session,
  {
    $,
    clone,
    note,
    symbol,
    current,
    checkpoint,
    boneReferences,
    armatureReferences,
    releaseBranches,
    button,
    interval,
    timelineTracks,
    folderTree,
    saveTree,
    recursive,
    refresh,
    duplicateMarkers,
    stop,
    showContext,
    selectionOverlay,
    detachSoundLayer,
  },
) {
  // Flash CS6 pp. 92–94. The header toggles a column. Option-click
  // isolates one layer, and a drag applies the first cell's value to a range.

  $("guideCommand").onclick = () => {
    $("layerMenu").close();
    checkpoint("Toggle guide layer");
    session.guideSource.guide = !session.guideSource.guide;
    refresh();
  };
  function layerSwitches(head, layers, name, all = false) {
    for (const [property, label] of [
      ["hidden", "Visibility"],
      ["locked", "Lock"],
      ["wire", "Outline"],
    ]) {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "switch " + property;
      if (property === "wire")
        input.style.color = layers[0]?.wireColor ?? "#65baff";
      input.checked = layers.length > 0 && layers.every((p) => p[property]);
      input.indeterminate = !input.checked && layers.some((p) => p[property]);
      input.disabled = !layers.length;
      input.title = label + " · " + name;
      input.setAttribute("aria-label", input.title);
      input.onclick = (event) => {
        stop();
        checkpoint(label);
        if (!all && event.altKey) {
          const inside = new Set(layers);
          const reset = session.items.every(
            (p) => !!p[property] === !inside.has(p),
          );
          for (const p of session.items) p[property] = !reset && !inside.has(p);
        } else for (const p of layers) p[property] = input.checked;
        refresh();
      };
      if (!all)
        input.onpointerdown = (start) => {
          input.setPointerCapture(start.pointerId);
          const rows = Array.from($("rows").children)
            .slice(1)
            .filter((r) => !r.hidden);
          const index = rows.indexOf(head.parentElement);
          let end = index;
          input.onpointermove = (move) => {
            const hit = rows.findIndex((row) => {
              const rect = row.getBoundingClientRect();
              return move.clientY >= rect.top && move.clientY < rect.bottom;
            });
            if (hit !== -1) end = hit;
            rows.forEach((row, n) =>
              row.classList.toggle(
                "layerRange",
                n >= Math.min(index, end) && n <= Math.max(index, end),
              ),
            );
          };
          input.onpointercancel = input.onpointerup = (event) => {
            input.onpointercancel =
              input.onpointerup =
              input.onpointermove =
                null;
            for (const row of rows) row.classList.remove("layerRange");
            if (event.type === "pointercancel" || end === index) return;
            stop();
            checkpoint(label);
            const value = !input.checked;
            for (const n of interval(index, end))
              for (const p of leaves(rows[n].layerNode)) p[property] = value;
            refresh();
          };
        };
      head.append(input);
    }
  }
  let dragLayer;
  const leaves = (node) =>
    node.children ? node.children.flatMap(leaves) : [node.value];
  function copyBranch(node) {
    const copy = { value: clone(node.value) };
    if (node.children) copy.children = node.children.map(copyBranch);
    return copy;
  }
  function detachBranches(branches) {
    for (const branch of branches) {
      const siblings = branch.parent.children;
      siblings.splice(siblings.indexOf(branch), 1);
    }
  }
  function layerCommand(op) {
    const { tree, node, branches } = session.folderSelection;
    const siblings = node.parent?.children;
    const index = siblings?.indexOf(node);
    if (op === "Copy" || op === "Cut") {
      session.layerClipboard = {
        branches: branches.map(copyBranch),
        frames: session.root.frames,
      };
      if (op === "Copy")
        return note("Copied " + branches.map((b) => b.value.name).join(", "));
    }
    if (op === "Delete" || op === "Cut") {
      checkpoint(op + " layers");
      detachBranches(branches);
      const removed = new Set(branches.flatMap(leaves).map((p) => p.name));
      for (const p of session.items) {
        if (removed.has(p.name)) detachSoundLayer(p);
        if (removed.has(p.mask)) delete p.mask;
        if (removed.has(p.name) && p.ik) releaseBranches(p.name);
        if (boneReferences.some((key) => removed.has(p.ik?.[key]))) {
          releaseBranches(p.name);
          delete p.ik;
        }
      }
      return saveTree(tree);
    }
    const paste = op === "Paste";
    const source = paste
      ? session.layerClipboard
      : { branches, frames: session.root.frames };
    if (!source) return note("Copy a layer or folder first.");
    const copies = source.branches.map(copyBranch);
    const layers = copies.flatMap(leaves);
    if (layers.some((p) => !symbol(p) || recursive(p.symbol)))
      return note("Cannot paste missing or recursive symbols.");
    if (session.root.stateButton && source.frames > 4)
      return note("Button timelines have four states.");
    checkpoint(op + " layers");
    const used = new Set(session.items.map((p) => p.name));
    const names = new Map();
    function identify(branch) {
      const data = branch.value;
      if (branch.children) {
        data.id = crypto.randomUUID();
        for (const child of branch.children) identify(child);
      } else {
        const original = data.name;
        let suffix = 1;
        while (used.has(data.name)) data.name = original + "_copy" + suffix++;
        used.add(data.name);
        names.set(original, data.name);
      }
    }
    for (const copy of copies) {
      identify(copy);
      if (!paste && copy.children) copy.value.name += " copy";
    }
    for (const layer of layers) {
      duplicateMarkers(layer);
      if (names.has(layer.mask)) layer.mask = names.get(layer.mask);
      if (names.has(layer.motionGuide))
        layer.motionGuide = names.get(layer.motionGuide);
      if (layer.ik) {
        for (const key of armatureReferences)
          if (names.has(layer.ik[key]))
            layer.ik[key] = names.get(layer.ik[key]);
      }
    }
    if (paste && node.children) {
      node.children.push(...copies);
      node.value.closed = false;
    } else if (paste) siblings.splice(index, 0, ...copies);
    else {
      // Keep each duplicate in its original folder, including disjoint selections.
      for (const [i, branch] of branches.entries()) {
        const list = branch.parent.children;
        list.splice(list.indexOf(branch), 0, copies[i]);
      }
    }
    session.root.frames = Math.max(session.root.frames, source.frames);
    saveTree(tree);
  }
  for (const dialog of [$("folderMenu"), $("layerMenu")]) {
    const actions = document.createElement("div");
    actions.className = "bar";
    dialog.append(actions);
    for (const op of ["Copy", "Cut", "Paste", "Duplicate", "Delete"])
      button(actions, op + " layers", () => {
        dialog.close();
        layerCommand(op);
      });
  }
  function insertFolder(parent, index) {
    checkpoint("Insert folder");
    parent.children.splice(index, 0, {
      value: { name: "Folder", id: crypto.randomUUID() },
      children: [],
    });
    saveTree(session.folderSelection.tree);
  }
  $("rootFolder").onclick = () => {
    $("timelineMenu").close();
    insertFolder(session.folderSelection.tree, 0);
  };
  $("rootPaste").onclick = () => {
    $("timelineMenu").close();
    layerCommand("Paste");
  };
  $("newFolder").onclick = () => {
    $("layerMenu").close();
    const { node } = session.folderSelection;
    insertFolder(node.parent, node.parent.children.indexOf(node));
  };
  $("insideFolder").onclick = () => {
    $("folderMenu").close();
    insertFolder(session.folderSelection.node, 0);
  };
  $("renameFolder").onclick = () => {
    const name = $("folderName").value.trim();
    if (!name) return;
    checkpoint("Rename folder");
    session.folderSelection.node.value.name = name;
    $("folderMenu").close();
    refresh();
  };
  $("ungroupFolder").onclick = () => {
    const { tree, node } = session.folderSelection;
    checkpoint("Ungroup folder");
    const siblings = node.parent.children;
    siblings.splice(siblings.indexOf(node), 1, ...node.children);
    $("folderMenu").close();
    saveTree(tree);
  };
  for (const id of ["collapseFolders", "expandFolders"])
    $(id).onclick = () => {
      for (const folder of session.root.layerFolders)
        folder.closed = id === "collapseFolders";
      $("folderMenu").close();
      refresh();
    };
  function folderRows(rows) {
    const tree = folderTree(),
      tracks = timelineTracks();
    dragLayer = null;
    const visible = [],
      picked = new Set();
    let anchor;
    function paintSelection() {
      session.selectedLayers = new Set(Array.from(picked).flatMap(leaves));
      for (const n of visible) {
        n.handle.classList.toggle("active", picked.has(n));
        n.handle.setAttribute("aria-pressed", String(picked.has(n)));
      }
    }
    function selectName(event, node) {
      stop();
      if (event.shiftKey && anchor) {
        picked.clear();
        for (const i of interval(
          visible.indexOf(anchor),
          visible.indexOf(node),
        ))
          picked.add(visible[i]);
      } else {
        if (!event.ctrlKey && !event.metaKey) picked.clear();
        if (picked.has(node)) picked.delete(node);
        else picked.add(node);
        anchor = node;
      }
      paintSelection();
    }
    function selection(node) {
      if (!picked.has(node)) selectName({}, node);
      const branches = visible.filter((n) => {
        if (!picked.has(n)) return false;
        for (let parent = n.parent; parent; parent = parent.parent)
          if (picked.has(parent)) return false;
        return true;
      });
      return { tree, node, branches };
    }
    tracks[0].firstChild.firstChild.oncontextmenu = (event) => {
      event.preventDefault();
      stop();
      session.folderSelection = { tree, node: tree };
      showContext($("timelineMenu"), event);
    };
    function visit(node, depth, hidden) {
      const data = node.value;
      let row, head;
      if (node.children) {
        row = document.createElement("div");
        row.className = "folderRow";
        head = document.createElement("div");
        head.className = "layerHead";
        row.append(head);
        const fold = button(head, "", (event) => {
          if (event.target === arrow) {
            data.closed = !data.closed;
            refresh();
          } else selectName(event, node);
        });
        const arrow = document.createElement("span");
        arrow.className = "disclosure";
        arrow.textContent = data.closed ? "▸ " : "▾ ";
        fold.append(arrow, data.name);
        fold.setAttribute("aria-expanded", String(!data.closed));
        fold.oncontextmenu = (e) => {
          e.preventDefault();
          stop();
          session.folderSelection = selection(node);
          $("folderName").value = data.name;
          showContext($("folderMenu"), e);
        };
        layerSwitches(head, leaves(node), "folder " + data.name);
      } else {
        row = tracks[session.items.indexOf(data) + 1];
        head = row.firstChild;
        const open = head.firstChild.oncontextmenu;
        head.firstChild.oncontextmenu = (e) => {
          session.folderSelection = selection(node);
          open(e);
        };
      }
      row.layerNode = node;
      rows.append(row);
      row.hidden = hidden;
      const handle = head.firstChild;
      node.handle = handle;
      if (!hidden) {
        visible.push(node);
        if (data === current() || session.stagePicked?.has(data)) {
          anchor = node;
          picked.add(node);
        }
      }
      if (!node.children) {
        const activate = handle.onclick;
        handle.onclick = (e) => {
          if (e.shiftKey || e.ctrlKey || e.metaKey) selectName(e, node);
          else activate(e);
        };
      }
      handle.style.paddingLeft = 8 + depth * 12 + "px";
      handle.draggable = true;
      handle.ondragstart = (e) => {
        stop();
        dragLayer = selection(node).branches;
        e.dataTransfer.setData("text/plain", data.name);
      };
      handle.ondragend = () => (dragLayer = null);
      handle.ondragover = (e) => e.preventDefault();
      handle.ondrop = (e) => {
        e.preventDefault();
        if (!dragLayer || dragLayer.includes(node)) return;
        const parent = node.children && !e.shiftKey ? node : node.parent;
        for (let cursor = parent; cursor; cursor = cursor.parent)
          if (dragLayer.includes(cursor))
            return note("A folder cannot contain itself.");
        checkpoint("Reorder layers");
        detachBranches(dragLayer);
        if (parent === node) {
          node.children.push(...dragLayer);
          data.closed = false;
        } else
          parent.children.splice(
            parent.children.indexOf(node),
            0,
            ...dragLayer,
          );
        saveTree(tree);
      };
      if (node.children)
        for (const child of node.children)
          visit(child, depth + 1, hidden || data.closed);
    }
    for (const node of tree.children) visit(node, 0, false);
    session.stagePicked = null;
    selectionOverlay.firstElementChild.removeAttribute("d");
    paintSelection();
  }
  return { layerSwitches, layerCommand, folderRows };
}
