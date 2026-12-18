export async function encodeOpus(pcm, duration) {
  if (!pcm.length) return null;
  const config = {
    codec: "opus",
    sampleRate: 48000,
    numberOfChannels: 2,
    bitrate: 128000,
    opus: { frameDuration: 20000 },
  };
  if (
    !window.AudioEncoder ||
    !(await AudioEncoder.isConfigSupported(config)).supported
  )
    throw Error(
      "Opus encoding is unavailable. Turn off timeline sound or use MP4.",
    );
  const packets = [];
  let header, problem;
  const encoder = new AudioEncoder({
    error: (e) => (problem = e),
    output: (chunk, metadata) => {
      header ??= metadata.decoderConfig.description;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({
        timestamp: chunk.timestamp,
        key: true,
        data,
        audio: true,
      });
    },
  });
  try {
    encoder.configure(config);
    const rate = config.sampleRate;
    // Submit whole seconds without flushing between them. A flush inserts
    // silence to complete an Opus packet and must only happen at the end.
    // Pad the codec lookahead. Some browsers otherwise
    // drop the tail when a cut ends between 20 ms packet boundaries.
    const length = pcm.length + 4 * rate * 0.04;
    for (let i = 0; i < length; i += 4 * rate) {
      const data = new Uint8Array(Math.min(4 * rate, length - i));
      data.set(pcm.subarray(i, i + data.length));
      const input = new AudioData({
        format: "s16",
        sampleRate: rate,
        numberOfChannels: 2,
        numberOfFrames: data.length / 4,
        timestamp: (i * 250000) / rate,
        data,
      });
      try {
        encoder.encode(input);
      } finally {
        input.close();
      }
    }
    await encoder.flush();
  } catch (e) {
    throw problem ?? e;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  // OpusHead stores pre-skip in 48 kHz samples even for a 44.1 kHz input.
  // The last block also needs its trailing encoder padding removed.
  const delay = Math.round(
    (new DataView(header).getUint16(10, true) * 1e9) / 48000,
  );
  const end = Math.round(duration * 1e9) + delay;
  const needed = Math.ceil(end / 20000000);
  if (packets.length < needed)
    throw Error("Opus audio ended before the final frame.");
  packets.length = needed;
  packets.at(-1).padding = needed * 20000000 - end;
  return { header, delay, packets };
}
// EBML element IDs follow the Matroska/WebM registry. Four-byte size
// fields and a fixed time base keep this writer limited to small movies.
export function webMovie(width, height, fps, frames, audio, milliseconds) {
  const bytes = (...args) => Uint8Array.from(args);
  const uint = (n) => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  const text = (s) => new TextEncoder().encode(s);
  function element(id, ...items) {
    const data = new Blob(items);
    return new Blob([bytes(...id), uint(0x10000000 + data.size), data]);
  }
  const header = element(
    [0x1a, 0x45, 0xdf, 0xa3],
    element([0x42, 0x86], bytes(1)),
    element([0x42, 0xf7], bytes(1)),
    element([0x42, 0xf2], bytes(4)),
    element([0x42, 0xf3], bytes(8)),
    element([0x42, 0x82], text("webm")),
    element([0x42, 0x87], bytes(audio ? 4 : 2)),
    element([0x42, 0x85], bytes(2)),
  );
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0, milliseconds ?? (1000 * frames.length) / fps);
  const info = element(
    [0x15, 0x49, 0xa9, 0x66],
    element([0x2a, 0xd7, 0xb1], uint(1000000)),
    element([0x44, 0x89], duration),
    element([0x4d, 0x80], text("AS3 Studio 1.0 RC")),
    element([0x57, 0x41], text("AS3 Studio 1.0 RC")),
  );
  const rate = new DataView(new ArrayBuffer(8));
  rate.setFloat64(0, 48000);
  const tracks = element(
    [0x16, 0x54, 0xae, 0x6b],
    element(
      [0xae],
      element([0xd7], bytes(1)),
      element([0x73, 0xc5], bytes(1)),
      element([0x83], bytes(1)),
      element([0x86], text("V_VP8")),
      element([0x23, 0xe3, 0x83], uint(Math.round(1e9 / fps))),
      element(
        [0xe0],
        element([0xb0], uint(width)),
        element([0xba], uint(height)),
      ),
    ),
    ...(audio
      ? [
          element(
            [0xae],
            element([0xd7], bytes(2)),
            element([0x73, 0xc5], bytes(2)),
            element([0x83], bytes(2)),
            element([0x86], text("A_OPUS")),
            element([0x63, 0xa2], audio.header),
            element([0x56, 0xaa], uint(audio.delay)),
            element([0x56, 0xbb], uint(80000000)),
            element([0xe1], element([0xb5], rate), element([0x9f], bytes(2))),
          ),
        ]
      : []),
  );
  const packets = frames
    .concat(audio?.packets ?? [])
    .sort((a, b) => a.timestamp - b.timestamp);
  const clusters = [];
  let base, blocks;
  for (const packet of packets) {
    const ms = Math.round(packet.timestamp / 1000);
    if (!blocks || ms - base >= 1000 || (!packet.audio && packet.key)) {
      base = ms;
      blocks = [element([0xe7], uint(base))];
      clusters.push(blocks);
    }
    const time = ms - base;
    const block = bytes(
      packet.audio ? 0x82 : 0x81,
      time >> 8,
      time,
      packet.key && !packet.padding ? 128 : 0,
    );
    // A partial final frame must override the track's default duration.
    if (milliseconds && packet === frames.at(-1)) {
      blocks.push(element(
        [0xa0],
        element([0xa1], block, packet.data),
        element([0x9b], uint(Math.max(1, milliseconds - ms))),
      ));
      continue;
    }
    blocks.push(
      packet.padding
        ? element(
            [0xa0],
            element([0xa1], block, packet.data),
            element([0x75, 0xa2], uint(packet.padding)),
          )
        : element([0xa3], block, packet.data),
    );
  }
  const body = element(
    [0x18, 0x53, 0x80, 0x67],
    info,
    tracks,
    ...clusters.map((blocks) => element([0x1f, 0x43, 0xb6, 0x75], ...blocks)),
  );
  return new Blob([header, body], { type: "video/webm" });
}
