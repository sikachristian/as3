import { $, clone } from "./project-chooser.js";

export function setupSwatches(
  session,
  { symbol, current, updateArt, refresh, stop, checkpoint },
) {
  // Swatches are copied into a draft. Cancel leaves the drawing defaults,
  // any shared shape definition and the document palette untouched.
  function colorDialog() {
    stop();
    const dialog = $("swatchDialog");
    const p = current(),
      d = p && symbol(p);
    const selected = $("swatchSelection");
    selected.disabled =
      !d ||
      !!p.locked ||
      !["rect", "circle", "ellipse", "polystar", "path", "paint"].includes(
        d.kind,
      );
    selected.checked = !selected.disabled;
    const palette = clone(session.doc.swatches ?? []);
    const target = $("swatchTarget");
    let index = -1;
    const get = (key) => ({
      color: $(key + "Chip").value,
      opacity: $(key + "Opacity").valueAsNumber / 100,
    });
    const set = (key, { color, opacity }) => {
      $(key + "Hex").value = $(key + "Chip").value = color;
      $(key + "Opacity").value = Math.round(opacity * 100);
    };
    function update() {
      const style = selected.checked ? d : session.doc.paintDefaults;
      set("fill", {
        color: selected.checked ? d.fill : $("paint").value,
        opacity: style?.fillOpacity ?? 1,
      });
      set("line", {
        color: style?.lineColor ?? "#000000",
        opacity: style?.lineOpacity ?? 1,
      });
      $("swatchWidth").value = style?.outline ?? 0;
    }
    function grid() {
      $("swatchGrid").replaceChildren();
      $("swatchDuplicate").disabled = $("swatchRemove").disabled = index < 0;
      palette.forEach((entry, i) => {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.title =
          entry.color + " · " + Math.round(entry.opacity * 100) + "%";
        tile.style.setProperty("--chip", entry.color);
        tile.style.setProperty("--opacity", entry.opacity);
        tile.setAttribute("aria-pressed", String(index === i));
        tile.onclick = () => {
          index = i;
          set(target.value, entry);
          grid();
        };
        $("swatchGrid").append(tile);
      });
    }
    for (const key of ["fill", "line"]) {
      const chip = $(key + "Chip"),
        hex = $(key + "Hex");
      chip.oninput = () => {
        hex.value = chip.value;
        target.value = key;
      };
      hex.oninput = () => {
        target.value = key;
        if (hex.validity.valid) chip.value = "#" + hex.value.replace("#", "");
      };
    }
    $("swatchAdd").onclick = () => {
      if (!$("swatchForm").reportValidity()) return;
      index = palette.push(get(target.value)) - 1;
      grid();
    };
    $("swatchDuplicate").onclick = () => {
      index = palette.push(clone(palette[index])) - 1;
      grid();
    };
    $("swatchRemove").onclick = () => {
      palette.splice(index, 1);
      index = -1;
      grid();
    };
    $("defaultColors").onclick = () => {
      set("fill", { color: "#ffffff", opacity: 1 });
      set("line", { color: "#000000", opacity: 1 });
      $("swatchWidth").value = 1;
    };
    $("swapColors").onclick = () => {
      const fill = get("fill");
      set("fill", get("line"));
      set("line", fill);
    };
    selected.onchange = update;
    $("swatchForm").onsubmit = (e) => {
      e.preventDefault();
      const fill = get("fill"),
        line = get("line");
      checkpoint("Edit swatches");
      session.doc.swatches = palette;
      session.doc.paintDefaults = {
        fill: fill.color,
        fillOpacity: fill.opacity,
        lineColor: line.color,
        lineOpacity: line.opacity,
        outline: $("swatchWidth").valueAsNumber,
      };
      $("paint").value = fill.color;
      if (selected.checked) {
        Object.assign(d, session.doc.paintDefaults);
        for (const key of [
          "gradient",
          "gradientStops",
          "gradientFocal",
          "gradientAxis",
          "bitmapFill",
          "traceAlpha",
        ])
          delete d[key];
        updateArt(d);
      }
      dialog.close();
      refresh();
    };
    update();
    grid();
    dialog.showModal();
  }
  $("swatchButton").onclick = colorDialog;
}
