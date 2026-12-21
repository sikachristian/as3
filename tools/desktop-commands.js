// Included in the top-level editor module by the two desktop packagers.
// Native menus have the same modal, focus and project rules on both platforms.
window.flashERASCommand = (id) => {
  if (["undo", "redo", "cut", "copy", "paste", "selectAll"].includes(id) &&
      document.activeElement?.matches("input,textarea,[contenteditable=true]")) {
    document.execCommand(id);
    return;
  }
  if (document.querySelector("dialog[open]")) return;
  if ($("work").hidden && !["blank", "open"].includes(id)) return;
  if (id === "renderVideo") {
    document.dispatchEvent(new Event("flashERAS-export"));
    return;
  }
  document.activeElement?.blur();
  $(id)?.click();
};
