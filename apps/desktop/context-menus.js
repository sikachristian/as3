import { $ } from "./project-chooser.js";

export function createContextMenus() {
  const transportMenu = document.createElement("dialog");
  transportMenu.setAttribute("aria-label", "Playback controls");
  document.body.append(transportMenu);

  // Context clicks must not start dragging, drawing or scrubbing.
  const stageMenu = document.createElement("dialog");
  stageMenu.id = "stageMenu";
  stageMenu.setAttribute("aria-label", "Stage commands");
  document.body.append(stageMenu);
  const macControlClick = (e) => e.ctrlKey && /Mac/.test(navigator.platform);
  for (const id of ["mat", "rows"])
    $(id).addEventListener(
      "pointerdown",
      (e) => {
        if (e.button === 2 || macControlClick(e)) e.stopPropagation();
      },
      true,
    );
  for (const menu of [
    stageMenu,
    transportMenu,
    $("frameMenu"),
    $("layerMenu"),
    $("folderMenu"),
    $("timelineMenu"),
    $("libraryMenu"),
  ]) {
    menu.classList.add("contextPopup");
    menu.addEventListener("click", (e) => {
      if (e.target !== menu) return;
      const b = menu.getBoundingClientRect();
      if (
        e.clientX < b.left ||
        e.clientX > b.right ||
        e.clientY < b.top ||
        e.clientY > b.bottom
      )
        menu.close();
    });
    menu.addEventListener("contextmenu", (e) => {
      if (!e.target.closest("input")) {
        e.preventDefault();
        menu.close();
      }
    });
    menu.addEventListener("keydown", (e) => {
      if (
        e.target.matches("input") ||
        !["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)
      )
        return;
      const choices = Array.from(
        menu.querySelectorAll("button:enabled"),
      ).filter((el) => el.getClientRects().length);
      if (!choices.length) return;
      e.preventDefault();
      const n = choices.indexOf(document.activeElement);
      const k =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? choices.length - 1
            : (n + (e.key === "ArrowUp" ? -1 : 1) + choices.length) %
              choices.length;
      choices[k].focus();
    });
  }
  function showContext(menu, event) {
    event.preventDefault();
    menu.style.left = menu.style.top = "0px";
    menu.showModal();
    menu.scrollTop = 0;
    const box = menu.getBoundingClientRect();
    const origin = event.target.getBoundingClientRect();
    const x = event.clientX || origin.left,
      y = event.clientY || origin.bottom;
    menu.style.left =
      Math.max(6, Math.min(x, innerWidth - box.width - 6)) + "px";
    menu.style.top =
      Math.max(6, Math.min(y, innerHeight - box.height - 6)) + "px";
  }
  return { transportMenu, stageMenu, showContext };
}
