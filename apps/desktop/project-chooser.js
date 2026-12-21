import { gallery } from "./gallery.js";
import { restoreDraft } from "./archive-store.js";
import { icon } from "./workspace.js";
import { setupHelp } from "./help.js";
import { nameImport, instanceName, stageClipLayers } from "./import-names.js";
const $ = (id) => document.getElementById(id);
// Bind the chooser immediately. Only commands that use a template wait for it.
const starters = fetch("/starter-projects").then(response => response.json());
const mainSource = async () => (await starters)[1].main;
const clone = structuredClone;
let toastTimer;
const note = (message) => {
  const status = $("note");
  status.title = message;
  status.textContent = message;
  status.classList.toggle("hint", message.startsWith("Select a layer or drag"));
  clearTimeout(toastTimer);
  status.classList.toggle(
    "toast",
    /Saved to projects|Saved locally|exported|already exists|failed|Rendering PNG|Encoding WebM|MP4|MOV/i.test(
      message,
    ),
  );
  toastTimer = setTimeout(() => status.classList.remove("toast"), 2600);
};

function keepNote() {
  clearTimeout(toastTimer);
}
// Leave the timeline, tools and player unloaded until a document is requested.
let editor;
async function openProject(...args) {
  editor ??= await import("./editor.js");
  return editor.openProject(...args);
}
setupHelp(icon, () => editor?.stop());
$("collection").onchange = () => {
  const interactive = $("collection").value === "motion";
  for (const card of $("examplesPane").querySelectorAll("button"))
    card.hidden = card.hasAttribute("data-interactive") !== interactive;
};
for (const id of [
  "ink",
  "cutroom",
  "petalpost",
  "clockbloom",
  "pip",
  "peek",
  "relay",
  "switchboard",
  "timing",
  "reach",
  "workshop",
  "posing",
  "airtime",
  "orbit",
  "pulse",
])
  $(id).onclick = async () => openProject(await (await fetch("/" + id)).json());
$("station").onclick = async () => {
  const [station] = await starters;
  return openProject({ ...station, name: "Northbound" });
};
$("form").onclick = async () => openProject((await starters)[1]);
$("blank").onclick = () => {
  $("newForm").reset();
  $("newDialog").showModal();
  $("projectTitle").select();
};
$("newForm").onsubmit = async () => {
  const [width, height] = $("preset").value.split("x").map(Number);
  openProject({
    name: $("projectTitle").value.trim() || "Untitled",
    actionScriptVersion: Number($("newLanguage").value),
    main: await mainSource(),
    actions: {},
    scene: {
      version: 1,
      width,
      height,
      fps: 24,
      root: "scene",
      symbols: {
        scene: {
          frames: 48,
          children: [],
          scripts: {},
          labels: {},
          art: [["rect", 0, 0, width, height, "#ffffff"]],
        },
      },
    },
  });
};
$("playSwf").onclick = () => $("swfFile").click();
$("swfFile").onchange = async (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) (await import("./swf-preview.js")).preview(file);
};
async function importMovie(file) {
  const { bitmapSize, decodeBitmap } = await import("./player.js");
  const { swfImages } = await import("./swf.js");
  const { fps, images, width, height } = await swfImages(file);
  // swfImages has already capped the record count and compressed bytes.
  // This path decodes each record, even when two frames share the same data.
  let pixels = 0;
  for (const bitmap of images) {
    const [w, h] = bitmapSize(bitmap);
    pixels += w * h;
    if (pixels > 32000000) throw Error("SWF images exceed the stage limit.");
  }
  const root = {
    frames: images.length,
    labels: {},
    scripts: {},
    children: [],
    art: [],
  };
  const scene = {
    version: 1,
    width,
    height,
    fps,
    root: "scene",
    symbols: { scene: root },
  };
  let area = 0;
  for (const [i, bitmap] of images.entries()) {
    const image = await decodeBitmap(bitmap);
    const { width: w, height: h } = image;
    image.close();
    area += w * h;
    if (area > 32000000 || Math.max(w, h) > 8192)
      throw Error("SWF images exceed the stage limit.");
    const symbol = "picture" + (i + 1);
    scene.symbols[symbol] = {
      frames: 1,
      kind: "bitmap",
      title: file.name.replace(/\.swf$/i, "") + " Frame " + (i + 1),
      bitmap,
      w,
      h,
    };
    root.children.push({
      name: instanceName(scene.symbols[symbol].title, root.children),
      symbol,
      show: [i + 1, i + 1],
    });
  }
  root.art.push(["rect", 0, 0, scene.width, scene.height, "#ffffff"]);
  await openProject({
    name: file.name.slice(0, -4),
    main: await mainSource(),
    actions: {},
    scene,
  });
  note(
    "SWF images placed in definition order. Original scripts, vectors, audio and timing were not imported.",
  );
}
const showProjects = gallery(openProject);
showProjects();
const storage = "studio.v1";
$("restore").hidden = !localStorage.getItem(storage);
$("restore").onclick = () =>
  restoreDraft(
    storage,
    (draft) =>
      draft.archiveEntry
        ? openProject(draft.project, draft.archiveEntry)
        : openProject(draft),
    note,
  );
$("folderOpen").onclick = () => $("folderInput").click();
$("folderInput").onchange = async (event) => {
  const files = Array.from(event.target.files);
  event.target.value = "";
  try {
    const { readFolder } = await import("./xfl.js");
    await openProject(
      nameImport(
        await readFolder(files, await mainSource(), $("xflVideoSound").checked),
      ),
    );
  } catch (error) {
    alert(error.message);
  }
};
$("open").onclick = () => $("file").click();
$("pairFla").onclick = () => {
  $("pairForm").reset();
  $("pairDialog").showModal();
};
$("swapFla").onclick = () => {
  const first = $("mainFla").files;
  $("mainFla").files = $("otherFla").files;
  $("otherFla").files = first;
};
$("pairForm").onsubmit = async (event) => {
  event.preventDefault();
  const file = $("mainFla").files[0],
    companion = $("otherFla").files[0];
  $("pairDialog").close();
  $("pairForm").reset();
  $("file").disabled = true;
  try {
    const { readXfl } = await import("./xfl.js");
    await openProject(
      stageClipLayers(nameImport(await readXfl(file, await mainSource(), companion))),
    );
  } catch (error) {
    alert(error.message);
  } finally {
    $("file").disabled = false;
  }
};
$("file").onchange = async (e) => {
  e.target.disabled = true;
  try {
    const [file, companion, extra] = e.target.files;
    e.target.value = "";
    if (
      extra ||
      (companion && ![file, companion].every((f) => /\.fla$/i.test(f.name)))
    )
      throw Error("Open one project or select two binary FLAs.");
    if (companion) {
      for (const [id, item] of [
        ["mainFla", file],
        ["otherFla", companion],
      ]) {
        const transfer = new DataTransfer();
        transfer.items.add(item);
        $(id).files = transfer.files;
      }
      return $("pairDialog").showModal();
    }
    if (/\.swf$/i.test(file.name)) return await importMovie(file);
    if (/\.(xfl|fla)$/i.test(file.name)) {
      const { readXfl } = await import("./xfl.js");
      return await openProject(
        stageClipLayers(
          nameImport(
            await readXfl(
              file,
              await mainSource(),
              undefined,
              $("xflVideoSound").checked,
            ),
          ),
        ),
      );
    }
    if (file.size > 64 * 1024 * 1024)
      throw Error("Choose a Studio project under 64 MiB.");
    const data = JSON.parse(await file.text());
    const r = data.scene.symbols[data.scene.root];
    if (
      data.scene.version !== 1 ||
      !Array.isArray(r.children) ||
      !data.main ||
      !data.actions
    )
      throw Error("Incompatible project");
    await openProject(data);
  } catch (err) {
    alert(err.message);
  } finally {
    e.target.disabled = false;
  }
};

export { $, clone, note, keepNote, showProjects, storage };
