import { readText } from "./xfl-text.js";
import { readShape } from "./xfl-shape.js";
import {
  supported,
  identifier,
  num,
  readLayer,
  readMatrix,
  frameMark,
} from "./xfl-common.js";

// Vector timelines can contain nested instances and several shapes per
// layer. Keep the original registration points, even outside the visible art.
export function vectorArtwork(docs, doc, symbols) {
  const ids = new Map(),
    timelines = new Map();
  let serial = 0,
    remaining = 2000000,
    placements = 0;
  function register(id, xml) {
    const list = xml.querySelectorAll("DOMTimeline");
    supported(list.length === 1);
    timelines.set(id, list[0]);
  }
  register("scene", doc);
  for (const inc of doc.querySelectorAll("symbols > Include")) {
    const xml = supported(docs.get("LIBRARY/" + inc.getAttribute("href")));
    const title = xml.documentElement.getAttribute("name");
    supported(title && !ids.has(title));
    const id = "art" + ++serial;
    ids.set(title, id);
    symbols[id] = {
      title,
      xflType: xml.documentElement.getAttribute("symbolType") ?? "movie clip",
      frames: 1,
      children: [],
      art: [],
    };
    register(id, xml);
  }
  function vector(el) {
    remaining -= Array.from(
      el.querySelectorAll("Edge"),
      (edge) => edge.getAttribute("edges").length,
    ).reduce((a, b) => a + b, 0);
    supported(remaining >= 0);
    const art = readShape(el);
    const left = Math.min(...art.map((op) => op[1])),
      top = Math.min(...art.map((op) => op[2]));
    const w = Math.max(...art.map((op) => op[1] + op[3])) - left,
      h = Math.max(...art.map((op) => op[2] + op[4])) - top;
    return { frames: 1, left, top, w, h, art };
  }
  for (const [id, timeline] of timelines) {
    const def = symbols[id],
      used = new Set();
    for (const layer of [
      ...timeline.querySelectorAll("layers > DOMLayer"),
    ].reverse()) {
      const frames = layer.querySelectorAll("frames > DOMFrame");
      let end = 0;
      const marks = {};
      const first = def.children.length;
      for (const frame of frames) {
        const index = num(frame, "index") + 1;
        const last = index + num(frame, "duration", 1) - 1;
        supported(
          Number.isInteger(index) &&
            index > end &&
            Number.isInteger(last) &&
            last >= index &&
            last <= 2000,
        );
        if (frame.hasAttribute("tweenType"))
          throw Error(
            "Unsupported XFL tween. Bake the animation to keyframes before import.",
          );
        def.frames = Math.max(def.frames, last);
        end = last;
        const label = frameMark(frame, marks, index);
        if (label) {
          def.labels ??= Object.create(null);
          supported(!Object.hasOwn(def.labels, label));
          def.labels[label] = index;
        }
        for (const el of supported(frame.querySelector("elements")).children) {
          supported(++placements <= 2000);
          let name = el.getAttribute("name");
          if (!name || !identifier(name) || used.has(name)) {
            name = "instance" + placements;
            while (used.has(name)) name += "_";
          }
          used.add(name);
          const m = el.querySelector(":scope > matrix > Matrix") ?? el;
          const p = {
            name,
            ...readMatrix(m),
            alpha: num(el.querySelector("Color") ?? el, "alphaMultiplier", 1),
          };
          if (el.localName === "DOMSymbolInstance") {
            p.symbol = supported(ids.get(el.getAttribute("libraryItemName")));
            if (el.getAttribute("symbolType") === "graphic") {
              const loop = el.getAttribute("loop");
              p.sync =
                loop === "single frame"
                  ? "single"
                  : loop === "play once"
                    ? "once"
                    : "loop";
              p.start = num(el, "firstFrame") + 1;
            }
          } else {
            p.symbol = "part" + ++serial;
            if (el.localName === "DOMShape") {
              symbols[p.symbol] = vector(el);
            } else {
              supported(el.localName === "DOMDynamicText");
              const { definition, placement } = readText(el);
              symbols[p.symbol] = definition;
              p.alpha *= placement.alpha;
            }
            symbols[p.symbol].inlineArt = true;
            symbols[p.symbol].title = name;
          }
          readLayer(layer, p);
          p.show = [index, last];
          def.children.push(p);
        }
      }
      if (marks.frameMarkers) {
        if (!def.children[first]) {
          const symbol = "notes" + ++serial;
          symbols[symbol] = {
            title: "Annotations",
            frames: 1,
            w: 1,
            h: 1,
            art: [],
          };
          def.children.push({
            name: symbol,
            symbol,
            show: [1, end],
            hidden: true,
            guide: true,
            x: 0,
            y: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            alpha: 1,
          });
        }
        Object.assign(def.children[first], marks);
      }
    }
  }
  // Limit expanded tree size as well as archive size. Reject cyclic references.
  let budget = 12000;
  function bounds(id, depth) {
    supported(depth < 32 && --budget >= 0);
    const s = symbols[id];
    if (!timelines.has(id)) return;
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const p of s.children) {
      bounds(p.symbol, depth + 1);
      supported((p.start ?? 1) <= symbols[p.symbol].frames);
      const child = symbols[p.symbol],
        angle = (p.rotation * Math.PI) / 180;
      for (const dx of [0, child.w])
        for (const dy of [0, child.h]) {
          const localY = (child.top ?? 0) + dy;
          const u =
              ((child.left ?? 0) + dx + (p.shearX ?? 0) * localY) * p.scaleX,
            v = localY * p.scaleY;
          const x = p.x + u * Math.cos(angle) - v * Math.sin(angle),
            y = p.y + u * Math.sin(angle) + v * Math.cos(angle);
          l = Math.min(l, x);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y);
        }
    }
    if (id !== "scene")
      Object.assign(s, { left: l, top: t, w: r - l, h: b - t });
    supported(s.children.length && Number.isFinite(r - l + b - t));
  }
  for (const id of timelines.keys()) bounds(id, 0);
  for (const id of timelines.keys()) {
    const def = symbols[id];
    for (const p of def.children)
      if (p.show[0] === 1 && p.show[1] === def.frames) delete p.show;
  }
}
