import { $, note } from "./project-chooser.js";

export function setupFindReplace(
  session,
  { typefaces, loadTypeface, checkpoint, refresh, stop },
) {
  // Search editable definitions once, even if several placements use the
  // same symbol. Follow references by id rather than recursing into scripts,
  // serialized media, import metadata or generated geometry.
  function findSymbols() {
    const ids = new Set(
      $("findWhere").value === "tree"
        ? [session.path.at(-1)]
        : Object.keys(session.scene.symbols),
    );
    for (const id of ids)
      for (const child of session.scene.symbols[id].children ?? [])
        if (Object.hasOwn(session.scene.symbols, child.symbol))
          ids.add(child.symbol);
    return ids;
  }
  function findFields() {
    const kind = $("findKind").value;
    const rows = [];
    let skipped = 0;
    function add(label, from, to, apply) {
      rows.push({
        title: owner + " · " + label + " · " + from + " → " + to,
        changed: from !== to,
        apply,
      });
    }
    const query = $("matchText").value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const word = "[\\p{L}\\p{M}\\p{N}_]";
    const pattern = new RegExp(
      $("findWord").checked
        ? "(?<!" + word + ")" + query + "(?!" + word + ")"
        : query,
      $("findCase").checked ? "gu" : "giu",
    );
    function textField(target, key, label) {
      const value = target[key];
      if (!query || typeof value !== "string") return;
      let match = false;
      const next = value.replace(pattern, () => {
        match = true;
        return $("newText").value;
      });
      if (!match) return;
      // An empty caption would change the type of the control.
      if (key === "button" && !next) {
        skipped++;
        return;
      }
      add(label, value, next, () => (target[key] = next));
    }
    const color = $("matchColor").value;
    const replacement = $("newColor").value;
    function rgb(value) {
      if (/^#[\da-f]{3,4}$/i.test(value))
        return value.replace(/[\da-f]/gi, (c) => c + c);
      return value;
    }
    function paint(target, key, label, mirrors = []) {
      const value = target[key];
      if (!value) return;
      if (!/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(rgb(value))) {
        skipped++;
        return;
      }
      if (rgb(value).slice(0, 7).toLowerCase() !== color) return;
      add(label, color, replacement, () => {
        for (const [obj, k] of [[target, key], ...mirrors]) {
          const current = rgb(obj[k]);
          if (current && current.slice(0, 7).toLowerCase() === color)
            obj[k] = replacement + current.slice(7);
        }
      });
    }
    function colors(d) {
      const art = d.art ?? [];
      const mirrors = [];
      if (
        art.some(
          ([type]) =>
            ![
              "stroke",
              "rect",
              "ellipse",
              "circle",
              "vector",
              "paint",
              "text",
            ].includes(type),
        )
      ) {
        skipped++;
        return;
      }
      for (const [index, op] of art.entries()) {
        const [type] = op;
        const name = "Art " + (index + 1);
        if (type === "vector" && op[7]) {
          for (const stop of op[7].stops) paint(stop, 1, name + " gradient");
          continue;
        }
        const slot = type === "circle" ? 4 : 5;
        if (d.combined) {
          const face = d.combined[index];
          const links = [[op, slot]];
          if (!index) links.push([d, "fill"]);
          paint(face, "fill", name + " fill", links);
          paint(face, "ink", name + " stroke", [[op, 7]]);
        } else {
          if (
            art.length === 1 &&
            d.fill &&
            rgb(op[slot])?.slice(0, 7).toLowerCase() ===
              rgb(d.fill).slice(0, 7).toLowerCase()
          )
            mirrors.push([op, slot]);
          else paint(op, slot, name);
          if (type === "paint") paint(op, 7, name + " stroke");
        }
      }
      if (d.gradientStops) {
        for (const [i, stop] of d.gradientStops.entries()) {
          const links = [];
          if (!i) links.push([d, "fill"], ...mirrors);
          if (i === d.gradientStops.length - 1) links.push([d, "endColor"]);
          paint(stop, "color", "Gradient stop " + (i + 1), links);
        }
      } else if (!d.combined) {
        paint(d, "fill", "Fill", mirrors);
        paint(d, "endColor", "End color");
      }
      for (const field of ["lineColor", "over", "down", "ink"])
        paint(d, field, field);
      for (const p of d.children ?? []) {
        for (const [at, key] of Object.entries(p.keys ?? {})) {
          if (!key.shape) continue;
          const name = p.name + " · Frame " + at;
          paint(key.shape, "fill", name + " fill");
          if (key.shape.style) {
            paint(key.shape.style, "endColor", name + " end color");
            paint(key.shape.style, "lineColor", name + " stroke");
          }
        }
      }
    }
    let owner;
    for (const id of findSymbols()) {
      const d = session.scene.symbols[id];
      owner = d.title ?? id;
      if (kind === "color") {
        colors(d);
        continue;
      }
      if (kind === "text") {
        if (d.field || d.canvasText) textField(d, "text", "Text");
        textField(d, "button", "Caption");
        for (const op of d.art ?? [])
          if (op[0] === "text") textField(op, 4, "Static text");
      } else if (d.field || d.canvasText || d.button) {
        const font = d.font ?? "system-ui",
          next = $("newFont").value;
        if (font === $("matchFont").value)
          add("Typeface", font, next, () => (d.font = next));
      }
    }
    return { rows, skipped };
  }
  function showMatches() {
    const { rows, skipped } = findFields();
    const list = $("findResults");
    list.replaceChildren();
    for (const row of rows) {
      const item = new Option(row.title);
      item.title = row.title;
      list.add(item);
    }
    list.selectedIndex = 0;
    $("findCount").textContent =
      rows.length +
      " matching fields · " +
      skipped +
      " unsupported values skipped";
    $("findNext").disabled = rows.length < 2;
    $("replaceOne").disabled = !rows[0]?.changed;
    $("replaceAll").disabled = !rows.some((row) => row.changed);
  }
  $("findForm").oninput = (e) => {
    if (e.target === $("findResults")) {
      $("replaceOne").disabled =
        !findFields().rows[e.target.selectedIndex].changed;
      return;
    }
    const kind = $("findKind").value;
    $("findText").hidden = kind !== "text";
    $("findFont").hidden = kind !== "font";
    $("findColor").hidden = kind !== "color";
    showMatches();
  };
  $("findNext").onclick = () => {
    const list = $("findResults");
    list.selectedIndex = (list.selectedIndex + 1) % list.length;
    list.dispatchEvent(new Event("input", { bubbles: true }));
  };
  function replaceMatches(all) {
    const index = $("findResults").selectedIndex;
    const selected = findFields().rows.filter(
      (row, i) => row.changed && (all || i === index),
    );
    checkpoint();
    for (const row of selected) row.apply();
    $("findDialog").close();
    refresh();
    note("Replaced " + selected.length + " fields.");
    if ($("findKind").value === "font" && typefaces.has($("newFont").value))
      Promise.allSettled(
        Object.values(session.scene.symbols)
          .filter((d) => d.font === $("newFont").value)
          .map(loadTypeface),
      ).then(refresh);
  }
  $("replaceOne").onclick = () => replaceMatches(false);
  $("replaceAll").onclick = () => replaceMatches(true);
  $("findReplace").onclick = () => {
    stop();
    const fonts = new Set([
      "system-ui",
      "serif",
      "sans-serif",
      "monospace",
      ...typefaces,
    ]);
    $("newFont").replaceChildren(
      ...Array.from(fonts, (font) => new Option(font)),
    );
    for (const d of Object.values(session.scene.symbols))
      if (d.font) fonts.add(d.font);
    $("matchFont").replaceChildren(
      ...Array.from(fonts, (font) => new Option(font)),
    );
    $("findForm").reset();
    $("findKind").dispatchEvent(new Event("input", { bubbles: true }));
    $("findDialog").showModal();
  };
}
