import { ComboBox } from "./list-controls.js";
import { applyFrame } from "./clip-timeline.js";
export { frameLabels, sceneList } from "./clip-timeline.js";
export { Rectangle } from "./rectangle.js";
import { BlendMode, MovieClip, broadcastStage, hit } from "./display-list.js";
export {
  BlendMode,
  DisplayObject,
  InteractiveObject,
  DisplayObjectContainer,
  Sprite,
  MovieClip,
  SimpleButton,
  Shape,
} from "./display-list.js";
import { linkDocument } from "./bindings.js";
import { Event } from "./events.js";
import { createPlayerAudio } from "./player-audio.js";
import { attachInput } from "./player-input.js";
import { createTick } from "./player-clock.js";
import { loadImages, projectBitmaps } from "./player-images.js";
export { bitmapSize, projectBitmaps, decodeBitmap } from "./player-images.js";
export {
  EventDispatcher,
  Event,
  KeyboardEvent,
  MouseEvent,
  TimerEvent,
} from "./events.js";
import { simulator } from "./devices.js";
import { placementMatrix, sliceRegions, artwork, maskPath } from "./artwork.js";
export {
  placementMatrix,
  sliceRegions,
  contour,
  shapePolygons,
  gradientAxis,
  brushBoundary,
  probeArtwork,
  paintPath,
  draw,
} from "./artwork.js";
import { drawClassicText } from "./text.js";
export { extendingWidth } from "./text.js";
import { Point } from "./graphics.js";
export {
  GradientType,
  Matrix,
  GraphicsPathCommand,
  GraphicsPathWinding,
  Graphics,
  Point,
} from "./graphics.js";
import { createControls } from "./native-controls.js";
import { createRenderer } from "./renderer.js";
export { Endian, EOFError, ByteArray } from "./bytes.js";
export {
  limitSlide,
  easeAt,
  rotationDistance,
  pose,
  graphicElapsed,
  graphicFrame,
  solveBones,
} from "./motion.js";
export { cueTracks, publishedCues, connectCue } from "./audio-cues.js";

export async function createPlayer({
  container,
  project,
  autoplay = false,
  linearExport = false,
  staticArtwork = false,
  images = new Map(),
}) {
  const { scene, link } = project;
  if (scene.version !== 1) throw Error("Unsupported project version");
  const bitmaps = projectBitmaps(scene.symbols, scene.classicAssets);
  const timers = new Set();
  const loaders = new Set();
  const simulation = simulator(hit);
  let running = false;
  const isRunning = () => running;
  const audio = createPlayerAudio(scene, isRunning);
  // Keep authored placements on their raw constructors. AS3 new expressions
  // receive a constructor that hydrates a fresh tree before returning it.
  const canvas = document.createElement("canvas");
  const Main = linkDocument(
    link,
    canvas,
    timers,
    loaders,
    scene,
    simulation,
    audio.classes,
    (symbol, Type) =>
      new Proxy(Type, {
        construct(Target) {
          const start = clips.length;
          const result = mount(new Target(), { symbol });
          const subtree = clips.splice(start);
          for (const item of subtree.reverse()) item.enter(item._frame);
          return result;
        },
      }),
  );
  const host = document.createElement("div");
  host.style.cssText =
    "position:relative;width:100%;container-type:inline-size;overflow:hidden";
  canvas.style.cssText = "display:block;width:100%";
  const sheet = document.createElement("style");
  sheet.textContent = `
[data-as3-button] {background:var(--up)}
[data-as3-button]:enabled:hover {background:var(--over)}
[data-as3-button]:enabled:active {background:var(--down)}
[data-as3-button]::after {content:"";position:absolute;inset:var(--hit)}
`;
  host.append(canvas, sheet);
  // Keep the drawing backend consistent during repeated frame capture.
  // Chrome can otherwise switch to software rasterization after a few reads.
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  const clips = [];
  const controls = new WeakMap();
  const inputState = { keyPress: null };
  const { peers, mountControl, updateAccess, mountVideoBar, videoBars } =
    createControls({
      scene,
      host,
      controls,
      Event,
      ComboBox,
      paint,
      inputState,
      isRunning,
    });
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Movie stage");
  let dead = false,
    request,
    last,
    elapsed = 0,
    depth = 0;
  await audio.load(host);
  function mount(clip, p) {
    clips.push(clip);
    const def = scene.symbols[p.symbol];
    Object.assign(clip, {
      placement: p,
      tabEnabled: p.tabEnabled ?? clip.tabEnabled,
      tabIndex: p.tabIndex ?? clip.tabIndex,
      tabChildren: p.tabChildren ?? clip.tabChildren,
      blendMode: p.blendMode ?? BlendMode.NORMAL,
      def,
      visible: true,
      x: p.x ?? 0,
      y: p.y ?? 0,
      _frame: p.start ?? 1,
      _fps: scene.fps,
      name: p.name ?? "",
      alpha: p.alpha ?? 1,
      scaleX: p.scaleX ?? 1,
      scaleY: p.scaleY ?? 1,
      rotation: p.rotation ?? 0,
    });
    const { streams, audible } = audio.register(clip, p, def);
    if (autoplay && !p.sync && def.video && p.player) {
      clip.playing = p.player.start !== "paused";
      if (p.player.skin !== "hidden") mountVideoBar(clip, p.player);
    }
    let lastVideoFrame;
    const markers = [...(def.embeddedCues ?? []), ...(p.videoCues ?? [])];
    clip.enter = (target, seek = false) => {
      const frame = target;
      if (!Number.isInteger(frame) || frame < 1 || frame > def.frames)
        throw Error("Unknown frame " + target);
      if (depth >= 64) throw Error("Recursive frame jump");
      // Even a one-frame explicit seek must reposition audio. Only natural
      // playback advances can use the drift tolerance in syncStream.
      if (seek) for (const track of streams) track.from = null;
      clip._frame = frame;
      if (clip._video) {
        clip.bitmap = clip._video[frame - 1];
        if (lastVideoFrame !== frame && markers.length) {
          lastVideoFrame = frame;
          for (const point of markers) {
            if (point.frame !== frame) continue;
            const event = new Event("cuePoint", true);
            event.info = {
              type: "actionscript",
              time: (frame - 1) / scene.fps,
              ...structuredClone(point),
            };
            depth++;
            try {
              clip.dispatchEvent(event);
            } finally {
              depth--;
            }
            if (clip._frame !== frame) return;
          }
        }
      }
      applyFrame(clip, linearExport);
      project.runFrame?.(clip);
      if (
        !def.stateButton &&
        !p.sync &&
        running &&
        audio.active &&
        audible?.[frame]
      )
        for (const cue of [].concat(audible[frame]))
          if (cue.mode !== "stream") audio.playCue(cue);
      if (!p.sync && def.scripts?.[frame]) {
        depth++;
        try {
          clip["frame" + frame]();
        } finally {
          depth--;
        }
      }
    };
    for (const child of def.children ?? []) {
      if (child.name in MovieClip.prototype || Object.hasOwn(clip, child.name))
        throw Error("Reserved instance " + child.name);
      const Type = Main.symbols?.get(child.symbol) ?? MovieClip;
      clip[child.name] = mount(new Type(), child);
      clip.addChild(clip[child.name]);
    }
    for (const child of clip.children)
      if (child.placement.mask)
        child.mask = clip.getChildByName(child.placement.mask);
    mountControl(clip, p, def);
    return clip;
  }
  const root = mount(new Main(), { symbol: scene.root });
  // Classic linkage and loadMovie can use images without a stage placement.
  await loadImages(scene, clips, images, project.initialize && bitmaps);
  root._stage = root;
  const detachSimulation = simulation.attach(root);
  root._pointer = new Point();
  root.stageWidth = scene.width;
  root.stageHeight = scene.height;
  broadcastStage(root, Event.ADDED_TO_STAGE);
  const input = attachInput({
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
  });
  // Attach all named children before running the first frame of any timeline.
  project.initialize?.(root, clips, images, canvas);
  for (const clip of clips.slice().reverse()) clip.enter(clip._frame);
  const renderStage = createRenderer({
    ctx,
    canvas,
    BlendMode,
    placementMatrix,
    sliceRegions,
    artwork,
    drawClassicText,
    maskPath,
    staticArtwork,
    updateControls: input.updateControls,
  });
  function paint() {
    audio.sync(root);
    ctx.clearRect(0, 0, scene.width, scene.height);
    // Plain MovieClip playback has no document class updating native UI.
    // Recheck each frame in case controls were mounted after initialization.
    const canvasOnly =
      linearExport || (Main === MovieClip && host.childElementCount === 2);
    if (!canvasOnly)
      for (const clip of clips)
        if (clip.root !== root) {
          videoBars.get(clip)?.(ctx, false);
          if (clip.button) clip.button.style.display = "none";
          const peer = peers.get(clip);
          if (peer) peer.hidden = true;
        }
    input.detachLists();
    renderStage(root, canvasOnly);
  }
  function resize() {
    const scale = devicePixelRatio;
    canvas.width = scene.width * scale;
    canvas.height = scene.height * scale;
    ctx.scale(scale, scale);
    paint();
  }
  const tick = createTick(root, clips, linearExport, autoplay);
  function loop(now) {
    // Do not subtract elapsed time when resuming in an already active frame.
    now = Math.max(now, last);
    for (const timer of [...timers])
      if (timer.running) timer.advance(now - last);
    elapsed += now - last;
    last = now;
    const step = 1000 / scene.fps;
    for (let i = 0; i < 12 && elapsed >= step; i++) {
      tick();
      elapsed -= step;
    }
    paint();
    request = requestAnimationFrame(loop);
  }
  function schedule() {
    cancelAnimationFrame(request);
    if (running && !document.hidden) {
      last = performance.now();
      request = requestAnimationFrame(loop);
    }
  }
  function play() {
    if (dead) throw Error("Destroyed player");
    running = true;
    audio.resume();
    schedule();
    paint();
  }
  function pause() {
    audio.pause();
    running = false;
    schedule();
    paint();
  }
  function destroy() {
    if (dead) return;
    dead = true;
    detachSimulation();
    timers.clear();
    for (const loader of loaders) loader.close();
    running = false;
    cancelAnimationFrame(request);
    document.removeEventListener("visibilitychange", schedule);
    for (const clip of clips) {
      clip.listeners.clear();
    }
    input.destroy();
    audio.destroy(host);
    host.remove();
  }
  resize();
  container.append(host);
  document.addEventListener("visibilitychange", schedule);
  if (autoplay) play();
  return {
    root,
    play,
    pause,
    resume: play,
    resize,
    setMuted: audio.setMuted,
    redraw: paint,
    destroy,
    step() {
      tick();
      paint();
    },
  };
}
