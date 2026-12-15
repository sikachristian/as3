// Shared by editable drawing tools and recovered XFL primitives.
export function primitivePath(d) {
  const { w, h } = d;
  if (d.corners) {
    const [a, b, c, z] = d.corners.map((n) =>
      Math.min(Math.abs(n), w / 2, h / 2),
    );
    const bend = (i, r, x, y) =>
      "A" + [r, r, 0, 0, +(d.corners[i] > 0), x, y].join(" ");
    return (
      "M" +
      a +
      " 0L" +
      (w - b) +
      " 0" +
      bend(1, b, w, b) +
      "L" +
      w +
      " " +
      (h - c) +
      bend(2, c, w - c, h) +
      "L" +
      z +
      " " +
      h +
      bend(3, z, 0, h - z) +
      "L0 " +
      a +
      bend(0, a, a, 0) +
      "Z"
    );
  }
  const { start, end, inner } = d.oval;
  const span = (end - start + 360) % 360 || 360;
  const x = w / 2,
    y = h / 2;
  // Two arcs allow a full ellipse without a seam. Reverse the inner
  // contour so the nonzero winding rule also works for masks.
  function arc(scale, reverse) {
    const rx = x * scale,
      ry = y * scale;
    const at = (t) => {
      const angle = ((start + span * t) * Math.PI) / 180;
      return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)].join(" ");
    };
    const step = "A" + [rx, ry, 0, 0, 1 - reverse].join(" ") + " ";
    return at(reverse) + step + at(0.5) + step + at(1 - reverse);
  }
  let svg = "M" + arc(1, 0);
  const separate = d.openPath || span === 360;
  if (inner) svg += (separate ? "M" : "L") + arc(inner / 100, 1);
  else if (!separate) svg += "L" + x + " " + y;
  return d.openPath ? svg : svg + "Z";
}
