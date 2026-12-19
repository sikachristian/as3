import { newFilter, reliefTypes } from "./effects.js";
import { curveLimit } from "./motion-curves.js";

export function createFilterControls(
  {
    clone,
    checkpoint,
    gradientControls,
    button,
    field,
    options,
    refresh,
    inspect,
  },
  presetLibrary,
) {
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
  return filters;
}
