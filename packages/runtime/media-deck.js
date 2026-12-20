// fl.media.MediaDeck is scoped to one player. No paths or network URLs cross
// the AS3 boundary. Portable sessions store a manifest followed by the files.
const signature = "flashERAS Cutroom 1";
const suffix = /\.(mp3|wav|aac|m4a|flac|ogg|opus)$/i;
const limit = 512 * 1024 * 1024;
const message = (error) => error.message || String(error);

async function unpack(file) {
  const bytes = new DataView(await file.slice(0, 4).arrayBuffer());
  const size = bytes.getUint32(0);
  if (size > 4 * 1024 * 1024) throw Error("Invalid project header");
  const info = JSON.parse(await file.slice(4, 4 + size).text());
  if (
    info.type !== signature ||
    !Array.isArray(info.files) ||
    info.files.length > 48 ||
    !info.state
  )
    throw Error("Invalid Cutroom project");
  let offset = 4 + size;
  const files = info.files.map(({ name, type, size }) => {
    if (!Number.isSafeInteger(size) || size <= 0 || offset + size > file.size)
      throw Error("Missing project media");
    const data = file.slice(offset, offset + size);
    offset += size;
    return new File([data], name, { type });
  });
  return { files, state: info.state };
}

function source(url) {
  const video = document.createElement("video");
  video.muted = video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  return video;
}
function surface(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}
function fit(ctx, video) {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
  const w = video.videoWidth * scale,
    h = video.videoHeight * scale;
  ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
}
// The audio track can keep the container duration correct after the picture
// encoder has fallen behind. Seek across the movie and sample the last PTS.
async function checkTail(video, seconds) {
  if (!video.requestVideoFrameCallback || seconds < 0.5) return;
  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 1500);
    video.onseeked = () => {
      clearTimeout(timeout);
      resolve();
    };
    video.currentTime = 0.01;
  });
  // Let the compositor present the initial seek before requesting the tail.
  await new Promise((resolve) => setTimeout(resolve, 75));
  const last = await new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(-1), 2500);
    video.requestVideoFrameCallback((now, frame) => {
      clearTimeout(timeout);
      resolve(frame.mediaTime);
    });
    video.currentTime = video.duration - 0.08;
  });
  if (last < seconds - 0.4)
    throw Error("Incomplete picture. Retry at a lower resolution");
}
async function inspectVideo(file, info, checkSeconds) {
  const url = URL.createObjectURL(file);
  const video = source(url);
  try {
    // WebKit can fire loadeddata before drawImage can see the first frame.
    // Subscribe early because Chromium may present it before loadeddata.
    const firstFrame = !checkSeconds && video.requestVideoFrameCallback
      ? new Promise((resolve) => video.requestVideoFrameCallback(resolve))
      : null;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Video timed out")), 15000);
      video.onerror = () => {
        clearTimeout(timeout);
        reject(Error("Unsupported video"));
      };
      video.onloadeddata = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
    if (!Number.isFinite(video.duration)) {
      // Live-recorded WebM may omit Duration. Seek to the bounded end.
      await new Promise((resolve) => {
        const timeout = setTimeout(resolve, 3000);
        video.onseeked = () => {
          clearTimeout(timeout);
          resolve();
        };
        video.currentTime = 1e9;
      });
    }
    if (!(
      video.videoWidth &&
      Number.isFinite(video.duration) &&
      video.duration > 0
    ))
      throw Error("No playable video");
    info.width = video.videoWidth;
    info.height = video.videoHeight;
    info.duration = video.duration;
    if (checkSeconds) return await checkTail(video, checkSeconds);
    // A background tab may suspend presentation. Never hold the import open
    // indefinitely for a thumbnail.
    if (firstFrame)
      await Promise.race([firstFrame, new Promise((resolve) => setTimeout(resolve, 250))]);
    const poster = surface(160, 90);
    fit(poster.getContext("2d"), video);
    return poster;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

// A recorder can stop successfully with an empty or truncated result when
// the host runs out of encoding capacity. Reopen before handing it off.
// Limit the extra PCM allocation to short sequences on the preview path.
async function verifyRender(blob, seconds, audio, withSound) {
  if (!blob.size) throw Error("Empty recording. Try a lower resolution");
  const info = {};
  await inspectVideo(blob, info, seconds);
  const minimum = seconds - Math.min(0.35, seconds * 0.25);
  if (info.duration < minimum)
    throw Error("Short video. Retry with the window active");
  if (withSound && seconds <= 60 && blob.size <= 64 * 1024 * 1024) {
    const mix = await audio.decodeAudioData(await blob.arrayBuffer());
    if (mix.duration < minimum)
      throw Error("Short audio. Retry at a lower resolution");
  }
}

async function inspect(file, audio) {
  const item = { file, info: { name: file.name, peaks: [] } };
  const info = item.info;
  info.video = !(file.type.startsWith("audio/") || suffix.test(file.name));
  if (info.video) item.poster = await inspectVideo(file, info);
  try {
    const buffer = await audio.decodeAudioData(await file.arrayBuffer());
    item.buffer = buffer;
    info.duration ??= buffer.duration;
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < 128; i++) {
      let peak = 0;
      const last = Math.floor(((i + 1) * samples.length) / 128);
      for (let j = Math.floor((i * samples.length) / 128); j < last; j += 8)
        peak = Math.max(peak, Math.abs(samples[j]));
      info.peaks.push(peak);
    }
  } catch {
    if (!info.video) throw Error("Unsupported audio");
  }
  return item;
}

// Each surface can have independent playheads for the same source.
class Monitor {
  constructor(canvas) {
    this.canvas = canvas;
    this.slots = new Map();
  }
  draw(items, layers, moving) {
    const ctx = this.canvas.getContext("2d");
    const { width, height } = this.canvas;
    ctx.fillStyle = "#080a0e";
    ctx.fillRect(0, 0, width, height);
    const active = new Set();
    for (const [key, id, time, opacity, reveal] of layers) {
      const item = items[id];
      if (!item?.poster) continue;
      let video = this.slots.get(key);
      if (!video || video.src !== item.url) {
        video?.pause();
        item.url ??= URL.createObjectURL(item.file);
        video = source(item.url);
        this.slots.set(key, video);
      }
      active.add(key);
      if (!moving) video.pause();
      if (
        !video.seeking &&
        Math.abs(video.currentTime - time) > (moving ? 0.13 : 0.008)
      )
        video.currentTime = Math.min(time, item.info.duration - 0.001);
      if (moving && video.paused && !video.ended) video.play().catch(() => {});
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.rect(0, 0, width * reveal, height);
      ctx.clip();
      if (video.readyState >= 2) fit(ctx, video);
      else ctx.drawImage(item.poster, 0, 0, width, height);
      ctx.restore();
    }
    for (const [key, video] of this.slots) {
      if (!active.has(key)) {
        video.pause();
        this.slots.delete(key);
      }
    }
  }
  clear() {
    for (const video of this.slots.values()) video.pause();
    this.slots.clear();
  }
}

export function deckClass(canvas, resources) {
  return class MediaDeck {
    constructor(change, status, validate) {
      this.validate = validate;
      this.change = change;
      this.status = status;
      this.items = [];
      this.monitors = new Map();
      this.voices = [];
      this.meters = new Map();
      this.samples = new Float32Array(256);
      this.events = new AbortController();
      const options = { signal: this.events.signal };
      // Keep a single live control while the native panel owns focus. Clear
      // its value so choosing the same file again still fires change.
      const picker = this.picker = document.createElement("input");
      picker.type = "file";
      picker.hidden = true;
      picker.multiple = true;
      picker.accept = "video/*,audio/*,.cutroom";
      picker.onchange = () => {
        const files = [...picker.files];
        picker.value = "";
        return this.importFiles(files);
      };
      picker.oncancel = () => canvas.focus({ preventScroll: true });
      canvas.after(picker);
      this.preview = !!document.querySelector('meta[name="as3-preview"]');
      if (this.preview) {
        window.addEventListener("message", (event) => {
          if (event.source === parent && event.data?.as3Sample instanceof File && !this.items.length)
            this.importFiles([event.data.as3Sample]);
        }, options);
        parent.postMessage({ as3SampleReady: true }, "*");
      }
      canvas.addEventListener(
        "dragover",
        (event) => event.preventDefault(),
        options,
      );
      canvas.addEventListener(
        "drop",
        (event) => {
          event.preventDefault();
          this.importFiles([...event.dataTransfer.files]);
        },
        options,
      );
      window.addEventListener("pagehide", () => this.close(), options);
      resources.add(this);
    }
    browse() {
      if (!this.busy) this.picker.click();
    }
    async importFiles(files) {
      if (this.busy || !files.length) return;
      this.busy = true;
      this.stop();
      this.status("Reading local media…", true);
      try {
        this.audio ??= new AudioContext();
        this.audio.resume();
        let state = null;
        if (/\.cutroom$/i.test(files[0].name))
          ({ files, state } = await unpack(files[0]));
        const current = state ? [] : this.items;
        const all = [...current.map((item) => item.file), ...files];
        if (all.length > 48 || all.reduce((n, f) => n + f.size, 0) > limit)
          throw Error("Use up to 48 files and 512 MiB of source media");
        const next = [...current];
        let pcm = current.reduce((sum, item) => sum + item.pcm, 0);
        for (const file of files) {
          const item = await inspect(file, this.audio);
          item.pcm = item.buffer
            ? item.buffer.length * item.buffer.numberOfChannels * 4
            : 0;
          pcm += item.pcm;
          if (pcm > limit || item.info.duration > 86400)
            throw Error(
              "Use shorter sources · 512 MiB decoded audio limit and 24 hours per file",
            );
          next.push(item);
        }
        const metadata = next.map((item) => item.info);
        if (state && !this.validate(state, metadata))
          throw Error("Invalid sequence data");
        if (state) this.release();
        this.items = next;
        this.change(metadata, state);
        if (this.preview) parent.postMessage({ as3SampleReady: false }, "*");
        this.status(state ? "Project opened" : "Media imported", false);
      } catch (error) {
        this.status("Import failed · " + message(error), false);
      } finally {
        this.busy = false;
        canvas.focus({ preventScroll: true });
      }
    }
    deliver(blob, name) {
      if (document.querySelector('meta[name="as3-preview"]')) {
        parent.postMessage({ as3Export: blob, name }, "*");
        this.status("Ready · Save the result above the Stage", false);
      } else {
        const a = document.createElement("a");
        a.download = name;
        a.href = URL.createObjectURL(blob);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        this.status("Exported " + name, false);
      }
    }
    save(state) {
      const files = this.items.map(({ file: { name, type, size } }) => ({
        name,
        type,
        size,
      }));
      const header = new TextEncoder().encode(
        JSON.stringify({ type: signature, state, files }),
      );
      const prefix = new DataView(new ArrayBuffer(4));
      prefix.setUint32(0, header.length);
      this.deliver(
        new Blob([prefix, header, ...this.items.map((i) => i.file)]),
        "Sequence.cutroom",
      );
    }
    thumbnail(target, id) {
      target.bitmap = this.items[id]?.poster;
    }
    show(target, layers, moving) {
      if (!this.monitors.has(target)) {
        target.bitmap = surface(target.def.w, target.def.h);
        this.monitors.set(target, new Monitor(target.bitmap));
      }
      this.monitors.get(target).draw(this.items, layers, moving);
    }
    listen(cues, start) {
      this.stop();
      this.audio.resume();
      this.schedule(cues, start, this.audio.destination);
    }
    schedule(cues, start, destination) {
      const ctx = this.audio;
      const now = ctx.currentTime;
      for (const [id, track, at, from, duration, gain, pan, fade] of cues) {
        const buffer = this.items[id]?.buffer;
        const skip = Math.max(0, start - at);
        if (!buffer || skip >= duration || from + skip >= buffer.duration)
          continue;
        const when = now + Math.max(0, at - start);
        const length = Math.min(duration - skip, buffer.duration - from - skip);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const amp = ctx.createGain();
        const stereo = ctx.createStereoPanner();
        stereo.pan.value = pan;
        const f = Math.min(fade, duration / 2);
        amp.gain.setValueAtTime(
          f ? gain * Math.min(1, skip / f, (duration - skip) / f) : gain,
          when,
        );
        if (f > skip) amp.gain.linearRampToValueAtTime(gain, when + f - skip);
        if (f) {
          if (length > f) amp.gain.setValueAtTime(gain, when + length - f);
          amp.gain.linearRampToValueAtTime(0, when + length);
        }
        if (!this.meters.has(track)) {
          const meter = ctx.createAnalyser();
          meter.fftSize = this.samples.length;
          meter.connect(destination);
          this.meters.set(track, meter);
        }
        src.connect(amp).connect(stereo).connect(this.meters.get(track));
        src.start(when, from + skip, length);
        this.voices.push(src);
      }
    }
    level(track) {
      const meter = this.meters.get(track);
      if (!meter) return 0;
      meter.getFloatTimeDomainData(this.samples);
      return Math.max(...this.samples, -Math.min(...this.samples));
    }
    stop() {
      for (const voice of this.voices) voice.stop();
      this.voices = [];
      for (const meter of this.meters.values()) meter.disconnect();
      this.meters.clear();
    }
    cancel() {
      this.cancelled = true;
    }
    async render(format, width, fps, seconds, picture, cues) {
      if (this.busy) return;
      this.busy = true;
      this.cancelled = false;
      this.stop();
      const screen = new Monitor(surface(width, (width * 9) / 16));
      let stream;
      try {
        this.status("Preparing " + format.toUpperCase(), true);
        const ctx = this.audio;
        await ctx.resume();
        const sound = ctx.createMediaStreamDestination();
        stream = screen.canvas.captureStream(fps);
        stream.addTrack(sound.stream.getAudioTracks()[0]);
        const type =
          format === "mp4"
            ? "video/mp4;codecs=avc1.42E01F,mp4a.40.2"
            : width === 1920 &&
                MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
              ? "video/webm;codecs=vp9,opus"
              : "video/webm;codecs=vp8,opus";
        const recorder = new MediaRecorder(stream, {
          mimeType: type,
          videoBitsPerSecond: 6000000,
        });
        const chunks = [];
        const output = new Promise((resolve, reject) => {
          recorder.ondataavailable = (e) => chunks.push(e.data);
          recorder.onstop = resolve;
          recorder.onerror = (e) => {
            this.cancel();
            reject(e.error);
          };
        });
        // A codec can fail asynchronously before the frame loop finishes.
        output.catch(() => {});
        const first = picture(0);
        screen.draw(this.items, first, false);
        await new Promise((r) => setTimeout(r, 250));
        screen.draw(this.items, first, false);
        recorder.start(1000);
        this.schedule(cues, 0, sound);
        const start = ctx.currentTime;
        let frame = -1;
        while (!this.cancelled && ctx.currentTime - start < seconds) {
          const next = Math.floor((ctx.currentTime - start) * fps);
          if (next !== frame) {
            frame = next;
            screen.draw(this.items, picture(frame), true);
            this.status(
              "Rendering " +
                format.toUpperCase() +
                "   " +
                Math.floor((frame * 100) / (fps * seconds)) +
                "%   ·   Esc cancels",
              true,
            );
          }
          await new Promise((r) => setTimeout(r, 500 / fps));
        }
        if (recorder.state !== "inactive") recorder.stop();
        await output;
        const movie = new Blob(chunks, { type: "video/" + format });
        if (!this.cancelled) {
          this.status("Checking " + format.toUpperCase() + "…", true);
          await verifyRender(movie, seconds, ctx, cues.length > 0);
        }
        if (this.cancelled) this.status("Export canceled", false);
        else this.deliver(movie, "Sequence." + format);
      } catch (error) {
        this.status("Export failed · " + message(error), false);
      } finally {
        this.stop();
        this.busy = false;
        screen.clear();
        if (stream) for (const track of stream.getTracks()) track.stop();
      }
    }
    release() {
      for (const monitor of this.monitors.values()) monitor.clear();
      this.monitors.clear();
      for (const item of this.items)
        if (item.url) URL.revokeObjectURL(item.url);
      this.items = [];
    }
    close() {
      this.cancel();
      this.stop();
      this.release();
      this.events.abort();
      this.picker.remove();
      this.audio?.close();
      resources.delete(this);
    }
  };
}
