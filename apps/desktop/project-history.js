import { $ } from "./project-chooser.js";

export function createHistory(
  session,
  { snapshot, restoreSnapshot, choose, button, refresh, stop },
) {
  let past = [],
    future = [];
  const historyPanel = $("historyPanel"),
    historySlider = $("historySlider");
  let undoLimit = 100;
  function updateHistory() {
    $("undo").disabled = !past.length;
    $("redo").disabled = !future.length;
    const steps = $("historySteps");
    steps.replaceChildren();
    if (historyPanel.hidden) return;
    const total = past.length + future.length;
    $("historyCount").textContent = past.length + " / " + total;
    historySlider.max = total;
    historySlider.value = past.length;
    historySlider.disabled = $("historyClear").disabled = !total;
    $("historyConfirm").hidden = true;
    const entries = [
      { step: "First available state" },
      ...past,
      ...future.slice().reverse(),
    ];
    for (const [index, entry] of entries.entries()) {
      const row = button(steps, "", () => jumpHistory(index));
      const label = document.createElement("span");
      label.textContent = entry.step;
      row.append(String(index), label);
      row.title = entry.step;
      if (index === past.length) row.setAttribute("aria-current", "step");
    }
    historySlider.setAttribute(
      "aria-valuetext",
      steps.children[past.length].title,
    );
    centerHistory();
  }
  function centerHistory() {
    const steps = $("historySteps");
    const current = steps.children[past.length];
    if (!current) return;
    steps.scrollTop =
      current.offsetTop -
      steps.offsetTop -
      steps.clientHeight / 2 +
      current.offsetHeight / 2;
  }
  new ResizeObserver(centerHistory).observe($("historySteps"));
  function showHistory(show) {
    historyPanel.hidden = !show;
    $("historyToggle").setAttribute("aria-expanded", show);
    updateHistory();
  }
  $("historyToggle").onclick = () => showHistory(historyPanel.hidden);
  $("historyClose").onclick = () => showHistory(false);
  $("historyClear").onclick = () => {
    $("historyConfirm").hidden = false;
  };
  $("historyCancel").onclick = () => {
    $("historyConfirm").hidden = true;
  };
  $("historyRemove").onclick = () => {
    past = [];
    future = [];
    updateHistory();
  };
  $("historyLimit").onchange = (e) => {
    const input = e.target;
    if (!input.value || !input.checkValidity()) {
      input.value = undoLimit;
      return;
    }
    undoLimit = input.valueAsNumber;
    past = past.slice(-undoLimit);
    future = future.slice(Math.max(0, future.length + past.length - undoLimit));
    updateHistory();
  };
  historySlider.oninput = () => jumpHistory(historySlider.valueAsNumber);
  function jumpHistory(index) {
    const delta = index - past.length;
    if (!delta) return;
    if (delta < 0) history(past, future, -delta);
    else history(future, past, delta);
  }
  function recordStep(before, label) {
    before.step = label + " · Frame " + before.frame;
    past.push(before);
    past = past.slice(-undoLimit);
    future = [];
    updateHistory();
  }
  function checkpoint(label) {
    recordStep(snapshot(), label);
  }
  function history(from, to, count = 1) {
    stop();
    if (session.pen) choose("select");
    // Each label describes a transition. Transfer it with the transition
    // when reversing direction. Only the live state needs a fresh copy.
    let state = snapshot();
    while (count--) {
      const next = from.pop();
      state.step = next.step;
      to.push(state);
      state = next;
    }
    restoreSnapshot(state);

    refresh();
  }
  const undo = () => history(past, future);
  $("undo").onclick = undo;
  $("redo").onclick = () => history(future, past);
  function resetHistory() {
    past = [];
    future = [];
  }
  function canUndo() {
    return past.length > 0;
  }
  function canRedo() {
    return future.length > 0;
  }
  return {
    updateHistory,
    showHistory,
    recordStep,
    checkpoint,
    undo,
    canUndo,
    canRedo,
    resetHistory,
  };
}
