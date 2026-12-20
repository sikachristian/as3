import { pose } from "./player.js";
import { channels } from "./motion-curves.js";
import { createMotionTemplates } from "./motion-templates.js";
import { createFilterControls } from "./filter-controls.js";
import { createColorEffects } from "./color-effects.js";
import { createPresetLibrary } from "./preset-library.js";

export function createMotionPresets(session, controls) {
  const {
    clone,
    note,
    symbol,
    checkpoint,
    transformPoint,
    button,
    replaceFrames,
    refresh,
  } = controls;
  const presetLibrary = createPresetLibrary(controls);
  const builtInMotion = createMotionTemplates(session, {
    button,
    refresh,
    motionSource,
    applyMotion,
  });
  const filters = createFilterControls(controls, presetLibrary);
  const colorEffectControls = createColorEffects(session, controls);

  // Keep the six positional values in their original order for existing XML
  // and browser presets. Optional fields carry the newer animation channels.
  const planeChannels = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
  const motionChannels = [...channels, ...planeChannels];
  let copiedMotion;
  function motionSource(p) {
    const times = Object.keys(p.keys ?? {}).map(Number);
    if (times.length < 2 || !times.some((n) => p.keys[n].tween)) return null;
    // Arc-length timing is regenerated from authored positions at the
    // destination. Copying the evaluated waypoint would rove it twice.
    const source = { ...p, rovingSpans: undefined };
    const colored = p.colorEffect || times.some((n) => p.keys[n].colorEffect);
    return times.map((n, i) => {
      const v = pose(source, n);
      const key = {
        at: n - times[0],
        values: channels.map((k) => v[k]),
        tween: !!v.tween,
        ease: v.ease ?? "linear",
        bendX: v.bendX ?? 0,
        bendY: v.bendY ?? 0,
        curves: Object.fromEntries(
          Object.entries(v.curves ?? {}).filter(([k]) =>
            motionChannels.includes(k),
          ),
        ),
        channels: v.channels?.filter((key) => motionChannels.includes(key)),
        split: v.split,
        rove: v.rove,
        spin: v.spin,
      };
      for (const k of planeChannels) if (k in v) key[k] = v[k];
      if (colored)
        key.colorEffect = v.colorEffect ?? {
          mode: "none",
          values: [100, 100, 100, 100, 0, 0, 0, 0],
        };
      if (!i && p.perspective) {
        const [x, y] = transformPoint(p);
        key.perspective = {
          ...p.perspective,
          x: p.perspective.x - x,
          y: p.perspective.y - y,
        };
      }
      return key;
    });
  }
  function motionTransfer(box, p) {
    const source = motionSource(p);
    const copy = button(box, "Copy motion", () => {
      copiedMotion = clone(source);
      paste.disabled = false;
      note("Motion copied. Select a destination layer and frame.");
    });
    copy.disabled = !source;
    const paste = button(box, "Paste motion", (event) => {
      applyMotion(p, copiedMotion, event);
      refresh();
    });
    paste.disabled = !copiedMotion;
    paste.title = "Shift-click to end at the current position";
    presetLibrary(box, "Motion", source, validMotion, (data, event) =>
      applyMotion(p, data, event),
    );
  }
  function validEase(value) {
    return (
      ["linear", "smooth", "in", "out"].includes(value) ||
      (Array.isArray(value) &&
        value.length % 6 === 4 &&
        value.length <= 94 &&
        value.every(Number.isFinite) &&
        value.every((v, i) => {
          if (i % 2) return true;
          const at = i - (i % 6),
            start = value[at - 2] ?? 0;
          if (i % 6 === 4) return v > start && v < 1;
          return v >= start && v <= (value[at + 4] ?? 1);
        }))
    );
  }
  function validMotionColor(style) {
    return (
      ["none", "tint", "alpha", "brightness", "advanced"].includes(
        style?.mode,
      ) &&
      Array.isArray(style.values) &&
      style.values.length === 8 &&
      style.values.every(Number.isFinite) &&
      (style.mode === "none" ||
        style.mode === "advanced" ||
        Number.isFinite(style.amount)) &&
      (style.mode !== "tint" || /^#[a-f0-9]{6}$/i.test(style.color))
    );
  }
  function validMotionCamera(camera) {
    return (
      [camera?.x, camera?.y, camera?.distance].every(Number.isFinite) &&
      camera.distance >= 1 &&
      typeof camera.global === "boolean"
    );
  }
  function validMotion(data) {
    return (
      Array.isArray(data) &&
      data.length >= 2 &&
      data[0]?.at === 0 &&
      data.some((key, i) => i < data.length - 1 && key?.tween) &&
      data.every(
        (key, i) =>
          Number.isInteger(key?.at) &&
          key.at < 2000 &&
          (!i || key.at > data[i - 1].at) &&
          typeof key.tween === "boolean" &&
          (key.split === undefined || typeof key.split === "boolean") &&
          (key.rove === undefined || typeof key.rove === "boolean") &&
          (key.spin === undefined ||
            (["cw", "ccw", "nearest", "none"].includes(key.spin?.direction) &&
              Number.isSafeInteger(key.spin.turns) &&
              key.spin.turns >= 0)) &&
          planeChannels.every(
            (k) => key[k] === undefined || Number.isFinite(key[k]),
          ) &&
          (key.colorEffect === undefined ||
            validMotionColor(key.colorEffect)) &&
          (key.perspective === undefined ||
            (!i && validMotionCamera(key.perspective))) &&
          Array.isArray(key.values) &&
          key.values.length === channels.length &&
          key.values.every(Number.isFinite) &&
          Number.isFinite(key.bendX) &&
          Number.isFinite(key.bendY) &&
          (key.channels === undefined ||
            (Array.isArray(key.channels) &&
              key.channels.every((k) => motionChannels.includes(k)))) &&
          validEase(key.ease) &&
          key.curves &&
          typeof key.curves === "object" &&
          !Array.isArray(key.curves) &&
          Object.entries(key.curves).every(
            ([k, v]) =>
              motionChannels.includes(k) && (v === "" || validEase(v)),
          ),
      )
    );
  }
  function applyMotion(p, data, event) {
    if (!validMotion(data)) return note("Invalid Motion preset.");
    const last = session.frame + data.at(-1).at;
    if (session.root.stateButton)
      return note("Button timelines have four states.");
    if (last > 2000) return note("Motion exceeds the 2,000 frame limit.");
    const selected = session.selectedRows.length
      ? session.selectedRows.map((i) => session.items[i])
      : Array.from(session.selectedLayers);
    const targets = (selected.includes(p) ? selected : [p]).filter(
      (layer) => !layer.locked && !layer.hidden,
    );
    if (!targets.length) return note("Select a visible, unlocked layer.");
    if (
      (data[0].perspective || data.some((key) => key.colorEffect)) &&
      targets.some((layer) => {
        const d = symbol(layer);
        return d.field || d.button || d.stateButton;
      })
    )
      return note("Choose artwork or a MovieClip for color or 3D motion.");
    checkpoint("Apply motion");
    for (const target of targets) placeMotion(target, clone(data), event, last);
  }
  function placeMotion(p, data, event, last) {
    const origin = pose(p, session.frame),
      reference = event.shiftKey ? data.at(-1) : data[0];
    if (data[0].perspective && !p.perspective) {
      const [x, y] = transformPoint(p);
      const camera = data[0].perspective;
      p.perspective = {
        x: x + camera.x,
        y: y + camera.y,
        distance: camera.distance,
        global: camera.global,
      };
    }
    const extras = planeChannels.filter((k) => data.some((key) => k in key));
    const keys = {};
    for (const [index, key] of data.entries()) {
      const target = {
        ...origin,
        tween: index < data.length - 1 && key.tween,
        ease: key.ease,
        bendX: key.bendX,
        bendY: key.bendY,
        curves: key.curves,
        channels: key.channels,
        split: key.split,
        rove: key.rove,
        spin: key.spin,
        visible: true,
      };
      for (const [i, channel] of channels.entries()) {
        target[channel] =
          origin[channel] + (key.values[i] - reference.values[i]);
      }
      for (const k of extras)
        target[k] = (origin[k] ?? 0) + ((key[k] ?? 0) - (reference[k] ?? 0));
      if (key.colorEffect) target.colorEffect = key.colorEffect;
      target.alpha = Math.min(1, Math.max(0, target.alpha));
      keys[key.at] = target;
    }
    const next = Object.keys(p.keys ?? {})
      .map(Number)
      .find((n) => n > last);
    session.root.frames = Math.max(session.root.frames, last);
    replaceFrames(
      p,
      session.frame,
      next ? next - 1 : session.root.frames,
      keys,
    );
  }
  return { motionTransfer, builtInMotion, colorEffectControls, filters };
}
