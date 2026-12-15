export const reliefTypes = new Set(["bevel", "gradientGlow", "gradientBevel"]);
export function newFilter(type) {
  const glow = type === "gradientGlow";
  const stops = [
    { offset: 0, alpha: 1, color: "#000000" },
    { offset: 1, alpha: 1, color: "#ffffff" },
  ];
  if (type === "gradientBevel")
    stops.splice(1, 0, { offset: 0.5, alpha: 0, color: "#808080" });
  return {
    ...(reliefTypes.has(type) && {
      angle: 45,
      distance: glow ? 0 : 4,
      strength: 100,
      quality: "2",
      region: glow ? "outer" : "inner",
      gradientStops: glow
        ? [
            { offset: 0, alpha: 0, color: "#ff2200" },
            { offset: 0.5, alpha: 1, color: "#ffbb00" },
            { offset: 1, alpha: 1, color: "#ffffcc" },
          ]
        : stops,
    }),
    type,
    x: 6,
    y: 6,
    radius: 6,
    color: type === "glow" ? "#ffffff" : "#000000",
    brightness: 100,
    contrast: 100,
    saturation: 100,
    hue: 0,
  };
}

const filterTypes = new Map([
  ["BlurFilter", "blur"],
  ["GlowFilter", "glow"],
  ["DropShadowFilter", "shadow"],
  ["BevelFilter", "bevel"],
  ["GradientBevelFilter", "gradientBevel"],
  ["GradientGlowFilter", "gradientGlow"],
  ["AdjustColorFilter", "color"],
]);
const blendModes = new Set([
  "layer", "multiply", "screen", "lighten", "darken",
  "difference", "add", "overlay", "hardlight",
]);

// Keep the stack in document order. Studio stores blur radii, Cartesian
// shadow offsets and percentages for filter strength.
export function readEffects(el, placement, num, check, warnings) {
  const mode = el.getAttribute("blendMode");
  if (blendModes.has(mode)) placement.blendMode = mode;
  else if (mode && mode !== "normal") warnings.add("Unsupported blend mode");

  const stack = [];
  const unit = (n) => Math.min(1, Math.max(0, n));
  function ink(node, key, fallback) {
    const hex = node.getAttribute(key) ?? fallback;
    check(/^#[a-f0-9]{6}$/i.test(hex));
    return hex;
  }
  for (const node of el.querySelectorAll(":scope > filters > *")) {
    const type = filterTypes.get(node.localName);
    if (!type) {
      warnings.add("Unsupported filter skipped");
      continue;
    }
    const fx = newFilter(type);
    stack.push(fx);
    if (node.getAttribute("enabled") === "false") fx.disabled = true;
    if (type === "color") {
      for (const key of ["brightness", "contrast", "saturation"])
        fx[key] = Math.max(0, 100 + num(node, key));
      fx.hue = num(node, "hue");
      continue;
    }
    const bx = num(node, "blurX", 4), by = num(node, "blurY", 4);
    fx.radius = Math.min(100, Math.max(0, bx / 2));
    if (bx !== by) fx.radiusY = Math.min(100, Math.max(0, by / 2));
    fx.color = ink(node, "color", fx.color);
    const angle = num(node, "angle", 45);
    const distance = num(node, "distance", 4);
    if (type === "shadow") {
      fx.x = distance * Math.cos(angle * Math.PI / 180);
      fx.y = distance * Math.sin(angle * Math.PI / 180);
    }
    if (!reliefTypes.has(type)) {
      if (type !== "blur") {
        fx.opacity = unit(num(node, "alpha", 1)) * 100;
        fx.strength = Math.max(0, Math.min(1000, 100 * num(node, "strength", 1)));
        fx.region = node.getAttribute("inner") === "true" ? "inner" : "outer";
        fx.knockout = node.getAttribute("knockout") === "true";
        fx.hideObject = node.getAttribute("hideObject") === "true";
      }
      continue;
    }
    fx.angle = angle;
    fx.distance = distance;
    fx.strength = Math.max(0, Math.min(1000, 100 * num(node, "strength", 1)));
    fx.quality = String(Math.max(1, Math.min(3, Math.round(num(node, "quality", 1)))));
    const region = node.getAttribute("type");
    if (["inner", "outer", "full"].includes(region)) fx.region = region;
    if (type === "bevel") {
      for (const [i, key] of ["shadow", "highlight"].entries()) {
        const stop = fx.gradientStops[i];
        stop.color = ink(node, key + "Color", stop.color);
        stop.alpha = unit(num(node, key + "Alpha", 1));
      }
    } else {
      const entries = [...node.querySelectorAll("GradientEntry")];
      if (entries.length < 2 || entries.length > 15) {
        stack.pop();
        warnings.add("Unsupported filter gradient skipped");
        continue;
      }
      fx.gradientStops = entries.map((entry, i) => ({
        color: ink(entry, "color", "#000000"),
        offset: unit(num(entry, "ratio", i / (entries.length - 1))),
        alpha: unit(num(entry, "alpha", 1)),
      })).sort((a, b) => a.offset - b.offset);
    }
  }
  if (stack.length) placement.effect = stack;
}
