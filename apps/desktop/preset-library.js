export function createPresetLibrary({
  clone,
  note,
  checkpoint,
  download,
  button,
  refresh,
}) {
  // Presets live in the browser profile. Only applying one changes document history.
  function presetLibrary(box, kind, source, validate, apply) {
    const key = "studio.presets." + kind;
    const library = new Map(JSON.parse(localStorage.getItem(key) ?? "[]"));
    const panel = document.createElement("details");
    panel.className = "wide presets";
    panel.setAttribute("aria-label", kind + " presets");
    const title = document.createElement("summary");
    title.textContent = kind + " presets";
    const select = document.createElement("select"),
      name = document.createElement("input"),
      file = document.createElement("input");
    select.setAttribute("aria-label", kind + " preset");
    name.setAttribute("aria-label", kind + " preset name");
    name.placeholder = "Preset name";
    file.type = "file";
    file.accept = ".xml";
    file.hidden = true;
    panel.append(title, select, name, file);
    box.append(panel);
    function storePreset(label, value, old) {
      const cleaned = label.trim();
      if (!cleaned || library.has(cleaned))
        return note("Choose a unique preset name.");
      library.delete(old);
      library.set(cleaned, clone(value));
      sync(cleaned);
    }
    function sync(selected) {
      select.replaceChildren();
      for (const label of library.keys()) select.add(new Option(label, label));
      if (selected) select.value = selected;
      name.value = select.value;
      for (const control of actions) control.disabled = !library.size;
      localStorage.setItem(key, JSON.stringify([...library]));
    }
    select.onchange = () => (name.value = select.value);
    button(panel, "Save preset", () =>
      storePreset(name.value, source),
    ).disabled = !source;
    button(panel, "Import XML", () => file.click());
    file.onchange = async () => {
      const input = file.files[0];
      file.value = "";
      try {
        if (input.size > 262144) throw Error();
        const xml = new DOMParser().parseFromString(
          await input.text(),
          "application/xml",
        ).documentElement;
        if (
          xml.localName !== "StudioPreset" ||
          xml.getAttribute("type") !== kind
        )
          throw Error();
        const value = JSON.parse(xml.textContent);
        if (!validate(value)) throw Error();
        storePreset(xml.getAttribute("name"), value);
      } catch {
        note("Invalid " + kind + " preset XML.");
      }
    };
    const actions = [
      button(panel, "Apply preset", (event) => {
        if (kind !== "Motion") checkpoint("Apply preset");
        apply(clone(library.get(select.value)), event);
        refresh();
      }),
      button(panel, "Rename preset", () =>
        storePreset(name.value, library.get(select.value), select.value),
      ),
      button(panel, "Delete preset", () => {
        library.delete(select.value);
        sync();
      }),
      button(panel, "Export XML", () => {
        const root = document.implementation.createDocument(
          null,
          "StudioPreset",
        ).documentElement;
        root.setAttribute("type", kind);
        root.setAttribute("name", select.value);
        root.textContent = JSON.stringify(library.get(select.value));
        download(
          new XMLSerializer().serializeToString(root),
          "-" + kind + ".xml",
        );
      }),
    ];
    sync();
  }
  return presetLibrary;
}
