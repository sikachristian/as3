export function createStageGuides(
  session,
  { $, checkpoint, contextMatrix, offset, refresh, stop, point },
) {
  function adjustZoom(ratio) {
    session.zoom = Math.min(
      4,
      Math.max(
        0.1,
        ($("surface").getBoundingClientRect().width / session.scene.width) *
          ratio,
      ),
    );
    layout();
  }
  $("zoomIn").onclick = () => adjustZoom(1.25);
  $("zoomOut").onclick = () => adjustZoom(0.8);
  $("zoomFit").onclick = () => {
    session.zoom = null;
    layout();
  };
  function layout() {
    const scale =
      session.zoom ??
      Math.min(
        $("work").classList.contains("rail") ||
          $("work").classList.contains("compactTime")
          ? 1.25
          : 1,
        ($("mat").clientWidth - 54) / session.scene.width,
        ($("mat").clientHeight - 54) / session.scene.height,
      );
    Object.assign($("surface").style, {
      width: session.scene.width * scale + "px",
      height: session.scene.height * scale + "px",
    });
    const m = contextMatrix();
    m.e *= scale;
    m.f *= scale;
    $("overlays").style.transform = m.toString();
    $("overlays").classList.toggle(
      "inPlace",
      !!session.contexts[session.path.length - 1],
    );
    $("stageSize").textContent =
      session.scene.width + " × " + session.scene.height;
    $("zoomFit").textContent = Math.round(scale * 100) + "%";
    gridSettings(scale);
  }
  new ResizeObserver(([entry]) => {
    // Projects and Test Movie both hide the stage. Fit only a visible mat.
    if (entry.contentRect.width) layout();
  }).observe($("mat"));
  const guideDefaults = {
    rulers: false,
    units: "px",
    snap: true,
    grid: false,
    gridX: 8,
    gridY: 8,
    visible: true,
    lock: false,
    magnet: true,
    accuracy: "5",
    color: "#16b981",
  };
  const rulerForm = $("rulerForm"),
    plane = $("rulerOverlay"),
    lines = $("rulerLines");
  const preferences = () => session.doc.rulers ?? guideDefaults;
  function setPreferences(patch) {
    checkpoint("Change grid and ruler settings");
    session.doc.rulers = { ...preferences(), ...patch };
    refresh();
  }
  for (const id of ["grid", "snap"])
    $(id).onchange = () => setPreferences({ [id]: $(id).checked });
  $("rulerOptions").onclick = () => {
    for (const key in guideDefaults) {
      const el = rulerForm.elements[key];
      if (el.type === "checkbox") el.checked = preferences()[key];
      else el.value = preferences()[key];
    }
    $("rulerDialog").showModal();
  };
  rulerForm.onsubmit = (e) => {
    e.preventDefault();
    const settings = {};
    for (const key in guideDefaults) {
      const el = rulerForm.elements[key];
      settings[key] =
        el.type === "checkbox"
          ? el.checked
          : el.type === "number"
            ? el.valueAsNumber
            : el.value;
    }
    $("rulerDialog").close();
    setPreferences(settings);
  };
  $("clearRulers").onclick = () => {
    $("rulerDialog").close();
    checkpoint("Clear guides");
    for (const data of session.path.length === 1
      ? Object.values(session.scene.symbols)
      : [session.root])
      delete data.rulerGuides;
    refresh();
  };
  function gridSettings(scale) {
    const p = preferences();
    $("grid").checked = p.grid;
    $("snap").checked = p.snap;
    $("snapSize").textContent =
      p.gridX === p.gridY ? p.gridX : p.gridX + "×" + p.gridY;
    $("guide").hidden = !p.grid;
    $("guide").style.backgroundSize =
      scale * p.gridX + "px " + scale * p.gridY + "px";
    $("rulerOptions").classList.toggle("active", p.rulers);
    for (const id of ["rulerUnit", "topRuler", "leftRuler"])
      $(id).hidden = !p.rulers;
    $("rulerUnit").textContent = p.units;
    lines.classList.toggle("locked", p.lock);
    lines.style.setProperty("--guide-color", p.color);
    renderGuides();
  }
  // Display physical units using the authoring convention of 72 pixels per inch.
  function paintRulers() {
    const p = preferences();
    if (!p.rulers) return;
    const stage = $("surface").getBoundingClientRect();
    const bounds = plane.getBoundingClientRect();
    const selection = $("selection").getBoundingClientRect();
    const origin = contextMatrix().transformPoint({
      x: offset("width"),
      y: offset("height"),
    });
    const zoom = stage.width / session.scene.width;
    const unit = { px: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pt: 1, pc: 12 }[
      p.units
    ];
    // Decimal divisions keep tick marks at useful fractions of each unit.
    const nominal = 48 / (unit * zoom);
    const decade = 10 ** Math.floor(Math.log10(nominal));
    const step = decade * [1, 2, 5, 10].find((n) => n * decade >= nominal);
    const spacing = step * unit * zoom;
    for (const vertical of [false, true]) {
      const axis = vertical ? "y" : "x",
        size = vertical ? "height" : "width";
      const canvas = $(vertical ? "leftRuler" : "topRuler");
      const start = stage[axis] - bounds[axis] + origin[axis] * zoom - 20;
      const length = Math.max(1, Math.floor(bounds[size] - 20));
      canvas.width = vertical ? 20 : length;
      canvas.height = vertical ? length : 20;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = getComputedStyle($("rulerUnit")).color;
      if (vertical) {
        ctx.translate(20, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.font = "10px system-ui";
      const first = Math.floor(-start / spacing);
      for (let n = 0; n < length / spacing + 2; n++) {
        const x = Math.round(start + (first + n) * spacing);
        ctx.fillText(String(+((first + n) * step).toFixed(3)), x + 3, 11);
        for (let m = 0; m < 10; m++) {
          const h = m === 0 ? 11 : m === 5 ? 7 : 4;
          ctx.fillRect(Math.round(x + (m * spacing) / 10), 20 - h, 1, h);
        }
      }
      ctx.fillStyle = "#0baee0";
      ctx.fillRect(selection[axis] - bounds[axis] - 20, 17, selection[size], 3);
    }
  }
  function projectGuide(el, axis, value) {
    const m = contextMatrix();
    const stage = $("surface").getBoundingClientRect(),
      box = plane.getBoundingClientRect();
    const scale = stage.width / session.scene.width,
      vertical = axis === "x";
    const { x, y } = m.transformPoint({
      x: offset("width") + (vertical ? value : 0),
      y: offset("height") + (vertical ? 0 : value),
    });
    const angle = vertical ? Math.atan2(m.d, m.c) : Math.atan2(m.b, m.a);
    const cx = stage.x - box.x + x * scale,
      cy = stage.y - box.y + y * scale;
    const r = Math.hypot(box.width, box.height) + Math.hypot(cx, cy);
    el.style.width = r * 2 + "px";
    el.style.transform =
      "translate(" + (cx - r) + "px," + cy + "px) rotate(" + angle + "rad)";
    el.setAttribute(
      "aria-label",
      (vertical ? "Vertical" : "Horizontal") + " guide at " + value + " px",
    );
  }

  function renderGuides() {
    paintRulers();
    session.guideDrag = null;
    plane.classList.remove("dragging");
    lines.replaceChildren();
    if (preferences().visible)
      for (const g of session.root.rulerGuides ?? []) {
        const el = document.createElement("div");
        el.dataset.axis = g.axis;
        lines.append(el);
        projectGuide(el, g.axis, g.value);
        el.onpointerdown = (e) => startGuide(e, g.axis, g);
      }
  }
  $("mat").addEventListener("scroll", renderGuides);
  $("topRuler").onpointerdown = (e) => startGuide(e, "y");
  $("leftRuler").onpointerdown = (e) => startGuide(e, "x");
  function startGuide(e, axis, original) {
    const p = preferences();
    if (p.lock || !p.visible || e.button !== 0) return;
    stop();
    const el = document.createElement("div");
    lines.append(el);
    plane.classList.add("dragging");
    plane.setPointerCapture(e.pointerId);
    session.guideDrag = { axis, original, el };
    previewGuide(e);
  }
  function previewGuide(e) {
    const { axis, el } = session.guideDrag;
    const p = preferences();
    const value = point(e, false)[axis];
    const step = axis === "x" ? p.gridX : p.gridY;
    session.guideDrag.value =
      p.grid && p.snap ? Math.round(value / step) * step : value;
    projectGuide(el, axis, session.guideDrag.value);
  }
  plane.onpointermove = (e) => {
    if (session.guideDrag) previewGuide(e);
  };
  plane.onpointercancel = renderGuides;
  plane.onpointerup = (e) => {
    if (!session.guideDrag) return;
    previewGuide(e);
    const { axis, original, value } = session.guideDrag;
    const box = plane.getBoundingClientRect();
    if (
      e.clientX < box.left ||
      e.clientY < box.top ||
      e.clientX >= box.right ||
      e.clientY >= box.bottom
    )
      return renderGuides();
    const remove =
      preferences().rulers &&
      (e.clientX < box.left + 20 || e.clientY < box.top + 20);
    renderGuides();
    if ((remove && !original) || (!remove && value === original?.value)) return;
    checkpoint("Edit ruler guide");
    session.root.rulerGuides ??= [];
    if (remove)
      session.root.rulerGuides.splice(
        session.root.rulerGuides.indexOf(original),
        1,
      );
    else if (original) original.value = value;
    else session.root.rulerGuides.push({ axis, value });
    refresh();
  };
  // Compare perpendicular distance in screen pixels, including in-place symbol
  // scale and skew. A nearby guide wins even when the grid is also enabled.
  function snappedCoordinate(axis, raw, origin, scale, m) {
    const p = preferences();
    if (p.magnet && session.root.rulerGuides) {
      const tangent =
        axis === "x" ? Math.hypot(m.c, m.d) : Math.hypot(m.a, m.b);
      const normal = (scale * Math.abs(m.a * m.d - m.b * m.c)) / tangent;
      let best = Number(p.accuracy),
        result;
      for (const g of session.root.rulerGuides) {
        const distance = Math.abs(raw - origin - g.value) * normal;
        if (g.axis === axis && distance <= best) {
          best = distance;
          result = g.value;
        }
      }
      if (result !== undefined) return result;
    }
    const step = p.snap ? (axis === "x" ? p.gridX : p.gridY) : 1;
    return Math.round(raw / step) * step - origin;
  }

  return { layout, paintRulers, renderGuides, snappedCoordinate };
}
