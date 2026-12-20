import { paintSkin, solveBones } from "./motion.js";
import {
  blends,
  filterChain,
  customFilter,
  softwareFilters,
  projectPlane,
} from "./canvas-filters.js";

// Offscreen surfaces belong to one player and follow its backing resolution.
export function createRenderer({
  ctx,
  canvas,
  BlendMode,
  placementMatrix,
  sliceRegions,
  artwork,
  drawClassicText,
  maskPath,
  updateControls,
  staticArtwork,
}) {
  const surfaces = new WeakMap();
  // Repeated instances often share the same rotation but have different
  // translations. Keep one exact angle per bucket, never quantize the angle.
  const rotations = new Array(256);
  // A script-free preview owns its artwork until the next edit remounts
  // the scene. Ordinary players must detect in-place edits on each redraw.
  const fixedPaths = staticArtwork && new WeakMap();
  let paths;
  let slicing = false,
    canvasOnly = false;
  function render(clip, ancestorShown = true, output = ctx, masks) {
    // Interactive playback still visits hidden descendants to synchronize
    // accessibility peers, video controls and native fields.
    if (
      canvasOnly &&
      (!ancestorShown || !clip.visible || clip._shown === false)
    )
      return;
    let target = output;
    const fx = clip.placement.effect;
    const transform = clip._colorEffect?.values;
    if (
      ancestorShown &&
      clip.visible &&
      clip._shown !== false &&
      (clip._plane ||
        clip.blendMode !== BlendMode.NORMAL ||
        transform ||
        (fx && !clip.button))
    ) {
      if (!surfaces.has(clip))
        surfaces.set(
          clip,
          new OffscreenCanvas(canvas.width, canvas.height).getContext("2d"),
        );
      target = surfaces.get(clip);
      if (
        target.canvas.width !== canvas.width ||
        target.canvas.height !== canvas.height
      ) {
        target.canvas.width = canvas.width;
        target.canvas.height = canvas.height;
      }
      target.reset();
      target.setTransform(output.getTransform());
    }
    renderContents(clip, ancestorShown, target, masks);
    if (target !== output) {
      output.save();
      output.resetTransform();
      output.globalCompositeOperation =
        blends[clip.blendMode] ?? clip.blendMode;
      if (clip._plane)
        projectPlane(
          target,
          target.getTransform(),
          clip,
          clip._plane,
          placementMatrix,
        );
      if (transform) {
        const pixels = target.getImageData(
          0,
          0,
          target.canvas.width,
          target.canvas.height,
        );
        const data = pixels.data;
        for (let i = 0; i < data.length; i += 4) {
          if (!data[i + 3]) continue;
          for (let k = 0; k < 4; k++)
            data[i + k] = (data[i + k] * transform[k]) / 100 + transform[k + 4];
        }
        target.putImageData(pixels, 0, 0);
      }
      if (fx) {
        if ("filter" in output && ![fx].flat().some(customFilter))
          output.filter = filterChain(fx, devicePixelRatio);
        else softwareFilters(target, fx);
      }
      output.drawImage(target.canvas, 0, 0);
      output.restore();
    }
  }
  function renderContents(clip, ancestorShown, ctx, masks) {
    const shown =
      ancestorShown &&
      clip.visible &&
      clip._shown !== false &&
      !masks?.has(clip);
    ctx.save();
    if (clip.mask && clip.parent) ctx.clip(maskPath(clip.mask));
    if (shown && clip._mesh) {
      ctx.save();
      ctx.globalAlpha *= Math.max(0, Math.min(1, clip.alpha));
      paintSkin(ctx, clip);
      ctx.restore();
    }
    if (shown && clip._wire && !clip._mesh && !clip._covered) {
      ctx.save();
      ctx.strokeStyle = clip._wire;
      ctx.lineWidth = 1.4;
      ctx.stroke(maskPath(clip, true));
      ctx.restore();
    }
    const p = clip.placement;
    if (
      !p.pivotX &&
      !p.pivotY &&
      !(clip.shearX ?? p.shearX) &&
      !(clip.shearY ?? p.shearY)
    ) {
      const angle = clip.rotation;
      if (!angle) {
        ctx.transform(clip.scaleX, 0, 0, clip.scaleY, clip.x, clip.y);
      } else {
        const slot = angle & 255;
        let entry = rotations[slot];
        if (!entry || entry.angle !== angle) {
          const matrix = new DOMMatrix().rotateSelf(angle);
          entry = rotations[slot] = { angle, matrix };
        }
        const m = entry.matrix;
        ctx.transform(
          m.a * clip.scaleX,
          m.b * clip.scaleX,
          m.c * clip.scaleY,
          m.d * clip.scaleY,
          clip.x,
          clip.y,
        );
      }
    } else {
      const m = placementMatrix(clip, p);
      ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    }
    if (clip.alpha !== 1)
      ctx.globalAlpha *= Math.max(0, Math.min(1, clip.alpha));
    updateControls(clip, shown, ctx, render);
    const rigid = shown && !clip._wire && !clip._mesh && !clip._covered;
    // Render vector children directly into each clipped region. Nested
    // grids are suppressed to bound work to nine passes per subtree.
    const cells = rigid && !slicing && sliceRegions(clip);
    if (cells) {
      slicing = true;
      for (const { x, y, width, height, a, d, e, f } of cells) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
        ctx.transform(a, 0, 0, d, e, f);
        drawBody(clip, ctx, rigid, shown);
        ctx.restore();
      }
      slicing = false;
    } else drawBody(clip, ctx, rigid, shown);
    ctx.restore();
  }
  function drawBody(clip, ctx, rigid, shown) {
    if (rigid && clip.bitmap) {
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = clip.def.smoothing !== false;
      ctx.drawImage(clip.bitmap, 0, 0, clip.def.w, clip.def.h);
      ctx.imageSmoothingEnabled = smooth;
    }
    if (rigid) artwork(ctx, clip, undefined, paths);
    // Imported text paints at its actual display-list depth. Native
    // inputs and buttons retain their interactive HTML elements.
    if (rigid && clip.def.canvasText) drawClassicText(ctx, clip);
    if (shown && !clip._wire) clip.graphics._paint(ctx);
    if (!clip.children.length) return;
    // Scripts can change masks, rigs and parents after the timeline ran.
    // Check both in one pass. A former chain or covered limb still needs
    // the solver to clear its state, even when the rig has been removed.
    let masks, needsSolve = false;
    for (const child of clip.children) {
      if (child.mask) (masks ??= new Set()).add(child.mask);
      if (child.placement.ik || child._chain || child._covered) needsSolve = true;
    }
    if (needsSolve) solveBones(clip.children, clip._frame, clip._fps);
    for (const child of clip.children) render(child, shown, ctx, masks);
  }
  return (root, onlyCanvas) => {
    canvasOnly = onlyCanvas;
    paths = fixedPaths || new WeakMap();
    render(root);
  };
}
