// A project stores .as as editable UTF-8 text and the other files as base64.
// A path is always relative to the chosen folder, never a path on the host.
const formats = new Map(
  Object.entries({
    as: "source",
    xml: "application/xml",
    txt: "text/plain",
    vars: "application/x-www-form-urlencoded",
    json: "application/json",
    csv: "text/csv",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    wav: "audio/wav",
    mp3: "audio/mpeg",
  }),
);
export function format(path) {
  if (
    path.length > 512 ||
    /[\x00-\x1f\\:?#]/.test(path) ||
    path.split("/").some((part) => !part || part.startsWith("."))
  )
    return;
  const dot = path.lastIndexOf(".");
  if (dot > 0) return formats.get(path.slice(dot + 1).toLowerCase());
}

const MiB = 1024 * 1024;
function check(type, size) {
  if (
    !type ||
    size >
      (type.startsWith("image/") || type.startsWith("audio/") ? 12 : 1) * MiB
  )
    throw Error(
      "Choose a supported file. Use up to 1 MiB per text file or 12 MiB per media file.",
    );
}
export function checkFiles(files) {
  let total = 0;
  if (files.size > 256) throw Error("Keep up to 256 local files per project.");
  for (const [name, content] of files) {
    if (typeof content !== "string") throw Error("Invalid local file " + name);
    const type = format(name);
    const length =
      type === "source"
        ? new TextEncoder().encode(content).length
        : Math.floor(content.length * 0.75) -
          (content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0);
    check(type, length);
    total += length;
  }
  if (total > 12 * MiB) throw Error("Local files exceed 12 MiB in total.");
}

// XFL readers only consider .as companions. Never pick up incidental files
// from a selected directory as LoadVars or XML data.
export async function readSource(files, path, size, read) {
  if (files.has(path)) throw Error("Duplicate source file " + path);
  check("source", size);
  files.set(path, new TextDecoder().decode(await read()));
  checkFiles(files);
}

async function attach(draft, files) {
  const next = new Map(draft);
  for (const file of files) {
    const path = file.webkitRelativePath
      ? file.webkitRelativePath.split("/").slice(1).join("/")
      : file.name;
    const type = format(path);
    if (!type && file.webkitRelativePath) continue;
    check(type, file.size);
    if (next.has(path)) throw Error("Remove " + path + " before replacing it.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let value = "";
    if (type === "source") value = new TextDecoder().decode(bytes);
    else {
      for (let i = 0; i < bytes.length; i += 16384)
        value += String.fromCharCode(...bytes.subarray(i, i + 16384));
      value = btoa(value);
    }
    next.set(path, value);
    checkFiles(next);
  }
  return next;
}

export function editFiles(doc, apply) {
  const $ = (id) => document.getElementById(id);
  const box = $("localFiles"),
    picker = $("fileList"),
    body = $("localSource"),
    message = $("fileHint"),
    save = $("saveLocal");
  let draft = new Map(Object.entries(doc.classicFiles ?? {}));
  function select() {
    const name = picker.value;
    $("removeLocal").disabled = !name;
    body.hidden = format(name) !== "source";
    body.value = body.hidden ? "" : draft.get(name);
    message.textContent = draft.size + " of 256 files · 12 MiB total limit";
  }
  function list() {
    picker.replaceChildren(
      ...Array.from(draft.keys(), (name) => new Option(name, name)),
    );
    picker.selectedIndex = 0;
    select();
  }
  picker.onchange = select;
  body.oninput = () => draft.set(picker.value, body.value);
  $("removeLocal").onclick = () => {
    draft.delete(picker.value);
    list();
  };
  for (const id of ["chooseFiles", "chooseDirectory"]) {
    const input = $(id);
    $(id + "Button").onclick = () => input.click();
    input.onchange = async () => {
      const files = [...input.files];
      input.value = "";
      box.inert = true;
      try {
        draft = await attach(draft, files);
        list();
      } catch (error) {
        message.textContent = error.message;
      } finally {
        box.inert = false;
      }
    };
  }
  save.onclick = () => {
    try {
      checkFiles(draft);
      apply(Object.fromEntries(draft));
      box.close();
    } catch (error) {
      message.textContent = error.message;
    }
  };
  list();
  box.showModal();
}
