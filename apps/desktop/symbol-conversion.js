import { $, clone } from "./project-chooser.js";
import { pose, placementMatrix } from "./player.js";

export function createSymbolConversion(
  session,
  {
    bounds,
    symbol,
    current,
    button,
    refresh,
    layerBounds,
    stop,
    checkpoint,
    armatureReferences,
    navigate,
  },
) {
  let registration;
  for (const vertical of ["Top", "Middle", "Bottom"]) {
    for (const horizontal of ["left", "center", "right"]) {
      const index = $("registration").childElementCount;
      const tile = button($("registration"), "", () => {
        registration = index;
        for (const b of $("registration").children)
          b.classList.toggle("active", b === tile);
      });
      tile.type = "button";
      tile.setAttribute("aria-label", vertical + " " + horizontal);
    }
  }
  function symbolMode() {
    return $("clipType").value === "loop" ? "loop" : "";
  }
  function finishConversion() {
    if ($("clipType").value === "button") {
      const p = current(),
        base = symbol(p);
      const id = "button" + crypto.randomUUID().slice(0, 8);
      session.scene.symbols[id] = {
        ...base,
        stateButton: true,
        frames: 4,
        labels: { Up: 1, Over: 2, Down: 3, Hit: 4 },
        children: [
          {
            name: "face",
            symbol: p.symbol,
            x: 0,
            y: 0,
            keys: {
              1: { visible: true },
              2: { visible: true },
              3: { visible: true },
              4: { visible: true },
            },
          },
        ],
      };
      base.title += " artwork";
      p.symbol = id;
    }
    refresh();
  }

  function groupLayers(layers) {
    const { x, y, w, h } = layerBounds(layers);
    const symbol = "group" + crypto.randomUUID().slice(0, 8);
    const origin = {
      pivotX: (w * (registration % 3)) / 2,
      pivotY: (h * Math.floor(registration / 3)) / 2,
      sync: symbolMode(),
    };
    const name = current().name;
    const children = clone(layers);
    for (const child of children) {
      child.x ??= 0;
      child.y ??= 0;
      for (const v of [child, ...Object.values(child.keys ?? {})]) {
        if (v.x !== undefined) v.x -= x;
        if (v.y !== undefined) v.y -= y;
      }
      if (child.track && ["x", "y"].includes(child.track[0])) {
        const offset = child.track[0] === "x" ? x : y;
        child.track[3] -= offset;
        child.track[4] -= offset;
      }
    }
    session.scene.symbols[symbol] = {
      frames: session.root.frames,
      title: $("clipName").value,
      w,
      h,
      children,
      registration: origin,
    };
    const front = session.items.indexOf(layers.at(-1));
    session.selected = front - layers.length + 1;
    for (const layer of layers)
      session.items.splice(session.items.indexOf(layer), 1);
    session.items.splice(session.selected, 0, {
      name,
      symbol,
      x,
      y,
      ...origin,
    });
    finishConversion();
  }
  function openSymbolDialog(empty) {
    $("symbolHeading").textContent = empty ? "New symbol" : "Convert to symbol";
    $("registrationLabel").hidden = $("registration").hidden = empty;
    $("clipType").value = "";
    $("groupBox").hidden = empty || session.items.length === 1;
    $("symbolDialog").showModal();
    $("clipName").select();
  }
  $("newSymbol").onclick = () => {
    stop();
    $("clipName").value = "Symbol " + Object.keys(session.scene.symbols).length;
    openSymbolDialog(true);
  };
  $("symbolForm").onsubmit = (event) => {
    event.preventDefault();
    if ($("registration").hidden) {
      $("symbolDialog").close();
      checkpoint("Create symbol");
      const id = "symbol" + crypto.randomUUID().slice(0, 8);
      const stateButton = $("clipType").value === "button";
      session.scene.symbols[id] = {
        title: $("clipName").value,
        autoBounds: true,
        frames: stateButton ? 4 : 1,
        stateButton,
        labels: stateButton ? { Up: 1, Over: 2, Down: 3, Hit: 4 } : {},
        registration: { sync: symbolMode() },
        children: [],
      };
      navigate([...session.path, id]);
      return;
    }
    const layers = session.items.filter(
      (item, i) => $("members").children[i].firstChild.checked,
    );
    if (layers.length > 1) {
      const names = new Set(layers.map((p) => p.name));
      for (const layer of session.items) {
        for (const ref of [
          layer.mask,
          layer.motionGuide,
          ...armatureReferences.map((key) => layer.ik?.[key]),
        ]) {
          if (ref && names.has(layer.name) !== names.has(ref)) {
            $("groupError").textContent =
              "Include the entire rig or mask in the selection.";
            return;
          }
        }
      }
    }
    $("symbolDialog").close();
    checkpoint("Convert to symbol");
    if (layers.length > 1) return groupLayers(layers);
    const p = current(),
      d = symbol(p),
      id = "symbol" + crypto.randomUUID().slice(0, 6);
    const { w, h } = bounds(p);
    const left = d.left ?? 0,
      top = d.top ?? 0;
    const pivotX = left + ((registration % 3) * w) / 2,
      pivotY = top + (Math.floor(registration / 3) * h) / 2;
    const sync = symbolMode();
    session.scene.symbols[id] = {
      frames: 1,
      labels: {},
      title: $("clipName").value,
      w,
      h,
      left,
      top,
      registration: { pivotX, pivotY, sync },
      children: [
        {
          name: "content",
          symbol: p.symbol,
          x: 0,
          y: 0,
          start: p.start,
          sync: p.sync,
          videoTrim: p.videoTrim,
          videoHold: p.videoHold,
          videoCues: p.videoCues,
        },
      ],
    };
    // Compensate in parent coordinates before replacing the transform origin.
    const snapshots = Object.keys(p.keys ?? {}).map((f) => [
      p.keys[f],
      pose(p, +f),
    ]);
    snapshots.push([p, pose({ ...p, keys: undefined }, 1)]);
    for (const [key, v] of snapshots) {
      const anchor = placementMatrix(v, p).transformPoint({
        x: pivotX,
        y: pivotY,
      });
      key.x = anchor.x - pivotX;
      key.y = anchor.y - pivotY;
    }
    Object.assign(p, { symbol: id, pivotX, pivotY, sync });
    delete p.start;
    delete p.videoTrim;
    delete p.videoHold;
    delete p.videoCues;
    finishConversion();
  };
  return { openSymbolDialog };
}
