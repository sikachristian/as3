import { decodeBitmap } from "./player.js";
import { $, note } from "./project-chooser.js";

export function setupVideoImport(
  session,
  { checkpoint, place, refresh, cueAt, writeCue, soundUses, fitVideo },
) {
  $("videoPlace").onchange = () => {
    $("videoPlacement").disabled = !$("videoPlace").checked;
  };
  function hasSoundtrack(d) {
    return (
      d.video &&
      d.soundtrack &&
      Object.hasOwn(session.scene.sounds ?? {}, d.soundtrack)
    );
  }
  function soundtrackHint(d) {
    return (
      "Update " +
      session.scene.sounds[d.soundtrack].name +
      " in all " +
      soundUses(d.soundtrack).length +
      " cues. Keep timing, trims and envelope edits."
    );
  }

  function chooseVideo(id, updateSound = false) {
    session.replacementVideo = { id, updateSound };
    $("videoFile").click();
  }
  $("importVideo").onclick = () => chooseVideo();
  $("videoFile").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    const url = URL.createObjectURL(file);
    const media = document.createElement("video");
    const wait = (event) =>
      new Promise((resolve, reject) => {
        media[event] = resolve;
        media.onerror = () => reject(Error("Unreadable or unsupported video."));
      });
    const before = JSON.stringify(session.doc),
      target = session.root,
      fps = session.scene.fps;
    const id =
      session.replacementVideo?.id ?? "video" + crypto.randomUUID().slice(0, 8);
    const updateSound = session.replacementVideo?.updateSound;
    session.replacementVideo = undefined;
    const previous = session.scene.symbols[id];
    const linked = previous ? !!previous.videoSource : $("linkVideo").checked;
    try {
      const libraryOnly = !previous && !$("videoPlace").checked;
      const guide = !libraryOnly && $("videoTrace").checked;
      const mode = $("videoMode").value;
      const start = $("videoAtFrame").checked ? session.frame : 1;
      const extend = $("videoExtend").checked;
      const resize = $("videoResize").checked;
      const audio = previous ? updateSound : $("videoAudio").checked;
      if (audio && !previous && !libraryOnly && cueAt(start, ""))
        throw Error(
          "A sound already starts on frame " +
            start +
            ". Import into the Library or choose another frame.",
        );
      let w, h, sound, embeddedCues;
      const video = [];
      let size =
        before.length - JSON.stringify(previous?.video ?? []).length + 512;
      if (updateSound)
        size -= session.scene.sounds[previous.soundtrack].bytes.length;
      const appendFrame = async (data) => {
        size += data.length + 3;
        if (size > 64 * 1024 * 1024 || data.length % 4 !== 0)
          throw Error(
            "Video exceeds local project size limit or contains incomplete PNG data.",
          );
        video.push(data);
        if (!cache.has(data)) cache.set(data, await decodeBitmap(data));
      };
      const cache = new Map();
      let local = audio || /\.(flv|f4v)$/i.test(file.name);
      if (!local) {
        media.muted = true;
        const ready = wait("onloadeddata");
        media.src = url;
        await ready;
        // WebM from a streaming encoder can have no duration metadata.
        // Decode its bounded local bytes instead of seeking an infinite range.
        local = !Number.isFinite(media.duration);
      }
      if (local) {
        note("Decoding video locally…");
        const response = await fetch("/import-video", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Frame-Rate": String(fps),
            "X-Soundtrack": String(audio),
          },
          body: file,
        });
        if (!response.ok) throw Error(await response.text());
        const decoded = await response.json();
        ({ w, h, sound, embeddedCues } = decoded);
        size += sound?.bytes.length ?? 0;
        for (const data of decoded.video) await appendFrame(data);
      } else {
        const count = Math.ceil(media.duration * fps);
        w = media.videoWidth;
        h = media.videoHeight;
        if (!(
          count >= 1 &&
          count <= 1200 &&
          w * h > 0 &&
          Math.max(w, h) <= 8192 &&
          count * w * h <= 128000000
        ))
          throw Error(
            "Use a shorter clip (1,200 frames and 128 megapixels total).",
          );
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        for (let i = 0; i < count; i++) {
          const sought = wait("onseeked");
          media.currentTime = Math.min(
            (i + 0.1) / fps,
            (i / fps + media.duration) / 2,
          );
          await sought;
          // Chromium can signal seeked before the decoded surface is drawable.
          await new Promise(requestAnimationFrame);
          ctx.drawImage(media, 0, 0);
          await appendFrame(canvas.toDataURL().split(",")[1]);
          note("Sampling video " + (i + 1) + " / " + count);
        }
      }
      const frames = video.length;
      if (target !== session.root || before !== JSON.stringify(session.doc))
        throw Error("The timeline changed during import. Try again.");
      // Changing both sources is a single undoable edit. A shorter replacement
      // must not silently truncate another instance's trimmed or split cue.
      if (
        updateSound &&
        (!sound ||
          soundUses(previous.soundtrack).some(
            (cue) => cue.mode !== "stop" && cue.end > sound.duration,
          ))
      )
        throw Error(
          "Soundtrack is too short for an existing cue. Use picture-only replacement to keep the current audio.",
        );
      checkpoint(updateSound ? "Update video and soundtrack" : "Import video");
      for (const [key, image] of cache) session.images.set(key, image);
      let soundtrack;
      if (sound) {
        soundtrack = previous?.soundtrack ?? crypto.randomUUID();
        (session.scene.sounds ??= {})[soundtrack] = {
          ...sound,
          name: file.name + ".wav",
        };
        if (!previous && !libraryOnly)
          writeCue(start, "", {
            id: soundtrack,
            ...(guide ? { guide: true } : {}),
            mode: "stream",
            start: 0,
            end: sound.duration,
            volume: 1,
            plays: 1,
          });
      }
      if (previous) {
        Object.assign(previous, {
          video,
          frames,
          embeddedCues,
          title: file.name,
          w,
          h,
        });
        if (linked) previous.videoSource = file.name;
        for (const def of Object.values(session.scene.symbols))
          for (const p of def.children ?? [])
            if (p.symbol === id) fitVideo(p, previous, true);
        refresh();
      } else {
        session.scene.symbols[id] = {
          kind: "video",
          title: file.name,
          soundtrack,
          ...(linked ? { videoSource: file.name } : {}),
          frames,
          video,
          embeddedCues,
          w,
          h,
          registration: mode === "movie" ? {} : { sync: mode },
        };
        if (libraryOnly) refresh();
        else {
          if (
            resize &&
            session.root === session.scene.symbols[session.scene.root]
          ) {
            session.scene.width = w;
            session.scene.height = h;
            if (session.root.art?.[0]?.[0] === "rect") {
              session.root.art[0][3] = w;
              session.root.art[0][4] = h;
            }
            session.zoom = null;
          }
          if (extend)
            session.root.frames = Math.max(
              session.root.frames,
              start + frames - 1,
            );
          place(id, false, 0, 0, start, guide);
        }
      }
      const message = linked
        ? "Linked " + file.name + ". Relink after reopening."
        : "Embedded " +
          frames +
          (sound
            ? " video frames with stereo sound."
            : " silent video frames at " + fps + " fps.");
      note(
        message +
          (libraryOnly ? " Added to Library only." : "") +
          (updateSound ? " Updated soundtrack. Existing cues kept." : ""),
      );
    } catch (error) {
      note("Video import failed. " + error.message);
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  return { hasSoundtrack, soundtrackHint, chooseVideo };
}
