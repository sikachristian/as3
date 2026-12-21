// Native elements follow their clip even when its parent is hidden or detached.
export function createControls({
  scene,
  host,
  controls,
  Event,
  ComboBox,
  paint,
  isRunning,
  inputState,
}) {
  // Canvas buttons keep their authored Hit frame for pointer interaction.
  // Native peers supply focus, accessible names and keyboard activation.
  const peers = new WeakMap();

  function expose(clip, p, def) {
    const state = def.stateButton && p.symbol !== scene.root;
    let node = clip.button;
    if (
      !node &&
      (state ||
        def.canvasText ||
        p.accessibleName ||
        p.description ||
        p.tabIndex)
    ) {
      node = document.createElement(state ? "button" : "span");
      node.style.cssText =
        "position:absolute;pointer-events:none;border:0;background:transparent;padding:0;outline-offset:2px";
      if (state) {
        node.onblur = () => {
          inputState.keyPress = null;
          paint();
        };
      } else if (def.canvasText) {
        node.setAttribute("role", "status");
        node.style.color = "transparent";
        node.style.overflow = "hidden";
      } else node.setAttribute("role", "img");
      node.setAttribute("aria-label", p.accessibleName || p.name);
      peers.set(clip, node);
      host.append(node);
    }
    if (!node) return;
    if (p.accessibleName) node.setAttribute("aria-label", p.accessibleName);
    if (p.description) node.setAttribute("aria-description", p.description);
    controls.set(node, clip);
  }
  function accessAttribute(node, key, value) {
    if (value) {
      if (node.getAttribute(key) !== value) node.setAttribute(key, value);
    } else if (node.hasAttribute(key)) node.removeAttribute(key);
  }
  function updateAccess(clip, shown, context) {
    const peer = peers.get(clip);
    const node = peer || clip.button;
    if (!node) return;
    const p = clip.placement;
    const props = clip.accessibilityProperties;
    // Native fields expose their current value independently from their name.
    // Mirror canvas text only on change to avoid repeated announcements.
    if (clip.def.canvasText && node.textContent !== clip.text)
      node.textContent = clip.text;
    const fallback =
      clip instanceof ComboBox
        ? clip.name || "ComboBox"
        : p.accessibleName || clip.def.label || (!clip.def.button && p.name);
    accessAttribute(node, "aria-label", props?.name || fallback);
    accessAttribute(
      node,
      "aria-description",
      props?.description || p.description,
    );
    let excluded = p.decorative || props?.silent;
    let skip = !clip.tabEnabled || clip.def.field === "output";
    for (let parent = clip.parent; parent; parent = parent.parent) {
      const ancestor = parent.placement;
      if (!parent.tabChildren) skip = true;
      if (
        ancestor.decorative ||
        ancestor.hideChildren ||
        parent.accessibilityProperties?.silent ||
        parent.accessibilityProperties?.forceSimple ||
        parent.def.stateButton
      )
        excluded = true;
    }
    const tabIndex =
      excluded || skip
        ? -1
        : clip.tabIndex > 0
          ? clip.tabIndex
          : node.tagName === "BUTTON" ||
              node.tagName === "SELECT" ||
              clip.def.field === "input"
            ? 0
            : -1;
    if (node.tabIndex !== tabIndex) node.tabIndex = tabIndex;
    accessAttribute(node, "aria-hidden", excluded && "true");
    if (!peer) return;
    const hidden = !shown || !!excluded || !isRunning();
    if (node.hidden !== hidden) node.hidden = hidden;
    if (node.disabled !== !clip.enabled) node.disabled = !clip.enabled;
    const { a, b, c, d, e, f } = context.getTransform();
    const scale = devicePixelRatio;
    const { w = 1, h = 1, left = 0, top = 0 } = clip.def;
    node.style.width = (100 * w) / scene.width + "%";
    node.style.height = (100 * h) / scene.height + "%";
    node.style.left =
      (100 * (e + a * left + c * top)) / scale / scene.width + "%";
    node.style.top =
      (100 * (f + b * left + d * top)) / scale / scene.height + "%";
    node.style.transformOrigin = "0 0";
    node.style.transform =
      "matrix(" +
      [a / scale, b / scale, c / scale, d / scale, 0, 0].join(",") +
      ")";
  }
  // Published playback chrome stays outside the canvas and rendered movies.
  const videoBars = new Map();
  function mountVideoBar(clip, settings) {
    const bar = document.createElement("div");
    const dark = settings.skin === "dark";
    bar.dataset.videoControls = "";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Video controls · " + clip.name);
    bar.style.cssText =
      "position:absolute;display:flex;align-items:center;box-sizing:border-box;transform-origin:0 0;gap:3px;padding:2px;color:" +
      (dark ? "#fff;background:#101319e6" : "#141921;background:#fffffff0");
    const toggle = document.createElement("button");
    toggle.style.cssText =
      "padding:0;border:0;background:transparent;color:inherit;cursor:pointer;flex:none";
    const seek = document.createElement("input");
    seek.type = "range";
    seek.min = 1;
    seek.max = clip.totalFrames;
    seek.setAttribute("aria-label", "Seek video");
    seek.style.cssText = "min-width:0;flex:1;cursor:pointer;margin:0";
    bar.append(toggle, seek);
    host.append(bar);
    toggle.onclick = () => {
      if (clip.isPlaying) clip.stop();
      else if (clip._frame === clip.totalFrames) clip.gotoAndPlay(1);
      else clip.play();
      paint();
    };
    seek.oninput = () => {
      clip.enter(seek.valueAsNumber, true);
      paint();
    };
    const h = Math.min(32, clip.def.h);
    videoBars.set(clip, (ctx, shown) => {
      bar.style.display = shown ? "flex" : "none";
      if (!shown) return;
      const s = devicePixelRatio;
      const { a, b, c, d, e, f } = ctx
        .getTransform()
        .translate(0, clip.def.h - h);
      bar.style.transform =
        "matrix(" + [a / s, b / s, c / s, d / s, 0, 0].join(",") + ")";
      bar.style.left = (100 * e) / s / scene.width + "%";
      bar.style.top = (100 * f) / s / scene.height + "%";
      bar.style.width = (100 * clip.def.w) / scene.width + "%";
      bar.style.height = (100 * h) / scene.height + "%";
      bar.style.opacity = ctx.globalAlpha;
      toggle.style.width = (85 * h) / scene.width + "cqw";
      toggle.style.fontSize = (50 * h) / scene.width + "cqw";
      toggle.disabled = seek.disabled = !isRunning();
      toggle.textContent = clip.isPlaying ? "Ⅱ" : "▶";
      toggle.setAttribute(
        "aria-label",
        clip.isPlaying ? "Pause video" : "Play video",
      );
      seek.value = clip._frame;
      seek.setAttribute(
        "aria-valuetext",
        "Frame " + clip._frame + " of " + clip.totalFrames,
      );
    });
  }
  function mountControl(clip, p, def) {
    if (def.textRuns) clip._textRuns = def.textRuns;
    if (def.canvasText) clip.text = def.text;
    else if (def.field) {
      const input = def.field === "input";
      const element = document.createElement(
        input
          ? def.mode === "multiline" || def.mode === "nowrap"
            ? "textarea"
            : "input"
          : "output",
      );
      element.setAttribute("aria-label", def.label ?? p.name);
      element.value = def.text;
      element.dir = def.direction ?? "auto";
      if (def.mode === "nowrap") element.wrap = "off";

      if (input) {
        if (def.mode === "password") element.type = "password";
        if (def.maxChars) element.maxLength = def.maxChars;
        element.oninput = () =>
          clip.dispatchEvent(new Event(Event.CHANGE, true));
        clip.setSelection = (start, end) =>
          element.setSelectionRange(start, end);
        clip.replaceSelectedText = (text) =>
          element.setRangeText(
            text,
            element.selectionStart,
            element.selectionEnd,
            "end",
          );
        Object.defineProperties(clip, {
          selectionBeginIndex: { get: () => element.selectionStart },
          selectionEndIndex: { get: () => element.selectionEnd },
          caretIndex: {
            get: () =>
              element.selectionDirection === "backward"
                ? element.selectionStart
                : element.selectionEnd,
          },
        });
      }
      clip.appendText = (text) => (element.value += text);
      Object.defineProperty(clip, "length", {
        get: () => element.value.length,
      });
      element.style.cssText =
        "position:absolute;display:flex;align-items:center;box-sizing:border-box;white-space:pre-wrap;overflow:hidden;border:0;padding:" +
        (input ? "0 1em" : "0");
      element.style.resize = "none";
      if (!input)
        element.style.userSelect = def.selectable === false ? "none" : "text";
      if (def.extending || def.mode === "nowrap")
        element.style.whiteSpace = "pre";
      element.style.overflowWrap = "anywhere";
      element.style.backgroundColor = def.fill ?? "transparent";
      element.style.color = def.ink ?? "#fff";
      Object.defineProperty(clip, "text", {
        get: () => element.value,
        set: (value) => (element.value = value),
      });
      clip.button = element;
      host.append(element);
    }
    if (def.button) {
      const button = document.createElement("button");
      button.textContent = def.button;
      button.style.cssText =
        "position:absolute;width:22%;height:15%;font:600 1rem monospace;border:0;color:#122633;cursor:pointer";
      button.dataset.as3Button = "";
      button.style.setProperty("--up", def.fill ?? "#ffb947");
      button.style.setProperty("--over", def.over ?? "#ffcc77");
      button.style.setProperty("--down", def.down ?? "#d68d22");
      button.style.setProperty(
        "--hit",
        (-100 * Math.max(0, def.hit ?? 0)) / scene.width + "cqw",
      );
      button.style.color = def.ink ?? "#122633";
      clip.button = button;
      host.append(button);
    }
    expose(clip, p, def);
  }
  return { peers, mountControl, updateAccess, mountVideoBar, videoBars };
}
