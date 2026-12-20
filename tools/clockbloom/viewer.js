const byId = id => document.getElementById(id);
const bytes = atob(byId("project").href.split(",")[1]);
const project = JSON.parse(new TextDecoder().decode(Uint8Array.from(bytes, c => c.charCodeAt(0))));
const { scene, actions, main, sources } = project;
const root = scene.symbols[scene.root];
const frames = [];
for (const [label, number] of Object.entries(root.labels)) {
  const item = document.createElement("li");
  const index = document.createElement("span");
  index.textContent = String(number).padStart(2, "0");
  item.append(index, label);
  frames[number] = item;
}
byId("frames").append(...frames.slice(1));

const dialog = byId("inspector");
const files = {
  "Clockbloom.as": actions[1],
  "StrokeReader.as": sources.StrokeReader,
  "Main.as": main,
};
for (const [filename, source] of Object.entries(files)) {
  const button = document.createElement("button");
  button.textContent = filename;
  button.onclick = () => {
    for (const file of byId("files").children)
      file.setAttribute("aria-pressed", String(file === button));
    byId("code").textContent = source;
    byId("code").scrollTo(0, 0);
  };
  byId("files").append(button);
}
byId("files").firstChild.click();

try {
  const { player } = await import("data:text/javascript;base64," + byId("runtime").textContent);
  const focus = () => document.querySelector("main canvas").focus({ preventScroll: true });
  let active;
  function locate() {
    const next = frames[player.root.currentFrame];
    if (active === next) return;
    active?.removeAttribute("aria-current");
    next.setAttribute("aria-current", "step");
    active = next;
  }
  locate();
  player.root.addEventListener("exitFrame", locate);
  byId("inspect").onclick = () => {
    player.pause();
    dialog.showModal();
  };
  dialog.onclose = () => {
    player.resume();
    focus();
  };
  byId("inspect").disabled = false;
  byId("project").onclick = () => focus();
  focus();
} catch (error) {
  byId("error").hidden = false;
  console.error(error);
}
