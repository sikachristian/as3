import { sceneList } from "./player.js";

export function createTimelineGrid(
  session,
  {
    $,
    current,
    splitter,
    button,
    frameMenu,
    keyControls,
    layerSwitches,
    fittingTimeline,
    updateRuler,
    rulerObserver,
    updatePreviews,
    mountedTracks,
    timelineTracks,
    folderRows,
    refresh,
    markCell,
    setPlaybackRange,
    stop,
    showContext,
    cuesAt,
    cueAt,
  },
) {
  // A long exposure sheet can contain millions of empty cells. Keep all layer
  // headers in the DOM for ordering and render cells near the viewport only.
  let visibleTracks;
  function timeline() {
    session.displayedFrame = session.frame;
    const frameFlags = new Map(
      Object.entries(session.root.labels).map(([text, n]) => [
        n,
        { type: "label", text },
      ]),
    );
    if (session.playbackRange && session.playbackRange[1] > session.root.frames)
      setPlaybackRange([
        Math.min(session.playbackRange[0], session.root.frames),
        session.root.frames,
      ]);
    visibleTracks?.disconnect();
    session.keySelection = [];
    session.selectedRows = [];
    const rows = $("rows"),
      sx = rows.scrollLeft,
      sy = rows.scrollTop;
    if (rows.firstElementChild)
      rulerObserver.unobserve(rows.firstElementChild.firstElementChild);
    mountedTracks.clear();
    rows.replaceChildren();
    // Tall timelines pay for two playhead class changes per mounted row
    // every frame. Virtualize these earlier than short, wide timelines.
    const budget = session.items.length >= 64 ? 8192 : 40000;
    const large = session.items.length * session.root.frames > budget;
    if (large) {
      // Observe vertical proximity even when the ruler is scrolled far right.
      visibleTracks = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            if (!target.isConnected) continue;
            if (isIntersecting && target.children.length === 1)
              target.renderCells();
            else if (!isIntersecting && target.children.length > 1) {
              mountedTracks.delete(target);
              target.replaceChildren(target.firstElementChild);
            }
          }
          if ($("framePreview").value) updatePreviews();
        },
        { root: rows, rootMargin: "100px " + session.root.frames * 80 + "px" },
      );
    }
    for (let i = -1; i < session.items.length; i++) {
      const row = document.createElement("div");
      row.className = "track";
      row.dataset.index = i;
      rows.append(row);
      const p = session.items[i];
      if (p?.rowHeight) row.style.setProperty("--height-factor", p.rowHeight);
      const head = document.createElement("div");
      head.className = "layerHead";
      row.append(head);
      button(
        head,
        i < 0
          ? sceneList(session.root).findLast((s) => s.start <= session.frame)
              .name
          : (p.guide ? "⌖ " : "") + (p.layerName ?? p.name),
        () => {
          session.selected = i;
          refresh();
        },
        session.selected === i,
      );
      if (p)
        head.firstChild.oncontextmenu = (event) => {
          event.preventDefault();
          stop();
          session.guideSource = p;
          $("guideCommand").textContent = p.guide
            ? "Remove guide"
            : "Make guide";
          showContext($("layerMenu"), event);
        };
      head.oncontextmenu = (event) => {
        if (!event.defaultPrevented) head.firstChild.oncontextmenu?.(event);
      };
      if (p) layerSwitches(head, [p], p.name);
      else layerSwitches(head, session.items, "all layers", true);
      if (!p) {
        const handle = document.createElement("div");
        handle.id = "namesGrip";
        handle.title = "Resize layer names";
        head.append(handle);
        splitter(handle, head, "clientX", "--names", 140, () => 420);
      }
      function renderCells() {
        // Use the same frame index for playback and editing. Virtual rows
        // release these references when their cells leave the viewport.
        const cells = [head];
        mountedTracks.set(row, cells);
        // Cell styling only needs the held key. Full pose evaluation also
        // interpolates shapes, paths and channels for every frame.
        let heldKey;
        for (let f = 1; f <= session.root.frames; f++) {
          const mark =
            i < 0
              ? session.actions[f]
                ? "ƒ"
                : f === 1 || f % 5 === 0
                  ? f
                  : ""
              : p.keys?.[f]
                ? "◆"
                : f === (p.show?.[0] ?? 1)
                  ? "●"
                  : "";
          const cell = button(
            row,
            mark,
            () => {
              stop();
              session.selected = i;
              session.frame = f;
              refresh();
            },
            session.frame === f,
          );
          cells.push(cell);
          if (p && (p.keys?.[f] || f === (p.show?.[0] ?? 1)))
            cell.classList.add("exposureKey");
          if (i < 0)
            cell.oncontextmenu = (event) => {
              event.preventDefault();
              if (session.items.length)
                frameMenu(
                  event,
                  current() ?? session.items[0],
                  Math.max(0, session.selected),
                  f,
                );
              else
                timelineTracks()[0].firstChild.firstChild.oncontextmenu(event);
            };
          if (i < 0 && session.root.stateButton)
            cell.textContent = ["", "Up", "Over", "Down", "Hit"][f];
          if (session.root.stateButton) cell.style.width = "58px";
          if (i < 0 && session.root.cues?.[f])
            cell.textContent += cuesAt(f).every((cue) => cue.guide)
              ? "⌖♪"
              : "♪";
          if (p && session.root.cues?.[f] && cueAt(f, p.name))
            cell.classList.add("audioKey");
          cell.title = (i < 0 ? "Scene" : p.name) + " · " + f;
          if (p) {
            if (p.keys?.[f]) heldKey = p.keys[f];
            if (p.keys?.[f]?.split) cell.classList.add("motionSplit");
            if (p.keys?.[f]?.channels) cell.textContent = "◇";
            if (
              session.selectedRows.includes(i) &&
              session.keySelection.includes(f)
            )
              cell.classList.add("keySelected");
            if (p.sync === "single" && p.drawings?.[f]) {
              cell.textContent = "◆";
              cell.setAttribute("aria-description", "Drawing " + p.drawings[f]);
            }
            const visible =
              heldKey && Object.hasOwn(heldKey, "visible")
                ? heldKey.visible
                : !p.show || (f >= p.show[0] && f <= p.show[1]);
            if (!visible) cell.classList.add("blank");
            if (heldKey?.tween || p.track) cell.classList.add("motion");
          }
          const marker = p ? p.frameMarkers?.[f] : frameFlags.get(f);
          if (marker) markCell(cell, marker);
        }
        if (p && !p.locked) keyControls(cells, p, i);
      }
      if (large && p) {
        row.renderCells = renderCells;
        visibleTracks.observe(row);
      } else renderCells();
    }
    folderRows(rows);
    updatePreviews();
    rulerObserver.observe(rows.firstElementChild.firstElementChild);
    updateRuler();
    rows.scrollLeft = fittingTimeline() ? 0 : sx;
    rows.scrollTop = sy;
  }
  return { timeline };
}
