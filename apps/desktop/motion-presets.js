import { newFilter, reliefTypes } from "./effects.js";
import { pose } from "./player.js";
import { curveLimit, channels } from "./motion-curves.js";

export function createMotionPresets(
  session,
  {
    clone,
    note,
    symbol,
    checkpoint,
    download,
    gradientControls,
    transformPoint,
    button,
    field,
    options,
    replaceFrames,
    refresh,
    inspect,
  },
) {
  // Presets live in the browser profile. Only applying one changes document history.
  function presetLibrary(box, kind, source, validate, apply) {
    const key = "studio.presets." + kind;
    const library = new Map(JSON.parse(localStorage.getItem(key) ?? "[]"));
    const panel = document.createElement("details");
    panel.className = "wide presets";
    panel.setAttribute("aria-label", kind + " presets");
    const title = document.createElement("summary");
    title.textContent = kind + " presets";
    const select = document.createElement("select"),
      name = document.createElement("input"),
      file = document.createElement("input");
    select.setAttribute("aria-label", kind + " preset");
    name.setAttribute("aria-label", kind + " preset name");
    name.placeholder = "Preset name";
    file.type = "file";
    file.accept = ".xml";
    file.hidden = true;
    panel.append(title, select, name, file);
    box.append(panel);
    function storePreset(label, value, old) {
      const cleaned = label.trim();
      if (!cleaned || library.has(cleaned))
        return note("Choose a unique preset name.");
      library.delete(old);
      library.set(cleaned, clone(value));
      sync(cleaned);
    }
    function sync(selected) {
      select.replaceChildren();
      for (const label of library.keys()) select.add(new Option(label, label));
      if (selected) select.value = selected;
      name.value = select.value;
      for (const control of actions) control.disabled = !library.size;
      localStorage.setItem(key, JSON.stringify([...library]));
    }
    select.onchange = () => (name.value = select.value);
    button(panel, "Save preset", () =>
      storePreset(name.value, source),
    ).disabled = !source;
    button(panel, "Import XML", () => file.click());
    file.onchange = async () => {
      const input = file.files[0];
      file.value = "";
      try {
        if (input.size > 262144) throw Error();
        const xml = new DOMParser().parseFromString(
          await input.text(),
          "application/xml",
        ).documentElement;
        if (
          xml.localName !== "StudioPreset" ||
          xml.getAttribute("type") !== kind
        )
          throw Error();
        const value = JSON.parse(xml.textContent);
        if (!validate(value)) throw Error();
        storePreset(xml.getAttribute("name"), value);
      } catch {
        note("Invalid " + kind + " preset XML.");
      }
    };
    const actions = [
      button(panel, "Apply preset", (event) => {
        if (kind !== "Motion") checkpoint("Apply preset");
        apply(clone(library.get(select.value)), event);
        refresh();
      }),
      button(panel, "Rename preset", () =>
        storePreset(name.value, library.get(select.value), select.value),
      ),
      button(panel, "Delete preset", () => {
        library.delete(select.value);
        sync();
      }),
      button(panel, "Export XML", () => {
        const root = document.implementation.createDocument(
          null,
          "StudioPreset",
        ).documentElement;
        root.setAttribute("type", kind);
        root.setAttribute("name", select.value);
        root.textContent = JSON.stringify(library.get(select.value));
        download(
          new XMLSerializer().serializeToString(root),
          "-" + kind + ".xml",
        );
      }),
    ];
    sync();
  }
  // Keep the six positional values in their original order for existing XML
  // and browser presets. Optional fields carry the newer animation channels.
  const planeChannels = ["shearX", "shearY", "tiltX", "tiltY", "depth"];
  const motionChannels = [...channels, ...planeChannels];
  let copiedMotion;
  function motionSource(p) {
    const times = Object.keys(p.keys ?? {}).map(Number);
    if (times.length < 2 || !times.some((n) => p.keys[n].tween)) return null;
    // Arc-length timing is regenerated from authored positions at the
    // destination. Copying the evaluated waypoint would rove it twice.
    const source = { ...p, rovingSpans: undefined };
    const colored = p.colorEffect || times.some((n) => p.keys[n].colorEffect);
    return times.map((n, i) => {
      const v = pose(source, n);
      const key = {
        at: n - times[0],
        values: channels.map((k) => v[k]),
        tween: !!v.tween,
        ease: v.ease ?? "linear",
        bendX: v.bendX ?? 0,
        bendY: v.bendY ?? 0,
        curves: Object.fromEntries(
          Object.entries(v.curves ?? {}).filter(([k]) =>
            motionChannels.includes(k),
          ),
        ),
        channels: v.channels?.filter((key) => motionChannels.includes(key)),
        split: v.split,
        rove: v.rove,
        spin: v.spin,
      };
      for (const k of planeChannels) if (k in v) key[k] = v[k];
      if (colored)
        key.colorEffect = v.colorEffect ?? {
          mode: "none",
          values: [100, 100, 100, 100, 0, 0, 0, 0],
        };
      if (!i && p.perspective) {
        const [x, y] = transformPoint(p);
        key.perspective = {
          ...p.perspective,
          x: p.perspective.x - x,
          y: p.perspective.y - y,
        };
      }
      return key;
    });
  }
  function motionTransfer(box, p) {
    const source = motionSource(p);
    const copy = button(box, "Copy motion", () => {
      copiedMotion = clone(source);
      paste.disabled = false;
      note("Motion copied. Select a destination layer and frame.");
    });
    copy.disabled = !source;
    const paste = button(box, "Paste motion", (event) => {
      applyMotion(p, copiedMotion, event);
      refresh();
    });
    paste.disabled = !copiedMotion;
    paste.title = "Shift-click to end at the current position";
    presetLibrary(box, "Motion", source, validMotion, (data, event) =>
      applyMotion(p, data, event),
    );
  }
  // Built-in examples use the same editable motion keys as custom presets.
  // The miniature is independent of playback, history and the document canvas.
  const motionTemplates = {
    "Slide right": {
      1: { visible: true, tween: true, ease: "smooth" },
      24: { visible: true, x: 120 },
    },
    "Arc jump": {
      1: { visible: true, tween: true, bendY: -48 },
      18: { visible: true, x: 96 },
    },
    "Full turn": {
      1: { visible: true, tween: true, ease: "smooth" },
      24: { visible: true, rotation: 360 },
    },
    Pulse: {
      1: { visible: true, tween: true, ease: "out" },
      9: { visible: true, tween: true, scaleX: 1.5, scaleY: 1.5, ease: "in" },
      17: { visible: true },
    },
    "Drop and settle": {
      1: { visible: true, tween: true, ease: "in" },
      12: { visible: true, y: 56, tween: true, ease: "out" },
      17: { visible: true, y: 40, tween: true, ease: "in" },
      22: { visible: true, y: 56 },
    },
  };
  function builtInMotion(box, p) {
    const panel = document.createElement("details");
    panel.className = "wide presets";
    panel.setAttribute("aria-label", "Built-in motion");
    const summary = document.createElement("summary");
    summary.textContent = "Built-in motion";
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Built-in preset");
    for (const name of Object.keys(motionTemplates))
      select.add(new Option(name, name));
    const preview = document.createElement("div");
    preview.style.cssText =
      "display:grid;place-items:center;height:112px;overflow:hidden;background:#191d25;border-radius:8px";
    const marker = document.createElement("span");
    marker.style.cssText =
      "width:24px;height:24px;border-radius:4px 12px 12px 4px;background:#81e3ce;border-left:6px solid #ffc567";
    const description = document.createElement("small");
    preview.append(marker);
    panel.append(summary, select, preview, description);
    box.append(panel);
    let animation;
    const source = () => ({ keys: motionTemplates[select.value] });
    function play() {
      animation?.cancel();
      const clip = source();
      const length = Number(Object.keys(clip.keys).at(-1));
      const samples = Array.from({ length }, (_, i) => pose(clip, i + 1));
      const center = (axis) => {
        const values = samples.map((v) => v[axis]);
        return (Math.max(...values) + Math.min(...values)) / 2;
      };
      const x = center("x"),
        y = center("y");
      description.textContent =
        length + " frames · Shift-click Apply to end at the current position.";
      const frames = samples.map((v) => ({
        transform:
          "translate(" +
          (v.x - x) +
          "px," +
          (v.y - y) +
          "px) rotate(" +
          v.rotation +
          "deg) scale(" +
          v.scaleX +
          "," +
          v.scaleY +
          ")",
      }));
      animation = marker.animate(frames, {
        duration: (1000 * length) / session.scene.fps,
        iterations: Infinity,
      });
    }
    function autoPlay() {
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
      else {
        animation?.cancel();
        description.textContent = Object.keys(source().keys).at(-1) + " frames";
      }
    }
    select.onchange = autoPlay;
    panel.ontoggle = () => {
      if (panel.open) autoPlay();
      else animation?.cancel();
    };
    panel.addEventListener("focusout", (event) => {
      if (!panel.contains(event.relatedTarget)) animation?.pause();
    });
    button(panel, "Preview motion", play);
    button(panel, "Apply motion", (event) => {
      applyMotion(p, motionSource(source()), event);
      refresh();
    });
  }
  function validEase(value) {
    return (
      ["linear", "smooth", "in", "out"].includes(value) ||
      (Array.isArray(value) &&
        value.length % 6 === 4 &&
        value.length <= 94 &&
        value.every(Number.isFinite) &&
        value.every((v, i) => {
          if (i % 2) return true;
          const at = i - (i % 6),
            start = value[at - 2] ?? 0;
          if (i % 6 === 4) return v > start && v < 1;
          return v >= start && v <= (value[at + 4] ?? 1);
        }))
    );
  }
  function validMotionColor(style) {
    return (
      ["none", "tint", "alpha", "brightness", "advanced"].includes(
        style?.mode,
      ) &&
      Array.isArray(style.values) &&
      style.values.length === 8 &&
      style.values.every(Number.isFinite) &&
      (style.mode === "none" ||
        style.mode === "advanced" ||
        Number.isFinite(style.amount)) &&
      (style.mode !== "tint" || /^#[a-f0-9]{6}$/i.test(style.color))
    );
  }
  function validMotionCamera(camera) {
    return (
      [camera?.x, camera?.y, camera?.distance].every(Number.isFinite) &&
      camera.distance >= 1 &&
      typeof camera.global === "boolean"
    );
  }
  function validMotion(data) {
    return (
      Array.isArray(data) &&
      data.length >= 2 &&
      data[0]?.at === 0 &&
      data.some((key, i) => i < data.length - 1 && key?.tween) &&
      data.every(
        (key, i) =>
          Number.isInteger(key?.at) &&
          key.at < 2000 &&
          (!i || key.at > data[i - 1].at) &&
          typeof key.tween === "boolean" &&
          (key.split === undefined || typeof key.split === "boolean") &&
          (key.rove === undefined || typeof key.rove === "boolean") &&
          (key.spin === undefined ||
            (["cw", "ccw", "nearest", "none"].includes(key.spin?.direction) &&
              Number.isSafeInteger(key.spin.turns) &&
              key.spin.turns >= 0)) &&
          planeChannels.every(
            (k) => key[k] === undefined || Number.isFinite(key[k]),
          ) &&
          (key.colorEffect === undefined ||
            validMotionColor(key.colorEffect)) &&
          (key.perspective === undefined ||
            (!i && validMotionCamera(key.perspective))) &&
          Array.isArray(key.values) &&
          key.values.length === channels.length &&
          key.values.every(Number.isFinite) &&
          Number.isFinite(key.bendX) &&
          Number.isFinite(key.bendY) &&
          (key.channels === undefined ||
            (Array.isArray(key.channels) &&
              key.channels.every((k) => motionChannels.includes(k)))) &&
          validEase(key.ease) &&
          key.curves &&
          typeof key.curves === "object" &&
          !Array.isArray(key.curves) &&
          Object.entries(key.curves).every(
            ([k, v]) =>
              motionChannels.includes(k) && (v === "" || validEase(v)),
          ),
      )
    );
  }
  function applyMotion(p, data, event) {
    if (!validMotion(data)) return note("Invalid Motion preset.");
    const last = session.frame + data.at(-1).at;
    if (session.root.stateButton)
      return note("Button timelines have four states.");
    if (last > 2000) return note("Motion exceeds the 2,000 frame limit.");
    const selected = session.selectedRows.length
      ? session.selectedRows.map((i) => session.items[i])
      : Array.from(session.selectedLayers);
    const targets = (selected.includes(p) ? selected : [p]).filter(
      (layer) => !layer.locked && !layer.hidden,
    );
    if (!targets.length) return note("Select a visible, unlocked layer.");
    if (
      (data[0].perspective || data.some((key) => key.colorEffect)) &&
      targets.some((layer) => {
        const d = symbol(layer);
        return d.field || d.button || d.stateButton;
      })
    )
      return note("Choose artwork or a MovieClip for color or 3D motion.");
    checkpoint("Apply motion");
    for (const target of targets) placeMotion(target, clone(data), event, last);
  }
  function placeMotion(p, data, event, last) {
    const origin = pose(p, session.frame),
      reference = event.shiftKey ? data.at(-1) : data[0];
    if (data[0].perspective && !p.perspective) {
      const [x, y] = transformPoint(p);
      const camera = data[0].perspective;
      p.perspective = {
        x: x + camera.x,
        y: y + camera.y,
        distance: camera.distance,
        global: camera.global,
      };
    }
    const extras = planeChannels.filter((k) => data.some((key) => k in key));
    const keys = {};
    for (const [index, key] of data.entries()) {
      const target = {
        ...origin,
        tween: index < data.length - 1 && key.tween,
        ease: key.ease,
        bendX: key.bendX,
        bendY: key.bendY,
        curves: key.curves,
        channels: key.channels,
        split: key.split,
        rove: key.rove,
        spin: key.spin,
        visible: true,
      };
      for (const [i, channel] of channels.entries()) {
        target[channel] =
          origin[channel] + (key.values[i] - reference.values[i]);
      }
      for (const k of extras)
        target[k] = (origin[k] ?? 0) + ((key[k] ?? 0) - (reference[k] ?? 0));
      if (key.colorEffect) target.colorEffect = key.colorEffect;
      target.alpha = Math.min(1, Math.max(0, target.alpha));
      keys[key.at] = target;
    }
    const next = Object.keys(p.keys ?? {})
      .map(Number)
      .find((n) => n > last);
    session.root.frames = Math.max(session.root.frames, last);
    replaceFrames(
      p,
      session.frame,
      next ? next - 1 : session.root.frames,
      keys,
    );
  }
  function validRelief(fx) {
    const stops = fx.gradientStops;
    return (
      ["inner", "outer", "full"].includes(fx.region) &&
      ["1", "2", "3"].includes(fx.quality) &&
      [fx.angle, fx.distance, fx.strength].every(Number.isFinite) &&
      Array.isArray(stops) &&
      stops.length >= 2 &&
      stops.length <= 15 &&
      stops.every(
        (s) =>
          /^#[0-9a-f]{6}$/i.test(s.color) &&
          [s.alpha, s.offset].every(
            (v) => Number.isFinite(v) && v >= 0 && v <= 1,
          ),
      )
    );
  }
  function validFilters(items) {
    return (
      Array.isArray(items) &&
      items.length > 0 &&
      items.every(
        (item) =>
          Object.hasOwn(filterNames, item.type) &&
          (!reliefTypes.has(item.type) || validRelief(item)) &&
          (item.radiusY === undefined ||
            (Number.isFinite(item.radiusY) &&
              item.radiusY >= 0 &&
              item.radiusY <= 100)) &&
          /^#[0-9a-f]{6}$/i.test(item.color) &&
          [
            "x",
            "y",
            "radius",
            "brightness",
            "contrast",
            "saturation",
            "hue",
          ].every((k) => Number.isFinite(item[k])),
      )
    );
  }
  const filterIndex = new WeakMap();
  let filterClipboard = [];
  const filterNames = {
    shadow: "Drop shadow",
    glow: "Glow",
    bevel: "Bevel",
    gradientGlow: "Gradient glow",
    gradientBevel: "Gradient bevel",
    blur: "Blur",
    color: "Adjust color",
  };
  // A color effect is an instance transform, independent of the symbol's paint.
  // Keep the eight coefficients with the key so intermediate poses can be baked.
  function colorEffectControls(p) {
    const key = p.keys?.[session.frame] ?? p;
    const style = key.colorEffect ?? p.colorEffect;
    const identity = [100, 100, 100, 100, 0, 0, 0, 0];
    const write = (mode, amount, color) => {
      const v = identity.slice();
      if (mode === "alpha") v[3] = amount;
      if (mode === "brightness" || mode === "tint") {
        for (let i = 0; i < 3; i++) {
          v[i] = 100 - Math.abs(amount);
          const target =
            mode === "tint"
              ? parseInt(color.slice(i * 2 + 1, i * 2 + 3), 16)
              : 255;
          v[i + 4] = (target * Math.max(0, amount)) / 100;
        }
      }
      key.colorEffect = { mode, amount, color, values: v };
    };
    options(
      "Instance color",
      style?.mode ?? "none",
      {
        none: "None",
        brightness: "Brightness",
        tint: "Tint",
        alpha: "Alpha",
        advanced: "Advanced",
      },
      (mode) => {
        if (mode === "none" && key === p) delete p.colorEffect;
        else if (mode === "advanced" && style)
          key.colorEffect = { mode, values: style.values.slice() };
        else
          write(
            mode,
            mode === "alpha" ? 100 : mode === "tint" ? 50 : 0,
            "#ff0000",
          );
      },
    );
    if (!style || style.mode === "none") return;
    if (style.mode === "advanced") {
      for (let i = 0; i < 8; i++) {
        const title =
          ["Red", "Green", "Blue", "Alpha"][i % 4] +
          (i < 4 ? " multiplier %" : " offset");
        const limit = i < 4 ? 100 : 255;
        field(
          title,
          style.values[i],
          (value) => {
            key.colorEffect = clone(style);
            key.colorEffect.values[i] = Math.min(
              limit,
              Math.max(-limit, value),
            );
          },
          "number",
        );
      }
      return;
    }
    if (style.mode === "tint")
      field(
        "Tint color",
        style.color,
        (c) => write("tint", style.amount, c),
        "color",
      );
    field(
      "Color amount %",
      style.amount,
      (amount) => {
        write(
          style.mode,
          Math.min(
            100,
            Math.max(style.mode === "brightness" ? -100 : 0, amount),
          ),
          style.color,
        );
      },
      "number",
    );
  }
  function filters(box, p) {
    const list = p.effect ? [p.effect].flat() : [];
    const index = Math.min(filterIndex.get(p) ?? 0, list.length - 1);
    const fx = list[index];
    function commit(stack, focus) {
      if (stack.length) p.effect = stack;
      else delete p.effect;
      filterIndex.set(p, Math.max(0, focus));
    }
    function command(label, fn) {
      return button(box, label, (event) => {
        checkpoint(label);
        fn(event);
        refresh();
      });
    }
    for (const [i, item] of list.entries()) {
      button(
        box,
        i + 1 + " · " + filterNames[item.type],
        () => {
          filterIndex.set(p, i);
          inspect();
        },
        i === index,
      );
      const toggle = command(
        item.disabled
          ? "Enable effect " + (i + 1)
          : "Disable effect " + (i + 1),
        (event) => {
          if (event.ctrlKey) {
            const disabled = !item.disabled;
            for (const entry of list) entry.disabled = disabled;
          } else if (event.altKey) {
            const enable = !!item.disabled;
            for (const entry of list)
              entry.disabled = entry === item ? !enable : enable;
          } else item.disabled = !item.disabled;
        },
      );
      // macOS routes Control-click to contextmenu.
      toggle.oncontextmenu = (event) => {
        if (event.ctrlKey) {
          event.preventDefault();
          toggle.onclick(event);
        }
      };
    }
    options(
      "Effect",
      fx?.type ?? "",
      { "": "None", ...filterNames },
      (type) => {
        const at = Math.max(0, index);
        if (!type) list.splice(at, 1);
        else list[at] = newFilter(type);
        commit(list, at);
      },
    );
    if (fx) {
      options(
        "Add effect",
        "",
        { "": "Choose filter…", ...filterNames },
        (type) => commit([...list, newFilter(type)], list.length),
      );
      for (const [title, step] of [
        ["Effect earlier", -1],
        ["Effect later", 1],
      ]) {
        const dest = index + step;
        command(title, () => {
          list.splice(index, 1);
          list.splice(dest, 0, fx);
          commit(list, dest);
        }).disabled = !list[dest];
      }
      for (const [label, disabled] of [
        ["Enable all effects", false],
        ["Disable all effects", true],
      ])
        command(label, () => {
          for (const item of list) item.disabled = disabled;
        });
      for (const [title, source] of [
        ["Copy effect", [fx]],
        ["Copy all effects", list],
      ]) {
        button(box, title, () => {
          filterClipboard = clone(source);
          inspect();
        });
      }
    }
    command("Paste effects", () =>
      commit([...list, ...clone(filterClipboard)], list.length),
    ).disabled = !filterClipboard.length;
    presetLibrary(
      box,
      "Filter",
      list.length ? list : null,
      validFilters,
      (stack) => commit(stack, 0),
    );
    if (fx) {
      const param = (k, label, min, max, initial) =>
        field(
          label,
          fx[k] ?? initial,
          (value) => (fx[k] = Math.max(min, Math.min(max, value))),
          "number",
        );
      if (fx.type === "color") {
        param("brightness", "Brightness %", 0, 400);
        param("contrast", "Contrast %", 0, 400);
        param("saturation", "Saturation %", 0, 400);
        param("hue", "Hue", -360, 360);
      } else {
        const linked = fx.radiusY === undefined;
        param("radius", linked ? "Softness" : "Softness X", 0, 100);
        if (!linked) param("radiusY", "Softness Y", 0, 100);
        command(linked ? "Separate blur axes" : "Link blur axes", () => {
          if (linked) fx.radiusY = fx.radius;
          else delete fx.radiusY;
        });
        if (reliefTypes.has(fx.type)) {
          options(
            "Effect region",
            fx.region,
            { inner: "Inner", outer: "Outer", full: "Full" },
            (value) => (fx.region = value),
          );
          options(
            "Effect quality",
            fx.quality,
            { 1: "Low", 2: "Medium", 3: "High" },
            (value) => (fx.quality = value),
          );
          param("angle", "Effect angle °", -360, 360);
          param("distance", "Effect distance", -255, 255);
          param("strength", "Effect strength %", 0, 1000);
          command(
            fx.knockout ? "Restore effect source" : "Knockout effect",
            () => {
              fx.knockout = !fx.knockout;
            },
          );
          if (fx.type === "bevel") {
            for (const [i, title] of ["shadow", "highlight"].entries()) {
              const stop = fx.gradientStops[i];
              field(
                "Effect " + title,
                stop.color,
                (v) => (stop.color = v),
                "color",
              );
              field(
                "Effect " + title + " %",
                stop.alpha * 100,
                (v) => (stop.alpha = curveLimit(v / 100)),
                "number",
              );
            }
          } else gradientControls(box, null, fx);
        } else if (fx.type !== "blur") {
          field("Effect color", fx.color, (c) => (fx.color = c), "color");
          param("opacity", "Effect opacity %", 0, 100, 100);
          param("strength", "Effect strength %", 0, 1000, 100);
          options(
            "Effect region",
            fx.region ?? "outer",
            { outer: "Outer", inner: "Inner" },
            (value) => (fx.region = value),
          );
          command(
            fx.knockout ? "Restore effect source" : "Knockout effect",
            () => (fx.knockout = !fx.knockout),
          );
          if (fx.type === "shadow")
            command(
              fx.hideObject ? "Show shadow source" : "Hide shadow source",
              () => (fx.hideObject = !fx.hideObject),
            );
        }
        if (fx.type === "shadow") {
          param("x", "Offset X", -1000, 1000);
          param("y", "Offset Y", -1000, 1000);
        }
      }
    }
  }
  return { motionTransfer, builtInMotion, colorEffectControls, filters };
}
