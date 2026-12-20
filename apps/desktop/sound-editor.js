import { cueTracks } from "./player.js";
import { setupSoundEnvelope } from "./sound-envelope.js";
import { setupSoundTracks } from "./sound-tracks.js";
import { setupAudition } from "./sound-audition.js";

export function setupSoundEditor(
  session,
  {
    $,
    clone,
    note,
    current,
    checkpoint,
    serializeProject,
    button,
    refresh,
    stop,
  },
) {
  let pendingSound;
  const pending = () => pendingSound;
  const {
    cuesAt,
    cueAt,
    soundLayer,
    writeCue,
    detachSoundLayer,
    soundUses,
    streamCut,
    finishSound,
  } = setupSoundTracks(session, { $, clone, checkpoint, refresh });
  const { loadEnvelope, resetPoints, cursorTime, draftCue } =
    setupSoundEnvelope(session, {
      $,
      clone,
      button,
      pending,
      cueAt,
      soundLayer,
    });
  const stopAudition = setupAudition(session, {
    $,
    pending,
    draftCue,
    cursorTime,
  });

  function selectSoundTrack() {
    if (pendingSound || !$("sounds").length) return;
    $("sounds").value =
      cueAt(session.frame, soundLayer())?.id ??
      streamCut()?.cue.id ??
      $("sounds").value;
    showAudio($("sounds").value);
  }
  $("soundLayer").onchange = selectSoundTrack;

  let audioRequest,
    rememberedSync = "event";
  function newSoundCue(asset) {
    return {
      mode: session.root.stateButton ? "event" : rememberedSync,
      volume: 1,
      plays: 1,
      start: 0,
      end: asset.duration,
    };
  }
  function putSound(asset, id, target) {
    if (session.root.stateButton && target?.frame === 4)
      return note(
        "Hit defines the pointer area. Use Up, Over or Down for sound.",
      );
    if (target && cueAt(target.frame, target.layer ?? "")) {
      note("This frame already has a cue. Use Audio to replace it.");
      return;
    }
    const existing =
      id ||
      Object.keys(session.scene.sounds ?? {}).find(
        (key) => session.scene.sounds[key].bytes === asset.bytes,
      );
    if (existing && !target)
      return note("This sound is already in the Library.");
    const key = existing ?? crypto.randomUUID();
    checkpoint("Import sound");
    session.scene.sounds ??= {};
    session.scene.sounds[key] ??= asset;
    if (target) {
      session.frame = target.frame;
      session.selected = session.items.findIndex(
        (p) => p.name === target.layer,
      );
      writeCue(session.frame, target.layer ?? "", {
        id: key,
        ...newSoundCue(asset),
        layer: target.layer,
      });
    }
    refresh();
    note(
      target
        ? "Sound placed at frame " + session.frame + "."
        : "Sound added to Library.",
    );
  }
  $("libraryAudio").onclick = () => $("librarySoundFile").click();
  $("librarySoundFile").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    importSound(file, "library");
  };
  const soundType = "application/x-studio-sound";
  $("work").addEventListener("dragover", (e) => {
    if (
      e.dataTransfer.types.some(
        (type) => type === soundType || type === "Files",
      )
    )
      e.preventDefault();
  });
  $("work").addEventListener(
    "drop",
    (e) => {
      const zone = e.target.closest("#surface,#rows,#assets");
      if (!zone || !e.dataTransfer) return;
      const file = e.dataTransfer.files[0];
      const id = e.dataTransfer.getData(soundType);
      if (!file && !Object.hasOwn(session.scene.sounds ?? {}, id)) return;
      e.preventDefault();
      e.stopPropagation();
      stop();
      if (file && !/\.(wav|mp3)$/i.test(file.name))
        return note("Choose a WAV or MP3 sound.");
      const row = e.target.closest(".track");
      const layer = session.items[row?.dataset.index];
      if (layer?.locked) return note("Unlock this layer before adding sound.");
      const cell = e.target.closest(".track > button");
      const target =
        zone.id === "assets"
          ? null
          : {
              frame: cell
                ? Array.from(row.children).indexOf(cell)
                : session.frame,
              layer: layer?.name,
            };
      if (file) importSound(file, "library", target);
      else putSound(session.scene.sounds[id], id, target);
    },
    true,
  );
  function soundOptions() {
    const mode = $("sound-mode").value;
    $("soundLoop").disabled = mode === "stop";
    const looping = $("soundLoop").checked && mode !== "stop";
    $("sound-plays").disabled = looping;
    $("soundExtend").disabled = mode !== "stream" || looping;
  }
  $("sound-mode").onchange = $("soundLoop").onchange = soundOptions;

  function replaceLibrarySound(id, asset) {
    const uses = soundUses(id);
    for (const cue of uses) {
      const length =
        (Math.min(asset.duration, cue.end) - cue.start) * cue.plays;
      if (length <= 0 || (cue.segment && cue.segment[1] > length))
        throw Error("Replacement is too short for an existing trim or split.");
    }
    checkpoint("Replace sound");
    session.scene.sounds[id] = asset;
    for (const cue of uses)
      if (cue.end > asset.duration) cue.end = asset.duration;
    finishSound();
  }
  function showAudio(id) {
    stopAudition();
    const asset = pendingSound ?? session.scene.sounds[id];
    const cue = cueAt(session.frame, soundLayer());
    const config = cue?.id === id ? { ...cue } : newSoundCue(asset);
    if (session.root.stateButton && config.mode === "stream")
      config.mode = "event";
    for (const key of ["mode", "volume", "plays", "start", "end"])
      $("sound-" + key).value = config[key];
    $("sound-guide").checked = !!config.guide;
    $("soundLoop").checked = !!config.loop;
    $("soundExtend").checked = false;
    soundOptions();
    $("sound-pan").value = (config.pan ?? 0) * 100;
    loadEnvelope(config);
    $("soundLibrary").hidden = !id;
    $("soundUses").textContent = "Cue uses · " + soundUses(id).length;
    const split = streamCut()?.cue.id === id;
    const placed = cue?.id === id;
    $("soundPlacement").hidden = !split && !placed;
    $("splitSound").hidden = !split;
    $("moveSound").hidden =
      $("moveSoundFrame").hidden =
      $("removeSound").hidden =
        !placed;
    $("moveSoundFrame").max = session.root.stateButton
      ? 3
      : session.root.frames;
    $("moveSoundFrame").value = session.frame;
    $("soundStatus").textContent =
      asset.name +
      "  ·  " +
      asset.duration.toFixed(2) +
      " s" +
      (config.segment
        ? "  ·  Segment " +
          config.segment.map((t) => +t.toFixed(5)).join("–") +
          " s"
        : "");
    $("assignSound").disabled =
      !!session.root.stateButton && session.frame === 4;
  }
  $("audio").onclick = () => {
    stop();
    $("soundHeading").textContent = session.root.stateButton
      ? "Button sound · " +
        ["", "Up", "Over", "Down", "Hit (silent)"][session.frame]
      : "Frame audio";
    $("sound-mode").querySelector('[value="stream"]').disabled =
      !!session.root.stateButton;
    pendingSound = null;
    $("soundStatus").textContent = "";
    $("wave").getContext("2d").clearRect(0, 0, 512, 100);
    $("assignSound").disabled = true;
    $("soundLibrary").hidden = $("soundPlacement").hidden = true;
    $("soundEnvelope").hidden = true;
    $("sound-effect").value = "none";
    $("sound-pan").value = 0;
    resetPoints();
    $("sounds").replaceChildren();
    for (const [id, data] of Object.entries(session.scene.sounds ?? {}))
      $("sounds").add(new Option(data.name, id));
    const picker = $("soundLayer");
    picker.replaceChildren(new Option("Timeline", ""));
    const tracks = cueTracks(session.root.cues ?? {});
    for (const p of session.items) {
      const option = new Option(p.layerName ?? p.name, p.name);
      option.disabled = !!p.locked;
      picker.add(option);
      tracks.delete(p.name);
    }
    for (const layer of tracks.keys())
      if (layer) picker.add(new Option(layer, layer));
    const first = cuesAt(session.frame)[0]?.layer;
    const target = current()?.name ?? first;
    for (const option of picker.options)
      if (option.value === target && !option.disabled) option.selected = true;
    selectSoundTrack();
    $("soundDialog").showModal();
    $("soundView").scrollLeft = 0;
  };
  $("soundDialog").addEventListener("close", () => {
    audioRequest = null;
  });
  $("sounds").onchange = () => {
    audioRequest = null;
    pendingSound = null;
    showAudio($("sounds").value);
  };
  $("soundFile").onchange = $("replaceSound").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    importSound(file, e.target.id);
  };
  async function importSound(file, action, target) {
    const request = (audioRequest = {});
    const timeline = session.root;
    const replace = action === "replaceSound";
    const id = $("sounds").value;
    try {
      if (
        4 * Math.ceil(file.size / 3) +
          new Blob([serializeProject()]).size -
          (replace ? session.scene.sounds[id].bytes.length : 0) >
        64 * 1024 * 1024
      )
        throw Error("Audio exceeds the local project size limit.");
      const bytes = await file.arrayBuffer();
      const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(
        bytes.slice(0),
      );
      if (request !== audioRequest || timeline !== session.root) return;
      const peaks = Array(128).fill(0);
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) {
          const index = Math.floor((128 * i) / samples.length);
          peaks[index] = Math.max(peaks[index], Math.abs(samples[i]));
        }
      }
      let raw = "";
      for (let i = 0; i < bytes.byteLength; i += 32768)
        raw += String.fromCharCode(
          ...new Uint8Array(bytes.slice(i, i + 32768)),
        );
      const asset = {
        name: file.name,
        duration: buffer.duration,
        peaks,
        bytes: btoa(raw),
      };
      if (action === "library") return putSound(asset, null, target);
      if (replace) return replaceLibrarySound(id, asset);
      pendingSound = asset;
      $("sounds").selectedIndex = -1;
      showAudio("");
    } catch (error) {
      if (request === audioRequest) {
        if (action === "library") note("Sound import failed. " + error.message);
        else $("soundStatus").textContent = "Import failed. " + error.message;
      }
    }
  }
  $("assignSound").onclick = () => {
    const id = pendingSound ? crypto.randomUUID() : $("sounds").value;
    const asset = pendingSound ?? session.scene.sounds[id];
    const cue = draftCue(asset);
    if (!cue) return;
    let last = session.root.frames;
    if (!$("soundExtend").disabled && $("soundExtend").checked) {
      const duration = cue.segment
        ? cue.segment[1] - cue.segment[0]
        : (cue.end - cue.start) * cue.plays;
      last = Math.max(
        last,
        session.frame - 1 + Math.ceil(duration * session.scene.fps - 1e-8),
      );
      if (last > 2000) {
        $("soundStatus").textContent =
          "Stream exceeds the 2,000 frame timeline limit.";
        return;
      }
    }
    if (
      !session.root.stateButton &&
      (cue.mode === "stream" || cue.mode === "event")
    )
      rememberedSync = cue.mode;
    checkpoint("Assign sound");
    session.root.frames = last;
    session.scene.sounds ??= {};
    session.scene.sounds[id] = asset;
    if ($("sound-guide").checked) cue.guide = true;
    writeCue(session.frame, soundLayer(), { id, ...cue });
    session.selected = session.items.findIndex((p) => p.name === soundLayer());
    $("soundDialog").close();
    refresh();
  };
  $("cue").onchange = (e) => {
    checkpoint("Set sound cue");
    writeCue(session.frame, "", +e.target.value);
    note(
      "Sound plays after the first click in Test Movie or the published app.",
    );
    refresh();
  };
  function resetSound() {
    audioRequest = null;
    rememberedSync = "event";
  }

  return {
    cuesAt,
    cueAt,
    writeCue,
    detachSoundLayer,
    soundUses,
    soundType,
    showAudio,
    resetSound,
  };
}
