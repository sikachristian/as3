import { ComboBox } from "./list-controls.js";
import { SimpleButton, moveDrag, hit } from "./display-list.js";
import { KeyboardEvent, MouseEvent } from "./events.js";
import { Point } from "./graphics.js";
import { extendingWidth, styleOutput } from "./text.js";
import { filterChain } from "./canvas-filters.js";

export function attachInput({
  root,
  scene,
  container,
  canvas,
  host,
  controls,
  inputState,
  paint,
  isRunning,
  updateAccess,
  videoBars,
  audio,
}) {
  const lists = new Set();
  host.onkeydown = host.onkeyup = (e) => {
    if (!isRunning()) return;
    const event = new KeyboardEvent(
      e.type === "keydown" ? KeyboardEvent.KEY_DOWN : KeyboardEvent.KEY_UP,
      true,
      true,
      e.key.length === 1 ? e.key.charCodeAt(0) : 0,
      e.keyCode,
      e.location,
      e.ctrlKey,
      e.altKey,
      e.shiftKey,
    );
    const target = controls.get(e.target) ?? root;
    if (!target.dispatchEvent(event)) e.preventDefault();
    if (target.def.stateButton && (e.key === " " || e.key === "Enter")) {
      inputState.keyPress =
        e.type === "keydown" && !e.defaultPrevented ? target : null;
      if (e.repeat) e.preventDefault();
    }
    paint();
  };
  let hover = null,
    pressed = null,
    clickOrigin = null;
  function pointer(e, outside = false) {
    if (
      !isRunning() ||
      (e.type === "mouseleave" && host.contains(e.relatedTarget))
    )
      return;
    const rect = canvas.getBoundingClientRect();
    const control = controls.get(e.target);
    if (control?.def.stateButton && e.type === "click") {
      if (control.enabled)
        control.dispatchEvent(new MouseEvent(MouseEvent.CLICK, true));
      paint();
      return;
    }
    const stage = new Point(
      ((e.clientX - rect.left) * scene.width) / rect.width,
      ((e.clientY - rect.top) * scene.height) / rect.height,
    );
    root._pointer = stage;
    // Resolve the final pointer before RELEASE_OUTSIDE listeners can
    // call stopDrag() and retain the previous target.
    if (e.type === "mousemove" || e.type === "mouseup") moveDrag(root, outside);
    const target =
      outside || e.type === "mouseleave"
        ? null
        : (controls.get(e.target) ?? hit(root, stage, true, true) ?? root);
    function emit(node, type, relatedObject = null, bubbles = true) {
      const local = node.globalToLocal(stage);
      const event = new MouseEvent(type, bubbles);
      Object.assign(event, {
        stageX: stage.x,
        stageY: stage.y,
        localX: local.x,
        localY: local.y,
        relatedObject,
        buttonDown: !!e.buttons,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        delta: type === MouseEvent.MOUSE_WHEEL ? -Math.sign(e.deltaY) : 0,
      });
      node.dispatch(event);
    }
    // Canvas clicks share one DOM target even when the pointer crossed
    // display objects. Keep the original AS3 target through mouseup.
    if (e.type === "mousedown") pressed = clickOrigin = target;
    if (e.type === "mouseup" && pressed && target !== pressed)
      emit(pressed, MouseEvent.RELEASE_OUTSIDE);
    if (e.type === "click") {
      const origin = clickOrigin;
      clickOrigin = null;
      if (e.detail && origin && target !== origin) return;
    }
    if (!e.buttons) pressed = null;
    canvas.style.cursor = root._mouseHidden ? "none" :
      (target instanceof SimpleButton ||
        target?.def.stateButton ||
        target?.buttonMode) &&
      target.useHandCursor
        ? "pointer"
        : "default";
    if (hover !== target) {
      const old = hover;
      hover = target;
      const chain = (node) => {
        const result = [];
        for (let n = node; n; n = n.parent) result.push(n);
        return result;
      };
      const from = chain(old),
        to = chain(target);
      if (old) emit(old, MouseEvent.MOUSE_OUT, target);
      for (const node of from)
        if (!to.includes(node)) emit(node, MouseEvent.ROLL_OUT, target, false);
      for (const node of to.reverse())
        if (!from.includes(node)) emit(node, MouseEvent.ROLL_OVER, old, false);
      if (target) emit(target, MouseEvent.MOUSE_OVER, old);
    }
    if (target && (e.type !== "dblclick" || target.doubleClickEnabled))
      emit(
        target,
        {
          mousedown: MouseEvent.MOUSE_DOWN,
          mouseup: MouseEvent.MOUSE_UP,
          mousemove: MouseEvent.MOUSE_MOVE,
          click: MouseEvent.CLICK,
          dblclick: MouseEvent.DOUBLE_CLICK,
          wheel: MouseEvent.MOUSE_WHEEL,
        }[e.type],
      );
    paint();
  }
  function pointerOffStage(e) {
    if (pressed && !host.contains(e.target)) pointer(e, true);
  }
  document.addEventListener("mousemove", pointerOffStage, true);
  document.addEventListener("mouseup", pointerOffStage, true);
  const pointerEvents = [
    "onclick",
    "onmousemove",
    "onmousedown",
    "onmouseup",
    "onmouseleave",
    "ondblclick",
    "onwheel",
  ];
  const surfacesForInput = [
    canvas,
    ...host.querySelectorAll(
      ":is(input,output,button,textarea):not([data-video-controls] *)",
    ),
  ];
  for (const node of surfacesForInput)
    for (const name of pointerEvents) node[name] = pointer;
  // Drawing projects need the full primary touch stroke. A browser's
  // compatibility mouse events otherwise arrive only after a short tap.
  // Leave scrolling, native controls and ordinary mouse input alone elsewhere.
  const touchListeners = new AbortController();
  if (scene.touchDrawing) {
    canvas.style.touchAction = "none";
    const touchMouse = {
      pointerdown: "mousedown",
      pointermove: "mousemove",
      pointerup: "mouseup",
      pointercancel: "mouseup",
    };
    const stroke = (event) => {
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      if (event.type === "pointerdown") {
        event.preventDefault();
        canvas.focus({ preventScroll: true });
      }
      // Touch has implicit pointer capture. End off-canvas strokes through
      // RELEASE_OUTSIDE so a cancelled gesture never becomes a cast.
      const rect = canvas.getBoundingClientRect();
      const { clientX, clientY, buttons } = event;
      const outside =
        event.type === "pointercancel" ||
        clientX < rect.left || clientX > rect.right ||
        clientY < rect.top || clientY > rect.bottom;
      pointer(
        { type: touchMouse[event.type], target: canvas, clientX, clientY, buttons },
        outside,
      );
    };
    for (const type in touchMouse)
      canvas.addEventListener(type, stroke, { signal: touchListeners.signal });
  }
  function updateButton(clip, shown, ctx) {
    const button = clip.button;
    const style = button.style;
    const hidden = !shown || !!clip._wire;
    const disabled = !isRunning() || !clip.enabled;
    if (button.disabled !== disabled) button.disabled = disabled;
    // Hidden timeline buttons can stay off stage for hundreds of frames.
    // Accessibility and enabled state still update above the layout work.
    if (clip.def.button && hidden && button.hidden && style.display === "none")
      return;
    if (button.hidden !== hidden) button.hidden = hidden;
    style.display = hidden ? "none" : "flex";
    if (clip.def.extending && clip._measuredText !== clip.text) {
      clip._measuredText = clip.text;
      clip._fieldWidth = extendingWidth(clip.def, clip.text);
    }
    style.width =
      (100 * (clip._fieldWidth ?? clip.def.w ?? scene.width * 0.22)) /
        scene.width +
      "%";
    style.height =
      (100 * (clip.def.h ?? scene.height * 0.15)) / scene.height + "%";
    style.font =
      (clip.def.weight ?? "600") +
      " " +
      (100 * (clip.def.size ?? 18)) / scene.width +
      "cqw " +
      (clip.def.font ?? "system-ui");
    if (clip.def.field) {
      if (clip.def.field === "output") styleOutput(clip, scene.width);
      style.textAlign = clip.def.align ?? "start";
      style.fontKerning = clip.def.kerning === false ? "none" : "auto";
      style.justifyContent = style.textAlign;
      style.letterSpacing =
        (100 * (clip.def.spacing ?? 0)) / scene.width + "cqw";
    }
    style.borderRadius = (100 * (clip.def.radius ?? 4)) / scene.width + "cqw";
    if (clip.def.button) {
      style.justifyContent = "center";
      style.cursor =
        clip.useHandCursor && clip.enabled ? "pointer" : "default";
    }
    style.alignItems = "center";
    const { a, b, c, d, e, f } = ctx.getTransform(),
      s = devicePixelRatio;
    style.left = (100 * e) / s / scene.width + "%";
    style.top = (100 * f) / s / scene.height + "%";
    style.transformOrigin = "0 0";
    style.transform =
      "matrix(" + [a / s, b / s, c / s, d / s, 0, 0].join(",") + ")";
    style.opacity = ctx.globalAlpha;
    const fx = clip.placement.effect;
    style.filter = fx
      ? filterChain(fx, container.clientWidth / scene.width)
      : "none";
  }
  function updateControls(clip, shown, ctx, render) {
    if (clip instanceof ComboBox && !lists.has(clip)) {
      lists.add(clip);
      host.append(clip.button);
      controls.set(clip.button, clip);
      for (const name of pointerEvents) clip.button[name] = pointer;
    }
    updateAccess(clip, shown, ctx);
    videoBars.get(clip)?.(ctx, shown);
    if (clip.button) updateButton(clip, shown, ctx);
    if (shown && clip instanceof SimpleButton) {
      let visual = clip.upState;
      if (hover === clip && clip.enabled)
        visual = pressed === clip ? clip.downState : clip.overState;
      if (visual && visual !== clip && !visual.parent)
        render(visual, true, ctx);
    }
    if (clip.def.stateButton && clip.parent) {
      const state =
        clip.enabled && inputState.keyPress === clip
          ? 3
          : hover === clip && clip.enabled
            ? pressed === clip
              ? 3
              : 2
            : 1;
      if (clip._frame !== state) clip.enter(state);
      audio.buttonState(clip, state, shown);
    }
  }
  function detachLists() {
    for (const list of lists) {
      if (list.root !== root) {
        list.button.remove();
        lists.delete(list);
        for (const name of pointerEvents) list.button[name] = null;
      }
    }
  }
  function destroy() {
    touchListeners.abort();
    document.removeEventListener("mousemove", pointerOffStage, true);
    document.removeEventListener("mouseup", pointerOffStage, true);
    for (const node of surfacesForInput)
      for (const name of pointerEvents) node[name] = null;
    for (const list of lists)
      for (const name of pointerEvents) list.button[name] = null;
    lists.clear();
    host.onkeydown = host.onkeyup = null;
  }
  return { updateControls, detachLists, destroy };
}
