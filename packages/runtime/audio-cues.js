export function cueTracks(cues) {
  const tracks = new Map();
  for (const [frame, value] of Object.entries(cues))
    for (const cue of [].concat(value)) {
      const layer = cue.layer ?? "";
      if (!tracks.has(layer)) tracks.set(layer, {});
      tracks.get(layer)[frame] = cue;
    }
  return tracks;
}

export function publishedCues(def, omitted) {
  const guides = new Set(
    (def.children ?? []).filter((p) => p.guide && p.name).map((p) => p.name),
  );
  const output = {};
  for (const [frame, value] of Object.entries(def.cues)) {
    const keep = [].concat(value).filter((cue) => {
      if (!cue.guide && !guides.has(cue.layer)) return true;
      omitted?.add(cue.id);
      return false;
    });
    if (keep.length) output[frame] = keep.length === 1 ? keep[0] : keep;
  }
  return output;
}

// Each envelope spans one trimmed play. Seeking into a stream starts at
// the interpolated gain on that segment, including after a loop boundary.
export function connectCue(source, output, cue, when, offset) {
  const context = source.context;
  const master = context.createGain();
  master.gain.value = cue.volume;
  source.connect(master);
  if (!cue.envelope && !cue.pan) {
    master.connect(output);
    return;
  }
  const points = cue.envelope ?? [
    [0, 1, 1],
    [1, 1, 1],
  ];
  const pan = cue.pan ?? 0;
  const span = cue.end - cue.start;
  if (
    !Number.isFinite(pan) ||
    Math.abs(pan) > 1 ||
    !(span > 0) ||
    !Number.isInteger(cue.plays) ||
    cue.plays < 1 ||
    cue.plays > 99 ||
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 8 ||
    points[0]?.[0] !== 0 ||
    points.at(-1)?.[0] !== 1 ||
    points.some(
      (p, i) =>
        !Array.isArray(p) ||
        p.length !== 3 ||
        p.some((x) => !Number.isFinite(x) || x < 0 || x > 1) ||
        (i && p[0] <= points[i - 1][0]),
    )
  )
    throw Error("Invalid stereo cue envelope");
  // Explicit speaker mixing duplicates mono into both channels before
  // splitting. A stereo recording retains its original channel order.
  master.channelCount = 2;
  master.channelCountMode = "explicit";
  const split = context.createChannelSplitter(2);
  const mix = context.createChannelMerger(2);
  master.connect(split);
  mix.connect(output);
  for (const channel of [0, 1]) {
    const node = context.createGain();
    split.connect(node, channel);
    node.connect(mix, 0, channel);
    const level = Math.min(1, 1 + (channel ? pan : -pan));
    if (cue.loop) {
      // One cycle of control data repeats at the exact trim period. This
      // bounds the automation graph even for an open-ended looping event.
      const control = context.createBufferSource();
      const size = Math.max(
        1,
        Math.min(4096, Math.round(context.sampleRate * span)),
      );
      control.buffer = context.createBuffer(1, size, context.sampleRate);
      const data = control.buffer.getChannelData(0);
      let next = 1;
      for (let i = 0; i < size; i++) {
        const f = i / size;
        while (points[next][0] < f) next++;
        const a = points[next - 1],
          b = points[next];
        const t = (f - a[0]) / (b[0] - a[0]);
        data[i] = level * (a[channel + 1] * (1 - t) + b[channel + 1] * t);
      }
      node.gain.value = 0;
      control.loop = true;
      control.playbackRate.value = control.buffer.duration / span;
      control.connect(node.gain);
      control.start(when, (offset % span) * control.playbackRate.value);
      source.addEventListener("ended", () => control.stop(), { once: true });
      continue;
    }
    for (let loop = Math.floor(offset / span); loop < cue.plays; loop++) {
      const start = loop * span - offset;
      let previous = points[0];
      for (const point of points.slice(1)) {
        const end = start + point[0] * span;
        if (end > 0) {
          const from = start + previous[0] * span;
          const a = previous[channel + 1] * level;
          const b = point[channel + 1] * level;
          if (previous === points[0] || from <= 0)
            node.gain.setValueAtTime(
              a + ((b - a) * Math.max(0, -from)) / (end - from),
              when + Math.max(0, from),
            );
          node.gain.linearRampToValueAtTime(b, when + end);
        }
        previous = point;
      }
    }
  }
}
