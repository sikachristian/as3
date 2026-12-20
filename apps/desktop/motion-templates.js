import { pose } from "./player.js";

export function createMotionTemplates(
  session,
  { button, refresh, motionSource, applyMotion },
) {
  // Built-in examples use the same editable motion keys as custom presets.
  // The miniature is independent of playback, history and the document canvas.
  const motionTemplates = {
    "Slide right": {
      1: { visible: true, tween: true, ease: "smooth" },
      24: { visible: true, x: 120 },
    },
    "Arc jump": {
      1: { visible: true, tween: true, bendY: -48 },
      18: { visible: true, x: 96 },
    },
    "Full turn": {
      1: { visible: true, tween: true, ease: "smooth" },
      24: { visible: true, rotation: 360 },
    },
    Pulse: {
      1: { visible: true, tween: true, ease: "out" },
      9: { visible: true, tween: true, scaleX: 1.5, scaleY: 1.5, ease: "in" },
      17: { visible: true },
    },
    "Drop and settle": {
      1: { visible: true, tween: true, ease: "in" },
      12: { visible: true, y: 56, tween: true, ease: "out" },
      17: { visible: true, y: 40, tween: true, ease: "in" },
      22: { visible: true, y: 56 },
    },
  };
  // Template poses are fixed. Keep timing local to the active document.
  const previews = new Map();
  function previewFrames(clip) {
    if (previews.has(clip.keys)) return previews.get(clip.keys);
    const length = Number(Object.keys(clip.keys).at(-1));
    const samples = Array.from({ length }, (_, i) => pose(clip, i + 1));
    const center = (axis) => {
      const values = samples.map((v) => v[axis]);
      return (Math.max(...values) + Math.min(...values)) / 2;
    };
    const x = center("x"),
      y = center("y");
    const frames = samples.map((v) => ({
      transform:
        "translate(" +
        (v.x - x) +
        "px," +
        (v.y - y) +
        "px) rotate(" +
        v.rotation +
        "deg) scale(" +
        v.scaleX +
        "," +
        v.scaleY +
        ")",
    }));
    previews.set(clip.keys, frames);
    return frames;
  }

  function builtInMotion(box, p) {
    const panel = document.createElement("details");
    panel.className = "wide presets";
    panel.setAttribute("aria-label", "Built-in motion");
    const summary = document.createElement("summary");
    summary.textContent = "Built-in motion";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Built-in preset");
    for (const name of Object.keys(motionTemplates))
      select.add(new Option(name, name));
    const preview = document.createElement("div");
    preview.style.cssText =
      "display:grid;place-items:center;height:112px;overflow:hidden;background:#191d25;border-radius:8px";
    const marker = document.createElement("span");
    marker.style.cssText =
      "width:24px;height:24px;border-radius:4px 12px 12px 4px;background:#81e3ce;border-left:6px solid #ffc567";
    const description = document.createElement("small");
    preview.append(marker);
    panel.append(summary, select, preview, description);
    box.append(panel);
    let animation;
    const source = () => ({ keys: motionTemplates[select.value] });
    function play() {
      animation?.cancel();
      const clip = source();
      const frames = previewFrames(clip);
      const length = frames.length;
      description.textContent =
        length + " frames · Shift-click Apply to end at the current position.";
      animation = marker.animate(frames, {
        duration: (1000 * length) / session.scene.fps,
        iterations: Infinity,
      });
    }
    function autoPlay() {
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
      else {
        animation?.cancel();
        description.textContent = Object.keys(source().keys).at(-1) + " frames";
      }
    }
    select.onchange = autoPlay;
    panel.ontoggle = () => {
      if (panel.open) autoPlay();
      else animation?.cancel();
    };
    panel.addEventListener("focusout", (event) => {
      if (!panel.contains(event.relatedTarget)) animation?.pause();
    });
    button(panel, "Preview motion", play);
    button(panel, "Apply motion", (event) => {
      applyMotion(p, motionSource(source()), event);
      refresh();
    });
  }
  return builtInMotion;
}
