export function createLayerTree(session, { current, refresh }) {
  function folderTree() {
    const folders = session.root.layerFolders ?? [];
    const parents = new Map(
      folders.map((f) => [f.id, { value: f, children: [] }]),
    );
    const tree = { value: {}, children: [] };
    const order = session.items.map((value) => ({ value }));
    for (const folder of folders.slice().reverse())
      order.splice(folder.at, 0, parents.get(folder.id));
    for (const node of order) {
      const parent = parents.get(node.value.folder) ?? tree;
      node.parent = parent;
      if (session.root.frontFirst) parent.children.unshift(node);
      else parent.children.push(node);
    }
    return tree;
  }
  function saveTree(tree) {
    const active = current();
    session.items.length = 0;
    session.root.layerFolders = [];
    function visit(parent) {
      for (const node of session.root.frontFirst
        ? parent.children.slice().reverse()
        : parent.children) {
        const data = node.value;
        data.folder = parent.value?.id;
        if (node.children) {
          data.at = session.items.length;
          session.root.layerFolders.push(data);
          visit(node);
        } else session.items.push(data);
      }
    }
    visit(tree);
    session.selected = session.items.indexOf(active);
    refresh();
  }
  return { folderTree, saveTree };
}
