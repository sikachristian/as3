import { ns, supported } from "./xfl-common.js";
import { format } from "./project-files.js";
import { checksum } from "./zip.js";

// Read project XML and supported local media in memory. Bound both
// compressed and inflated sizes.
// Keep sound members lazy. Only declarations in the Library should
// spend the importer's audio budget or trigger decoding.
const videoLimit = 64 * 1024 * 1024;
const videoMember = /^LIBRARY\/.*\.(mp4|webm)$/i;
const imageMember = /^LIBRARY\/.*\.(png|jpe?g|gif)$/i;
// Index local media caches without inflating unreferenced members.
const cacheMember = /^bin\/[^/\\]+\.dat$/i;
const audioMember = /^LIBRARY\/.*\.(wav|mp3)$/i;
// PublishSettings is optional and has no XFL namespace. It may also be
// missing or malformed in third-party exports. Read only the language flag.
function readSettings(docs, bytes) {
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(text)) return;
  const xml = new DOMParser().parseFromString(text, "application/xml");
  docs.actionScriptVersion = Number(xml.querySelector("ActionScriptVersion")?.textContent);
}
function parseMember(bytes) {
  const text = new TextDecoder().decode(bytes);
  supported(!/<!DOCTYPE/i.test(text));
  const doc = new DOMParser().parseFromString(text, "application/xml");
  supported(
    !doc.querySelector("parsererror") &&
      doc.documentElement.namespaceURI === ns,
  );
  return doc;
}
// Recent Animate exports can contain large hand-drawn vector libraries.
const xflContentLimit = 48 * 1024 * 1024;
export async function folderMembers(files) {
  const docs = new Map();
  let total = 0,
    videoBytes = 0;
  for (const file of files) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (format(path) === "source") {
      (docs.sources ??= []).push([path, file.size, () => file.arrayBuffer()]);
      continue;
    }
    if (cacheMember.test(path)) {
      const data = (docs.mediaData ??= new Map());
      if (data.size < 512)
        data.set(path, {
          size: file.size,
          read: async () => new Uint8Array(await file.arrayBuffer()),
        });
      continue;
    }
    if (path === "PublishSettings.xml" && file.size <= 1048576) {
      readSettings(docs, await file.arrayBuffer());
      continue;
    }
    const image = imageMember.test(path);
    const sound = audioMember.test(path);
    const video = videoMember.test(path);
    if (
      !image &&
      !sound &&
      !video &&
      path !== "DOMDocument.xml" &&
      !/^LIBRARY\/.*\.xml$/i.test(path)
    )
      continue;
    if (sound) {
      const audio = (docs.audio ??= new Map());
      if (audio.size < 512)
        audio.set(path, {
          size: file.size,
          read: async () => new Uint8Array(await file.arrayBuffer()),
        });
      continue;
    }
    if (video) {
      if (videoBytes + file.size > videoLimit) continue;
      videoBytes += file.size;
    } else total += file.size;
    supported(
      total <= xflContentLimit &&
        docs.size + (docs.images?.size ?? 0) + (docs.video?.size ?? 0) < 512,
    );
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (image) (docs.images ??= new Map()).set(path, bytes);
    else if (video) (docs.video ??= new Map()).set(path, bytes);
    else docs.set(path, parseMember(bytes));
  }
  return docs;
}
export async function unpack(file) {
  // Read the directory and selected members only. Large media and other
  // unused ZIP entries need not be resident while project XML is decoded.
  const end = file.size - 22;
  supported(end >= 0);
  const footer = new DataView(await file.slice(end).arrayBuffer());
  const count = footer.getUint16(10, true),
    directory = footer.getUint32(16, true);
  supported(
    footer.getUint32(0, true) === 0x06054b50 &&
      count <= 512 &&
      directory <= end &&
      end - directory <= count * (46 + 3 * 65535),
  );
  const buf = await file.slice(directory, end).arrayBuffer(),
    view = new DataView(buf);
  const word = (i) => view.getUint16(i, true),
    long = (i) => view.getUint32(i, true);
  const docs = new Map();
  let offset = 0,
    total = 0,
    videoBytes = 0;
  for (let n = 0; n < count; n++) {
    supported(offset + 46 <= buf.byteLength && long(offset) === 0x02014b50);
    const expected = long(offset + 16),
      local = long(offset + 42),
      length = long(offset + 20),
      size = long(offset + 24),
      method = word(offset + 10);
    const name = new TextDecoder().decode(
      buf.slice(offset + 46, offset + 46 + word(offset + 28)),
    );
    offset += 46 + word(offset + 28) + word(offset + 30) + word(offset + 32);
    async function read() {
      supported(local + 30 <= directory && [0, 8].includes(method));
      const header = new DataView(
        await file.slice(local, local + 30).arrayBuffer(),
      );
      const start =
        local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      supported(
        header.getUint32(0, true) === 0x04034b50 && start + length <= directory,
      );
      let stream = file.slice(start, start + length).stream();
      if (method === 8)
        stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const bytes = new Uint8Array(size);
      let i = 0;
      for await (const chunk of stream) {
        supported(i + chunk.length <= size);
        bytes.set(chunk, i);
        i += chunk.length;
      }
      supported(i === size && checksum(bytes) === expected);
      return bytes;
    }
    if (format(name) === "source") {
      (docs.sources ??= []).push([name, size, read]);
      continue;
    }
    if (cacheMember.test(name)) {
      (docs.mediaData ??= new Map()).set(name, { size, read });
      continue;
    }
    if (name === "PublishSettings.xml" && size <= 1048576) {
      readSettings(docs, await read());
      continue;
    }
    const image = imageMember.test(name);
    const sound = audioMember.test(name);
    const video = videoMember.test(name);
    if (
      !image &&
      !sound &&
      !video &&
      name !== "DOMDocument.xml" &&
      !/^LIBRARY\/.*\.xml$/i.test(name)
    )
      continue;
    if (sound) {
      (docs.audio ??= new Map()).set(name, { size, read });
      continue;
    }
    if (video) {
      if (videoBytes + size > videoLimit) continue;
      videoBytes += size;
    } else total += size;
    supported(total <= xflContentLimit && !docs.has(name));
    const bytes = await read();
    // FLA ZIPs can contain directory entries, publish settings and fonts.
    // Only project XML is input to the artwork importer.
    if (image) (docs.images ??= new Map()).set(name, bytes);
    else if (video) (docs.video ??= new Map()).set(name, bytes);
    else docs.set(name, parseMember(bytes));
  }
  return docs;
}
