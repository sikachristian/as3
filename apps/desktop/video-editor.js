import { graphicFrame } from "./player.js";

export function createVideoEditor(
  session,
  { $, checkpoint, download, button, field, refresh },
) {
  // Store trims on the placement, never on shared image data or audio.
  // Keep the first-frame offset if it is still inside the new source range.
  function fitVideo(p, def, replacing = false) {
    // Keep the authored range while a shorter source is in use. A manual
    // timing edit supersedes it, even if the next source is long enough.
    if (replacing && p.videoHold) {
      p.start = p.videoHold.start;
      p.videoTrim = p.videoHold.trim;
    }
    delete p.videoHold;
    if (replacing && (p.start > def.frames || p.videoTrim?.[1] > def.frames))
      p.videoHold = { start: p.start, trim: p.videoTrim };
    if (!def.video) delete p.videoTrim;
    if (p.videoTrim) {
      p.videoTrim = p.videoTrim.map((n) => Math.min(n, def.frames));
    }
    const [begin, end] = (p.sync && p.videoTrim) || [1, def.frames];
    p.start = Math.min(end, Math.max(begin, p.start ?? 1));
  }
  function trimVideo(box, p, def) {
    const [begin, end] = p.videoTrim ?? [1, def.frames];
    function point(title, value, min, max, change) {
      const input = field(
        title,
        value,
        (n) => {
          change(Math.min(max, Math.max(min, Math.round(n))));
          fitVideo(p, def);
        },
        "number",
      );
      input.min = min;
      input.max = max;
    }
    point("Video in", begin, 1, end, (n) => {
      if (p.start === begin) p.start = n;
      p.videoTrim = [n, end];
    });
    point("Video out", end, begin, def.frames, (n) => {
      p.videoTrim = [begin, n];
    });
    const hint = document.createElement("small");
    hint.className = "wide";
    hint.textContent =
      "Source range " +
      begin +
      "–" +
      end +
      " of " +
      def.frames +
      " frames · Separate audio stays on its timeline.";
    if (p.videoHold)
      hint.textContent +=
        " A longer replacement restores the original range unless you edit it.";
    box.append(hint);
    button(box, "Reset video trim", () => {
      checkpoint("Reset video trim");
      delete p.videoHold;
      delete p.videoTrim;
      p.start = 1;
      refresh();
    }).className = "wide";
  }
  // Cue times use source frames, independent of where this instance is placed.
  function videoMarkers(p, def) {
    const dialog = $("videoMarkers");
    const list = $("markerRows");
    const status = $("markerStatus");
    const duration = def.frames;
    const embedded = $("embeddedMarkers");
    embedded.replaceChildren();
    for (const cue of def.embeddedCues ?? []) {
      const entry = document.createElement("li");
      entry.textContent =
        cue.frame +
        " · " +
        cue.name +
        " · " +
        cue.type +
        " · " +
        JSON.stringify(cue.parameters);
      embedded.append(entry);
    }
    embedded.hidden = !embedded.childElementCount;
    const add = (point, existing = false) => {
      const row = document.createElement("div");
      const input = (title, value, type = "text") => {
        const field = document.createElement("input");
        field.type = type;
        field.setAttribute("aria-label", title);
        field.value = value;
        row.append(field);
        return field;
      };
      const at = input("Source frame", point.frame, "number");
      at.min = 1;
      at.max = duration;
      // A shorter relink can leave a marker beyond the available footage.
      // Preserve its original source time without allowing new invalid times.
      if (existing && point.frame > duration) {
        at.title =
          "Outside the current source. Edit the frame or relink longer footage.";
        at.oninput = () => {
          at.max = at.valueAsNumber === point.frame ? point.frame : duration;
        };
        at.oninput();
      }
      input("Marker name", point.name);
      input("Parameters", JSON.stringify(point.parameters));
      button(row, "Remove", () => row.remove());
      list.append(row);
    };
    function collect() {
      const points = Array.from(list.children, (row) => {
        const [at, label, data] = row.children;
        const frame = at.valueAsNumber;
        const name = label.value.trim();
        const parameters = JSON.parse(data.value);
        if (
          !name ||
          !at.value ||
          !at.checkValidity() ||
          !parameters ||
          typeof parameters !== "object" ||
          Array.isArray(parameters)
        )
          throw Error();
        return { frame, name, parameters };
      });
      return points.sort((a, b) => a.frame - b.frame);
    }
    const run = (action) => {
      try {
        action(collect());
      } catch {
        status.textContent = "Check each source frame, name and JSON object.";
      }
    };
    list.replaceChildren();
    for (const point of p.videoCues ?? []) add(point, true);
    status.textContent =
      duration + " source frames at " + session.scene.fps + " fps";
    if (p.sync && p.videoTrim)
      status.textContent += " · Playing frames " + p.videoTrim.join("–");
    if (p.videoCues?.some((point) => point.frame > duration))
      status.textContent += " · Markers past the source end are inactive.";
    $("addMarker").onclick = () => {
      add({
        frame: graphicFrame(p, session.frame, duration),
        name: "Cue " + (list.childElementCount + 1),
        parameters: {},
      });
      list.lastChild.children[1].select();
    };
    $("saveMarkers").onclick = () =>
      run((points) => {
        checkpoint("Edit video markers");
        p.videoCues = points;
        dialog.close();
        refresh();
      });
    $("exportMarkers").onclick = () =>
      run((points) => {
        const xml = document.implementation.createDocument(null, "VideoCues");
        for (const { frame, name, parameters } of points) {
          const el = xml.createElement("CuePoint");
          el.setAttribute("frame", frame);
          el.setAttribute("name", name);
          el.textContent = JSON.stringify(parameters);
          xml.documentElement.append(el);
        }
        download(new XMLSerializer().serializeToString(xml), "-cues.xml");
      });
    $("loadMarkers").onchange = async (event) => {
      const input = event.target;
      const xml = new DOMParser().parseFromString(
        await input.files[0].text(),
        "application/xml",
      );
      input.value = "";
      const old = [...list.children];
      try {
        if (xml.documentElement.tagName !== "VideoCues") throw Error();
        list.replaceChildren();
        for (const el of xml.documentElement.children) {
          add({
            frame: el.getAttribute("frame"),
            name: el.getAttribute("name"),
            parameters: JSON.parse(el.textContent),
          });
        }
        status.textContent = "Loaded " + collect().length + " cue points.";
      } catch {
        list.replaceChildren(...old);
        status.textContent = "Invalid Studio cue point XML.";
      }
    };
    dialog.showModal();
  }

  return { fitVideo, trimVideo, videoMarkers };
}
