import { icon } from "./workspace.js";
import { $ } from "./project-chooser.js";

const folders = {
  MovieClip: "MovieClips",
  Graphic: "Symbols",
  Button: "Buttons",
  Text: "Text",
  Input: "Inputs",
  Image: "Images",
  Video: "Videos",
  Sound: "Sounds",
  Component: "Components",
};

export function symbolKind(d) {
  if (d.button || d.stateButton || d.xflType === "button") return "Button";
  if (d.field) return d.field === "output" ? "Text" : "Input";
  if (d.video) return "Video";
  if (d.bitmap) return "Image";
  if (d.registration?.sync || d.kind || d.xflType === "graphic") return "Graphic";
  return "MovieClip";
}

// Keep imported subfolders and manual paths. Never rename an AS3 identifier,
// change a placement, or include the document timeline and inline drawings.
export function typedPath(kind, path = "") {
  const prefix = folders[kind];
  if (!path) return prefix;
  return path === prefix || path.startsWith(prefix + "/") ? path : prefix + "/" + path;
}

export function sortLibrary(doc) {
  if (!doc.libraryByType) return;
  function file(item, kind) {
    item.libraryPath = typedPath(kind, item.libraryPath);
  }
  for (const [id, d] of Object.entries(doc.scene.symbols))
    if (id !== doc.scene.root && !d.inlineArt) file(d, symbolKind(d));
  for (const sound of Object.values(doc.scene.sounds ?? {})) file(sound, "Sound");
  for (const component of doc.kit ?? []) file(component, "Component");
}

export function libraryFolders(session) {
  const library = $("library");
  const groups = new Map();
  const expanded = new Map();
  let project;
  function reset() {
    if (project !== session.projectSession) {
      project = session.projectSession;
      expanded.clear();
    }
    groups.clear();
    library.replaceChildren();
  }
  function parent(path) {
    if (!path) return library;
    let container = library;
    let key = "";
    for (const segment of path.split("/").filter(Boolean)) {
      key += "/" + segment;
      if (!groups.has(key)) {
        const folder = document.createElement("details");
        const summary = document.createElement("summary");
        const count = document.createElement("small");
        summary.append(icon("chevron-down"), icon("folder-open"), segment, count);
        folder.append(summary);
        folder.dataset.folder = key.slice(1);
        // Keep disclosure state while editing. Search only temporarily expands.
        const id = key;
        folder.ontoggle = () => {
          if (!$("search").value.trim() && folder.isConnected)
            expanded.set(id, folder.open);
        };
        groups.set(key, { folder, count, total: 0 });
        container.append(folder);
      }
      container = groups.get(key).folder;
    }
    return container;
  }
  function filter() {
    const q = $("search").value.trim().toLowerCase();
    for (const group of groups.values()) group.total = 0;
    let count = 0;
    for (const item of library.querySelectorAll("button")) {
      const path = item.parentElement.dataset.folder ?? "";
      item.hidden = !(path + "/" + item.textContent).toLowerCase().includes(q);
      if (item.hidden) continue;
      count++;
      for (let el = item.parentElement; el !== library; el = el.parentElement)
        groups.get("/" + el.dataset.folder).total++;
    }
    for (const [key, group] of groups) {
      group.count.textContent = group.total;
      group.folder.hidden = !group.total;
      group.folder.open = q ? !!group.total : (expanded.get(key) ?? !session.doc.libraryByType);
    }
    $("libraryCount").textContent = "Library　 /　 " + String(count).padStart(2, "0");
    $("emptyLibrary").hidden = !!count;
    $("emptyLibrary").textContent = q
      ? "No results. Try another name."
      : "Import an image or create your first symbol.";
  }
  $("search").oninput = filter;
  return { reset, parent, filter };
}
