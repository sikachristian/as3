import { Event, EventDispatcher } from "./events.js";
import { ProgressEvent, IOErrorEvent } from "./network.js";
import { ArgumentError } from "./errors.js";
class SoundTransform {
  constructor(vol = 1, panning = 0) {
    this.volume = vol;
    this.pan = panning;
  }
}
// Give each player its own library, playback clock and channel lifetimes.
// URLRequest selects an embedded asset by ID or filename without network I/O.
function soundClasses(scene, buffers, channels, output) {
  class SoundChannel extends EventDispatcher {
    constructor(buffer, startTime, loops, transform) {
      super();
      const master = output();
      const context = master.context;
      this.source = context.createBufferSource();
      this.gain = context.createGain();
      this.pan = context.createStereoPanner();
      this.source.connect(this.gain).connect(this.pan).connect(master);
      this.soundTransform = transform ?? new SoundTransform();
      this.source.buffer = buffer;
      this.source.loop = loops > 0;
      this.source.loopStart = startTime / 1000;
      this.source.loopEnd = buffer.duration;
      this.offset = startTime;
      this.span = buffer.duration * 1000 - startTime;
      this.epoch = context.currentTime;
      this.source.onended = () => {
        this.release(buffer.duration * 1000);
        this.dispatchEvent(new Event(Event.SOUND_COMPLETE));
      };
      this.source.start(0, startTime / 1000, (this.span / 1000) * (loops + 1));
      channels.add(this);
    }
    get position() {
      return (
        this.finalPosition ??
        this.offset +
          (((this.source.context.currentTime - this.epoch) * 1000) % this.span)
      );
    }
    get soundTransform() {
      return new SoundTransform(this.volumeValue, this.panValue);
    }
    set soundTransform(value) {
      // Web Audio may still report values from the previous render quantum.
      // AS3 reads back a copy of the last assignment synchronously.
      this.volumeValue = Math.max(0, value.volume);
      this.panValue = Math.max(-1, Math.min(1, value.pan));
      this.gain.gain.value = this.volumeValue;
      this.pan.pan.value = this.panValue;
    }
    release(position) {
      this.finalPosition = position;
      this.source.onended = null;
      this.source.disconnect();
      this.gain.disconnect();
      this.pan.disconnect();
      channels.delete(this);
    }
    stop() {
      if (!channels.has(this)) return;
      this.release(this.position);
      this.source.stop();
    }
  }
  class Sound extends EventDispatcher {
    constructor(stream = null) {
      super();
      this.url = null;
      this.bytesLoaded = this.bytesTotal = this.length = 0;
      if (stream) this.load(stream);
    }
    load(stream) {
      if (this.url !== null) throw new ArgumentError("Sound already loaded");
      this.url = stream.url;
      const library = scene.sounds ?? {};
      const id = buffers.has(this.url)
        ? this.url
        : Object.keys(library).find((key) => library[key].name === this.url);
      this.buffer = buffers.get(id);
      if (!this.buffer) {
        queueMicrotask(() =>
          this.dispatchEvent(
            new IOErrorEvent(
              IOErrorEvent.IO_ERROR,
              false,
              false,
              "Missing library sound " + this.url,
            ),
          ),
        );
        return;
      }
      this.length = this.buffer.duration * 1000;
      this.bytesLoaded = this.bytesTotal = atob(library[id].bytes).length;
      queueMicrotask(() => {
        this.dispatchEvent(new Event(Event.OPEN));
        this.dispatchEvent(
          new ProgressEvent(
            ProgressEvent.PROGRESS,
            false,
            false,
            this.bytesLoaded,
            this.bytesTotal,
          ),
        );
        this.dispatchEvent(new Event(Event.COMPLETE));
      });
    }
    play(startTime = 0, loops = 0, transform = null) {
      if (!this.buffer || startTime >= this.length) return null;
      return new SoundChannel(
        this.buffer,
        Math.max(0, startTime),
        Math.max(0, loops | 0),
        transform,
      );
    }
  }
  return { Sound, SoundChannel, SoundTransform };
}

export { soundClasses };
