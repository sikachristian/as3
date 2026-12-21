import { nativeHandle, number, text } from "./classic-library.js";
import { assetPath } from "./classic-env-assets.js";

// An embedded video consists of decoded frames on the document's clock.
// There is no transport layer: connect(null) selects the movie's own library.
export function classicVideo({ lib, vm, root, table, scene, images }) {
  const { get, set, globals, addProperty } = lib;
  const videos = new Map(),
    connections = new WeakSet(),
    streams = new WeakMap(),
    targets = new WeakMap(),
    playing = new Set();
  const fps = scene.fps;
  for (const [key, def] of Object.entries(scene.symbols)) {
    if (!def.video?.length) continue;
    const bytes = def.video.reduce(
      (sum, data) =>
        sum +
        Math.floor((data.length * 3) / 4) -
        (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0),
      0,
    );
    const frames = def.video.map((data) => images.get(data));
    const cues = new Map();
    for (const cue of def.embeddedCues ?? []) {
      if (!cues.has(cue.frame)) cues.set(cue.frame, []);
      cues.get(cue.frame).push(cue);
    }
    const record = { def, bytes, frames, cues };
    videos.set(key, record);
    for (const name of [def.title, def.videoSource, def.classicLinkage]) {
      if (name && !videos.has(name)) videos.set(name, record);
    }
  }
  function emit(handle, event, value) {
    const fn = vm.lookup(handle, event);
    if (typeof fn === "function") vm.call(fn, handle, [table(value)]);
  }
  function status(handle, code, error = false) {
    emit(handle, "onStatus", { code, level: error ? "error" : "status" });
  }
  function NetConnection() {
    const connection = nativeHandle(
      table({
        connect(server) {
          if (server != null) {
            status(connection, "NetConnection.Connect.Failed", true);
            return false;
          }
          connections.add(connection);
          status(connection, "NetConnection.Connect.Success");
          return true;
        },
        close() {
          connections.delete(connection);
          for (const state of [...playing])
            if (state.connection === connection) state.stop();
          status(connection, "NetConnection.Connect.Closed");
        },
      }),
      NetConnection,
    );
    addProperty(
      connection,
      "isConnected",
      () => connections.has(connection),
      null,
    );
    return connection;
  }
  function frame() {
    for (const stream of [...playing]) if (playing.has(stream)) stream.step();
  }
  const tick = () => vm.call(frame, null, []);
  function NetStream(connection) {
    let movie,
      position = 0,
      limit = 0,
      channel,
      paused = false,
      buffer = 0.1;
    const hosts = new Set();
    const state = { connection, step, stop, hosts, paint };
    function silence() {
      if (channel) get(channel, "stop")();
    }
    function start() {
      if (!connections.has(connection)) return;
      if (playing.size >= 64) throw RangeError("Too many video streams");
      if (!playing.size) root.addEventListener("enterFrame", tick);
      playing.add(state);
      if (channel) get(channel, "start")(position / fps);
    }
    function detach() {
      silence();
      playing.delete(state);
      if (!playing.size) root.removeEventListener("enterFrame", tick);
    }
    function stop() {
      detach();
      status(stream, "NetStream.Play.Stop");
    }
    function paint() {
      if (!movie) return;
      for (const clip of hosts) {
        clip.stop();
        clip.bitmap = movie.frames[position];
        clip.def = {
          ...clip.def,
          w: clip.def.w ?? movie.def.w,
          h: clip.def.h ?? movie.def.h,
        };
      }
    }
    function display() {
      paint();
      for (const cue of movie.cues.get(position + 1) ?? []) {
        emit(stream, "onCuePoint", {
          name: text(cue.name),
          time: position / fps,
          type: text(cue.type ?? "actionscript"),
        });
      }
    }
    function step() {
      if (position + 1 >= limit) return stop();
      position++;
      display();
    }
    function play(name, offset = 0, duration = -1) {
      detach();
      const path = assetPath(name);
      movie = videos.get(path);
      channel = null;
      if (!connections.has(connection) || !movie) {
        status(stream, "NetStream.Play.StreamNotFound", true);
        return false;
      }
      position = Math.min(
        movie.frames.length - 1,
        Math.max(0, Math.floor(number(offset) * fps) || 0),
      );
      limit =
        number(duration) < 0
          ? movie.frames.length
          : Math.min(
              movie.frames.length,
              position + Math.max(1, Math.ceil(number(duration) * fps) || 1),
            );
      paused = false;
      const def = movie.def;
      if (def.soundtrack) {
        channel = get(globals, "Sound")();
        get(channel, "attachSound")(def.soundtrack);
      }
      start();
      const started = movie;
      status(stream, "NetStream.Play.Start");
      if (movie === started)
        emit(stream, "onMetaData", {
          width: def.w,
          height: def.h,
          framerate: fps,
          duration: def.frames / fps,
        });
      if (movie === started) display();
      return true;
    }
    function pause(value = !paused) {
      if (!movie || !!value === paused) return;
      paused = !!value;
      if (paused) detach();
      else start();
      status(
        stream,
        paused ? "NetStream.Pause.Notify" : "NetStream.Unpause.Notify",
      );
    }
    function seek(seconds) {
      if (!movie) return;
      position = Math.min(
        limit - 1,
        Math.max(0, Math.round(number(seconds) * fps) || 0),
      );
      if (!paused) {
        detach();
        start();
      }
      display();
      status(stream, "NetStream.Seek.Notify");
    }
    const stream = nativeHandle(
      table({
        play,
        pause,
        seek,
        close() {
          movie = null;
          position = limit = 0;
          stop();
        },
        setBufferTime(value) {
          buffer = Math.max(0, number(value) || 0);
        },
      }),
      NetStream,
    );
    streams.set(stream, state);
    const props = {
      time: () => position / fps,
      bytesLoaded: () => movie?.bytes ?? 0,
      bytesTotal: () => movie?.bytes ?? 0,
      currentFps: () => (playing.has(state) ? fps : 0),
      bufferLength: () => Math.max(0, (limit - position) / fps),
      bufferTime: () => buffer,
    };
    for (const [k, fn] of Object.entries(props))
      addProperty(stream, k, fn, null);
    return stream;
  }
  function attachVideo(clip, source) {
    targets.get(clip)?.hosts.delete(clip);
    targets.delete(clip);
    if (source == null) {
      clip.bitmap = null;
      return;
    }
    const state = streams.get(source);
    if (!state) throw TypeError("Expected an embedded NetStream");
    targets.set(clip, state);
    state.hosts.add(clip);
    state.paint();
  }
  set(globals, "NetConnection", NetConnection);
  set(globals, "NetStream", NetStream);
  return { attachVideo };
}
