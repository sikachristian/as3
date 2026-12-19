// A quadratic transition between the two rigid spans keeps the tangent
// continuous. Shared cross sections form a tapered strip in parent space.
export function skinMesh(chain, rig) {
  const { x, y, jx, jy, wx, wy, angle, elbow, wrist } = chain;
  const { a, b, c = 0, skin } = rig;
  const end = angle + elbow;
  const bones = [
    [x, y, angle, 0],
    [jx, jy, end, a],
    [wx, wy, end + wrist, a + b],
  ];
  // Integrate the linear falloff on either side of each joint. Keep
  // the two falloffs disjoint, even for very short middle bones.
  const range = Math.min(a, c ? b / 2 : b, Math.max(1, skin.softness));
  const distal = Math.min(c, b / 2, Math.max(1, skin.softness));
  const sections = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      s = t * (a + b + c);
    const u = Math.max(0, Math.min(1, (s - a + range) / (2 * range)));
    const v = c
      ? Math.max(0, Math.min(1, (s - a - b + distal) / (2 * distal)))
      : 0;
    const first = Math.min(s, a - range) + range * (2 * u - u * u);
    const third = Math.max(0, s - a - b - distal) + distal * v * v;
    const second = Math.max(0, s - a - range) + range * u * u - third;
    const px =
      x +
      first * Math.cos(angle) +
      second * Math.cos(end) +
      third * Math.cos(end + wrist);
    const py =
      y +
      first * Math.sin(angle) +
      second * Math.sin(end) +
      third * Math.sin(end + wrist);
    const radius = (skin.width + (skin.tip - skin.width) * t) / 2;
    const normal = angle + elbow * u + wrist * v;
    sections.push(
      [-radius, radius].map((r, side) => {
        const binding = skin.bindings?.[2 * i + side];
        if (!binding)
          return [px - r * Math.sin(normal), py + r * Math.cos(normal)];
        // A manually assigned vertex retains its rest offset in the
        // coordinate system of each selected bone, with equal weights.
        let vx = 0,
          vy = 0;
        for (const id of binding) {
          const [ox, oy, theta, offset] = bones[id];
          vx += ox + (s - offset) * Math.cos(theta) - r * Math.sin(theta);
          vy += oy + (s - offset) * Math.sin(theta) + r * Math.cos(theta);
        }
        return [vx / binding.length, vy / binding.length];
      }),
    );
  }
  return sections;
}
// Map one right triangle of the source strip to three posed vertices.
function textureFace(ctx, image, a, b, c, u, v, du, dv) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.lineTo(...c);
  ctx.closePath();
  ctx.clip();
  ctx.transform(
    (b[0] - a[0]) / du,
    (b[1] - a[1]) / du,
    (c[0] - a[0]) / dv,
    (c[1] - a[1]) / dv,
    ...a,
  );
  ctx.drawImage(image, -u, -v);
  ctx.restore();
}
export function paintSkin(ctx, clip) {
  const rows = clip._mesh;
  if (clip._texture && !clip._wire) {
    const source = clip._texture,
      h = source.height,
      step = source.width / (rows.length - 1);
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = rows[i - 1],
        [c, d] = rows[i];
      textureFace(ctx, source, a, c, b, (i - 1) * step, 0, step, h);
      textureFace(ctx, source, d, b, c, i * step, h, -step, -h);
    }
  } else {
    ctx.beginPath();
    for (const row of rows) ctx.lineTo(...row[0]);
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(...rows[i][1]);
    ctx.closePath();
    if (clip._wire) {
      ctx.strokeStyle = clip._wire;
      ctx.stroke();
    } else {
      ctx.fillStyle = clip.placement.ik.skin.color;
      ctx.fill();
    }
  }
}
