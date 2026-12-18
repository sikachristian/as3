import { channels } from "./motion-curves.js";
import { graphicFrame, pose } from "./player.js";

export function createTimelineKeys(
  session,
  {
    $,
    clone,
    note,
    symbol,
    current,
    checkpoint,
    shiftArmaturePose,
    onionRange,
    button,
    interval,
    framePitch,
    timelineTracks,
    recursive,
    refresh,
    markerRange,
    writeMarkers,
    retimeMarkers,
    removeFrame,
    clearKey,
    stop,
    showContext,
    cueAt,
    reverseEase,
    reverseFrames,
    captureFrames,
    replaceFrames,
    frameSounds,
    captureTrack,
    clearSounds,
    placeSounds,
    blockedSounds,
    soundConflict,
    pasteLayer,
    drawingRange,
    splitSpin,
  },
) {
  // Flash CS6, Frames and keyframes. Keep source keys intact until drop.

  function selectFrames(numbers, indices = [session.selected]) {
    session.keySelection = numbers;
    session.selectedRows = indices.filter((i) => !session.items[i].locked);
    const match = new Set(numbers);
    $("rows")
      .querySelectorAll(".keySelected")
      .forEach((cell) => cell.classList.remove("keySelected"));
    for (const i of session.selectedRows) {
      const row = timelineTracks()[i + 1];
      for (const [n, cell] of Array.from(row.children).entries())
        cell.classList.toggle("keySelected", match.has(n));
    }
  }
  function selectSpan() {
    const keys = [
      1,
      ...Object.keys(current().keys ?? {})
        .filter((n) => !current().keys[n].channels)
        .map(Number),
      session.root.frames + 1,
    ];
    selectFrames(
      interval(
        keys.findLast((n) => n <= session.frame),
        keys.find((n) => n > session.frame) - 1,
      ),
    );
  }

  function transformFrames() {
    const layers = session.selectedRows.length
      ? session.selectedRows.map((i) => session.items[i])
      : Array.from(session.selectedLayers);
    const targets = layers.filter((p) => !p.locked && !p.hidden);
    if (!targets.length) return note("Select a visible, unlocked layer.");
    const [first, last] =
      session.keySelection.length > 1
        ? [Math.min(...session.keySelection), Math.max(...session.keySelection)]
        : onionRange();
    const form = $("rangeTransform");
    form.reset();
    $("rangeDescription").textContent =
      "Frames " +
      first +
      "–" +
      last +
      " · " +
      targets.map((p) => p.name).join(", ");
    form.onsubmit = (event) => {
      event.preventDefault();
      const read = (key) => form.elements.namedItem(key).valueAsNumber;
      const dx = read("dx"),
        dy = read("dy"),
        angle = read("angle");
      const sx = read("sx") / 100,
        sy = read("sy") / 100;
      const opacity = read("opacity") / 100;
      checkpoint("Transform frames");
      for (const p of targets) {
        const keys = captureFrames(p, first, last);
        for (const v of Object.values(keys)) {
          if (!v.visible) continue;
          v.x += dx;
          v.y += dy;
          v.rotation += angle;
          v.scaleX *= sx;
          v.scaleY *= sy;
          v.alpha = Math.min(1, v.alpha * opacity);
        }
        replaceFrames(p, first, last, keys);
      }
      $("rangeDialog").close();
      const numbers = session.keySelection,
        indices = session.selectedRows;
      refresh();
      selectFrames(numbers, indices);
    };
    $("rangeDialog").showModal();
  }
  $("editRange").oncontextmenu = (event) => {
    event.preventDefault();
    stop();
    transformFrames();
  };
  function frameOperation(op) {
    stop();
    if (op === "transform") return transformFrames();
    const p = current();
    if (op === "paste") {
      if (!session.frameClipboard) return note("Copy frames first.");
      const { tracks, length } = session.frameClipboard;
      if (tracks.some(({ layer }) => !symbol(layer) || recursive(layer.symbol)))
        return note("Cannot paste a missing or recursive symbol.");
      const end = session.frame + length - 1;
      if (p?.locked || end > (session.root.stateButton ? 4 : 2000))
        return note("Choose an unlocked destination with enough frames.");
      if (
        tracks.some((track) =>
          blockedSounds(
            track.sounds,
            session.frame - session.frameClipboard.start,
          ),
        )
      )
        return note(soundConflict);
      checkpoint("Paste frames");
      session.root.frames = Math.max(session.root.frames, end);
      for (const track of tracks)
        pasteLayer(
          tracks.length === 1 ? p : null,
          track,
          end,
          session.frameClipboard.start,
        );
      return refresh();
    }
    if (op === "timeline")
      return selectFrames(
        interval(1, session.root.frames),
        session.items.map((_, i) => i),
      );
    const layers = session.selectedRows.length
      ? session.selectedRows.map((i) => session.items[i])
      : [p];
    if (!layers[0] || layers[0].locked)
      return note("Select an unlocked layer.");
    if (op === "span" || op === "all") {
      if (!p || p.locked) return note("Choose an unlocked layer first.");
      if (op === "span") return selectSpan();
      return selectFrames(interval(1, session.root.frames));
    }
    const range = session.keySelection.length
      ? session.keySelection
      : [session.frame];
    const a = Math.min(...range),
      b = Math.max(...range);
    if (range.length !== b - a + 1)
      return note("Choose a contiguous range with Shift-click.");
    if (op === "reverse") {
      if (layers.some((p) => !(a === 1 || p.keys?.[a]) || !p.keys?.[b]))
        return note("Reverse requires keys at both ends.");
      // A guide spans the first through last key, including any interior
      // property keys. A held tail must not become an extra guide endpoint.
      if (
        layers.some((layer) => {
          if (!layer.motionPath) return false;
          const times = Object.keys(layer.keys).map(Number);
          return a !== times[0] || b !== times.at(-1) || a === b;
        })
      )
        return note("Select the full keyed span of each motion guide.");
      // Reverse the cue starts, leaving the underlying audio samples intact.
      const cues = layers.map((layer) => frameSounds(layer, range));
      const reversed = cues.map((sounds) =>
        sounds.map(([n, cue]) => [a + b - n, cue]),
      );
      if (reversed.some((sounds) => blockedSounds(sounds, 0)))
        return note(soundConflict);
      checkpoint("Reverse frames");
      for (const [index, layer] of layers.entries()) {
        clearSounds(cues[index]);
        placeSounds(reversed[index], layer, 0);
        if (layer.drawings && layer.sync === "single")
          drawingRange(layer, a, b, (n) =>
            graphicFrame(layer, b - n, symbol(layer).frames),
          );
        writeMarkers(
          layer,
          a,
          b,
          markerRange(layer, a, b).map(([n, m]) => [b - a - n, m]),
        );
        if (layer.motionPath) {
          // The first key controls guide timing across the entire span.
          // Sample independent segment curves before mirroring that timing.
          const source = { ...layer, motionPath: null };
          const keys =
            Object.keys(layer.keys).length === 2
              ? reverseFrames(source, a, b)
              : captureFrames(source, a, b, true);
          delete layer.track;
          delete layer.show;
          keys[0].ease = reverseEase(layer.keys[a].ease);
          layer.keys = Object.fromEntries(
            Object.entries(keys).map(([offset, key]) => [
              a + Number(offset),
              key,
            ]),
          );
          layer.reversePath = !layer.reversePath;
        } else replaceFrames(layer, a, b, reverseFrames(layer, a, b));
      }
    } else {
      session.frameClipboard = {
        start: a,
        tracks: layers.map((layer) => captureTrack(layer, a, b)),
        length: b - a + 1,
      };
      note("Copied " + (b - a + 1) + " frames.");
      if (op === "copy") return;
      checkpoint("Cut frames");
      for (const track of session.frameClipboard.tracks)
        clearSounds(track.sounds);
      for (const layer of layers) {
        writeMarkers(layer, a, b);
        replaceFrames(layer, a, b, { 0: { visible: false } });
      }
    }
    refresh();
  }
  $("frameOps").onchange = (e) => {
    const op = e.target.value;
    e.target.value = "";
    frameOperation(op);
  };
  const spanPreference = "as3.timeline.span";
  $("spanSelection").checked = localStorage.getItem(spanPreference) === "true";
  $("spanSelection").onchange = () =>
    localStorage.setItem(spanPreference, $("spanSelection").checked);
  function motionCommand(command) {
    const p = current();
    if (command === "join") {
      const boundaries = session.keySelection.filter((n) => p.keys?.[n]?.split);
      if (!boundaries.length) return note("Select a motion boundary to join.");
      checkpoint("Join motion");
      for (const n of boundaries) {
        delete p.keys[n].split;
        p.keys[n].channels = channels.slice();
      }
      return refresh();
    }
    if (session.keySelection.length !== 1 || session.selectedRows.length !== 1)
      return note("Select a single frame.");
    const times = Object.keys(p.keys ?? {}).map(Number);
    const left = times.findLast((n) => n < session.frame),
      right = times.find((n) => n > session.frame);
    if (
      !p.keys?.[left]?.tween ||
      !p.keys[right]?.visible ||
      p.keys[left].shape ||
      p.keys[right].shape ||
      !pose(p, session.frame).visible
    )
      return note("Choose a frame inside a visible motion tween.");
    if (command === "property") {
      $("keyChannel").value =
        session.property === "all" ? "x" : session.property;
      return $("propertyDialog").showModal();
    }
    checkpoint("Split motion");
    const key = pose(p, session.frame);
    delete key.channels;
    p.keys[session.frame] = { ...key, tween: true, split: true };
    splitSpin(p, p.keys[session.frame]);
    refresh();
  }
  $("addPropertyKey").onclick = () => {
    const p = current();
    session.property = $("keyChannel").value;
    $("propertyDialog").close();
    checkpoint("Insert property key");
    const key = (p.keys[session.frame] ??= {
      ...pose(p, session.frame),
      channels: [],
      tween: true,
    });
    if (key.channels && !key.channels.includes(session.property))
      key.channels.push(session.property);
    if (session.property === "rotation") splitSpin(p, key);
    refresh();
  };
  function frameMenu(event, p, i, f) {
    event.preventDefault();
    stop();
    const inside =
      session.selectedRows.includes(i) && session.keySelection.includes(f);
    const range = inside ? session.keySelection : [f],
      indices = inside ? session.selectedRows : [i];
    session.selected = i;
    session.frame = f;
    refresh();
    selectFrames(range, indices);
    $("frameLocation").textContent = p.name + " · " + f;
    const commands = $("frameCommands");
    commands.replaceChildren();
    for (const [label, action] of [
      ["Insert frame", $("extend").onclick],
      ["Remove frame", removeFrame],
      ["Insert keyframe", $("key").onclick],
      ["Insert blank keyframe", $("empty").onclick],
      ["Clear keyframe", clearKey],
      ["Create tween", $("tween").onclick],
      ["Insert property key", () => motionCommand("property")],
      ["Split motion", () => motionCommand("split")],
      ["Join motions", () => motionCommand("join")],
      ...Array.from($("frameOps").options)
        .slice(1)
        .map((option) => [
          option.textContent,
          () => frameOperation(option.value),
        ]),
    ])
      button(commands, label, () => {
        $("frameMenu").close();
        action();
      });
    showContext($("frameMenu"), event);
  }
  function keyControls(row, p, i) {
    const cells = [...row.children];

    for (let f = 1; f < cells.length; f++) {
      const cell = cells[f];

      cell.oncontextmenu = (event) => frameMenu(event, p, i, f);
      const click = cell.onclick;
      let dragged = false;
      cell.onclick = (event) => {
        if (dragged && event.detail) return;
        const group = session.selected === i && session.keySelection.length;
        if (
          session.selected >= 0 &&
          session.keySelection.length &&
          event.shiftKey
        ) {
          const anchor = session.keySelection[0];
          selectFrames(interval(anchor, f), interval(session.selected, i));
        } else if (group && (event.ctrlKey || event.metaKey)) {
          session.keySelection = session.keySelection.includes(f)
            ? session.keySelection.filter((n) => n !== f)
            : [...session.keySelection, f];
          selectFrames(session.keySelection);
        } else {
          click();
          if (event.detail === 2 || $("spanSelection").checked) selectSpan();
          else selectFrames([f]);
        }
      };
      const markOnly = !p.keys?.[f] && (f !== 1 || p.keys);
      const drawing = p.sync === "single" && p.drawings?.[f];
      const held =
        markOnly &&
        !drawing &&
        !p.frameMarkers?.[f] &&
        !cell.classList.contains("audioKey");
      if (!held) cell.classList.add("keyHandle");
      cell.onpointerdown = (event) => {
        const picked =
          session.selectedRows.includes(i) && session.keySelection.includes(f);
        if (held && !picked) return;
        stop();
        dragged = false;
        cell.setPointerCapture(event.pointerId);
        const chosen =
          session.selected === i && session.keySelection.includes(f)
            ? session.keySelection.filter((n) => p.keys?.[n] || n === f)
            : [f];
        const span = picked ? session.keySelection : [f];
        const sources = picked ? session.selectedRows : [i];
        const marked = span.filter((n) => p.frameMarkers?.[n]);
        const drawings =
          p.sync === "single" ? span.filter((n) => p.drawings?.[n]) : [];
        const sounds = frameSounds(p, span);
        const rectangle =
          held || sources.length > 1 || (markOnly && span.length > 1);
        let dest = f,
          target = i;
        const clear = () =>
          $("rows")
            .querySelectorAll(".keyDrop")
            .forEach((c) => c.classList.remove("keyDrop"));
        cell.onpointermove = (move) => {
          clear();
          const hit = document
            .elementFromPoint(move.clientX, move.clientY)
            ?.closest(".track");
          target = timelineTracks().indexOf(hit) - 1;
          if (target < 0) target = i;
          const moving =
            target === i && !rectangle
              ? [...chosen, ...marked, ...drawings, ...sounds.map(([n]) => n)]
              : span;
          const width = framePitch(cell);
          const delta = Math.round((move.clientX - event.clientX) / width);
          dest =
            f +
            Math.min(
              session.root.frames - Math.max(...moving),
              Math.max(1 - Math.min(...moving), delta),
            );
          for (const index of sources) {
            const row = timelineTracks()[index + target - i + 1];
            if (row && index + target >= i)
              Array.from(row.children).forEach((c, n) =>
                c.classList.toggle("keyDrop", moving.includes(n - dest + f)),
              );
          }
        };
        cell.onpointerup = cell.onpointercancel = (up) => {
          cell.onpointerup = cell.onpointercancel = cell.onpointermove = null;
          clear();
          if (up.type === "pointercancel" || (dest === f && target === i))
            return;
          // Pointer capture synthesizes a click on the source even after a rejected drop.
          dragged = true;
          const copy = up.altKey || event.altKey;
          const offset = dest - f;
          if (!rectangle && (target === i || markOnly)) {
            if (
              blockedSounds(sounds, offset) ||
              sounds.some(
                ([n]) =>
                  cueAt(n + offset, session.items[target].name) &&
                  (copy || target !== i || !span.includes(n + offset)),
              )
            )
              return note(soundConflict);
          }
          if (!rectangle && markOnly && drawing) {
            if (target !== i || p.drawings[dest])
              return note(
                "Choose a frame without a drawing key on this layer.",
              );
            if (marked.length && p.frameMarkers[dest])
              return note("Choose an unmarked destination.");
            checkpoint("Retime drawing");
            retimeMarkers(p, marked, offset, copy);
            if (!copy) clearSounds(sounds);
            placeSounds(sounds, p, offset);
            if (!copy) delete p.drawings[f];
            p.drawings[dest] = drawing;
            session.selected = i;
            session.frame = dest;
            return refresh();
          }
          if (!rectangle && markOnly) {
            const layer = session.items[target];
            if (layer.locked || layer.frameMarkers?.[dest])
              return note("Choose an unmarked frame on an unlocked layer.");
            checkpoint(
              sounds.length ? "Move sound cue" : "Move frame annotation",
            );
            if (!copy) clearSounds(sounds);
            placeSounds(sounds, layer, offset);
            const mark = markerRange(p, f, f);
            if (!copy) writeMarkers(p, f, f);
            writeMarkers(layer, dest, dest, mark);
            session.selected = target;
            session.frame = dest;
            return refresh();
          }
          if (p.ik && target === i && (event.metaKey || event.ctrlKey))
            return shiftArmaturePose(p, f, dest, copy);
          if (target !== i || rectangle) {
            const a = Math.min(...span),
              b = Math.max(...span);
            const destinations = sources.map(
              (index) => session.items[index + target - i],
            );
            if (
              sources.length > 1 &&
              destinations.some((layer) => !layer || layer.locked)
            )
              return note(
                "Choose enough unlocked rows to move multiple layers.",
              );
            if (destinations[0].locked || b - a + 1 !== span.length)
              return note("Choose a continuous range and an unlocked layer.");
            // Snapshot all rows before clearing any overlapping source cells.
            const data = sources.map((index) =>
              captureTrack(session.items[index], a, b),
            );
            if (data.some((track) => blockedSounds(track.sounds, offset)))
              return note(soundConflict);
            checkpoint("Transfer frames");
            if (!copy)
              for (const [j, index] of sources.entries()) {
                clearSounds(data[j].sounds);
                writeMarkers(session.items[index], a, b);
                replaceFrames(session.items[index], a, b, {
                  0: { visible: false },
                });
              }
            session.frame = a + offset;
            // Start at the bottom so extra symbol layers preserve stacking order.
            for (let j = data.length - 1; j >= 0; j--) {
              session.selected = session.items.indexOf(destinations[j]);
              pasteLayer(destinations[j], data[j], b + offset, a);
            }
            return refresh();
          }
          const source = p.keys ?? { 1: pose(p, 1) };
          const next = { ...source };
          if (!copy) for (const n of chosen) delete next[n];
          if (chosen.some((n) => next[n + offset])) {
            note(
              "A key already exists at the destination. Choose an empty frame.",
            );
            return;
          }
          if (
            marked.some(
              (n) =>
                p.frameMarkers[n + offset] &&
                (copy || !marked.includes(n + offset)),
            )
          )
            return note("Choose an unmarked destination.");
          if (
            drawings.some(
              (n) =>
                p.drawings[n + offset] &&
                (copy || !drawings.includes(n + offset)),
            )
          )
            return note("Choose a frame without a drawing key on this layer.");
          checkpoint("Retime keyframes");
          // Snapshot before deleting any keys so overlapping moves preserve each drawing.
          const values = drawings.map((n) => p.drawings[n]);
          if (!copy) for (const n of drawings) delete p.drawings[n];
          for (const [j, n] of drawings.entries())
            p.drawings[n + offset] = values[j];
          if (!copy) clearSounds(sounds);
          placeSounds(sounds, p, offset);
          retimeMarkers(p, marked, offset, copy);
          for (const n of chosen) next[n + offset] = clone(source[n]);
          if (!next[1]) next[1] = { visible: false };
          p.keys = next;
          session.frame = dest;
          session.selected = i;
          refresh();
        };
      };
    }
  }
  return { frameMenu, keyControls };
}
