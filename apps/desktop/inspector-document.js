import { sceneList } from "./player.js";

export function createDocumentControls(
  session,
  {
    $,
    note,
    checkpoint,
    saveLegacy,
    quickMovie,
    chooseMovie,
    renderMovie,
    rasterize,
    exportSvg,
    button,
    field,
    numeric,
    options,
    sceneOrderControls,
    refresh,
    writeMarkers,
  },
) {
  function documentControls(box) {
    if (session.path.length === 1) {
      const list = sceneList(session.root);
      const currentScene = list.findLast((s) => s.start <= session.frame);
      options(
        "Go to scene",
        String(currentScene.start),
        Object.fromEntries(list.map((s) => [s.start, s.name])),
        (start) => (session.frame = Number(start)),
      );
      field(
        "Scene start",
        list.find((s) => s.start === session.frame)?.name ?? "",
        (value) => {
          const name = value.trim();
          if (
            name &&
            list.some((s) => s.name === name && s.start !== session.frame)
          )
            return note("Choose a unique scene name.");
          session.root.sceneStarts ??= {};
          if (name) session.root.sceneStarts[session.frame] = name;
          else delete session.root.sceneStarts[session.frame];
        },
      );
      sceneOrderControls(box, list, currentScene);
      numeric(session.scene, "width", "Width");
      numeric(session.scene, "height", "Height");
      button(box, "SVG · Current frame", exportSvg).id = "svgExport";
      button(box, "PNG sequence + sheet", () => rasterize()).id = "sheet";
      button(box, "Sprite sheet options", () =>
        $("atlasDialog").showModal(),
      ).id = "atlas";
      button(box, "CreateJS stage sprite", () =>
        rasterize(false, null, true),
      ).id = "createjsExport";
      button(box, "SWF bitmap frames", () => rasterize(true)).id = "swfExport";
      button(box, "XFL beta", () => saveLegacy(".xfl")).id = "xflExport";
      button(box, "FLA beta", () => saveLegacy(".fla")).id = "flaExport";
      button(box, "Export MP4", quickMovie).id = "mp4Export";
      button(box, "Video export options…", chooseMovie).id = "movieSettings";
      button(box, "Export WAV…", () => chooseMovie("wav")).id = "wavExport";
      button(box, "Export WebM", () =>
        renderMovie(1, session.scene.symbols[session.scene.root].frames, true),
      ).id = "videoExport";
      options(
        "Publish hidden layers",
        session.scene.includeHidden === false ? "exclude" : "include",
        { include: "Include", exclude: "Exclude" },
        (v) => (session.scene.includeHidden = v === "include"),
      );
      field(
        "FPS",
        session.scene.fps,
        (v) =>
          (session.scene.fps = Math.min(
            120,
            Math.max(1, Math.round(v * 1000) / 1000),
          )),
        "number",
      ).step = 0.001;
    } else
      field(
        "Symbol name",
        session.root.title ?? session.path.at(-1),
        (title) => (session.root.title = title),
      );
    if (!session.root.stateButton)
      field(
        "Frames",
        session.root.frames,
        (v) => {
          session.root.frames = Math.max(
            session.frame,
            Math.min(2000, Math.round(v)),
          );
          for (const p of session.items)
            writeMarkers(p, session.root.frames + 1, Infinity);
          for (const start in session.root.sceneStarts)
            if (+start > session.root.frames)
              delete session.root.sceneStarts[start];
        },
        "number",
      );
    if (session.path.length === 1)
      field(
        "Background",
        session.root.art[0][5],
        (v) => {
          session.root.art[0] = [
            "rect",
            0,
            0,
            session.scene.width,
            session.scene.height,
            v,
          ];
        },
        "color",
      );
  }

  function layerControls(box, p) {
    for (const [key, on, off] of [
      ["locked", "Unlock layer", "Lock layer"],
      ["hidden", "Show layer", "Hide layer"],
      ["guide", "Remove guide", "Make guide"],
    ]) {
      button(
        box,
        p[key] ? on : off,
        () => {
          checkpoint("Change layer visibility or lock");
          p[key] = !p[key];
          refresh();
        },
        p[key],
      );
    }
    options(
      "Layer height",
      String(p.rowHeight ?? 1),
      { 1: "Normal", 2: "Double", 3: "Triple" },
      (value) => (p.rowHeight = Number(value)),
    );
    if (p.locked) return;
    if (p.wire)
      field(
        "Layer outline color",
        p.wireColor ?? "#65baff",
        (c) => (p.wireColor = c),
        "color",
      );
    for (const [name, step] of [
      ["Lower layer", -1],
      ["Raise layer", 1],
    ]) {
      const index = session.selected + step;
      button(box, name, () => {
        checkpoint(name);
        session.items.splice(session.selected, 1);
        session.items.splice(index, 0, p);
        session.selected = index;
        refresh();
      }).disabled = !session.items[index];
    }
  }

  return { documentControls, layerControls };
}
