import { connectCue, cueTracks } from "./player.js";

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
  const soundEffects = {
    none: [
      [0, 1, 1],
      [1, 1, 1],
    ],
    left: [
      [0, 1, 0],
      [1, 1, 0],
    ],
    right: [
      [0, 0, 1],
      [1, 0, 1],
    ],
    ltr: [
      [0, 1, 0],
      [1, 0, 1],
    ],
    rtl: [
      [0, 0, 1],
      [1, 1, 0],
    ],
    in: [
      [0, 0, 0],
      [1, 1, 1],
    ],
    out: [
      [0, 1, 1],
      [1, 0, 0],
    ],
  };
  let soundPoints = soundEffects.none;
  let soundZoom = 1,
    soundUnit = 1,
    audition;
  function trimSeconds(key) {
    return +$("sound-" + key).value / soundUnit;
  }
  // Studio decodes and mixes on a 44.1 kHz timeline. Samples refer to
  // that grid, even when a file was recorded at another sample rate.
  const mixRate = 44100;
  const cursor = $("soundCursor");
  function snapSound(seconds) {
    const mode = $("soundSnap").value;
    const rate = mode === "frame" ? session.scene.fps : mixRate;
    return mode === "free" ? seconds : Math.round(seconds * rate) / rate;
  }
  function cursorTime() {
    return cursor.value === ""
      ? null
      : snapSound(cursor.valueAsNumber / soundUnit);
  }
  function positionSound(seconds) {
    cursor.value = seconds === null ? "" : +(seconds * soundUnit).toFixed(9);
    paintEnvelope();
  }
  cursor.oninput = paintEnvelope;
  cursor.onchange = $("soundSnap").onchange = () => positionSound(cursorTime());
  $("soundRuler").onclick = (event) => {
    const box = $("soundRuler").getBoundingClientRect();
    const asset = pendingSound ?? session.scene.sounds[$("sounds").value];
    positionSound(
      snapSound(((event.clientX - box.left) * asset.duration) / box.width),
    );
  };
  function soundTime(unit) {
    const start = trimSeconds("start"),
      end = trimSeconds("end"),
      seek = cursorTime();
    soundUnit = { Seconds: 1, Frames: session.scene.fps, Samples: mixRate }[
      unit
    ];
    const suffix = { Seconds: "s", Frames: "fr", Samples: "samples" }[unit];
    $("sound-start").value = start * soundUnit;
    $("sound-end").value = end * soundUnit;
    for (const name of ["Seconds", "Frames", "Samples"])
      $("sound" + name).setAttribute("aria-pressed", String(name === unit));
    $("soundIn").textContent = "Trim start (" + suffix + ")";
    $("soundOut").textContent = "Trim end (" + suffix + ")";
    $("soundSeek").textContent = "Play from (" + suffix + ")";
    cursor.step = unit === "Seconds" ? "0.001" : "1";
    positionSound(seek);
  }
  function zoomSound(factor) {
    const viewport = $("soundView");
    const center = viewport.scrollLeft + viewport.clientWidth / 2;
    soundZoom *= factor;
    paintEnvelope();
    viewport.scrollLeft = center * factor - viewport.clientWidth / 2;
  }
  for (const unit of ["Seconds", "Frames", "Samples"])
    $("sound" + unit).onclick = () => soundTime(unit);
  $("soundZoomIn").onclick = () => zoomSound(2);
  $("soundZoomOut").onclick = () => zoomSound(0.5);

  function paintEnvelope() {
    const asset = pendingSound ?? session.scene.sounds?.[$("sounds").value];
    if (!asset) return;
    $("soundScale").style.width = soundZoom * 100 + "%";
    $("soundZoomOut").disabled = soundZoom === 1;
    $("soundZoomIn").disabled = soundZoom === 8;
    const ticks = soundZoom * 4;
    $("soundRuler").replaceChildren(
      ...Array.from({ length: ticks + 1 }, (_, i) => {
        const mark = document.createElement("span");
        mark.textContent = String(
          +((i / ticks) * asset.duration * soundUnit).toFixed(3),
        );
        return mark;
      }),
    );
    const width = 512 * soundZoom;
    $("wave").width = width;
    const ctx = $("wave").getContext("2d");
    ctx.fillStyle = "#7fe7da70";
    const step = width / asset.peaks.length;
    asset.peaks.forEach((v, i) =>
      ctx.fillRect(i * step, 50 - 49 * v, step - 1, Math.max(1, 98 * v)),
    );
    const left = (width * trimSeconds("start")) / asset.duration;
    const right = (width * trimSeconds("end")) / asset.duration;
    ctx.fillStyle = "#0009";
    ctx.fillRect(0, 0, left, 100);
    ctx.fillRect(right, 0, width, 100);
    ctx.fillRect(0, 42, width, 16);
    ctx.fillStyle = "#eef3f8";
    for (const edge of [left, right]) {
      ctx.fillRect(edge - 1, 0, 2, 100);
      ctx.fillRect(Math.max(0, Math.min(width - 10, edge - 5)), 44, 10, 12);
    }
    const pan = +$("sound-pan").value / 100;
    for (const index of [1, 2]) {
      const color = index === 1 ? "#ffb863" : "#c3a6ff";
      const level = Math.min(1, 1 + (index === 1 ? -pan : pan));
      const x = (p) => left + (right - left) * p[0];
      // The handles always represent the editable gain. The dotted trace
      // shows attenuation from the pan control even for a fully muted side.
      const y = (p, gain) =>
        index === 1 ? 38 - 31 * p[index] * gain : 62 + 31 * p[index] * gain;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      if (level < 1) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (const p of soundPoints) ctx.lineTo(x(p), y(p, level));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      for (const p of soundPoints) ctx.lineTo(x(p), y(p, 1));
      ctx.stroke();
      for (const p of soundPoints) {
        const px = Math.max(5, Math.min(width - 5, x(p))),
          py = y(p, 1);
        ctx.fillStyle = "#111820";
        ctx.fillRect(px - 5, py - 5, 10, 10);
        ctx.fillStyle = color;
        ctx.fillRect(px - 3, py - 3, 6, 6);
      }
    }
    const seek = cursorTime();
    if (seek !== null) {
      ctx.fillStyle = "#7fe7da";
      ctx.fillRect((width * seek) / asset.duration, 0, 2, 100);
    }
  }

  // Capture the pointer on the canvas so a handle can be pulled outside to
  // remove it. Keep the dialog layout stable until the gesture is committed.
  $("wave").onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const wave = $("wave");
    const asset = pendingSound ?? session.scene.sounds[$("sounds").value];
    const duration = asset.duration;
    const start = trimSeconds("start"),
      end = trimSeconds("end");
    if (!(start < end)) return;
    const seconds = (e) => {
      const r = wave.getBoundingClientRect();
      return ((e.clientX - r.left) * duration) / r.width;
    };
    const height = (e) => {
      const r = wave.getBoundingClientRect();
      return ((e.clientY - r.top) * 100) / r.height;
    };
    const pos = seconds(event),
      y = height(event);
    const tolerance = (9 * duration) / wave.getBoundingClientRect().width;
    const original = clone(soundPoints);
    const trim = y >= 42 && y <= 58;
    const edge = Math.abs(pos - start) < Math.abs(pos - end) ? "start" : "end";
    const channel = y < 50 ? 1 : 2;
    const level = (e) =>
      Math.max(
        0,
        Math.min(
          1,
          Math.round(
            (100 * (channel === 1 ? 38 - height(e) : height(e) - 62)) / 31,
          ) / 100,
        ),
      );
    const local = (e) => (snapSound(seconds(e)) - start) / (end - start);
    let index;
    if (trim) {
      if (Math.abs(pos - trimSeconds(edge)) > tolerance) return;
    } else {
      const time = local(event);
      index = -1;
      let nearest = tolerance;
      for (const [i, p] of soundPoints.entries()) {
        const distance = Math.abs(p[0] - time) * (end - start);
        if (distance <= nearest) {
          index = i;
          nearest = distance;
        }
      }
      if (index < 0) {
        if (time <= 0 || time >= 1 || soundPoints.length >= 8) return;
        index = soundPoints.findIndex((p) => p[0] > time);
        const a = soundPoints[index - 1],
          b = soundPoints[index];
        // Interpolate the untouched channel so adding a handle is neutral.
        const point = a.map(
          (v, k) => v + ((b[k] - v) * (time - a[0])) / (b[0] - a[0]),
        );
        point[channel] = level(event);
        soundPoints.splice(index, 0, point);
        paintEnvelope();
      }
    }
    const interior = index > 0 && index < soundPoints.length - 1;
    wave.setPointerCapture(event.pointerId);
    wave.onpointermove = (move) => {
      if (trim) {
        const t = snapSound(seconds(move));
        if (
          $("soundSnap").value !== "free" &&
          (edge === "start" ? t >= end : t <= start)
        )
          return;
        const v =
          edge === "start"
            ? Math.min(end - 1 / mixRate, Math.max(0, t))
            : Math.max(start + 1 / mixRate, Math.min(duration, t));
        $("sound-" + edge).value = v * soundUnit;
      } else {
        if (interior) {
          const before = soundPoints[index - 1][0],
            after = soundPoints[index + 1][0];
          const time = local(move);
          if ($("soundSnap").value === "free") {
            const gap = Math.min(0.001, (after - before) / 3);
            soundPoints[index][0] = Math.max(
              before + gap,
              Math.min(after - gap, time),
            );
          } else if (time > before && time < after)
            soundPoints[index][0] = time;
        }
        soundPoints[index][channel] = level(move);
      }
      paintEnvelope();
    };
    wave.onpointerup = wave.onpointercancel = (up) => {
      wave.onpointermove = wave.onpointerup = wave.onpointercancel = null;
      if (up.type === "pointercancel") {
        soundPoints = original;
        $("sound-start").value = start * soundUnit;
        $("sound-end").value = end * soundUnit;
      } else if (!trim) {
        const r = wave.getBoundingClientRect();
        const view = $("soundView").getBoundingClientRect();
        if (
          interior &&
          (up.clientY < r.top ||
            up.clientY > r.bottom ||
            up.clientX < view.left ||
            up.clientX > view.right)
        )
          soundPoints.splice(index, 1);
        $("sound-effect").value = "custom";
      }
      editEnvelope();
    };
  };

  function editEnvelope() {
    const rows = $("soundPoints");
    rows.replaceChildren();
    $("soundEnvelope").hidden = $("sound-effect").value !== "custom";
    $("soundAdd").disabled = soundPoints.length >= 8;
    soundPoints.forEach((point, i) => {
      const fixed = i === 0 || i === soundPoints.length - 1;
      point.forEach((value, column) => {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "100";
        input.step = "any";
        input.value = String(+(value * 100).toFixed(5));
        input.disabled = fixed && column === 0;
        input.setAttribute(
          "aria-label",
          ["Time", "Left", "Right"][column] + " percent " + (i + 1),
        );
        input.oninput = () => {
          point[column] = input.valueAsNumber / 100;
          paintEnvelope();
        };
        rows.append(input);
      });
      button(rows, "Remove", () => {
        soundPoints.splice(i, 1);
        editEnvelope();
      }).disabled = fixed;
    });
    paintEnvelope();
  }
  $("soundAdd").onclick = () => {
    let gap = 1;
    for (let i = 2; i < soundPoints.length; i++)
      if (
        soundPoints[i][0] - soundPoints[i - 1][0] >
        soundPoints[gap][0] - soundPoints[gap - 1][0]
      )
        gap = i;
    soundPoints.splice(
      gap,
      0,
      soundPoints[gap].map((v, k) => (v + soundPoints[gap - 1][k]) / 2),
    );
    editEnvelope();
  };
  $("sound-effect").onchange = () => {
    soundPoints = clone(soundEffects[$("sound-effect").value] ?? soundPoints);
    editEnvelope();
  };
  for (const id of ["sound-start", "sound-end", "sound-pan"])
    $(id).oninput = paintEnvelope;

  const cuesAt = (time) => [].concat(session.root.cues?.[time] ?? []);
  const cueAt = (time, layer) =>
    cuesAt(time).find((cue) => (cue.layer ?? "") === layer);
  const soundLayer = () => $("soundLayer").value;

  function writeCue(time, layer, value) {
    const list = cuesAt(time);
    const index = list.findIndex((cue) => (cue.layer ?? "") === layer);
    if (index >= 0) list.splice(index, 1);
    if (value) list.splice(index < 0 ? list.length : index, 0, value);
    session.root.cues ??= {};
    if (list.length)
      session.root.cues[time] = list.length === 1 ? list[0] : list;
    else delete session.root.cues[time];
  }

  // Keep a deleted visual layer's audio independently editable. Avoid
  // attaching it to a new instance if the same name is later reused.
  function detachSoundLayer(p) {
    const tracks = cueTracks(session.root.cues ?? {});
    if (!tracks.has(p.name)) return;
    let name = p.name + " · audio";
    while (tracks.has(name)) name += " +";
    for (const cue of Object.values(tracks.get(p.name))) {
      cue.layer = name;
      if (p.guide) cue.guide = true;
    }
  }

  function selectSoundTrack() {
    if (pendingSound || !$("sounds").length) return;
    $("sounds").value =
      cueAt(session.frame, soundLayer())?.id ??
      streamCut()?.cue.id ??
      $("sounds").value;
    showAudio($("sounds").value);
  }
  $("soundLayer").onchange = selectSoundTrack;

  // Count authored cues in every definition. Repeated instances share a
  // timeline and must not inflate the library reference count.
  function soundUses(id) {
    return Object.values(session.scene.symbols)
      .flatMap((def) => Object.values(def.cues ?? {}).flat())
      .filter((cue) => cue.id === id);
  }
  function streamCut() {
    if (session.root.stateButton) return;
    const cues = cueTracks(session.root.cues ?? {}).get(soundLayer()) ?? {};
    const key = Object.keys(cues)
      .map(Number)
      .findLast((n) => n <= session.frame);
    const cue = cues[key];
    if (cue?.mode !== "stream" || key === session.frame || cue.loop) return;
    const [begin, end] = cue.segment ?? [0, (cue.end - cue.start) * cue.plays];
    const cut = begin + (session.frame - key) / session.scene.fps;
    if (cut < end) return { cue, begin, cut, end };
  }
  function finishSound() {
    $("soundDialog").close();
    refresh();
  }
  $("splitSound").onclick = () => {
    const { cue, begin, cut, end } = streamCut();
    checkpoint("Split sound");
    cue.segment = [begin, cut];
    writeCue(session.frame, soundLayer(), {
      ...clone(cue),
      segment: [cut, end],
    });
    finishSound();
  };
  $("removeSound").onclick = () => {
    checkpoint("Remove sound");
    writeCue(session.frame, soundLayer());
    finishSound();
  };
  $("moveSound").onclick = () => {
    const to = $("moveSoundFrame").valueAsNumber;
    const last = session.root.stateButton ? 3 : session.root.frames;
    if (
      !Number.isInteger(to) ||
      to < 1 ||
      to > last ||
      cueAt(to, soundLayer())
    ) {
      $("soundStatus").textContent =
        "Choose an empty sound frame from 1 to " + last + ".";
      return;
    }
    checkpoint("Move sound");
    writeCue(to, soundLayer(), cueAt(session.frame, soundLayer()));
    writeCue(session.frame, soundLayer());
    session.frame = to;
    finishSound();
  };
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
    soundZoom = 1;
    const asset = pendingSound ?? session.scene.sounds[id];
    const cue = cueAt(session.frame, soundLayer());
    const config = cue?.id === id ? { ...cue } : newSoundCue(asset);
    if (session.root.stateButton && config.mode === "stream")
      config.mode = "event";
    for (const key of ["mode", "volume", "plays", "start", "end"])
      $("sound-" + key).value = config[key];
    soundUnit = 1;
    cursor.value = "";
    $("soundSnap").value = "free";
    soundTime("Seconds");
    $("sound-guide").checked = !!config.guide;
    $("soundLoop").checked = !!config.loop;
    $("soundExtend").checked = false;
    soundOptions();
    $("sound-pan").value = (config.pan ?? 0) * 100;
    soundPoints = clone(config.envelope ?? soundEffects.none);
    $("sound-effect").value =
      Object.keys(soundEffects).find(
        (key) =>
          JSON.stringify(soundEffects[key]) === JSON.stringify(soundPoints),
      ) ?? "custom";
    editEnvelope();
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
    soundPoints = clone(soundEffects.none);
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
  function draftCue(asset) {
    const start = Math.max(0, trimSeconds("start")),
      end = Math.min(asset.duration, trimSeconds("end"));
    if (start >= end) {
      $("soundStatus").textContent = "Trim end must follow start.";
      return;
    }

    const pan = +$("sound-pan").value / 100;
    if (
      Math.abs(pan) > 1 ||
      soundPoints.some(
        (p, i) =>
          p.some((v) => !Number.isFinite(v) || v < 0 || v > 1) ||
          (i && p[0] <= soundPoints[i - 1][0]),
      )
    ) {
      $("soundStatus").textContent =
        "Use increasing times and levels from 0 to 100%. Pan must be between −100 and 100.";
      return;
    }
    const plays = Math.max(
      1,
      Math.min(99, Math.round(+$("sound-plays").value)),
    );
    const current = cueAt(session.frame, soundLayer());
    const mode = $("sound-mode").value;
    const loop = mode !== "stop" && $("soundLoop").checked;
    const segment =
      !loop &&
      mode === "stream" &&
      current?.id === $("sounds").value &&
      current.segment;
    if (segment && segment[1] > (end - start) * plays) {
      $("soundStatus").textContent =
        "The trim or play count is too short for this split.";
      return;
    }
    return {
      mode,
      ...(loop ? { loop: true } : {}),
      ...(soundLayer() ? { layer: soundLayer() } : {}),
      ...(segment ? { segment } : {}),
      ...(pan ? { pan } : {}),
      ...($("sound-effect").value === "none" ? {} : { envelope: soundPoints }),
      start,
      end,
      volume: Math.max(0, Math.min(1, +$("sound-volume").value)),
      plays,
    };
  }
  function stopAudition() {
    audition?.close();
    audition = null;
    $("soundPlay").disabled = false;
    $("soundStop").disabled = true;
  }
  $("soundDialog").addEventListener("close", stopAudition);
  $("soundStop").onclick = stopAudition;
  $("soundPlay").onclick = async () => {
    const asset = pendingSound ?? session.scene.sounds[$("sounds").value];
    const cue = draftCue(asset);
    if (!cue) return;
    // Seek only the audition. Preserve the cue's trim, loop phase and any
    // stream split, including a split crossing the end of a play.
    const span = cue.end - cue.start;
    let [begin, finish] = cue.segment ?? [0, span * cue.plays];
    const seek = cursorTime();
    if (seek !== null) {
      const phase = seek - cue.start;
      let offset = Math.floor(begin / span) * span + phase;
      if (offset < begin) offset += span;
      if (phase < 0 || phase >= span || offset >= finish) {
        $("soundStatus").textContent =
          "Choose a position inside this trimmed segment or clear Play from.";
        return;
      }
      begin = offset;
    }
    const context = (audition = new AudioContext());
    $("soundPlay").disabled = true;
    $("soundStop").disabled = false;
    try {
      const bytes = Uint8Array.from(atob(asset.bytes), (c) => c.charCodeAt(0));
      const buffer = await context.decodeAudioData(bytes.buffer);
      if (audition !== context) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = !!cue.loop || cue.plays > 1;
      source.loopStart = cue.start;
      source.loopEnd = cue.end;
      connectCue(source, context.destination, cue, context.currentTime, begin);
      source.onended = () => {
        if (audition === context) stopAudition();
      };
      source.start(
        0,
        cue.start + (begin % (cue.end - cue.start)),
        cue.loop ? undefined : finish - begin,
      );
    } catch (error) {
      if (audition === context) {
        stopAudition();
        $("soundStatus").textContent = "Sound preview failed. " + error.message;
      }
    }
  };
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
