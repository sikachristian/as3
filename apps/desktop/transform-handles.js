import { pose, placementMatrix } from "./player.js";

export function createTransformHandles(
  session,
  {
    $,
    clone,
    symbol,
    current,
    snapshot,
    recordStep,
    checkpoint,
    restoreSnapshot,
    choose,
    degrees,
    skewSlope,
    roundedTransform,
    transformPoint,
    anchoredTransform,
    bounds,
    paint,
    button,
    field,
    updateArt,
    options,
    updateGuides,
    refresh,
    stop,
    point,
    drawMotion,
    drawGradientHandles,
    drawWidthHandles,
    traceVertices,
    warpAllowed,
    warpSettings,
    warpHandles,
    penOverlay,
  },
) {
  function freeSettings(box, p, v) {
    // Guided motion and IK own their own position channels.
    if (p.track || p.motionPath || p.ik || p.orientPath) return;
    const toggle = button(
      box,
      session.freeOwner === p ? "Finish transform" : "Free transform",
      () => {
        stop();
        choose("select");
        session.editingStroke = null;
        session.gradientOwner = undefined;
        session.widthOwner = undefined;
        session.warpMode = "";
        session.freeOwner = session.freeOwner === p ? null : p;
        refresh();
      },
      session.freeOwner === p,
    );
    toggle.id = "freeTransform";
    toggle.classList.add("wide");
    toggle.title = "Free transform · Q";
    for (const axis of ["X", "Y"]) {
      const shear = "shear" + axis;
      field(
        "Skew " + axis + " °",
        roundedTransform(degrees(Math.atan(v[shear] ?? 0))),
        (n) => {
          anchoredTransform(p, v, { [shear]: skewSlope(n) });
        },
        "number",
      );
    }
    const d = symbol(p);
    if (!d.field && !d.button && !d.stateButton) {
      button(
        box,
        "3D rotation",
        () => {
          checkpoint();
          if (p.perspective) delete p.perspective;
          else {
            const [x, y] = transformPoint(p);
            p.perspective = {
              x,
              y,
              distance: Math.max(100, session.scene.width),
              global: false,
            };
          }
          refresh();
        },
        !!p.perspective,
      );
      if (p.perspective) {
        for (const [key, label] of [
          ["tiltX", "Rotate X °"],
          ["tiltY", "Rotate Y °"],
          ["depth", "Translate Z"],
        ])
          field(
            label,
            v[key] ?? 0,
            (n) => anchoredTransform(p, v, { [key]: n }),
            "number",
          );
        const camera = p.perspective;
        options(
          "3D axes",
          camera.global ? "global" : "local",
          { local: "Local", global: "Global" },
          (mode) => (camera.global = mode === "global"),
        );
        field(
          "Focal length",
          camera.distance,
          (n) => (camera.distance = Math.max(1, n)),
          "number",
        );
        field("3D pivot X", camera.x, (n) => (camera.x = n), "number");
        field("3D pivot Y", camera.y, (n) => (camera.y = n), "number");
      }
    }
    if (session.freeOwner === p) {
      warpSettings(box, p, symbol(p));
      ["X", "Y"].forEach((axis, i) => {
        field(
          "Transform point " + axis,
          transformPoint(p)[i],
          (n) => {
            p.transformPoint = transformPoint(p);
            p.transformPoint[i] = n;
          },
          "number",
        );
      });
    }
    for (const [label, changes] of [
      ["Flip horizontal", { scaleX: -v.scaleX }],
      ["Flip vertical", { scaleY: -v.scaleY }],
      [
        "Reset transform",
        { scaleX: 1, scaleY: 1, rotation: 0, shearX: 0, shearY: 0 },
      ],
    ])
      button(box, label, () => {
        checkpoint(label);
        anchoredTransform(p, v, changes);
        refresh();
      });
  }
  function freeHandles(svg, p) {
    const v = { shearX: 0, shearY: 0, ...pose(p, session.frame) };
    const m = placementMatrix(v, p),
      inverse = m.inverse();
    if (!v.visible || !Number.isFinite(inverse.a)) return;
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    const def = symbol(p),
      b = bounds(p, v);
    const [px, py] = transformPoint(p);
    const anchor = m.transformPoint({ x: px, y: py });
    const corner = (u, w) =>
      m.transformPoint({
        x: (def.left ?? 0) + u * b.w,
        y: (def.top ?? 0) + w * b.h,
      });
    const axes = new DOMMatrix().rotate(-v.rotation);
    const relative = (pt) =>
      axes.transformPoint({ x: pt.x - anchor.x, y: pt.y - anchor.y });
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    const corners = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    line.setAttribute(
      "points",
      [...corners, corners[0]].map((pt) => pt.x + "," + pt.y).join(" "),
    );
    svg.append(line);
    function grip(name, at, color, apply) {
      const el = document.createElementNS(svg.namespaceURI, "circle");
      for (const [key, value] of Object.entries({
        cx: at.x,
        cy: at.y,
        r: 5,
        fill: color,
        "aria-label": name,
      }))
        el.setAttribute(key, value);
      svg.append(el);
      el.onpointerdown = (start) => {
        start.stopPropagation();
        stop();
        svg.setPointerCapture(start.pointerId);
        const original = clone(p),
          before = snapshot();
        svg.onpointermove = (e) => {
          const pt = point(e, false);
          apply(pt, e);
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          if (end.type === "pointercancel") {
            if (p.symbol !== original.symbol)
              delete session.scene.symbols[p.symbol];
            session.scene.symbols[original.symbol] = def;
            session.items[session.selected] = original;
            session.freeOwner = original;
          } else {
            recordStep(before, "Free transform");
          }
          refresh();
        };
      };
    }
    if (session.warpMode && warpAllowed(p, def)) {
      line.remove();
      return warpHandles(svg, p, def, m, inverse, grip);
    }
    for (const [name, u, w] of [
      ["NW", 0, 0],
      ["N", 0.5, 0],
      ["NE", 1, 0],
      ["E", 1, 0.5],
      ["SE", 1, 1],
      ["S", 0.5, 1],
      ["SW", 0, 1],
      ["W", 0, 0.5],
    ]) {
      const at = corner(u, w),
        base = relative(at);
      grip("Scale " + name, at, "#ffffff", (pt, e) => {
        const delta = relative(pt);
        const sx = u !== 0.5 && Math.abs(base.x) > 1e-6;
        const sy = w !== 0.5 && Math.abs(base.y) > 1e-6;
        const rx = sx ? delta.x / base.x : 1,
          ry = sy ? delta.y / base.y : 1;
        const ratio = Math.abs(rx - 1) > Math.abs(ry - 1) ? rx : ry;
        anchoredTransform(p, v, {
          scaleX: roundedTransform(v.scaleX * (e.shiftKey ? ratio : rx)),
          scaleY: roundedTransform(v.scaleY * (e.shiftKey ? ratio : ry)),
        });
      });
    }
    const top = corner(0.5, 0);
    const normal = axes.inverse().transformPoint({ x: 0, y: -24 });
    const knob = { x: top.x + normal.x, y: top.y + normal.y };
    const angle = (pt) => Math.atan2(pt.y - anchor.y, pt.x - anchor.x);
    grip("Rotate selection", knob, "#7ff2b5", (pt, e) => {
      const delta = degrees(angle(pt) - angle(knob));
      const value = v.rotation + (((delta + 540) % 360) - 180);
      anchoredTransform(p, v, {
        rotation: e.shiftKey
          ? Math.round(value / 15) * 15
          : roundedTransform(value),
      });
    });
    const shearX = corner(0.75, 0),
      shearY = corner(1, 0.75);
    function skew(axis, span, delta) {
      if (Math.abs(span) < 1e-6) return;
      const slope = v[axis] + delta / span;
      const limit = skewSlope(89);
      anchoredTransform(p, v, {
        [axis]: Math.max(-limit, Math.min(limit, slope)),
      });
    }
    grip("Skew horizontally", shearX, "#ffc25a", (pt) => {
      const base = relative(shearX);
      skew("shearX", (base.y * v.scaleX) / v.scaleY, relative(pt).x - base.x);
    });
    grip("Skew vertically", shearY, "#ffc25a", (pt) => {
      const local = inverse.transformPoint(shearY);
      skew(
        "shearY",
        (local.x - px) * v.scaleY,
        relative(pt).y - relative(shearY).y,
      );
    });
    grip("Transform point", anchor, "#56e4ff", (pt) => {
      const local = inverse.transformPoint(pt);
      p.transformPoint = [roundedTransform(local.x), roundedTransform(local.y)];
    });
  }
  function drawPathHandles() {
    const svg = $("pathHandles"),
      p = current(),
      shape = p?.keys?.[session.frame]?.shape;
    if (svg.firstChild) svg.replaceChildren();
    if (
      session.widthOwner &&
      session.widthOwner === p &&
      symbol(p).profile === "custom"
    )
      return drawWidthHandles(svg, p, symbol(p));
    session.widthOwner = undefined;
    if (
      session.freeOwner &&
      p === session.freeOwner &&
      !p.hidden &&
      !p.locked &&
      session.tool === "select" &&
      !session.editingStroke &&
      !session.gradientOwner
    )
      return freeHandles(svg, p);
    session.freeOwner = null;
    const transforming =
      session.gradientOwner &&
      session.gradientOwner === p &&
      symbol(p).gradient &&
      !p.locked &&
      !p.hidden;
    $("gradientTool").setAttribute(
      "aria-pressed",
      String(Boolean(transforming || session.drawGradient)),
    );
    if (transforming) return drawGradientHandles(svg, p, symbol(p));
    session.gradientOwner = undefined;
    if (session.pen) return penOverlay(svg);
    if (
      !session.editingStroke ||
      session.editingStroke !== p ||
      (!shape && !symbol(p).points && !symbol(p).traced) ||
      session.tool !== "select" ||
      p.hidden ||
      p.locked
    ) {
      session.editingStroke = null;
      return drawMotion(svg);
    }
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    const d = symbol(p),
      m = placementMatrix(pose(p, session.frame), p),
      inverse = m.inverse();
    const vertices = d.traced ? traceVertices(d) : (shape ?? d).points;
    const coords = vertices.map(([x, y]) =>
      m.transformPoint({ x: x * d.w, y: y * d.h }),
    );
    const at = ({ x, y }) => x + "," + y;
    const node = (name, attrs) => {
      const el = document.createElementNS(svg.namespaceURI, name);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
      return el;
    };
    const outline = coords.map(at);
    if (shape || d.traced) outline.push(outline[0]);
    node("polyline", { points: outline.join(" ") });
    function handle(index, { x, y }) {
      const bend = index < 0;
      const el = node("circle", {
        cx: x,
        cy: y,
        r: bend ? 7 : 5,
        fill: bend ? "#ffb65f" : "#65e897",
        "aria-label": bend
          ? "Bend segment"
          : (shape ? "Contour point " : "Path point ") + (index + 1),
      });
      el.onpointerdown = (start) => {
        start.stopPropagation();
        stop();
        svg.setPointerCapture(start.pointerId);
        const before = snapshot(),
          original = shape?.points;
        let moved = false;
        svg.onpointermove = (move) => {
          const local = inverse.transformPoint(point(move));
          if (!Number.isFinite(local.x)) return;
          const next = [local.x / d.w, local.y / d.h];
          if (shape) {
            // Edit the key's contour, not the shared definition. Keep the
            // existing sample order so both endpoints retain their hint indices.
            const [x, y] = original[index];
            shape.kind = "custom";
            shape.points = original.map(([a, b], i) => {
              const distance = Math.abs(i - index);
              const weight = Math.max(
                0,
                1 - Math.min(distance, original.length - distance) / 6,
              );
              return [a + (next[0] - x) * weight, b + (next[1] - y) * weight];
            });
          } else if (bend) {
            // Solve B(.5) = (start + 2*control + end)/4 for the control.
            const a = d.points[0],
              b = d.points.at(-1);
            d.points = [a, next.map((v, i) => 2 * v - (a[i] + b[i]) / 2), b];
            d.quadratic = true;
          } else if (d.combined) {
            // A color boundary belongs to two faces. Move its shared vertex once.
            const [x, y] = vertices[index];
            for (const loop of d.polygons)
              for (const [i, [a, b]] of loop.entries())
                if (a === x && b === y) loop[i] = next;
          } else vertices[index] = next;
          moved = true;
          if (!shape) {
            updateArt(d);
            updateGuides();
          }
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
          if (!moved) return;
          if (end.type === "pointercancel") {
            restoreSnapshot(before);

            session.editingStroke = current();
          } else {
            recordStep(before, "Edit path");
          }
          refresh();
        };
      };
    }
    coords.forEach((pt, i) => {
      if (!shape || i % 6 === 0) handle(i, pt);
    });
    if ((coords.length === 2 || d.quadratic) && !d.profile) {
      const a = coords[0],
        b = coords.at(-1),
        center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (d.quadratic) {
        center.x = (center.x + coords[1].x) / 2;
        center.y = (center.y + coords[1].y) / 2;
      }
      handle(-1, center);
    }
  }
  return { freeSettings, drawPathHandles };
}
