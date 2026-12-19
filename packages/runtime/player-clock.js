import { EventDispatcher, Event } from "./events.js";

export function createTick(root, clips, linearExport, autoplay) {
  // The editor strips frame scripts for movie and sprite capture. Independent
  // MovieClips keep ticking even when their parent is off the display list.
  const clocks =
    linearExport && clips.filter((c) => c.isPlaying && !c.def.stateButton);
  // Frame events never bubble. Preserve custom dispatch and look up listeners
  // at delivery time because an earlier handler can change later subscriptions.
  function frameEvent(clip, type) {
    if (
      clip.dispatch !== EventDispatcher.prototype.dispatch ||
      clip.listeners.has(type)
    )
      clip.dispatch(new Event(type));
  }
  // Snapshot the tree before dispatch. Handlers can reparent clips or
  // step the player again, so each tick owns its own list.
  function visit(c, active) {
    active.push(c);
    for (const child of c.children) visit(child, active);
  }
  // Hand off the buffer during dispatch. A nested tick must take a fresh
  // snapshot, and the idle player must not retain detached children.
  let spare;
  function tick() {
    if (clocks) {
      for (const clip of clocks)
        clip.enter((clip._frame % clip.totalFrames) + 1);
      return;
    }
    const active = spare ?? [];
    spare = undefined;
    visit(root, active);
    for (const c of active) frameEvent(c, Event.ENTER_FRAME);
    for (const c of active)
      if (c.isPlaying && !c.def.stateButton && c.root === root) {
        if (
          autoplay &&
          c.placement.player &&
          c._frame === c.totalFrames &&
          c.placement.player.start !== "loop"
        ) {
          c.stop();
          c.dispatchEvent(new Event(Event.COMPLETE));
        } else c.enter((c._frame % c.totalFrames) + 1);
      }
    for (const c of active) frameEvent(c, Event.EXIT_FRAME);
    active.length = 0;
    spare = active;
  }
  return tick;
}
