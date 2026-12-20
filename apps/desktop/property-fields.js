import { $ } from "./project-chooser.js";
import { graphicFrame, createPlayer } from "./player.js";

export function createFields(
  session,
  { typefaces, canvasScene, editInspector, refresh, checkpoint },
) {
  function button(parent, text, click, active = false) {
    const el = document.createElement("button");
    el.textContent = text;
    el.onclick = click;
    el.classList.toggle("active", active);
    parent.append(el);
    return el;
  }
  function field(title, value, change, type = "text") {
    const label = document.createElement("label"),
      input = document.createElement("input");
    label.textContent = title;
    input.type = type;
    input.value = value;
    label.classList.toggle("wide", type === "text");
    input.onchange = () =>
      editInspector(
        change,
        type === "number" ? Number(input.value) : input.value,
        "Set " + title,
      );
    label.append(input);
    $("properties").append(label);
    return input;
  }
  const numeric = (obj, key, title) =>
    field(
      title,
      obj[key],
      (v) =>
        (session.root.art[0][key === "width" ? 3 : 4] = obj[key] =
          Math.max(1, Math.min(8192, Math.round(v)))),
      "number",
    );

  function options(title, initial, choices, apply) {
    const label = document.createElement("label"),
      select = document.createElement("select");
    label.textContent = title;
    label.className = "wide";
    for (const [key, name] of Object.entries(choices))
      select.add(new Option(name, key));
    if (title === "Typeface") {
      const group = document.createElement("optgroup");
      group.label = "Google Fonts · Most popular";
      for (const name of typefaces) group.append(new Option(name, name));
      select.append(group);
    }
    select.setAttribute("aria-label", title);
    select.value = initial;
    select.onchange = () => editInspector(apply, select.value, "Set " + title);
    label.append(select);
    $("properties").append(label);
  }
  async function framePicker(grid, p, start, keyed = false) {
    const copy = canvasScene();
    copy.root = p.symbol;
    const d = copy.symbols[p.symbol],
      container = document.createElement("div");
    copy.width = 144;
    copy.height = 96;
    const player = await createPlayer({
      container,
      images: session.images,
      project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
    });
    try {
      const w = d.w ?? session.scene.width,
        h = d.h ?? session.scene.height;
      const scale = Math.min(136 / w, 88 / h);
      player.root.scaleX = player.root.scaleY = scale;
      player.root.x = (144 - w * scale) / 2 - (d.left ?? 0) * scale;
      player.root.y = (96 - h * scale) / 2 - (d.top ?? 0) * scale;
      grid.replaceChildren();
      for (let i = start; i < Math.min(start + 9, d.frames + 1); i++) {
        player.root.enter(i);
        player.resize();
        const label = Object.keys(d.labels ?? {}).find(
          (key) => d.labels[key] === i,
        );
        const text = label ? i + " · " + label : String(i);
        const tile = button(
          grid,
          text,
          () => {
            checkpoint("Pick graphic frame");
            if (keyed) {
              p.sync = "single";
              (p.drawings ??= {})[session.frame] = i;
            } else {
              delete p.videoHold;
              p.start = i;
            }
            refresh();
          },
          i ===
            (keyed ? graphicFrame(p, session.frame, d.frames) : (p.start ?? 1)),
        );
        if (p.sync && p.videoTrim)
          tile.disabled = i < p.videoTrim[0] || i > p.videoTrim[1];
        tile.title = "Choose frame " + text;
        const thumb = document.createElement("canvas");
        thumb.width = 144;
        thumb.height = 96;
        thumb
          .getContext("2d")
          .drawImage(container.querySelector("canvas"), 0, 0, 144, 96);
        tile.prepend(thumb);
      }
      if (start > 1)
        button(grid, "Earlier", () => framePicker(grid, p, start - 9, keyed));
      if (start + 9 <= d.frames)
        button(grid, "Later", () => framePicker(grid, p, start + 9, keyed));
    } finally {
      player.destroy();
    }
  }

  return { button, field, numeric, options, framePicker };
}
