import { $ } from "./project-chooser.js";
import { sliceRegions } from "./player.js";

export function createStageHandles(
  session,
  {
    bounds,
    offset,
    symbol,
    current,
    button,
    field,
    refresh,
    point,
    stop,
    checkpoint,
    paintRulers,
  },
) {
  const textGrip = $("textGrip");
  textGrip.ondblclick = (event) => {
    event.stopPropagation();
    checkpoint("Toggle automatic text size");
    const d = symbol(current());
    d.extending = !d.extending;
    refresh();
  };
  textGrip.onpointerdown = (event) => {
    event.stopPropagation();
    stop();
    const p = current(),
      d = symbol(p),
      box = bounds(p),
      inverse = box.matrix.inverse();
    if (!Number.isFinite(inverse.a)) return;
    const start = point(event, false);
    textGrip.setPointerCapture(event.pointerId);
    let size;
    textGrip.onpointermove = (move) => {
      const end = point(move, false);
      const diff = inverse.transformPoint({
        x: end.x - start.x,
        y: end.y - start.y,
      });
      size = {
        w: Math.max(8, Math.round(box.w + diff.x)),
        h: Math.max(8, Math.round(box.h + diff.y)),
      };
      highlight({ ...box, ...size });
    };
    textGrip.onpointerup = textGrip.onpointercancel = (end) => {
      textGrip.onpointerup =
        textGrip.onpointercancel =
        textGrip.onpointermove =
          null;
      if (!size) return;
      if (end.type === "pointerup") {
        checkpoint("Resize text field");
        Object.assign(d, size, { extending: false });
      }
      refresh();
    };
  };
  const sliceEdges = ["Left", "Top", "Right", "Bottom"];
  function sliceLimit(grid, d, index, value) {
    const length = index % 2 ? d.h : d.w;
    const opposite = grid[(index + 2) % 4];
    return Math.max(
      1,
      Math.min(Math.floor(length - opposite - 1), Math.round(value)),
    );
  }
  // Native form controls and video chrome cannot be partitioned into
  // canvas regions. Exclude these subtrees, even inside a group.
  function canSlice(d) {
    function canvasOnly(def) {
      return (
        !def.field &&
        !def.button &&
        !def.video &&
        !def.stateButton &&
        (def.children ?? []).every((p) => !p.scale9 && canvasOnly(symbol(p)))
      );
    }
    return d.w >= 3 && d.h >= 3 && canvasOnly(d);
  }
  function sliceSettings(box, p, d) {
    if (!canSlice(d)) return;
    button(box, p.scale9 ? "Disable nine-slice" : "Enable nine-slice", () => {
      checkpoint("Toggle nine-slice scaling");
      if (p.scale9) delete p.scale9;
      else
        p.scale9 = [d.w, d.h, d.w, d.h].map((n) =>
          Math.max(1, Math.round(n / 4)),
        );
      refresh();
    }).className = "wide";
    if (!p.scale9) return;
    sliceEdges.forEach((name, i) => {
      const input = field(
        name + " slice",
        p.scale9[i],
        (n) => (p.scale9[i] = sliceLimit(p.scale9, d, i, n)),
        "number",
      );
      input.min = 1;
      input.max = sliceLimit(p.scale9, d, i, Infinity);
      input.title =
        "Fixed border in source pixels. Drag the dashed guides on stage.";
    });
  }
  function sliceGuides(p, b) {
    for (const line of $("selection").querySelectorAll(".sliceGuide"))
      line.remove();
    if (!p?.scale9 || !b?.visible || p.locked || session.tool !== "select")
      return;
    const d = symbol(p);
    const cells = sliceRegions({
      placement: p,
      def: d,
      scaleX: b.scaleX,
      scaleY: b.scaleY,
    });
    if (!cells) return;
    const first = cells[0],
      last = cells.at(-1);
    const widths = [first.width, first.height, last.width, last.height];
    sliceEdges.forEach((name, i) => {
      const vertical = !(i % 2);
      const line = document.createElement("span");
      const side = name.toLowerCase();
      const length = vertical ? d.w : d.h;
      const scale = Math.abs(vertical ? b.scaleX : b.scaleY);
      line.title = "Drag " + side + " slice";
      line.className = "sliceGuide " + (vertical ? "sliceX" : "sliceY");
      line.style[side] = (100 * widths[i]) / length + "%";
      line.onpointerdown = (start) => {
        start.stopPropagation();
        stop();
        line.setPointerCapture(start.pointerId);
        const inverse = b.matrix.inverse();
        function margin(event) {
          const pt = point(event, false);
          const local = inverse.transformPoint({
            x: pt.x - b.x,
            y: pt.y - b.y,
          });
          const distance = vertical ? local.x : local.y;
          return sliceLimit(
            p.scale9,
            d,
            i,
            (i < 2 ? distance : length - distance) * scale,
          );
        }
        line.onpointermove = (e) =>
          (line.style[side] = (100 * margin(e)) / (scale * length) + "%");
        line.onpointercancel = () => highlight(b);
        line.onpointerup = (e) => {
          checkpoint("Move nine-slice guide");
          p.scale9[i] = margin(e);
          refresh();
        };
      };
      $("selection").append(line);
    });
  }
  function highlight(b) {
    const target = current();
    sliceGuides(target, b);
    const hideGrip = !(target && !target.locked && symbol(target).field);
    if (textGrip.hidden !== hideGrip) textGrip.hidden = hideGrip;
    if (!textGrip.hidden)
      textGrip.classList.toggle("extending", !!symbol(target).extending);

    const selection = $("selection"), info = $("selectionInfo");
    if (selection.hidden !== !b?.visible) selection.hidden = !b?.visible;
    const label =
      b?.visible && target
        ? target.name +
          "　/　X " +
          Math.round(b.x) +
          "　Y " +
          Math.round(b.y) +
          "　W " +
          Math.round(b.w) +
          "　H " +
          Math.round(b.h)
        : "";
    if (info.textContent !== label) info.textContent = label;
    if (b)
      Object.assign(selection.style, {
        transformOrigin: "0 0",
        transform: b.matrix?.toString() ?? "none",
        left: (100 * (b.x + offset("width"))) / session.scene.width + "%",
        top: (100 * (b.y + offset("height"))) / session.scene.height + "%",
        width: (100 * b.w) / session.scene.width + "%",
        height: (100 * b.h) / session.scene.height + "%",
      });
    paintRulers();
  }

  return { canSlice, sliceSettings, highlight };
}
