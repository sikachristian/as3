import { curveLimit } from "./motion-curves.js";
import { gradientAxis, placementMatrix } from "./player.js";

export function createGradientTool(
  session,
  {
    $,
    note,
    symbol,
    current,
    snapshot,
    restoreSnapshot,
    recordStep,
    checkpoint,
    choose,
    resolvedPoses,
    paint,
    button,
    field,
    updateArt,
    showInspector,
    refresh,
    stop,
    point,
  },
) {
  const gradientShapes = ["rect", "ellipse", "circle", "path", "polystar"];
  function applyLinearGradient(d) {
    delete d.bitmapFill;
    d.gradient = "linear";
    d.endColor = d.fill === "#ffffff" ? "#172630" : "#ffffff";
  }
  function startGradient(p) {
    choose("select");
    session.editingStroke = null;
    session.widthOwner = undefined;
    session.gradientOwner = p;
    $("propertiesTab").click();
    refresh();
    const group = $("properties")
      .querySelector('[aria-label="Paint style"]')
      .closest("details");
    if (!group.open) group.querySelector("summary").click();
    group.scrollIntoView({ block: "nearest" });
  }
  $("gradientTool").onclick = () => {
    stop();
    const p = current(),
      d = p && symbol(p);
    if (!p || gradientShapes.includes(session.tool)) {
      const next = !session.drawGradient;
      choose(
        next
          ? gradientShapes.includes(session.tool)
            ? session.tool
            : "rect"
          : "select",
      );
      session.drawGradient = next;
      $("gradientTool").setAttribute("aria-pressed", String(next));
      note(
        next
          ? "Drag to draw a gradient shape. Adjust its colors and angle in Gradient."
          : "Select a shape.",
      );
      return;
    }
    if (p.locked || p.hidden || !(d.points || gradientShapes.includes(d.kind)))
      return note("Select an unlocked shape or stroke to edit its gradient.");
    if (!d.gradient) {
      checkpoint("Apply gradient");
      applyLinearGradient(d);
    }
    startGradient(p);
  };
  const activeStops = new WeakMap();
  function gradientControls(box, p, d) {
    const prefix = p ? "" : "Effect ";
    const stops = d.gradientStops ?? [
      { offset: 0, color: d.fill, alpha: 1 },
      { offset: 1, color: d.endColor ?? "#ffffff", alpha: 1 },
    ];
    const index = Math.min(activeStops.get(d) ?? 0, stops.length - 1);
    const target = stops[index];
    function storeStop(stop) {
      d.gradientStops = stops.sort((a, b) => a.offset - b.offset);
      activeStops.set(d, Math.max(0, stops.indexOf(stop)));
      d.fill = stops[0].color;
      d.endColor = stops.at(-1).color;
      if (p) updateArt(d);
    }
    function add(offset) {
      if (stops.length >= 15) return;
      checkpoint("Add gradient stop");
      const value = { offset, color: $("paint").value, alpha: 1 };
      stops.push(value);
      storeStop(value);
      refresh();
    }
    function remove(stop) {
      stops.splice(stops.indexOf(stop), 1);
      storeStop(stops[0]);
    }
    const ramp = document.createElement("div");
    ramp.className = "wide gradientRamp";
    ramp.setAttribute("aria-label", prefix + "Gradient stops");
    box.append(ramp);
    const preview = () =>
      (ramp.style.backgroundImage =
        "linear-gradient(to right," +
        stops
          .map(
            (s) =>
              s.color +
              Math.round(s.alpha * 255)
                .toString(16)
                .padStart(2, "0") +
              " " +
              100 * s.offset +
              "%",
          )
          .join(",") +
        "),repeating-conic-gradient(#333 0 25%, #eee 0 50%)");
    preview();
    const position = (e) => {
      const rect = ramp.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    };
    ramp.onclick = (e) => {
      if (e.target === ramp) add(position(e));
    };
    for (const [i, stop] of stops.entries()) {
      const pin = button(
        ramp,
        "",
        () => {
          activeStops.set(d, stops.indexOf(stop));
          showInspector();
        },
        i === index,
      );
      pin.setAttribute("aria-label", prefix + "Gradient stop " + (i + 1));
      pin.style.left = stop.offset * 100 + "%";
      pin.style.backgroundColor = stop.color;
      pin.onpointerdown = (e) => {
        pin.setPointerCapture(e.pointerId);
        const start = stop.offset;
        pin.onpointermove = (event) => {
          stop.offset = position(event);
          pin.style.left = stop.offset * 100 + "%";
          preview();
        };
        pin.onpointerup = pin.onpointercancel = (event) => {
          pin.onpointermove = pin.onpointerup = pin.onpointercancel = null;
          const next = stop.offset;
          stop.offset = start;
          const deleting =
            event.clientY > ramp.getBoundingClientRect().bottom + 22 &&
            stops.length > 2;
          if (event.type === "pointercancel") return showInspector();
          if (!deleting && next === start) return;
          checkpoint("Move gradient stop");
          if (deleting) remove(stop);
          else {
            stop.offset = next;
            storeStop(stop);
          }
          refresh();
        };
      };
    }
    field(
      prefix + "Stop color",
      target.color,
      (v) => {
        target.color = v;
        storeStop(target);
      },
      "color",
    );
    field(
      prefix + "Stop alpha %",
      target.alpha * 100,
      (v) => {
        target.alpha = curveLimit(v / 100);
        storeStop(target);
      },
      "number",
    );
    field(
      prefix + "Stop position %",
      Number((target.offset * 100).toFixed(3)),
      (v) => {
        target.offset = curveLimit(v / 100);
        storeStop(target);
      },
      "number",
    );
    button(box, prefix + "Add stop", () => {
      let left = 0,
        right = 0;
      for (let i = 1; i < stops.length; i++)
        if (stops[i].offset - stops[i - 1].offset > right - left) {
          left = stops[i - 1].offset;
          right = stops[i].offset;
        }
      add((left + right) / 2);
    }).disabled = stops.length >= 15;
    button(box, prefix + "Remove stop", () => {
      checkpoint("Remove gradient stop");
      remove(target);
      refresh();
    }).disabled = stops.length <= 2;
    if (!p) return;
    const info = gradientGeometry(d);
    const metric = (key, title) =>
      field(
        title,
        Number(info[key].toFixed(3)),
        (v) => {
          if (key === "rotation" && !info.radial && !d.gradientAxis)
            d.angle = v;
          else setGradientAxis(d, { ...info, [key]: v });
        },
        "number",
      );
    metric("x", "Gradient X");
    metric("y", "Gradient Y");
    metric("size", "Gradient size");
    metric("rotation", "Angle");
    if (info.radial)
      field(
        "Focal point %",
        (d.gradientFocal ?? 0) * 100,
        (v) => (d.gradientFocal = limitFocus(v / 100)),
        "number",
      );
    button(
      box,
      session.gradientOwner === p ? "Finish gradient" : "Transform gradient",
      () => {
        choose("select");
        session.editingStroke = null;
        session.widthOwner = undefined;
        session.gradientOwner = session.gradientOwner === p ? undefined : p;
        refresh();
      },
    ).className = "wide";
    button(box, "Reset gradient transform", () => {
      checkpoint("Reset gradient");
      delete d.gradientAxis;
      delete d.gradientFocal;
      delete d.angle;
      refresh();
    }).className = "wide";
  }
  const limitFocus = (n) => Math.max(-0.99, Math.min(0.99, n));
  function gradientGeometry(d) {
    const [[x, y], [u, v]] = gradientAxis(d);
    const radial = d.gradient === "radial";
    return {
      radial,
      x: radial ? x : (x + u) / 2,
      y: radial ? y : (y + v) / 2,
      size: Math.hypot(u - x, v - y),
      rotation: (Math.atan2(v - y, u - x) * 180) / Math.PI,
    };
  }
  function setGradientAxis(d, { radial, x, y, size, rotation }) {
    const radius = Math.max(1, size) / (radial ? 1 : 2);
    const angle = (rotation * Math.PI) / 180,
      dx = radius * Math.cos(angle),
      dy = radius * Math.sin(angle);
    d.angle = rotation;
    d.gradientAxis = [radial ? [x, y] : [x - dx, y - dy], [x + dx, y + dy]];
  }
  function drawGradientHandles(svg, p, d) {
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    const m = placementMatrix(resolvedPoses()[session.selected], p),
      inverse = m.inverse();
    if (!Number.isFinite(inverse.a)) return;
    const g = gradientGeometry(d),
      { x, y, radial } = g;
    const angle = (g.rotation * Math.PI) / 180,
      dx = Math.cos(angle),
      dy = Math.sin(angle),
      r = g.size / (radial ? 1 : 2);
    const pointAt = (along, normal) =>
      m.transformPoint({
        x: x + dx * along - dy * normal,
        y: y + dy * along + dx * normal,
      });
    function node(tag, attrs) {
      const el = document.createElementNS(svg.namespaceURI, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
      return el;
    }
    if (radial) {
      node("ellipse", {
        cx: x,
        cy: y,
        rx: r,
        ry: r,
        transform: m.toString(),
        class: "gradientBoundary",
      });
    }
    const line = [pointAt(-r, 0), pointAt(r, 0), pointAt(r, 20)];
    node("polyline", { points: line.map((pt) => pt.x + "," + pt.y).join(" ") });
    function handle(label, along, normal, apply) {
      const center = pointAt(along, normal);
      const el = node("circle", {
        cx: center.x,
        cy: center.y,
        r: 6,
        fill: label === "center" ? "#63efda" : "#fbf3d2",
        "aria-label": "Gradient " + label,
      });
      const title = document.createElementNS(svg.namespaceURI, "title");
      title.textContent = "Drag gradient " + label;
      el.append(title);
      el.onpointerdown = (start) => {
        start.stopPropagation();
        stop();
        svg.setPointerCapture(start.pointerId);
        const before = snapshot();
        svg.onpointermove = (move) => {
          const pos = inverse.transformPoint(point(move, false));
          apply(pos, move);
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          if (end.type === "pointercancel") {
            restoreSnapshot(before);

            session.gradientOwner = current();
          } else {
            recordStep(before, "Transform gradient");
          }
          refresh();
        };
      };
    }
    handle("center", 0, 0, (pt) =>
      setGradientAxis(d, { ...g, x: pt.x, y: pt.y }),
    );
    handle("size handle", r, 0, (pt) =>
      setGradientAxis(d, {
        ...g,
        size: Math.hypot(pt.x - x, pt.y - y) * (radial ? 1 : 2),
      }),
    );
    handle("rotate handle", r, 20, (pt, move) => {
      let rotation =
        ((Math.atan2(pt.y - y, pt.x - x) - Math.atan2(20, r)) * 180) / Math.PI;
      if (move.shiftKey) rotation = Math.round(rotation / 45) * 45;
      setGradientAxis(d, { ...g, rotation });
    });
    if (radial)
      handle("focus", (d.gradientFocal ?? 0) * r, -16, (pt) => {
        d.gradientFocal = limitFocus(((pt.x - x) * dx + (pt.y - y) * dy) / r);
      });
  }
  return {
    gradientShapes,
    applyLinearGradient,
    startGradient,
    gradientControls,
    gradientGeometry,
    setGradientAxis,
    drawGradientHandles,
  };
}
