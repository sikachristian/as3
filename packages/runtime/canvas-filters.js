const blends = {
  add: "lighter",
  hardlight: "hard-light",
  layer: "source-over",
};
function filterChain(value, scale) {
  return (
    [value]
      .flat()
      .filter((fx) => !fx.disabled)
      .map((fx) => effectStyle(fx, scale))
      .join(" ") || "none"
  );
}
function relief(fx) {
  return ["bevel", "gradientBevel", "gradientGlow"].includes(fx.type);
}
function displacement(fx, scale) {
  const angle = (fx.angle * Math.PI) / 180;
  return [
    Math.round(fx.distance * scale * Math.cos(angle)),
    Math.round(fx.distance * scale * Math.sin(angle)),
  ];
}
function effectStyle(fx, scale) {
  if (fx.type === "color")
    return `brightness(${fx.brightness}%) contrast(${fx.contrast}%) saturate(${fx.saturation}%) hue-rotate(${fx.hue}deg)`;
  const radius = fx.radius * scale + "px";
  if (fx.type === "blur") return "blur(" + radius + ")";
  // Live DOM form controls retain native interaction. Approximate their
  // relief with CSS shadows, using the actual ramp colors.
  if (relief(fx)) {
    const [x, y] = displacement(fx, scale);
    const shadow = (s, sign) =>
      `drop-shadow(${x * sign}px ${y * sign}px ${radius} ${s.color}${Math.round(
        s.alpha * 255,
      )
        .toString(16)
        .padStart(2, "0")})`;
    if (fx.type === "gradientGlow") return shadow(fx.gradientStops[1], 1);
    return (
      shadow(fx.gradientStops[0], 1) + " " + shadow(fx.gradientStops.at(-1), -1)
    );
  }
  const offset =
    fx.type === "glow" ? "0px 0px" : fx.x * scale + "px " + fx.y * scale + "px";
  return `drop-shadow(${offset} ${radius} ${fx.color})`;
}
function pass(src, out, lines, length, stride, step, size, channels) {
  const divisor = 2 * size + 1;
  for (let line = 0; line < lines; line++)
    for (let c = 0; c < channels; c++) {
      const base = line * stride + c;
      let sum = 0;
      for (let i = 0; i <= Math.min(size, length - 1); i++)
        sum += src[base + i * step];
      for (let i = 0; i < length; i++) {
        out[base + i * step] = sum / divisor;
        if (i >= size) sum -= src[base + (i - size) * step];
        if (i + size + 1 < length) sum += src[base + (i + size + 1) * step];
      }
    }
}
// A signed difference between opposing samples of the softened alpha
// mask gives the two bevel faces. A glow uses the one-sided silhouette.
function blurMask(fx, d, w, h, radius) {
  const mask = new Uint8ClampedArray(w * h);
  const temp = new Uint8ClampedArray(mask.length);
  for (let i = 0; i < mask.length; i++) mask[i] = d[4 * i + 3];
  const size = Math.round(radius);
  for (let k = 0; k < Math.min(3, Number(fx.quality ?? 3)); k++) {
    pass(mask, temp, h, w, w, 1, size, 1);
    pass(
      temp,
      mask,
      w,
      h,
      1,
      w,
      Math.round((fx.radiusY ?? fx.radius) * devicePixelRatio),
      1,
    );
  }
  return mask;
}
function shadeRelief(fx, d, w, h, radius) {
  const mask = blurMask(fx, d, w, h, radius);
  const [dx, dy] = displacement(fx, devicePixelRatio);
  const sample = (x, y) =>
    x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0;
  const ramp = new OffscreenCanvas(511, 1).getContext("2d");
  const paint = ramp.createLinearGradient(0.5, 0, 510.5, 0);
  for (const stop of fx.gradientStops)
    paint.addColorStop(
      stop.offset,
      stop.color +
        Math.round(stop.alpha * 255)
          .toString(16)
          .padStart(2, "0"),
    );
  ramp.fillStyle = paint;
  ramp.fillRect(0, 0, 511, 1);
  const colors = ramp.getImageData(0, 0, 511, 1).data;
  // Canvas gradients can dither even the endpoint samples. Bevels use
  // those two samples for entire faces, so preserve the exact stop RGBA.
  for (const [index, stop] of [
    [0, fx.gradientStops[0]],
    [510, fx.gradientStops.at(-1)],
  ]) {
    const rgb = parseInt(stop.color.slice(1), 16);
    colors.set(
      [rgb >> 16, (rgb >> 8) & 255, rgb & 255, Math.round(stop.alpha * 255)],
      index * 4,
    );
  }
  const glow = fx.type === "gradientGlow";
  const intensity = fx.strength / 100;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      const a = d[i + 3] / 255;
      const inside = a > 0;
      if (
        (inside && fx.region === "outer") ||
        (!inside && fx.region === "inner")
      ) {
        if (fx.knockout) d[i + 3] = 0;
        continue;
      }
      const back = sample(x - dx, y - dy);
      const value = glow
        ? inside
          ? 255 - back
          : back
        : sample(x + dx, y + dy) - back;
      const amount = Math.abs(value) / 255;
      const stop =
        4 *
        (glow
          ? 2 * value
          : fx.type === "bevel"
            ? value > 0
              ? 510
              : 0
            : 255 + value);
      const alpha = Math.min(1, (intensity * amount * colors[stop + 3]) / 255);
      const layer = inside ? alpha * a : alpha;
      const base = fx.knockout ? 0 : a * (1 - alpha);
      const total = base + layer;
      if (total)
        for (let c = 0; c < 3; c++)
          d[i + c] = (base * d[i + c] + layer * colors[stop + c]) / total;
      d[i + 3] = total * 255;
    }
}
// WebKit can accept an expando named filter without filtering the canvas.
// Compose the isolated layer before applying its blend mode to the parent.
function customFilter(fx) {
  return (
    typeof fx.processPixels === "function" ||
    relief(fx) ||
    (fx.radiusY !== undefined && fx.radiusY !== fx.radius) ||
    fx.region === "inner" ||
    fx.knockout ||
    fx.hideObject ||
    (fx.opacity ?? 100) !== 100 ||
    (fx.strength ?? 100) !== 100
  );
}
function shadeShadow(context, fx, w, h, radius) {
  const image = context.getImageData(0, 0, w, h),
    d = image.data;
  const mask = blurMask(fx, d, w, h, radius);
  // Glow has no offset. Compact projects may omit both shadow fields.
  const dx = fx.type === "glow" ? 0 : Math.round(devicePixelRatio * fx.x);
  const dy = fx.type === "glow" ? 0 : Math.round(devicePixelRatio * fx.y);
  const rgb = [1, 3, 5].map((i) => parseInt(fx.color.slice(i, i + 2), 16));
  const intensity = ((fx.opacity ?? 100) * (fx.strength ?? 100)) / 10000;
  const inner = fx.region === "inner";
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x),
        u = x - dx,
        v = y - dy;
      const source = d[i + 3] / 255;
      const shadow =
        u >= 0 && v >= 0 && u < w && v < h ? mask[v * w + u] / 255 : 0;
      const alpha = Math.min(1, (inner ? 1 - shadow : shadow) * intensity);
      const original = fx.hideObject || fx.knockout ? 0 : source;
      const base = inner ? original * (1 - alpha) : original;
      const tint =
        alpha *
        (inner ? source : fx.hideObject && !fx.knockout ? 1 : 1 - source);
      const total = base + tint;
      if (total)
        for (let c = 0; c < 3; c++)
          d[i + c] = (base * d[i + c] + tint * rgb[c]) / total;
      d[i + 3] = 255 * total;
    }
  context.putImageData(image, 0, 0);
}
function softwareFilters(context, stack) {
  const { width: w, height: h } = context.canvas;
  for (const fx of [stack].flat()) {
    if (fx.disabled) continue;
    if (typeof fx.processPixels === "function") {
      fx.processPixels(context);
      continue;
    }
    const radius = fx.radius * devicePixelRatio;
    if (fx.type === "shadow" || fx.type === "glow") {
      if (customFilter(fx)) {
        shadeShadow(context, fx, w, h, radius);
        continue;
      }
      const source = new OffscreenCanvas(w, h);
      source.getContext("2d").drawImage(context.canvas, 0, 0);
      context.save();
      context.resetTransform();
      context.clearRect(0, 0, w, h);
      context.shadowColor = fx.color;
      context.shadowBlur = 2 * radius;
      if (fx.type === "shadow") {
        context.shadowOffsetX = fx.x * devicePixelRatio;
        context.shadowOffsetY = fx.y * devicePixelRatio;
      }
      context.drawImage(source, 0, 0);
      context.restore();
      continue;
    }
    const pixels = context.getImageData(0, 0, w, h),
      d = pixels.data;
    if (relief(fx)) shadeRelief(fx, d, w, h, radius);
    else if (fx.type === "color") {
      const brightness = fx.brightness / 100,
        contrast = fx.contrast / 100,
        sat = fx.saturation / 100,
        angle = (fx.hue * Math.PI) / 180;
      const cos = Math.cos(angle),
        sin = Math.sin(angle);
      const adjust = (v) =>
        Math.min(
          255,
          Math.max(
            0,
            (Math.min(255, v * brightness) - 127.5) * contrast + 127.5,
          ),
        );
      for (let i = 0; i < d.length; i += 4) {
        const red = adjust(d[i]),
          green = adjust(d[i + 1]),
          blue = adjust(d[i + 2]);
        const y = 0.213 * red + 0.715 * green + 0.072 * blue;
        const r = (red - y) * sat,
          g = (green - y) * sat,
          b = (blue - y) * sat;
        d[i] = y + cos * r + sin * b;
        d[i + 1] = y + cos * g + sin * (0.143 * r + 0.14 * g - 0.283 * b);
        d[i + 2] = y + cos * b - sin * r;
      }
    } else {
      // Three separable box passes approximate a Gaussian. Premultiply to
      // keep transparent pixels from darkening colored edges.
      const size = Math.round(radius);
      const temp = new Uint8ClampedArray(d.length);
      for (let i = 0; i < d.length; i += 4)
        for (let c = 0; c < 3; c++) d[i + c] *= d[i + 3] / 255;
      for (let k = 0; k < 3; k++) {
        pass(d, temp, h, w, w * 4, 4, size, 4);
        pass(
          temp,
          d,
          w,
          h,
          4,
          w * 4,
          Math.round((fx.radiusY ?? fx.radius) * devicePixelRatio),
          4,
        );
      }
      for (let i = 0; i < d.length; i += 4)
        if (d[i + 3]) for (let c = 0; c < 3; c++) d[i + c] *= 255 / d[i + 3];
    }
    context.putImageData(pixels, 0, 0);
  }
}
// Project a flat display list around its registration point. Inverse-map
// the image so oblique edges have no gaps between triangular patches.
function projectPlane(target, parent, clip, angles, placementMatrix) {
  const p = clip.placement,
    camera = p.perspective;
  const local = placementMatrix(clip, p).translate(camera.x, camera.y);
  const basis = camera.global
    ? parent.translate(local.e, local.f)
    : parent.multiply(local);
  const lens = new DOMMatrix();
  lens.m34 = 1 / camera.distance;
  const matrix = basis
    .multiply(lens)
    .translate(0, 0, angles.depth)
    .rotate(angles.tiltX, angles.tiltY, 0)
    .multiply(basis.inverse());
  // Restrict the homography to z=0 before inversion.
  matrix.m13 = matrix.m23 = matrix.m43 = 0;
  matrix.m31 = matrix.m32 = matrix.m34 = 0;
  matrix.m33 = 1;
  const { m11, m12, m14, m21, m22, m24, m41, m42, m44 } = matrix.inverse();
  const { width, height } = target.canvas;
  const src = target.getImageData(0, 0, width, height).data;
  const result = target.createImageData(width, height);
  const dst = result.data;
  for (let y = 0; y < height; y++) {
    let u = m21 * (y + 0.5) + m41 + m11 / 2;
    let v = m22 * (y + 0.5) + m42 + m12 / 2;
    let w = m24 * (y + 0.5) + m44 + m14 / 2;
    for (let x = 0; x < width; x++, u += m11, v += m12, w += m14) {
      const a = u / w,
        b = v / w;
      if (!(w > 0 && a >= 0 && a < width && b >= 0 && b < height)) continue;
      // Interpolate premultiplied samples to avoid dark outlines on
      // translucent artwork, then return straight RGBA to ImageData.
      const sx = Math.max(0, a - 0.5),
        sy = Math.max(0, b - 0.5);
      const left = Math.floor(sx),
        top = Math.floor(sy);
      const dx = sx - left,
        dy = sy - top;
      const tl = 4 * (top * width + left);
      const tr = tl + 4 * Math.min(1, width - 1 - left);
      const bl = tl + 4 * width * Math.min(1, height - 1 - top);
      const br = bl + tr - tl;
      const one = src[tl + 3] * (1 - dx) * (1 - dy),
        two = src[tr + 3] * dx * (1 - dy);
      const three = src[bl + 3] * (1 - dx) * dy,
        four = src[br + 3] * dx * dy;
      const alpha = one + two + three + four;
      if (!alpha) continue;
      const j = (y * width + x) * 4;
      dst[j + 3] = alpha;
      for (let k = 0; k < 3; k++)
        dst[j + k] =
          (one * src[tl + k] +
            two * src[tr + k] +
            three * src[bl + k] +
            four * src[br + k]) /
          alpha;
    }
  }
  target.putImageData(result, 0, 0);
}

export { blends, filterChain, customFilter, softwareFilters, projectPlane };
