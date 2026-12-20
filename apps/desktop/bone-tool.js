import { limitSlide, pose, placementMatrix } from "./player.js";
import { instanceName } from "./import-names.js";

export function createBoneTool(
  session,
  {
    $,
    note,
    symbol,
    current,
    snapshot,
    recordStep,
    checkpoint,
    restoreSnapshot,
    usesBone,
    keyJoint,
    degrees,
    offset,
    paint,
    button,
    field,
    options,
    refresh,
    stop,
    point,
    stageMenu,
    showContext,
    stageIndex,
  },
) {
  // The root uses Stage coordinates. Distal offsets are relative to the end
  // of the parent bone, with X across its axis and Y along its length.
  function configureSlide(rig, key, value, mode) {
    rig.translation ??= {};
    rig.translation[key] =
      mode === "free"
        ? []
        : mode === "fixed"
          ? [value, value]
          : [value - 24, value + 24];
  }
  function jointMenu(e, u, part) {
    e.stopPropagation();
    stop();
    const p = u.placement,
      rig = p.ik;
    const { angle, elbow, wrist } = u._chain;
    const [joint, radians] = {
      root: ["shoulder", angle - u._chain.base],
      bend: ["elbow", elbow],
      wrist: ["wrist", wrist],
    }[part];
    stageMenu.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = p.name + " · " + joint;
    stageMenu.append(title);
    for (const [label, mode] of [
      ["Lock", "fixed"],
      ["Release", "free"],
      ["Constrain", "range"],
    ]) {
      for (const axis of ["rotation", "X", "Y"]) {
        button(stageMenu, label + " " + axis, () => {
          stageMenu.close();
          checkpoint(label + " " + axis);
          session.selected = session.items.indexOf(p);
          if (axis === "rotation") {
            const prop = joint + "Limits";
            const n = degrees(Math.atan2(Math.sin(radians), Math.cos(radians)));
            if (mode === "free") delete rig[prop];
            else rig[prop] = mode === "fixed" ? [n, n] : [-180, 180];
          } else {
            const key = part === "root" ? axis.toLowerCase() : joint + axis;
            configureSlide(rig, key, u[key] ?? 0, mode);
          }
          refresh();
        });
      }
    }
    showContext(stageMenu, e);
  }
  function slideFields(box, p, v, name, angle) {
    const rig = p.ik,
      root = name === "Shoulder";
    const value = document.createElement("output");
    value.className = "wide";
    value.setAttribute("aria-label", "Solved " + name + " angle");
    value.textContent = name + " · " + Number(degrees(angle).toFixed(3)) + "°";
    box.append(value);
    if (root && rig.parent) return;
    for (const axis of ["X", "Y"]) {
      const key = root ? axis.toLowerCase() : name.toLowerCase() + axis;
      const title = name + " " + axis;
      const n = v[key] ?? 0;
      const limits = rig.translation?.[key] ?? (root ? [] : [0, 0]);
      const mode = !limits.length
        ? "free"
        : limits[0] === limits[1]
          ? "fixed"
          : "range";
      options(
        title + " translation",
        mode,
        { fixed: "Lock", free: "Free", range: "Constrain" },
        (choice) => configureSlide(rig, key, n, choice),
      );
      if (mode === "range") {
        field(
          title + " minimum",
          limits[0],
          (x) => (limits[0] = Math.min(limits[1], x)),
          "number",
        );
        field(
          title + " maximum",
          limits[1],
          (x) => (limits[1] = Math.max(limits[0], x)),
          "number",
        );
      }
      const input = field(
        title + " position",
        Number(n.toFixed(3)),
        (x) => keyJoint(p, { [key]: limitSlide(limits, x) }),
        "number",
      );
      input.disabled = mode === "fixed";
    }
  }
  function moveRoot(u, target, dx, dy) {
    const p = u.placement,
      bounds = p.ik.translation;
    const x = limitSlide(bounds?.x, u.x + dx),
      y = limitSlide(bounds?.y, u.y + dy);
    keyJoint(p, { x, y });
    keyJoint(target.placement, {
      x: target.x + x - u.x,
      y: target.y + y - u.y,
    });
  }
  function jointControls(svg, element, u) {
    const p = u.placement;
    if (current() !== p) return;
    const rig = p.ik;
    const { x, y, jx, jy, wx, wy, angle, elbow, hand, target } = u._chain;
    function knob(name, cx, cy, fill, update) {
      const handle = element("circle", {
        cx,
        cy,
        r: 5,
        fill,
        "aria-label": u.name + " " + name,
      });
      handle.onpointerdown = (event) => {
        event.preventDefault();
        event.stopPropagation();
        stop();
        const before = snapshot(),
          start = point(event, false);
        svg.setPointerCapture(event.pointerId);
        let moved = false;
        svg.onpointermove = (move) => {
          const end = point(move, false);
          update(end, end.x - start.x, end.y - start.y);
          moved = true;
          paint();
        };
        svg.onpointerup = svg.onpointercancel = (end) => {
          svg.onpointerup = svg.onpointercancel = svg.onpointermove = null;
          if (!moved) return;
          if (end.type === "pointercancel") {
            restoreSnapshot(before);
          } else {
            recordStep(before, "Edit joint limits");
          }
          refresh();
        };
      };
    }
    for (const [joint, cx, cy, parent] of [
      ["shoulder", x, y, u._chain.base],
      ["elbow", jx, jy, angle],
      ...(hand ? [["wrist", wx, wy, angle + elbow]] : []),
    ]) {
      const limits = rig[joint + "Limits"];
      if (limits) {
        const fixed = limits[0] === limits[1];
        for (const side of fixed ? [0] : [0, 1]) {
          const r = side ? 35 : 23;
          const a = parent + (limits[side] * Math.PI) / 180;
          const name = fixed ? "locked" : side ? "maximum" : "minimum";
          knob(
            joint + " " + name + " angle",
            cx + r * Math.cos(a),
            cy + r * Math.sin(a),
            "#ffb65f",
            (end) => {
              const raw = Math.atan2(end.y - cy, end.x - cx) - parent;
              const n = Math.round(
                degrees(Math.atan2(Math.sin(raw), Math.cos(raw))),
              );
              if (fixed) limits[0] = limits[1] = n;
              else if (side) limits[1] = Math.max(n, limits[0]);
              else limits[0] = Math.min(n, limits[1]);
            },
          );
        }
      }
      const root = joint === "shoulder";
      if (root && rig.parent) continue;
      for (const axis of ["X", "Y"]) {
        const key = root ? axis.toLowerCase() : joint + axis;
        const range = rig.translation?.[key];
        if (!range || (range[0] !== undefined && range[0] === range[1]))
          continue;
        const a = parent + ((axis === "Y") === root ? Math.PI / 2 : 0);
        const ux = Math.cos(a),
          uy = Math.sin(a);
        const along = (len) => [cx + len * ux, cy + len * uy];
        const [hx, hy] = along(-44);
        const path = element("path", {
          class: "jointSlide",
          d: "M" + along(-44) + "L" + along(18),
        });
        // Tick marks show the remaining travel from the current pose.
        if (range.length) {
          const marks = range.map((limit) => {
            const [px, py] = along(limit - u[key]);
            return (
              "M" +
              [px - 4 * uy, py + 4 * ux] +
              "L" +
              [px + 4 * uy, py - 4 * ux]
            );
          });
          path.setAttribute("d", path.getAttribute("d") + marks.join(""));
        }
        knob(
          joint + " " + axis + " translation",
          hx,
          hy,
          "#aeec7c",
          (_, dx, dy) => {
            const delta = dx * ux + dy * uy;
            if (root) moveRoot(u, target, delta * ux, delta * uy);
            else keyJoint(p, { [key]: limitSlide(range, u[key] + delta) });
          },
        );
      }
    }
  }
  // Keep construction out of the document until the drop is valid. Capture on
  // the surface even when the gesture starts on a joint in the overlay.

  $("surface").addEventListener("lostpointercapture", cancelBone);
  function cancelBone() {
    session.boneDrag?.line.remove();
    session.boneDrag = null;
  }
  function freeBoneArt(at) {
    const p = session.items[stageIndex(at.x, at.y)];
    if (
      !p ||
      p.keys ||
      p.track ||
      p.ik ||
      p.guide ||
      p.mask ||
      p.motionGuide ||
      symbol(p).field ||
      session.items.some(
        (layer) => usesBone(layer, p.name) || layer.mask === p.name,
      )
    )
      return;
    const v = pose(p, 1);
    // stageIndex already checked the inverse transform against the art.
    const local = placementMatrix(v, p).inverse().transformPoint(at);
    return {
      p,
      v,
      registration: {
        pivotX: local.x,
        pivotY: local.y,
        x: at.x - local.x,
        y: at.y - local.y,
      },
    };
  }
  const boneTargets = [];
  function beginBone(e) {
    // Keep the browser from starting a native selection drag on SVG artwork.
    e.preventDefault();
    if (session.frame !== 1) return note("Draw bones on frame 1.");
    const at = point(e, false);
    // Some browsers deliver the next press to the surface after capture
    // is canceled. Use the same visible handle radius in stage coordinates.
    const joint = boneTargets.findLast(
      ({ cx, cy }) => Math.hypot(at.x - cx, at.y - cy) <= 8,
    );
    const start = joint ?? at;
    const source = joint ? null : freeBoneArt(start);
    if (!joint && !source)
      return note(
        "Start on unlocked, unanimated artwork or an existing joint.",
      );
    cancelBone();
    const svg = $("joints");
    const line = document.createElementNS(svg.namespaceURI, "line");
    line.setAttribute("stroke", "#008dc4");
    line.setAttribute("stroke-width", 3);
    line.setAttribute("stroke-dasharray", "6 3");
    for (const key of ["x", "y"]) {
      line.setAttribute(key + "1", start[key]);
      line.setAttribute(key + "2", start[key]);
    }
    svg.append(line);
    session.boneDrag = { start, source, joint, line, branch: e.shiftKey };
    $("surface").setPointerCapture(e.pointerId);
  }
  function finishBone(e) {
    const { start, source, joint, branch } = session.boneDrag;
    cancelBone();
    const end = point(e, false);
    const dest = freeBoneArt(end);
    const dx = end.x - start.x,
      dy = end.y - start.y,
      length = Math.hypot(dx, dy);
    if (!dest || source?.p === dest.p || length < 2)
      return note("Drop on a different unlocked, unanimated object.");
    const angle = degrees(Math.atan2(dy, dx));
    const { p: child, v } = dest;
    const tail = Math.max(8, Math.abs((symbol(child).w ?? 40) * v.scaleX) / 2);
    const extend = joint?.part === "bend" && !branch && !joint.c.hand;
    if (extend) {
      const { u, c } = joint;
      const rig = u.placement.ik;
      if (
        rig.skin ||
        rig.translation ||
        rig.elbowLimits ||
        u.placement.keys ||
        c.target.placement.keys ||
        c.target.placement.track
      )
        return note(
          "Shift-drag to branch instead of extending a posed or constrained chain.",
        );
    }
    checkpoint("Draw bone");
    Object.assign(child, dest.registration);
    let owner;
    if (extend) {
      const { u, c } = joint;
      owner = u.placement;
      Object.assign(owner.ik, {
        hand: child.name,
        b: length,
        c: tail,
        lowerOffset: c.lower.rotation - angle,
        handOffset: v.rotation - angle,
      });
      Object.assign(owner, {
        fk: true,
        shoulder: degrees(c.angle - c.base),
        flex: angle - degrees(c.angle),
        wrist: 0,
      });
    } else {
      const id = "joint" + crypto.randomUUID().slice(0, 8);
      session.scene.symbols[id] = {
        frames: 1,
        w: 1,
        h: 1,
        art: [],
        boneControl: true,
        title: "Bone control",
      };
      function control(name, x, y) {
        const p = {
          name: instanceName(name, session.items),
          symbol: id,
          folder: child.folder,
          x,
          y,
        };
        session.items.push(p);
        return p;
      }
      const goal = control(
        "Bone target",
        end.x + (tail * dx) / length,
        end.y + (tail * dy) / length,
      );
      owner = source ? source.p : control("Bone branch", start.x, start.y);
      let base = 0;
      const rig = {
        lower: child.name,
        target: goal.name,
        a: length,
        b: tail,
        lowerOffset: v.rotation - angle,
      };
      if (source) {
        Object.assign(owner, source.registration);
        rig.upperOffset = source.v.rotation - angle;
      } else {
        const { part, c, u } = joint;
        rig.parent = u.name;
        rig.joint = {
          root: "shoulder",
          bend: "elbow",
          wrist: "wrist",
          tip: "tip",
        }[part];
        base = degrees(
          {
            root: c.base,
            bend: c.angle,
            wrist: c.angle + c.elbow,
            tip: c.angle + c.elbow + c.wrist,
          }[part],
        );
      }
      Object.assign(owner, {
        ik: rig,
        fk: true,
        shoulder: angle - base,
        flex: 0,
      });
    }
    session.selected = session.items.indexOf(owner);
    refresh();
    note(
      "Drag from the elbow to extend. Shift-drag to branch. Press V to pose.",
    );
  }
  function jointOverlay(poses) {
    boneTargets.length = 0;
    const svg = $("joints");
    const viewBox = [
      -offset("width"),
      -offset("height"),
      session.scene.width,
      session.scene.height,
    ].join(" ");
    if (svg.getAttribute("viewBox") !== viewBox)
      svg.setAttribute("viewBox", viewBox);
    // Keep the SVG nodes in paint order. Paths and handles can change
    // roles when joints disappear, so refresh listeners and optional class.
    let next = svg.firstElementChild;
    function element(tag, attrs) {
      let el = next;
      if (el?.localName === tag) {
        next = el.nextElementSibling;
        el.onclick = el.oncontextmenu = el.onpointerdown = null;
        if (!attrs.class) el.removeAttribute("class");
      } else {
        el = document.createElementNS(svg.namespaceURI, tag);
        svg.insertBefore(el, next);
      }
      for (const k in attrs) {
        const value = String(attrs[k]);
        if (el.getAttribute(k) !== value) el.setAttribute(k, value);
      }
      return el;
    }
    for (const u of poses ?? []) {
      const c = u._chain;
      if (
        !c ||
        [u, c.lower, c.hand, c.target]
          .filter(Boolean)
          .some((v) => v.placement.locked || v.placement.hidden || !v.visible)
      )
        continue;
      const { x, y, jx, jy, wx, wy, tx, ty, angle, elbow, wrist, target } = c;
      const goalX = target.x + (target.placement.pivotX ?? 0),
        goalY = target.y + (target.placement.pivotY ?? 0);
      element("path", {
        d: `M${x} ${y} L${jx} ${jy} L${wx} ${wy} L${tx} ${ty} L${goalX} ${goalY}`,
      });
      for (const [cx, cy, parent, limits] of [
        [x, y, c.base, u.placement.ik.shoulderLimits],
        [jx, jy, angle, u.placement.ik.elbowLimits],
        [wx, wy, angle + elbow, u.placement.ik.wristLimits],
      ]) {
        if (!limits) continue;
        const [min, max] = limits;
        const count = Math.min(60, Math.max(1, Math.ceil((max - min) / 6)));
        const points = Array.from({ length: count + 1 }, (_, i) => {
          const v =
            parent + ((min + ((max - min) * i) / count) * Math.PI) / 180;
          return [cx + 23 * Math.cos(v), cy + 23 * Math.sin(v)].join(" ");
        });
        element("path", {
          class: "rotationLimit",
          d: "M" + cx + " " + cy + " L" + points.join(" L") + " Z",
        });
      }
      if (
        u._mesh &&
        u.placement.ik.skin === session.bindingSkin &&
        current() === u.placement
      ) {
        const links = session.bindingSkin.bindings?.[session.bindingIndex];
        const points = u._mesh.flat();
        const [x0, y0] = points[session.bindingIndex];
        if (links)
          for (const index of links) {
            const [x1, y1, x2, y2] = [
              [x, y, jx, jy],
              [jx, jy, wx, wy],
              [wx, wy, tx, ty],
            ][index];
            element("path", {
              d: `M${x0} ${y0} L${(x1 + x2) / 2} ${(y1 + y2) / 2}`,
              class: "binding",
            });
          }
        points.forEach(([cx, cy], i) => {
          const dot = element("circle", {
            cx,
            cy,
            r: i === session.bindingIndex ? 5 : 2.5,
            fill: i === session.bindingIndex ? "#ffca52" : "#76e2fd",
            "aria-label": "Mesh point " + (i + 1),
          });
          dot.onclick = () => {
            session.bindingIndex = i;
            refresh();
          };
        });
        continue;
      }
      jointControls(svg, element, u);
      for (const [part, cx, cy] of [
        ...(u.placement.ik.parent ? [] : [["root", x, y]]),
        ["bend", jx, jy],
        ...(c.hand ? [["wrist", wx, wy]] : []),
        [
          "tip",
          u.placement.ik.spring?.enabled ? tx : goalX,
          u.placement.ik.spring?.enabled ? ty : goalY,
        ],
      ]) {
        const p = u.placement;
        const handle = element("circle", {
          cx,
          cy,
          r: 7,
          fill: u.fk ? "#ffb65f" : "#36d9e6",
          "aria-label": u.name + " " + part,
        });
        const joint = {
          cx,
          cy,
          x: part === "tip" ? tx : cx,
          y: part === "tip" ? ty : cy,
          part,
          u,
          c,
        };
        boneTargets.push(joint);
        if (part !== "tip") handle.oncontextmenu = (e) => jointMenu(e, u, part);
        handle.onpointerdown = (event) => {
          // Let the stage own the whole construction gesture, including presses
          // on an SVG handle. The selection tool still edits the actual joint.
          if (session.tool === "bone") return;
          // Repainting can move a draggable knob under this captured gesture.
          event.preventDefault();
          event.stopPropagation();
          stop();
          svg.setPointerCapture(event.pointerId);
          const start = point(event),
            before = snapshot();
          session.selected = session.items.indexOf(p);
          svg.onpointermove = (move) => {
            const end = point(move),
              dx = end.x - start.x,
              dy = end.y - start.y;
            if (part === "root") moveRoot(u, target, dx, dy);
            else if (part === "tip" && !u.fk) {
              keyJoint(target.placement, {
                x: target.x + dx,
                y: target.y + dy,
              });
            } else {
              const bend = part === "bend",
                distal = c.hand && part === "tip";
              const direction = Math.atan2(
                cy + dy - (bend ? y : distal ? wy : jy),
                cx + dx - (bend ? x : distal ? wx : jx),
              );
              const delta =
                direction - angle - (bend ? 0 : elbow) - (distal ? wrist : 0);
              const turn = degrees(
                Math.atan2(Math.sin(delta), Math.cos(delta)),
              );
              keyJoint(p, {
                fk: true,
                shoulder: degrees(angle - c.base) + (bend ? turn : 0),
                flex: degrees(elbow) + (bend || distal ? 0 : turn),
                wrist: degrees(wrist) + (distal ? turn : 0),
              });
            }
            paint();
          };
          svg.onpointerup = svg.onpointercancel = (end) => {
            end.stopPropagation();
            svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
            if (end.type === "pointercancel") {
              restoreSnapshot(before);
            } else {
              recordStep(before, "Pose armature");
            }
            refresh();
          };
        };
      }
    }
    while (next) {
      const stale = next;
      next = next.nextElementSibling;
      stale.remove();
    }
  }
  return { slideFields, cancelBone, beginBone, finishBone, jointOverlay };
}
