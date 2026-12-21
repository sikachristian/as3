import { number } from "./classic-library.js";

// Only native controls belonging to this player participate. Script callbacks
// receive the same handles used by frame scripts, never HTML elements.
export function selection({
  root,
  canvas,
  clips,
  resolve,
  wrap,
  path,
  notify,
  initialize,
  table,
}) {
  let focused = null,
    deferred = false;
  function move(target) {
    if (focused === target) return;
    const previous = focused && wrap(focused);
    focused = target;
    const next = target && wrap(target);
    if (previous) notify(previous, "onKillFocus", [next]);
    if (next) notify(next, "onSetFocus", [previous]);
    selection.broadcast("onSetFocus", previous, next);
  }
  const selection = initialize(
    table({
      getFocus: () =>
        focused ? "_level0" + path(focused).replaceAll("/", ".") : null,
      setFocus(value) {
        if (value == null) {
          focused?.button?.blur();
          move(null);
          return true;
        }
        const target = resolve(root, value);
        if (!target || target === root || target.enabled === false)
          return false;
        // Initial frame scripts run before the movie is attached. Apply the
        // final focus request once its native input can actually receive keys.
        if (canvas && !canvas.isConnected) {
          if (!deferred) {
            deferred = true;
            queueMicrotask(() => {
              deferred = false;
              if (canvas.isConnected)
                focused?.button?.focus({ preventScroll: true });
            });
          }
        } else target.button?.focus({ preventScroll: true });
        move(target);
        return true;
      },
      setSelection(begin, end) {
        if (!focused?.setSelection) return;
        const a = Math.max(0, number(begin) | 0),
          b = Math.max(0, number(end) | 0);
        if (b < a && focused.button)
          focused.button.setSelectionRange(b, a, "backward");
        else focused.setSelection(a, b);
      },
      getBeginIndex: () => focused?.selectionBeginIndex ?? -1,
      getEndIndex: () => focused?.selectionEndIndex ?? -1,
      getCaretIndex: () => focused?.caretIndex ?? -1,
    }),
  );
  if (canvas) {
    const target = (node) =>
      (node && clips.find((clip) => clip.button === node)) || null;
    canvas.parentElement.addEventListener("focusin", (e) =>
      move(target(e.target)),
    );
    canvas.parentElement.addEventListener("focusout", (e) =>
      move(target(e.relatedTarget)),
    );
  }
  return selection.result;
}
