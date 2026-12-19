import { ComboBox } from "./list-controls.js";
import { applyFrame } from "./clip-timeline.js";
export { frameLabels, sceneList } from "./clip-timeline.js";
export { Rectangle } from "./rectangle.js";
import {
  BlendMode,
  MovieClip,
  SimpleButton,
  moveDrag,
  broadcastStage,
  hit,
} from "./display-list.js";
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
import { EventDispatcher, Event, KeyboardEvent, MouseEvent } from "./events.js";
export {
  EventDispatcher,
  Event,
  KeyboardEvent,
  MouseEvent,
  TimerEvent,
} from "./events.js";
import { soundClasses } from "./sound.js";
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
import { extendingWidth, drawClassicText } from "./text.js";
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
import { filterChain } from "./canvas-filters.js";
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
import { cueTracks, publishedCues, connectCue } from "./audio-cues.js";
export { cueTracks, publishedCues, connectCue };

export function decodeBitmap(encoded) {
  return createImageBitmap(
    new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
  );
}
// Legacy timelines store a number or object directly at each frame.
// Only simultaneous cues need an array. A stream ends at the next key on
// its own layer, independent of keys on other layers of the same clip.
export async function createPlayer({
  container,
  project,
  autoplay = false,
  linearExport = false,
  images = new Map(),
}) {
  const { scene, link } = project;
  if (scene.version !== 1) throw Error("Unsupported project version");
  const timers = new Set();
  const loaders = new Set();
  const simulation = simulator(hit);
  const streamBuffers = new Map();
  const buffers = new Map(),
    channels = new Set();
  // Keep authored placements on their raw constructors. AS3 new expressions
  // receive a constructor that hydrates a fresh tree before returning it.
  const Main = linkDocument(
    link,
    timers,
    loaders,
    scene,
    simulation,
    soundClasses(scene, buffers, channels, audioOutput),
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
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%";
  const sheet = document.createElement("style");
  sheet.textContent = `
[data-as3-button] {background:var(--up)}
[data-as3-button]:enabled:hover {background:var(--over)}
[data-as3-button]:enabled:active {background:var(--down)}
[data-as3-button]::after {content:"";position:absolute;inset:var(--hit)}
`;
  host.append(canvas, sheet);
  const ctx = canvas.getContext("2d");
  const clips = [];
  const controls = new WeakMap();
  const inputState = { keyPress: null };
  const lists = new Set();
  const { peers, mountControl, updateAccess, mountVideoBar, videoBars } =
    createControls({
      scene,
      host,
      controls,
      Event,
      ComboBox,
      paint,
      inputState,
      isRunning: () => running,
    });
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Movie stage");
  let running = false,
    dead = false,
    request,
    last,
    elapsed = 0,
    depth = 0;
  let sound,
    pendingResume,
    pendingPause,
    volume,
    muted = false;
  function setMuted(value) {
    muted = value;
    if (volume) volume.gain.value = muted ? 0 : 1;
  }
  function audioOutput() {
    if (!sound) {
      sound = new AudioContext();
      volume = sound.createGain();
      volume.connect(sound.destination);
      setMuted(muted);
      pendingResume = sound.resume();
    }
    return volume;
  }
  function unlock() {
    if (running && sound) pendingResume = sound.resume();
    if (Object.values(scene.symbols).some((data) => data.cues)) audioOutput();
  }
  host.addEventListener("click", unlock, true);
  const voices = new Map();
  function decodeSound(encoded) {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer);
  }
  for (const [id, data] of Object.entries(scene.sounds ?? {})) {
    buffers.set(id, await decodeSound(data.bytes));
    if (data.streamBytes)
      streamBuffers.set(id, await decodeSound(data.streamBytes));
    voices.set(id, new Set());
  }
  function playCue(cue) {
    if (typeof cue === "number") return chime(cue);
    const active = voices.get(cue.id);
    if (cue.mode === "stop") {
      for (const source of active) source.stop();
      active.clear();
      return;
    }
    if (cue.mode === "start" && active.size) return;
    startVoice(
      cue,
      0,
      cue.loop ? undefined : (cue.end - cue.start) * cue.plays,
    );
  }
  function startVoice(cue, offset, duration) {
    const active = voices.get(cue.id);
    const source = sound.createBufferSource();
    source.buffer =
      cue.mode === "stream" && streamBuffers.has(cue.id)
        ? streamBuffers.get(cue.id)
        : buffers.get(cue.id);
    source.loop = !!cue.loop || cue.plays > 1;
    source.loopStart = cue.start;
    source.loopEnd = cue.end;
    connectCue(source, volume, cue, sound.currentTime, offset);
    active.add(source);
    source.onended = () => active.delete(source);
    source.start(0, cue.start + (offset % (cue.end - cue.start)), duration);
    return source;
  }
  // A stream belongs to a clip and spans the interval up to its next cue.
  // Seek into the trimmed region on entry, including after a wrap or jump.
  const streaming = [];
  const buttonSounds = new WeakMap();
  function syncStream(track) {
    const { clip, times, voice } = track;
    const frame = clip._frame;
    const from = times.findLast((n) => n <= frame);
    const cue = track.cues[from];
    const playing =
      clip.isPlaying && clip.root === root && cue?.mode === "stream";
    const offset = (frame - from) / scene.fps;
    if (voice) {
      const drift = Math.abs(sound.currentTime - track.epoch - offset);
      if (
        playing &&
        from === track.from &&
        frame >= track.frame &&
        drift < 1.25 / scene.fps + 0.06
      ) {
        track.frame = frame;
        return;
      }
      if (voices.get(track.id).delete(voice)) voice.stop();
      track.voice = null;
    }
    if (!playing) return;
    const end = times.find((n) => n > from) ?? clip.totalFrames + 1;
    // Segment positions are seconds across the original trimmed repeats.
    // Keep the stream clock local, but seek the source and envelope together.
    const [begin, finish] = cue.segment ?? [
      0,
      cue.loop ? Infinity : (cue.end - cue.start) * cue.plays,
    ];
    const duration =
      Math.min((end - from) / scene.fps, finish - begin) - offset;
    if (duration <= 0) return;
    track.id = cue.id;
    track.voice = startVoice(cue, begin + offset, duration);
    track.frame = frame;
    track.from = from;
    track.epoch = sound.currentTime - offset;
  }

  function chime(hz) {
    const tone = sound.createOscillator(),
      gain = sound.createGain(),
      t = sound.currentTime;
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    tone.connect(gain).connect(volume);
    tone.start(t);
    tone.stop(t + 0.56);
  }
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
    const streams = [];
    const audible = def.cues && publishedCues(def);
    if (def.stateButton && audible)
      buttonSounds.set(clip, { cues: audible, state: 1 });
    else if (!p.sync && audible)
      for (const cues of cueTracks(audible).values()) {
        if (!Object.values(cues).some((cue) => cue.mode === "stream")) continue;
        const track = { clip, cues, times: Object.keys(cues).map(Number) };
        streams.push(track);
        streaming.push(track);
      }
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
      if (!def.stateButton && !p.sync && sound && running && audible?.[frame])
        for (const cue of [].concat(audible[frame]))
          if (cue.mode !== "stream") playCue(cue);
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
  for (const clip of clips) {
    const source = scene.symbols[clip.placement.ik?.skin?.source];
    if (source) {
      if (source.bitmap) {
        if (!images.has(source.bitmap))
          images.set(source.bitmap, await decodeBitmap(source.bitmap));
        clip._texture = images.get(source.bitmap);
      } else {
        const texture = new OffscreenCanvas(
          Math.ceil(source.w),
          Math.ceil(source.h),
        );
        const g = texture.getContext("2d");
        g.translate(-(source.left ?? 0), -(source.top ?? 0));
        artwork(g, { def: source });
        clip._texture = texture;
      }
    }
    if (clip.def.video) {
      clip._video = [];
      for (const data of clip.def.video) {
        if (!images.has(data)) images.set(data, await decodeBitmap(data));
        clip._video.push(images.get(data));
      }
    }
    const key = clip.def.bitmapFill
      ? scene.symbols[clip.def.bitmapFill.source].bitmap
      : clip.def.bitmap;
    if (key) {
      if (!images.has(key)) images.set(key, await decodeBitmap(key));
      if (clip.def.bitmapFill) clip._tile = images.get(key);
      else clip.bitmap = images.get(key);
    }
  }
  root._stage = root;
  const detachSimulation = simulation.attach(root);
  root._pointer = new Point();
  root.stageWidth = scene.width;
  root.stageHeight = scene.height;
  broadcastStage(root, Event.ADDED_TO_STAGE);
  host.onkeydown = host.onkeyup = (e) => {
    if (!running) return;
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
    if (!running || (e.type === "mouseleave" && host.contains(e.relatedTarget)))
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
    canvas.style.cursor =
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
  // Attach all named children before running the first frame of any timeline.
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
    updateControls,
  });
  function updateControls(clip, shown, ctx, render) {
    if (clip instanceof ComboBox && !lists.has(clip)) {
      lists.add(clip);
      host.append(clip.button);
      controls.set(clip.button, clip);
      for (const name of pointerEvents) clip.button[name] = pointer;
    }
    updateAccess(clip, shown, ctx);
    videoBars.get(clip)?.(ctx, shown);
    if (clip.button) {
      const style = clip.button.style;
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
        style.textAlign = clip.def.align ?? "start";
        style.fontKerning = clip.def.kerning === false ? "none" : "auto";
        style.justifyContent = style.textAlign;
        style.letterSpacing =
          (100 * (clip.def.spacing ?? 0)) / scene.width + "cqw";
      }
      style.borderRadius = (100 * (clip.def.radius ?? 4)) / scene.width + "cqw";
      style.display = shown && !clip._wire ? "flex" : "none";
      if (clip.def.button) {
        style.justifyContent = "center";
        style.cursor =
          clip.useHandCursor && clip.enabled ? "pointer" : "default";
      }
      style.alignItems = "center";
      clip.button.hidden = !shown || !!clip._wire;
      clip.button.disabled = !running || !clip.enabled;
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
      // Keep the interaction state separate from script seeks, parent
      // sync and frame-4 Hit probes. Legacy Stream cues on a button play
      // as events because the states have no independent playback clock.
      const button = buttonSounds.get(clip);
      if (button && button.state !== state) {
        button.state = state;
        const value = button.cues[state];
        if (
          value &&
          running &&
          shown &&
          clip.enabled &&
          (sound || navigator.userActivation.hasBeenActive)
        ) {
          audioOutput();
          for (const cue of [].concat(value)) playCue(cue);
        }
      }
    }
  }
  function paint() {
    if (sound && running) for (const track of streaming) syncStream(track);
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
    for (const list of lists) {
      if (list.root !== root) {
        list.button.remove();
        lists.delete(list);
        for (const name of pointerEvents) list.button[name] = null;
      }
    }
    renderStage(root, canvasOnly);
  }
  function resize() {
    const scale = devicePixelRatio;
    canvas.width = scene.width * scale;
    canvas.height = scene.height * scale;
    ctx.scale(scale, scale);
    paint();
  }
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
  function tick() {
    if (clocks) {
      for (const clip of clocks)
        clip.enter((clip._frame % clip.totalFrames) + 1);
      return;
    }
    const active = [];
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
  }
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
    pendingResume = sound?.resume();
    schedule();
    paint();
  }
  function pause() {
    pendingPause = sound?.suspend();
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
    for (const channel of channels) channel.stop();
    running = false;
    cancelAnimationFrame(request);
    document.removeEventListener("visibilitychange", schedule);
    document.removeEventListener("mousemove", pointerOffStage, true);
    document.removeEventListener("mouseup", pointerOffStage, true);
    for (const clip of clips) {
      clip.listeners.clear();
    }
    for (const node of surfacesForInput)
      for (const name of pointerEvents) node[name] = null;
    for (const list of lists)
      for (const name of pointerEvents) list.button[name] = null;
    lists.clear();
    host.onkeydown = host.onkeyup = null;
    host.removeEventListener("click", unlock, true);
    // Closing the context can reject a pending transport change. Settle
    // these promises during teardown, including an immediate pause/resume.
    Promise.allSettled([pendingPause, pendingResume]);
    sound?.close();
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
    setMuted,
    redraw: paint,
    destroy,
    step() {
      tick();
      paint();
    },
  };
}
