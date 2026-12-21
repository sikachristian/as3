import { supported, identifier, num, readLayer, readMatrix, frameMark } from "./xfl-common.js";
import { vectorArtwork } from "./xfl-vectors.js";
import { folderMembers, unpack } from "./xfl-archive.js";
import { checkFlaSize } from "./binary-container.js";
export { readLayer, readMatrix, frameMark };
export { writeXfl } from "./xfl-write.js";
export { checksum } from "./zip.js";

// Experimental translation of a restricted vector timeline. Only write files
// the reader can reconstruct. Import and timeline preview must never execute the archived code.
export async function readFolder(files, main, videoSound = false) {
  const docs = await folderMembers(files);
  return project(docs, files[0].webkitRelativePath.split("/")[0], main, videoSound);
}
export async function readXfl(file, main, companion, videoSound = false) {
  checkFlaSize(file);
  if (new Uint8Array(await file.slice(0, 1).arrayBuffer())[0] === 0xd0) {
    const { readBinaryFla } = await import("./binary-fla.js");
    return readBinaryFla(file, main, companion);
  }
  if (companion) throw Error("Choose a binary FLA as the main document. ZIP-based FLAs open separately.");
  return project(await unpack(file), file.name.slice(0, -4), main, videoSound);
}
function project(docs, name, main, videoSound) {
  const doc = supported(docs.get("DOMDocument.xml")),
    stage = doc.documentElement;
  const width = num(stage, "width", 550),
    height = num(stage, "height", 400),
    fps = num(stage, "frameRate", 24);
  supported(
    [width, height].every(
      (v) => Number.isInteger(v) && v > 0 && v <= 8192,
    ) &&
      fps >= 1 && fps <= 120 &&
      doc.querySelectorAll("timelines > DOMTimeline").length > 0,
  );
  docs.actionScriptVersion = Number(stage.getAttribute("asVersion") ||
    stage.getAttribute("actionScriptVersion")) || docs.actionScriptVersion;
  if (
    [1, 2].includes(docs.actionScriptVersion) ||
    [...docs.values()].some((xml) =>
      // Some exports include auxiliary cubic handles without a drawable
      // "edges" attribute. The timeline reader handles these separately.
      xml.querySelector("Edge:not([edges]),DOMFrame Actionscript,DOMFrame script,media,DOMOvalObject,DOMRectangleObject,DOMStaticText,DOMInputText,DOMGroup,DOMVideoInstance,filters > *,DOMFrame[soundName],DOMLayer[layerType=mask],DOMFrame[tweenType=motion],DOMFrame[tweenType=shape][duration],Color[tintMultiplier],Color[brightness],Color[redMultiplier],Color[greenMultiplier],Color[blueMultiplier],Color[redOffset],Color[greenOffset],Color[blueOffset],Color[alphaOffset],DOMSymbolInstance[blendMode]"),
    )
  ) {
    return import("./xfl-timeline.js").then(({ timelineProject }) =>
      timelineProject(
        docs,
        {
          name,
          main,
          actions: {},
          scene: { version: 1, width, height, fps, root: "scene", symbols: {} },
        },
        num,
        supported,
        videoSound,
      ),
    );
  }
  const warnings = new Set();
  for (const xml of docs.values()) {
    if (xml.querySelector("Actionscript,script"))
      warnings.add("ActionScript omitted");
    if (xml.querySelector("DOMFontItem"))
      warnings.add("Embedded fonts replaced with local fonts");
  }
  const importNotes = [...warnings];
  const root = {
    frames: 1,
    children: [],
    labels: Object.create(null),
    sceneStarts: {},
    scripts: {},
    art: [
      [
        "rect",
        0,
        0,
        width,
        height,
        stage.getAttribute("backgroundColor") ?? "#ffffff",
      ],
    ],
  };
  const symbols = { scene: root },
    names = new Map();
  const rectangle = /^!0 0\|(\d+) 0\|\1 (\d+)\|0 \2\|0 0$/;
  if (
    doc.querySelector("DOMShape") ||
    [...docs.values()].some((xml) => {
      const edges = xml.querySelectorAll("Edge");
      return (
        xml.querySelector(
          "DOMDynamicText, DOMSymbolInstance[symbolType=graphic], DOMSymbolItem DOMSymbolInstance, LinearGradient, RadialGradient",
        ) ||
        edges.length > 1 ||
        (edges.length === 1 && !rectangle.test(edges[0].getAttribute("edges")))
      );
    })
  ) {
    vectorArtwork(docs, doc, symbols);
    return {
      name,
      main,
      actions: {},
      importNotes,
      scene: { version: 1, width, height, fps, root: "scene", symbols },
    };
  }
  for (const inc of doc.querySelectorAll("symbols > Include")) {
    const sym = supported(docs.get("LIBRARY/" + inc.getAttribute("href")));
    const edge = supported(sym.querySelector("Edge"));
    const [_, x, y] = supported(rectangle.exec(edge.getAttribute("edges")));
    const fill = supported(sym.querySelector("SolidColor")).getAttribute(
      "color",
    );
    supported(
      sym.querySelectorAll("Edge").length === 1 &&
        /^#[\da-f]{6}$/i.test(fill) &&
        x > 0 &&
        y > 0,
    );
    const w = x / 20,
      h = y / 20,
      title = sym.documentElement.getAttribute("name"),
      id = "art" + (names.size + 1);
    symbols[id] = {
      kind: "rect",
      title,
      w,
      h,
      fill,
      frames: 1,
      art: [["rect", 0, 0, w, h, fill, 0]],
    };
    names.set(title, id);
  }
  let offset = 0;
  const sections = doc.querySelectorAll("timelines > DOMTimeline");
  const namesUsed = new Set();
  for (const section of sections) {
    const title = section.getAttribute("name") ?? "Scene 1";
    supported(title.trim() && !namesUsed.has(title));
    namesUsed.add(title);
    root.sceneStarts[offset + 1] = title;
    const layers = Array.from(
      section.querySelectorAll("layers > DOMLayer"),
    ).reverse();
    supported(!offset || layers.length === root.children.length);
    const used = new Set();
    for (const [i, layer] of layers.entries()) {
      const name = layer.getAttribute("name");
      supported(identifier(name) && !used.has(name));
      used.add(name);
      const p = root.children[i] ?? { name, keys: {} };
      supported(p.name === name);
      readLayer(layer, p);
      let end = offset;
      for (const frame of layer.querySelectorAll("frames > DOMFrame")) {
        const index = offset + num(frame, "index") + 1,
          last = index + num(frame, "duration", 1) - 1;
        supported(
          Number.isInteger(index) &&
            index === end + 1 &&
            Number.isInteger(last) &&
            last >= index &&
            last <= 2000 &&
            !frame.hasAttribute("tweenType"),
        );
        end = last;
        const label = frameMark(frame, p, index);
        if (label) {
          supported(!(label in root.labels));
          root.labels[label] = index;
        }
        const elements = supported(frame.querySelector("elements"));
        if (!elements.childElementCount) {
          p.keys[index] = { visible: false };
          continue;
        }
        const instance = supported(elements.querySelector("DOMSymbolInstance"));
        const id = names.get(instance.getAttribute("libraryItemName"));
        supported(
          elements.childElementCount === 1 &&
            id &&
            (!p.symbol || p.symbol === id),
        );
        p.symbol = id;
        const m = instance.querySelector("Matrix") ?? instance;
        p.keys[index] = {
          visible: true,
          ...readMatrix(m),
          alpha: num(
            instance.querySelector("Color") ?? instance,
            "alphaMultiplier",
            1,
          ),
        };
      }
      supported(end > offset);
      if (i === 0) root.frames = end;
      supported(end === root.frames);
      root.children[i] = p;
    }
    offset = root.frames;
  }
  supported(root.children.every((p) => p.symbol));
  supported(
    root.children.length * root.frames <= 12000 && root.children.length,
  );
  return {
    name,
    main,
    actions: {},
    importNotes,
    scene: { version: 1, width, height, fps, root: "scene", symbols },
  };
}
