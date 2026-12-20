import { mixTimeline } from "./movie-audio.js";
import { createPlayer } from "./player.js";
import { $, note } from "./project-chooser.js";

export function createTransport(
  session,
  {
    canvasScene,
    paint,
    button,
    refresh,
    transportMenu,
    showContext,
    stopScrubbing,
    movePlayhead,
    refreshPlayhead,
  },
) {
  let timer;
  let previewAudio,
    realTimePreview = false;
  async function previewButtons() {
    stop();
    const copy = canvasScene(true);
    copy.sounds = session.scene.sounds;
    // A library button may not yet have a placement. Give it its own
    // temporary stage so its Hit frame and state transitions are active.
    if (session.root.stateButton) {
      copy.root = crypto.randomUUID();
      copy.symbols[copy.root] = {
        frames: 1,
        children: [
          {
            name: "sampleButton",
            symbol: session.path.at(-1),
            x: session.scene.width / 2,
            y: session.scene.height / 2,
          },
        ],
      };
    }
    const dialog = $("buttonPreview");
    const closed = new Promise((resolve) => (dialog.onclose = resolve));
    dialog.showModal();
    try {
      const player = await createPlayer({
        container: $("buttonStage"),
        images: session.images,
        project: { scene: copy, link: ({ flash }) => flash.display.MovieClip },
      });
      player.setMuted(session.previewMuted);
      player.play();
      await closed;
      player.destroy();
    } catch (error) {
      dialog.close();
      note("Button preview failed. " + error.message);
    }
  }
  function controlPlayback(command) {
    if (command === "buttons") return previewButtons();
    if (command === "once") return playTimeline(true);
    if (command === "clock") {
      stop();
      realTimePreview = !realTimePreview;
      return;
    }
    if (command === "scrub") {
      session.scrubEnabled = !session.scrubEnabled;
      stopScrubbing();
      return;
    }
    if (command === "mute") {
      stopScrubbing();
      session.previewMuted = !session.previewMuted;
      if (session.previewMuted) {
        previewAudio?.context.close();
        previewAudio = null;
      } else if (timer) startPreviewAudio();
      return;
    }
    stop();
    session.frame = Math.max(
      1,
      Math.min(
        session.root.frames,
        {
          rewind: 1,
          last: session.root.frames,
          back: session.frame - 1,
          forward: session.frame + 1,
        }[command],
      ),
    );
    refreshPlayhead();
  }
  for (const item of document.querySelectorAll("[data-playback]"))
    item.onclick = () => controlPlayback(item.dataset.playback);
  $("play").oncontextmenu = $("playbackOptions").onclick = (event) => {
    transportMenu.replaceChildren();
    for (const [id, label] of Object.entries({
      once: timer ? "Pause" : "Play once · Enter",
      buttons: "Preview buttons…",
      rewind: "Rewind · Home",
      back: "Step backward · ,",
      forward: "Step forward · .",
      last: "Go to end · End",
      clock: realTimePreview ? "Show every frame" : "Keep real time",
      scrub: session.scrubEnabled
        ? "Disable sound scrubbing"
        : "Enable sound scrubbing",
      mute: session.previewMuted ? "Unmute preview" : "Mute preview",
    }))
      button(transportMenu, label, () => {
        transportMenu.close();
        controlPlayback(id);
      });
    showContext(transportMenu, event);
  };
  function syncPreviewAudio() {
    if (!previewAudio?.mix) return;
    const { context, mix, voice, epoch } = previewAudio;
    const position = (session.frame - 1) / session.scene.fps;
    const previous = previewAudio.position;
    previewAudio.position = position;
    if (
      voice &&
      position > previous &&
      Math.abs(context.currentTime - epoch - position) < 0.08
    )
      return;
    voice?.stop();
    const source = context.createBufferSource();
    source.buffer = mix;
    source.connect(context.destination);
    source.start(0, position);
    previewAudio.voice = source;
    previewAudio.epoch = context.currentTime - position;
  }
  async function startPreviewAudio() {
    if (
      session.previewMuted ||
      !Object.values(session.scene.symbols).some(
        (def) => Object.keys(def.cues ?? {}).length,
      )
    )
      return;
    const current = (previewAudio = { context: new AudioContext() });
    try {
      await current.context.resume();
      current.mix = await mixTimeline({
        ...session.scene,
        root: session.path.at(-1),
      });
      if (previewAudio === current) syncPreviewAudio();
    } catch (error) {
      if (previewAudio === current)
        note("Audio preview failed. " + error.message);
    }
  }

  // Loop marks are authoring state only. They never change published timing.

  function setPlaybackRange(range) {
    session.playbackRange = range;
    $("loopFrames").setAttribute("aria-pressed", String(!!range));
    $("loopFrames").title = range
      ? "Loop " + range.join("–") + " · Drag the end markers to adjust"
      : "Loop selected frames or the entire timeline";
  }
  $("loopFrames").onclick = () => {
    stop();
    const limits =
      session.keySelection.length > 1
        ? [Math.min(...session.keySelection), Math.max(...session.keySelection)]
        : [1, session.root.frames];
    setPlaybackRange(session.playbackRange ? null : limits);
    paint();
  };
  function nextPlaybackFrame(steps) {
    const [a, b] = session.playbackRange ?? [1, session.root.frames];
    const offset =
      session.frame < a || session.frame > b ? -1 : session.frame - a;
    return a + ((offset + steps) % (b - a + 1));
  }
  function stop() {
    stopScrubbing();
    previewAudio?.context.close();
    previewAudio = null;
    clearInterval(timer);
    timer = null;
    $("play").title = "Play continuously · Enter plays once";
    $("play").textContent = "▶ Play";
  }
  $("play").onclick = () => playTimeline(false);
  function playTimeline(once) {
    if (timer) {
      stop();
      refresh();
      return;
    }
    const [first, last] = session.playbackRange ?? [1, session.root.frames];
    if (once && (session.frame >= last || session.frame < first)) {
      session.frame = first;
      refreshPlayhead();
    }
    $("play").title = "Pause playback";
    $("play").textContent = "Ⅱ Pause";
    startPreviewAudio();
    const origin = performance.now();
    let elapsed = 0;
    timer = setInterval(
      () => {
        // Preserve the fractional part of the frame period. A blocked main
        // thread can skip paints without pushing later sound cues off time.
        const tick = realTimePreview
          ? Math.floor(
              ((performance.now() - origin) * session.scene.fps) / 1000,
            )
          : elapsed + 1;
        if (tick <= elapsed) return;
        const steps = tick - elapsed;
        elapsed = tick;
        if (once && session.frame + steps > last) {
          session.frame = last;
          stop();
          refreshPlayhead();
          return;
        }
        session.frame = nextPlaybackFrame(steps);
        syncPreviewAudio();
        $("frame").value = session.frame;
        paint(true);
        movePlayhead();
      },
      realTimePreview ? 500 / session.scene.fps : 1000 / session.scene.fps,
    );
  }
  return { controlPlayback, setPlaybackRange, stop };
}
