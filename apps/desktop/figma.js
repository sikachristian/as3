// Accept both REST files and the nodes envelope returned by the selection exporter.
export function readKit(data) {
  const roots = data.nodes
    ? Object.values(data.nodes).map((n) => n.document)
    : [data.document ?? data];
  const kit = [],
    warnings = new Set();
  const warn = (node, reason) => warnings.add(node.name + " · " + reason);
  function color(node) {
    const paints = (node.fills ?? []).filter((f) => f.visible !== false);
    if (
      paints.length > 1 ||
      node.effects?.length ||
      node.strokes?.length ||
      node.rotation ||
      node.opacity < 1
    )
      warn(node, "simplified styling");
    const paint = paints[0];
    if (!paint) return;
    if (paint.type !== "SOLID") {
      warn(node, "unsupported " + paint.type);
      return;
    }
    const { r, g, b } = paint.color;
    return (
      "#" +
      [r, g, b]
        .map((n) =>
          Math.round(n * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  }
  function entry(node) {
    if (
      ["DOCUMENT", "CANVAS", "COMPONENT_SET", "SECTION"].includes(node.type)
    ) {
      node.children.forEach(entry);
      return;
    }
    const origin = node.absoluteBoundingBox;
    if (!origin) {
      warn(node, "no bounds");
      return;
    }
    const layers = [];
    function visit(n, path) {
      if (n.visible === false) return;
      const box = n.absoluteBoundingBox;
      const w = Math.max(1, box.width),
        h = Math.max(1, box.height);
      const fill = color(n);
      const part = {
        title: path,
        frames: 1,
        w,
        h,
        radius: n.cornerRadius ?? 0,
        sourceId: n.id,
      };
      function add(value) {
        layers.push({
          x: box.x - origin.x,
          y: box.y - origin.y,
          definition: { ...part, ...value },
        });
      }
      if (n.type === "TEXT") {
        add({
          field: "output",
          text: n.characters,
          size: n.style.fontSize,
          ink: fill ?? "#222222",
        });
      } else if (n.type === "ELLIPSE") {
        add({ kind: "ellipse", fill, art: [["ellipse", 0, 0, w, h, fill]] });
      } else if (
        ["FRAME", "COMPONENT", "INSTANCE", "GROUP", "RECTANGLE"].includes(
          n.type,
        )
      ) {
        if (fill)
          add({
            kind: "rect",
            fill,
            art: [["rect", 0, 0, w, h, fill, part.radius]],
          });
        for (const c of n.children ?? []) visit(c, path + " / " + c.name);
      } else warn(n, "unsupported " + n.type);
    }
    visit(node, node.name);
    if (!layers.length) return;
    const title = node.name;
    const label = layers.find((l) => l.definition.field)?.definition;
    const input = /^(input|textfield)\b/i.test(title);
    if (input || /^button\b/i.test(title)) {
      const d = {
        ...layers[0].definition,
        title,
        w: origin.width,
        h: origin.height,
        ink: label?.ink ?? "#101820",
        size: label?.size ?? 16,
      };
      delete d.art;
      delete d.kind;
      delete d.field;
      if (input) {
        d.field = "input";
        d.text = "";
        d.label = title;
      } else d.button = label?.text ?? title;
      kit.push({
        title: title + " · control",
        layers: [{ x: 0, y: 0, definition: d }],
      });
    }
    kit.push({ title, layers });
  }
  roots.forEach(entry);
  if (!kit.length)
    throw Error("No supported visible layers in this Figma JSON");
  return { kit, warnings: [...warnings] };
}
