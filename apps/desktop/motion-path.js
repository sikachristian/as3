import { pose } from "./player.js";

export function createMotionPath(
  session,
  {
    $,
    clone,
    note,
    current,
    checkpoint,
    choose,
    paint,
    button,
    showInspector,
    guideTable,
    pathDistances,
    refresh,
    stop,
    point,
  },
) {
  let motionClipboard;
  function motionTimes(p) {
    const keys = p.keys;
    if (!keys) return [];
    const times = Object.keys(keys).map(Number);
    return times.length > 1 &&
      (p.motionPath || times.some((n) => keys[n].tween))
      ? times
      : [];
  }
  // Sample subframes too, so short curved tweens retain their shape when
  // converted to an independent path. Reuse the guide's arc-length convention.
  function motionTable(p, times) {
    const points = [];
    for (let i = 1; i < times.length; i++) {
      const a = times[i - 1],
        b = times[i],
        count = Math.max(16, b - a);
      for (let j = 0; j <= count; j++)
        points.push(pose(p, a + ((b - a) * j) / count));
    }
    return pathDistances(points);
  }
  function motionControls(box, p, d) {
    const times = motionTimes(p);
    const copy = (table) => {
      const [x, y] = table[0],
        [a, b] = table.at(-1);
      if (a === x && b === y)
        return note("Choose an open stroke with distinct endpoints.");
      motionClipboard = table;
      note("Motion path copied.");
      showInspector();
    };
    if (d.points)
      button(box, "Copy stroke as motion path", () =>
        copy(guideTable(p, d, session.frame)),
      ).className = "wide";
    if (!times.length || p.motionGuide || p.guide) return;
    button(
      box,
      "Edit motion path",
      () => {
        choose("select");
        session.editingStroke = null;
        session.editMotion = !session.editMotion;
        refresh();
      },
      session.editMotion,
    );
    button(
      box,
      "Always show motion paths",
      () => {
        session.allMotion = !session.allMotion;
        refresh();
      },
      session.allMotion,
    );
    button(box, "Copy motion path", () => copy(motionTable(p, times)));
    if (p.locked || p.hidden) return;
    function command(name, apply, active) {
      return button(
        box,
        name,
        () => {
          checkpoint(name);
          apply();
          refresh();
        },
        active,
      );
    }
    const index = times.indexOf(session.frame);
    if (
      !p.motionPath &&
      index > 0 &&
      index < times.length - 1 &&
      p.keys[times[index - 1]].tween &&
      p.keys[session.frame].tween
    ) {
      const key = p.keys[session.frame];
      command("Rove position key", () => (key.rove = !key.rove), key.rove);
    }
    command("Paste motion path", () => {
      p.motionPath = clone(motionClipboard);
      p.rovingPath = true;
      p.reversePath = false;
    }).disabled = !motionClipboard;
    command(
      "Orient to motion path",
      () => (p.orientPath = !p.orientPath),
      p.orientPath,
    );
    if (p.motionPath) {
      command(
        "Reverse motion path",
        () => (p.reversePath = !p.reversePath),
        p.reversePath,
      );
      command("Restore keyed motion", () => {
        delete p.motionPath;
        delete p.rovingPath;
        delete p.reversePath;
      });
    } else {
      command("Straighten motion path", () => {
        for (const key of Object.values(p.keys)) {
          delete key.bendX;
          delete key.bendY;
        }
      });
      button(box, "Rove motion keys", () => {
        const table = motionTable(p, times);
        if (table.length < 2)
          return note("Move the object between keys before roving.");
        checkpoint("Rove motion path");
        p.motionPath = table;
        p.rovingPath = true;
        p.reversePath = false;
        refresh();
      });
    }
  }
  function drawMotion(svg) {
    if (
      session.tool !== "select" ||
      (!session.editMotion && !session.allMotion)
    )
      return;
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    function node(type, attrs) {
      const el = document.createElementNS(svg.namespaceURI, type);
      for (const [name, value] of Object.entries(attrs))
        el.setAttribute(name, value);
      svg.append(el);
      return el;
    }
    for (const p of session.items) {
      if (p.hidden || (!session.allMotion && p !== current())) continue;
      const times = motionTimes(p);
      if (!times.length) continue;
      const points = p.motionPath || motionTable(p, times);
      node("polyline", {
        points: points.map(([x, y]) => x + "," + y).join(" "),
        opacity: p === current() ? 1 : 0.45,
        "aria-label": "Motion path for " + p.name,
      });
      for (let f = times[0]; f <= times.at(-1); f++) {
        const { x, y } = pose(p, f);
        node("rect", {
          x: x - 1.5,
          y: y - 1.5,
          width: 3,
          height: 3,
          fill: "#15cde4",
        });
      }
      if (!session.editMotion || p !== current() || p.locked || p.motionGuide)
        continue;
      function handle(name, x, y, adjust, bend = false) {
        const el = node("circle", {
          cx: x,
          cy: y,
          r: bend ? 6 : 5,
          fill: bend ? "#ffb65f" : "#65e897",
          "aria-label": name,
        });
        el.setAttribute(
          "aria-description",
          "Shift-drag to move the entire path",
        );
        el.onpointerdown = (start) => {
          start.preventDefault();
          start.stopPropagation();
          stop();
          const origin = point(start),
            initial = clone(p);
          svg.setPointerCapture(start.pointerId);
          const update = (move) => {
            const at = point(move);
            const dx = at.x - origin.x,
              dy = at.y - origin.y;
            if (start.shiftKey) {
              if (initial.motionPath) {
                p.motionPath = initial.motionPath.map(([x, y, d]) => [
                  x + dx,
                  y + dy,
                  d,
                ]);
              } else {
                for (const t of times) {
                  const v = pose(initial, t);
                  p.keys[t].x = v.x + dx;
                  p.keys[t].y = v.y + dy;
                }
              }
            } else adjust(dx, dy);
          };
          svg.onpointermove = (move) => {
            update(move);
            paint();
          };
          svg.onpointerup = svg.onpointercancel = (end) => {
            svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
            Object.assign(p, clone(initial));
            const at = point(end);
            if (
              end.type === "pointerup" &&
              (at.x !== origin.x || at.y !== origin.y)
            ) {
              update(end);
              const result = clone(p);
              Object.assign(p, initial);
              if (JSON.stringify(result) !== JSON.stringify(initial)) {
                checkpoint("Edit motion path");
                Object.assign(p, result);
              }
            }
            refresh();
          };
        };
      }
      if (p.motionPath) {
        // Pull copied endpoints or bend the whole stroke without losing corners.
        const length = points.at(-1)[2];
        const sample = { ...p, reversePath: false, keys: { 1: {}, 33: {} } };
        const center = pose(sample, 17);
        const dense = points.map(([x, y, d]) => [x, y, d]);
        for (let i = 1; i < 32; i++) {
          const { x, y } = pose(sample, i + 1);
          dense.push([x, y, (i * length) / 32]);
        }
        dense.sort((a, b) => a[2] - b[2]);
        for (const [name, x, y, weight] of [
          ["start", points[0][0], points[0][1], (u) => 1 - u],
          ["end", points.at(-1)[0], points.at(-1)[1], (u) => u],
          ["bend", center.x, center.y, (u) => 4 * u * (1 - u)],
        ]) {
          handle(
            "Motion path " + name,
            x,
            y,
            (dx, dy) => {
              const table = pathDistances(
                dense.map(([a, b, d]) => ({
                  x: a + dx * weight(d / length),
                  y: b + dy * weight(d / length),
                })),
              );
              if (table.length > 1) p.motionPath = table;
            },
            name === "bend",
          );
        }
        continue;
      }
      for (const [i, t] of times.entries()) {
        const { x, y } = pose(p, t),
          key = p.keys[t],
          next = times[i + 1];
        if (key.channels) continue;
        if (key.tween && next) {
          const v = pose(p, next);
          const a = key.bendX ?? 0,
            b = key.bendY ?? 0;
          handle(
            "Motion bend " + t,
            (x + v.x) / 2 + a,
            (y + v.y) / 2 + b,
            (dx, dy) => {
              p.keys[t].bendX = a + dx;
              p.keys[t].bendY = b + dy;
            },
            true,
          );
        }
        handle("Motion key " + t, x, y, (dx, dy) => {
          p.keys[t].x = x + dx;
          p.keys[t].y = y + dy;
        });
      }
    }
  }
  return { motionTable, motionControls, drawMotion };
}
