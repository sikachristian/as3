export function setupSoundEnvelope(
  session,
  { $, clone, button, pending, cueAt, soundLayer },
) {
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
    soundUnit = 1;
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
    const asset = pending() ?? session.scene.sounds[$("sounds").value];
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
    const asset = pending() ?? session.scene.sounds?.[$("sounds").value];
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
    const asset = pending() ?? session.scene.sounds[$("sounds").value];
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

  function resetPoints() {
    soundPoints = clone(soundEffects.none);
  }
  function loadEnvelope(config) {
    soundZoom = 1;
    soundUnit = 1;
    cursor.value = "";
    $("soundSnap").value = "free";
    soundTime("Seconds");
    soundPoints = clone(config.envelope ?? soundEffects.none);
    $("sound-effect").value =
      Object.keys(soundEffects).find(
        (key) =>
          JSON.stringify(soundEffects[key]) === JSON.stringify(soundPoints),
      ) ?? "custom";
    editEnvelope();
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
  return { loadEnvelope, resetPoints, cursorTime, draftCue };
}
