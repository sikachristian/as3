import { contour, pose, placementMatrix } from "./player.js";

export function createShapeHints(
  session,
  {
    $,
    note,
    symbol,
    current,
    checkpoint,
    button,
    field,
    options,
    refresh,
    stop,
    point,
  },
) {
  let showHints = true;
  function shapeSegments(p) {
    const times = Object.keys(p.keys).map(Number);
    const i = times.indexOf(session.frame);
    const previous = p.keys[times[i - 1]],
      here = p.keys[session.frame],
      next = p.keys[times[i + 1]];
    return {
      outgoing: here.tween && next?.shape,
      incoming:
        previous?.tween && previous.shape && previous.hints?.length
          ? previous
          : null,
    };
  }
  // Sample a single closed vector in its own local coordinates. Reject
  // groups and compound paths rather than drawing across disconnected fills.
  function keySilhouette(d) {
    if (["rect", "ellipse", "circle"].includes(d.kind)) {
      const kind = d.kind === "circle" ? "ellipse" : d.kind;
      return { kind, points: contour(kind), hole: (d.oval?.inner ?? 0) / 100 };
    }
    if (!["polystar", "path"].includes(d.kind) || d.openPath) return;
    const source = d.art[0][6];
    if (!/z\s*$/i.test(source) || /[mM]/.test(source.slice(1))) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("d", source);
    const length = svg.getTotalLength();
    const points = Array.from({ length: 96 }, (_, i) => {
      const { x, y } = svg.getPointAtLength((length * i) / 96);
      return [x / d.w, y / d.h];
    });
    return { kind: "custom", points, hole: 0 };
  }
  function keyPaint(d) {
    return {
      gradient: d.gradient ?? "",
      angle: d.angle ?? 0,
      endColor: d.endColor ?? "#ffffff",
      outline: d.outline ?? 0,
      lineColor: d.lineColor ?? "#000000",
    };
  }
  function shapeControls(box, p, d, shape) {
    const { incoming, outgoing } = shapeSegments(p);
    const key = p.keys[session.frame];
    if (outgoing)
      options(
        "Contour blend",
        key.shapeBlend ?? "distributive",
        {
          distributive: "Distributive",
          angular: "Angular",
        },
        (mode) => (key.shapeBlend = mode),
      );
    options(
      "Contour source",
      "",
      {
        "": "Choose artwork",
        ...Object.fromEntries(session.items.map((item, i) => [i, item.name])),
      },
      (id) => {
        const source = id && keySilhouette(symbol(session.items[id]));
        if (!source)
          return note("Break apart groups and choose one closed vector shape.");
        Object.assign(shape, source);
      },
    );
    button(box, "Reverse contour winding", () => {
      checkpoint("Reverse contour winding");
      shape.points = [shape.points[0], ...shape.points.slice(1).reverse()];
      for (const [owner, side] of [
        [incoming, 1],
        [key, 0],
      ]) {
        for (const pair of owner?.hints ?? []) {
          if (pair[side] !== null)
            pair[side] =
              (shape.points.length - pair[side]) % shape.points.length;
        }
      }
      refresh();
    }).className = "wide";
    field(
      "Contour hole %",
      (shape.hole ?? 0) * 100,
      (v) => (shape.hole = Math.max(0, Math.min(0.99, v / 100))),
      "number",
    );
    if (!shape.style) {
      button(box, "Key fill and stroke", () => {
        checkpoint("Key fill and stroke");
        for (const k of Object.values(p.keys))
          if (k.shape) k.shape.style ??= keyPaint(d);
        refresh();
      }).className = "wide";
      return;
    }
    const style = shape.style;
    options(
      "Key fill type",
      style.gradient,
      { "": "Solid", linear: "Linear gradient", radial: "Radial gradient" },
      (v) => (style.gradient = v),
    );
    if (style.gradient) {
      field(
        "Key fill end",
        style.endColor,
        (c) => (style.endColor = c),
        "color",
      );
      if (style.gradient === "linear")
        field(
          "Key fill angle",
          style.angle,
          (n) => (style.angle = n),
          "number",
        );
    }
    field(
      "Contour stroke",
      style.outline,
      (n) => (style.outline = Math.max(0, n)),
      "number",
    );
    field(
      "Contour stroke color",
      style.lineColor,
      (c) => (style.lineColor = c),
      "color",
    );
  }
  function shapeHintControls(box, p) {
    const { incoming, outgoing } = shapeSegments(p);
    const key = p.keys[session.frame];
    if (outgoing) {
      const add = button(box, "Add shape hint", () => {
        checkpoint("Add shape hint");
        key.hints ??= [];
        key.hints.push([null, null]);
        showHints = true;
        refresh();
      });
      add.disabled = key.hints?.length >= 26;
    }
    if (incoming || key.hints?.length) {
      button(
        box,
        "Show shape hints",
        () => {
          showHints = !showHints;
          refresh();
        },
        showHints,
      );
      button(box, "Remove all shape hints", () => {
        checkpoint("Clear shape hints");
        if (incoming) delete incoming.hints;
        delete key.hints;
        refresh();
      });
    }
  }
  function drawHints() {
    const svg = $("hints"),
      p = current();
    if (svg.firstChild) svg.replaceChildren();
    if (!showHints || !p?.keys?.[session.frame]?.shape || p.locked || p.hidden)
      return;
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    const { incoming, outgoing } = shapeSegments(p);
    const d = symbol(p),
      key = p.keys[session.frame],
      matrix = placementMatrix(pose(p, session.frame), p);
    const coords = key.shape.points.map(([x, y]) =>
      matrix.transformPoint({ x: x * d.w, y: y * d.h }),
    );
    const center = matrix.transformPoint({ x: d.w / 2, y: d.h / 2 });
    for (const [side, owner] of [
      [0, outgoing && key],
      [1, incoming],
    ]) {
      if (!owner?.hints) continue;
      owner.hints.forEach((pair, i) => {
        const index = pair[side];
        const at = coords[index] ?? center;
        const group = document.createElementNS(svg.namespaceURI, "g");
        const letter = String.fromCharCode(97 + i);
        group.setAttribute(
          "aria-label",
          "Shape hint " + letter + (side ? " end" : " start"),
        );
        group.innerHTML =
          '<circle r="10"/><text y="4" text-anchor="middle">' +
          letter +
          "</text>";
        const move = ({ x, y }) =>
          group.setAttribute("transform", "translate(" + x + " " + y + ")");
        move(at);
        group.setAttribute(
          "fill",
          index === null ? "#ff6464" : side ? "#65e897" : "#ffdc54",
        );
        svg.append(group);
        group.onpointerdown = (e) => {
          e.stopPropagation();
          stop();
          group.setPointerCapture(e.pointerId);
          group.onpointermove = (ev) => move(point(ev, false));
          group.onpointerup = group.onpointercancel = (ev) => {
            group.onpointermove =
              group.onpointerup =
              group.onpointercancel =
                null;
            if (ev.type === "pointercancel") return drawHints();
            const rect = $("surface").getBoundingClientRect();
            checkpoint("Edit shape hint");
            if (
              ev.clientX < rect.left ||
              ev.clientX > rect.right ||
              ev.clientY < rect.top ||
              ev.clientY > rect.bottom
            )
              owner.hints.splice(i, 1);
            else {
              const q = point(ev, false);
              const distances = coords.map((v) =>
                Math.hypot(q.x - v.x, q.y - v.y),
              );
              const nearest = Math.min(...distances);
              pair[side] = nearest <= 16 ? distances.indexOf(nearest) : null;
            }
            refresh();
          };
        };
      });
    }
  }
  return { keySilhouette, shapeControls, shapeHintControls, drawHints };
}
