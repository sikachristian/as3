import { pose } from "./player.js";
import { createDocumentControls } from "./inspector-document.js";
import { createRigControls } from "./inspector-rig.js";
import { createAppearanceControls } from "./inspector-appearance.js";
import { createInstanceControls } from "./inspector-instance.js";

// Wire the inspector once. Event handlers read the current selection through
// session so an asynchronous font load cannot restore an old selection.
export function createInspector(session, controls) {
  const {
    $,
    symbol,
    current,
    field,
    polyControls,
    options,
    paintControls,
    eraserControls,
    brushControls,
    drawingSettings,
    pencilSettings,
  } = controls;
  const { documentControls, layerControls } = createDocumentControls(
    session,
    controls,
  );
  const { rigAndMaskControls, guideControls } = createRigControls(
    session,
    controls,
  );
  const { transformControls, geometryControls, textControls, artControls } =
    createAppearanceControls(session, controls);
  const { symbolControls, accessControls, playbackControls, instanceControls } =
    createInstanceControls(session, controls);
  return inspect;
  function inspect() {
    const box = $("properties");
    box.replaceChildren();
    if (session.tool === "inkBottle" || session.tool === "bucket")
      return paintControls();
    if (session.tool === "eraser") return eraserControls();
    if (session.tool === "brush") return brushControls(box);
    if (session.tool === "pencil") {
      const settings = pencilSettings();
      const set = (key, value) => {
        settings[key] = value;
        session.doc.pencil = settings;
      };
      options(
        "Pencil mode",
        settings.mode,
        { ink: "Ink", smooth: "Smooth", straighten: "Straighten" },
        (mode) => set("mode", mode),
      );
      drawingSettings(settings, set);
      if (settings.mode !== "ink") {
        const strength = field(
          settings.mode === "smooth" ? "Smoothing" : "Straightening",
          settings.strength,
          (v) => set("strength", Math.max(0, Math.min(100, v))),
          "number",
        );
        Object.assign(strength, { min: 0, max: 100 });
      }
      field(
        "Stroke color",
        $("paint").value,
        (v) => ($("paint").value = v),
        "color",
      );
      field(
        "Stroke width",
        settings.width,
        (n) => set("width", Math.max(0.1, Math.min(200, n))),
        "number",
      );
      return;
    }
    if (session.tool === "polystar") {
      polyControls(session.polyTool);
      field("Fill", $("paint").value, (v) => ($("paint").value = v), "color");
      field(
        "Outline",
        session.polyTool.outline,
        (n) => (session.polyTool.outline = Math.max(0, n)),
        "number",
      );
      field(
        "Outline color",
        session.polyTool.lineColor,
        (c) => (session.polyTool.lineColor = c),
        "color",
      );
      return;
    }
    const p = current();
    $("convert").disabled = !p || !!p.locked;
    if (!p) return documentControls(box);
    layerControls(box, p);
    if (p.locked) return;
    const d = symbol(p),
      v = pose(p, session.frame);
    symbolControls(box, p, d, v);
    rigAndMaskControls(box, p, d, v);
    guideControls(box, p, d);
    accessControls(p, d);
    transformControls(box, p, d, v);
    geometryControls(box, p, d, v);
    textControls(box, p, d);
    artControls(box, p, d, v);
    playbackControls(box, p, d);
    instanceControls(box, p, d, v);
  }
}
