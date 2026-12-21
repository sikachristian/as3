import { checkFiles, format } from "./project-files.js";
import { ns, supported, identifier } from "./xfl-common.js";

function xml(root, attributes, content) {
  const node = document.implementation.createDocument(ns, root).documentElement;
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  node.innerHTML = content;
  return new TextEncoder().encode(new XMLSerializer().serializeToString(node));
}
function frames(layer, content, placement) {
  return (
    '<DOMLayer name="' +
    layer +
    '"' +
    (placement?.locked ? ' locked="true"' : "") +
    (placement?.hidden ? ' visible="false"' : "") +
    (placement?.guide ? ' layerType="guide"' : "") +
    "><frames>" +
    content +
    "</frames></DOMLayer>"
  );
}
function attribute(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function action(code) {
  return code ? "<Actionscript><script>" + attribute(code) + "</script></Actionscript>" : "";
}
function cell(index, content, label, marker, code) {
  return (
    '<DOMFrame index="' +
    index +
    (marker
      ? '" name="' +
        attribute(marker.text) +
        '" labelType="' +
        (marker.type === "comment" ? "comment" : "anchor")
      : label
        ? '" name="' + attribute(label) + '" labelType="name'
        : "") +
    '" duration="1" keyMode="9728">' + action(code) + "<elements>" +
    content +
    "</elements></DOMFrame>"
  );
}
function timeline(name, layers) {
  return (
    '<DOMTimeline name="' +
    attribute(name) +
    '"><layers>' +
    layers +
    "</layers></DOMTimeline>"
  );
}
export function writeXfl(doc, pose, matrix, scenes) {
  const { scene } = doc,
    root = scene.symbols[scene.root],
    files = [],
    seen = new Map();
  const classic = [1, 2].includes(doc.actionScriptVersion);
  supported(
    root.children.length &&
      root.children.length * root.frames <= 12000 &&
      (classic || !Object.keys(doc.actions).length),
  );
  const local = new Map(Object.entries(doc.classicFiles ?? {}));
  for (const [name, body] of Object.entries(doc.classicSources ?? {})) {
    const path = name + ".as";
    supported(doc.actionScriptVersion === 2 && !local.has(path));
    local.set(path, body);
  }
  checkFiles(local);
  for (const [path, body] of local) {
    supported(classic && format(path) === "source");
    files.push([path, new TextEncoder().encode(body)]);
  }
  const layers = scenes.map(() => "");
  let includes = "";
  const entries = Object.entries(root.labels);
  const labels = new Map(entries.map(([name, f]) => [f, name]));
  supported(labels.size === entries.length);
  // Flash permits only one annotation per layer and frame.
  const labelLayers = new Map();
  for (const f of labels.keys()) {
    const layer = root.children.find((p) => !p.frameMarkers?.[f]);
    if (!layer)
      throw Error(
        "Free a layer on frame " +
          f +
          " to export its label alongside the annotations.",
      );
    labelLayers.set(f, layer);
  }
  // The writer emits a separate copy of each handler on every frame.
  let handlerBudget = 8 * 1024 * 1024;
  for (const p of root.children) {
    const handler = action(classic && p.instanceActions);
    handlerBudget -= handler.length * root.frames;
    supported(handlerBudget >= 0);
    const d = scene.symbols[p.symbol];
    supported(
      identifier(p.name) &&
        d.kind === "rect" &&
        !d.radius &&
        !d.corners &&
        !d.gradient &&
        !d.bitmapFill &&
        !d.outline &&
        !p.effect &&
        !p.mask &&
        !p.ik &&
        /^#[\da-f]{6}$/i.test(d.fill),
    );
    if (!seen.has(d)) {
      const name = "Artwork" + (seen.size + 1);
      seen.set(d, name);
      const w = Math.round(d.w * 20),
        h = Math.round(d.h * 20);
      const shape =
        '<DOMShape><fills><FillStyle index="1"><SolidColor color="' +
        d.fill +
        '"/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|' +
        w +
        " 0|" +
        w +
        " " +
        h +
        "|0 " +
        h +
        '|0 0"/></edges></DOMShape>';
      files.push([
        "LIBRARY/" + name + ".xml",
        xml(
          "DOMSymbolItem",
          { name, symbolType: "movie clip" },
          "<timeline>" +
            timeline(name, frames("Art", cell(0, shape, null, null, classic && d.actions?.[1]))) +
            "</timeline>",
        ),
      ]);
      includes += '<Include href="' + name + '.xml"/>';
    }
    for (const [i, section] of scenes.entries()) {
      let keys = "";
      for (let index = 0; index < section.numFrames; index++) {
        const frame = section.start + index;
        const v = pose(p, frame);
        supported(!v.shape);
        const m = matrix(v, p);
        const instance =
          '<DOMSymbolInstance name="' +
          p.name +
          '" libraryItemName="' +
          seen.get(d) +
          '"><matrix><Matrix a="' +
          m.a +
          '" b="' +
          m.b +
          '" c="' +
          m.c +
          '" d="' +
          m.d +
          '" tx="' +
          m.e +
          '" ty="' +
          m.f +
          '"/></matrix><color><Color alphaMultiplier="' +
          v.alpha +
          '"/></color>' + handler + "</DOMSymbolInstance>";
        keys += cell(
          index,
          v.visible ? instance : "",
          p === labelLayers.get(frame) && labels.get(frame),
          p.frameMarkers?.[frame],
          classic && p === root.children[0] && doc.actions[frame],
        );
      }
      layers[i] = frames(p.name, keys, p) + layers[i];
    }
  }
  files.push([
    "DOMDocument.xml",
    xml(
      "DOMDocument",
      {
        width: scene.width,
        height: scene.height,
        frameRate: scene.fps,
        backgroundColor: root.art[0][5],
        xflVersion: "2.2",
        ...(classic && { asVersion: doc.actionScriptVersion }),
      },
      "<symbols>" +
        includes +
        "</symbols><timelines>" +
        scenes.map((section, i) => timeline(section.name, layers[i])).join("") +
        "</timelines>",
    ),
  ]);
  return files;
}
