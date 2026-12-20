import { $, clone, note } from "./project-chooser.js";
import { instanceName } from "./import-names.js";

export function createComponentPlacement(
  session,
  { symbol, checkpoint, refresh, place, recursive },
) {
  function placeComponent(component) {
    const linked = $("linkedKit").checked;
    const inset =
      component.width === session.scene.width &&
      component.height === session.scene.height
        ? 0
        : 32;
    if (linked && component.link) {
      if (recursive(component.link))
        return note("A symbol cannot contain itself.");
      return place(component.link, true, inset, inset);
    }
    checkpoint("Place component");
    const children = [];
    const target = linked ? {} : session.root;
    target.frontFirst = true;
    const folders = new Map();
    for (const layer of component.layers) {
      let folder;
      for (const group of layer.groups ?? []) {
        if (!folders.has(group.key)) {
          const header = {
            id: crypto.randomUUID(),
            name: group.name,
            folder,
            at: linked ? children.length : session.items.length,
          };
          (target.layerFolders ??= []).push(header);
          folders.set(group.key, header.id);
        }
        folder = folders.get(group.key);
      }
      const id = "ui" + crypto.randomUUID().slice(0, 8);
      session.scene.symbols[id] = clone(layer.definition);
      session.scene.symbols[id].title ||= layer.layerName || component.title;
      const entry = {
        name: instanceName(
          layer.layerName || session.scene.symbols[id].title,
          linked ? children : session.items,
        ),
        symbol: id,
        folder,
        layerName: layer.layerName ?? component.title,
      };
      if (linked) children.push({ ...entry, x: layer.x, y: layer.y });
      else
        session.items.push({
          ...entry,
          x: inset + layer.x,
          y: inset + layer.y,
        });
    }
    if (linked) {
      const id = "kit" + crypto.randomUUID().slice(0, 8);
      component.link = id;
      const left = Math.min(...children.map((c) => c.x)),
        top = Math.min(...children.map((c) => c.y));
      const w = Math.max(...children.map((c) => c.x + symbol(c).w)) - left;
      const h = Math.max(...children.map((c) => c.y + symbol(c).h)) - top;
      session.scene.symbols[id] = {
        ...target,
        title: component.title + " · clip",
        frames: 1,
        w,
        h,
        left,
        top,
        children,
      };
      return place(id, false, inset, inset);
    }
    session.selected = session.items.length - 1;
    refresh();
  }
  return placeComponent;
}
