import { curveLimit } from "./motion-curves.js";
import { placementMatrix } from "./player.js";

export function createWidthTool(
  session,
  {
    $,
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
    options,
    guideTable,
    refresh,
    stop,
    point,
  },
) {
  // Keep the editable centerline. Width positions are fractions of arc length,
  // and widths are multiples of the inspector's Stroke width.
  let widthIndex = 1;
  function widthTable(d) {
    const table = guideTable({}, d);
    if (table.length === 1)
      table.push([table[0][0] + 0.001, table[0][1], 0.001]);
    const length = table.at(-1)[2];
    for (const p of table) p[2] /= length;
    return table;
  }
  function widthAt(path, t) {
    let i = 1;
    while (path[i][2] < t) i++;
    const [x, y, a] = path[i - 1],
      [u, v, b] = path[i],
      f = (t - a) / (b - a);
    return [x + (u - x) * f, y + (v - y) * f, t];
  }
  function widthStations(d) {
    const table = widthTable(d);
    const stations = table.slice();
    for (const [t] of d.widthPoints)
      if (!table.some((p) => p[2] === t)) stations.push(widthAt(table, t));
    stations.sort((a, b) => a[2] - b[2]);
    let segment = 1;
    return stations.map(([x, y, t], i) => {
      while (d.widthPoints[segment][0] < t) segment++;
      const [a, from] = d.widthPoints[segment - 1],
        [b, to] = d.widthPoints[segment];
      const r = (d.stroke * (from + ((to - from) * (t - a)) / (b - a))) / 2;
      const [ax, ay] = stations[Math.max(0, i - 1)],
        [bx, by] = stations[Math.min(stations.length - 1, i + 1)];
      const angle = Math.atan2(by - ay, bx - ax);
      return { x, y, t, r, dx: Math.cos(angle), dy: Math.sin(angle) };
    });
  }
  function widthOutline(d) {
    const left = [],
      right = [];
    const stations = widthStations(d);
    function cap(end, sign, kind) {
      const { x, y, r, dx, dy } = end;
      if (kind === "butt") return [];
      if (kind === "square")
        return [sign, -sign].map((side) => [
          x + r * (dx * sign - dy * side),
          y + r * (dy * sign + dx * side),
        ]);
      return Array.from({ length: 15 }, (_, i) => {
        const theta = (Math.PI * (i + 1)) / 16,
          n = sign * r * Math.cos(theta),
          u = sign * r * Math.sin(theta);
        return [x + dx * u - dy * n, y + dy * u + dx * n];
      });
    }
    for (const { x, y, r, dx, dy } of stations) {
      left.push([x - dy * r, y + dx * r]);
      right.push([x + dy * r, y - dx * r]);
    }
    return [
      ...left,
      ...cap(stations.at(-1), 1, d.endCap),
      ...right.reverse(),
      ...cap(stations[0], -1, d.startCap),
    ];
  }
  function enableWidths(d) {
    d.profile = "custom";
    d.widthPoints ??= [
      [0, 1],
      [0.5, 1],
      [1, 1],
    ];
    d.startCap ??= d.lineCap ?? "round";
    d.endCap ??= d.lineCap ?? "round";
    delete d.pattern;
    updateArt(d);
  }
  function positionWidth(d, index, t) {
    const points = d.widthPoints;
    points[index][0] = Math.min(
      points[index + 1][0] - 0.001,
      Math.max(points[index - 1][0] + 0.001, t),
    );
  }
  function sizeWidth(d, index, width) {
    d.widthPoints[index][1] = Math.max(0, Math.min(1000, width)) / d.stroke;
  }
  function widthInspector(box, p, d) {
    button(
      box,
      session.widthOwner === p ? "Finish widths" : "Width tool",
      () => {
        const active = session.widthOwner === p;
        choose("select");
        session.editingStroke = null;
        session.gradientOwner = undefined;
        if (d.profile !== "custom") {
          checkpoint("Enable variable width");
          enableWidths(d);
        }
        session.freeOwner = null;
        session.widthOwner = active ? undefined : p;
        widthIndex = 1;
        refresh();
      },
    ).className = "wide";
    if (d.profile !== "custom") return;
    const caps = { round: "Round", butt: "None", square: "Square" };
    for (const [key, label] of [
      ["startCap", "Start cap"],
      ["endCap", "End cap"],
    ])
      options(label, d[key], caps, (v) => {
        d[key] = v;
        updateArt(d);
      });
    const points = d.widthPoints;
    widthIndex = Math.min(widthIndex, points.length - 1);
    const index = widthIndex,
      [t, factor] = points[index],
      interior = index > 0 && index < points.length - 1;
    options(
      "Width point",
      String(index),
      Object.fromEntries(
        points.map(([at], i) => [
          i,
          "Point " + (i + 1) + " · " + Number((at * 100).toFixed(2)) + "%",
        ]),
      ),
      (v) => (widthIndex = Number(v)),
    );
    field(
      "Point width",
      Number((factor * d.stroke).toFixed(3)),
      (v) => {
        sizeWidth(d, index, v);
        updateArt(d);
      },
      "number",
    );
    field(
      "Width position %",
      Number((100 * t).toFixed(3)),
      (v) => {
        positionWidth(d, index, v / 100);
        updateArt(d);
      },
      "number",
    ).disabled = !interior;
    function insert(i, value) {
      checkpoint("Insert width point");
      const a = points[i - 1],
        b = points[i];
      points.splice(i, 0, [(a[0] + b[0]) / 2, value]);
      widthIndex = i;
      updateArt(d);
      refresh();
    }
    button(box, "Add width point", () => {
      let i = 1;
      for (let j = 2; j < points.length; j++)
        if (points[j][0] - points[j - 1][0] > points[i][0] - points[i - 1][0])
          i = j;
      insert(i, (points[i - 1][1] + points[i][1]) / 2);
    }).disabled = points.length >= 64;
    const adjacent = Math.min(index + 1, points.length - 1);
    button(box, "Duplicate width point", () =>
      insert(adjacent, factor),
    ).disabled =
      points.length >= 64 ||
      points[adjacent][0] - points[adjacent - 1][0] < 0.002;
    button(box, "Delete width point", () => {
      checkpoint("Delete width point");
      points.splice(index, 1);
      widthIndex--;
      updateArt(d);
      refresh();
    }).disabled = !interior;
    button(box, "Reverse stroke", () => {
      checkpoint("Reverse stroke");
      d.points.reverse();
      d.samples?.reverse();
      d.widthPoints = points.reverse().map(([t, w]) => [1 - t, w]);
      widthIndex = points.length - index - 1;
      [d.startCap, d.endCap] = [d.endCap, d.startCap];
      updateArt(d);
      refresh();
    });
  }
  function drawWidthHandles(svg, p, d) {
    const matrix = placementMatrix(resolvedPoses()[session.selected], p),
      inverse = matrix.inverse();
    if (!Number.isFinite(inverse.a)) return;
    svg.setAttribute("viewBox", $("joints").getAttribute("viewBox"));
    const stations = widthStations(d);
    const guide = widthTable(d);
    function node(tag, attrs) {
      const el = document.createElementNS(svg.namespaceURI, tag);
      for (const [key, value] of Object.entries(attrs))
        el.setAttribute(key, value);
      svg.append(el);
      return el;
    }
    function line(points) {
      node("polyline", {
        points: points
          .map((pt) => {
            const q = matrix.transformPoint(pt);
            return q.x + "," + q.y;
          })
          .join(" "),
      });
    }
    line(stations);
    for (const [i, [t]] of d.widthPoints.entries()) {
      const center = stations.find((pt) => pt.t === t),
        { x, y, dx, dy, r } = center;
      const distance = Math.max(r, 12);
      const edges = [-distance, distance].map((n) => ({
        x: x - dy * n,
        y: y + dx * n,
      }));
      line(edges);
      function handle(pt, label, width) {
        const pos = matrix.transformPoint(pt);
        const el = node("circle", {
          cx: pos.x,
          cy: pos.y,
          r: 5,
          fill: i === widthIndex ? "#ffb65f" : "#65e897",
          "aria-label": label + " " + (i + 1),
        });
        el.onpointerdown = (start) => {
          start.stopPropagation();
          stop();
          svg.setPointerCapture(start.pointerId);
          const before = snapshot();
          widthIndex = i;
          let moved = false;
          svg.onpointermove = (move) => {
            const local = inverse.transformPoint(point(move, false));
            if (width) {
              const delta =
                Math.abs((local.y - y) * dx - (local.x - x) * dy) - distance;
              sizeWidth(d, i, 2 * (r + delta));
            } else if (i > 0 && i < d.widthPoints.length - 1) {
              let best = Infinity,
                next = t;
              for (let j = 1; j < guide.length; j++) {
                const [a, b, u] = guide[j - 1],
                  [c, e, v] = guide[j],
                  vx = c - a,
                  vy = e - b;
                const f = curveLimit(
                  ((local.x - a) * vx + (local.y - b) * vy) /
                    (vx * vx + vy * vy),
                );
                const dist = Math.hypot(
                  local.x - a - f * vx,
                  local.y - b - f * vy,
                );
                if (dist < best) {
                  best = dist;
                  next = u + (v - u) * f;
                }
              }
              positionWidth(d, i, next);
            } else return;
            moved = true;
            updateArt(d);
            paint();
          };
          svg.onpointerup = svg.onpointercancel = (end) => {
            svg.onpointermove = svg.onpointerup = svg.onpointercancel = null;
            if (end.type === "pointercancel") {
              restoreSnapshot(before);

              session.widthOwner = current();
            } else if (moved) {
              recordStep(before, "Edit stroke width");
            }
            refresh();
          };
        };
      }
      handle(center, "Width center", false);
      handle(edges[0], "Width edge A", true);
      handle(edges[1], "Width edge B", true);
    }
  }
  return { widthOutline, enableWidths, widthInspector, drawWidthHandles };
}
