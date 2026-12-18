import { pose, contour, graphicFrame, sceneList } from "./player.js";

// Wire the inspector once. Event handlers read the current selection through
// session so an asynchronous font load cannot restore an old selection.
export function createInspector(
  session,
  {
    $,
    typefaces,
    loadTypeface,
    clone,
    note,
    symbol,
    current,
    checkpoint,
    choose,
    saveLegacy,
    quickMovie,
    chooseMovie,
    renderMovie,
    rasterize,
    exportSvg,
    resolvedPoses,
    armatureReferences,
    releaseBranches,
    branchControls,
    usesBone,
    boneTiming,
    keyJoint,
    degrees,
    keySilhouette,
    shapeControls,
    shapeHintControls,
    penControls,
    motionControls,
    gradientShapes,
    gradientControls,
    gradientGeometry,
    setGradientAxis,
    enableWidths,
    widthInspector,
    anchoredTransform,
    freeSettings,
    slideFields,
    bounds,
    editInPlace,
    canSlice,
    sliceSettings,
    paint,
    button,
    field,
    numeric,
    polyControls,
    primitiveControls,
    updateArt,
    move,
    options,
    framePicker,
    customEase,
    graphSpan,
    propertyGraph,
    spinControls,
    motionChannel,
    curveEditor,
    motionTransfer,
    builtInMotion,
    colorEffectControls,
    filters,
    textBreakControls,
    bitmapTools,
    sceneOrderControls,
    fitVideo,
    trimVideo,
    videoMarkers,
    strokeOptions,
    navigate,
    recursive,
    duplicateDefinition,
    refresh,
    writeMarkers,
    duplicateMarkers,
    detachSoundLayer,
    clearKey,
    paintControls,
    eraserControls,
    brushControls,
    pathCommands,
    drawingSettings,
    pencilSettings,
    hasSoundtrack,
    soundtrackHint,
    chooseVideo,
  },
) {
  return inspect;
  function inspect() {
    const box = $("properties");
    box.replaceChildren();
    if (session.tool === "inkBottle" || session.tool === "bucket")
      return paintControls();
    if (session.tool === "eraser") return eraserControls();
    if (session.tool === "brush") return brushControls(box);
    if (session.tool === "pencil") {
      const settings = pencilSettings();
      const set = (key, value) => {
        settings[key] = value;
        session.doc.pencil = settings;
      };
      options(
        "Pencil mode",
        settings.mode,
        { ink: "Ink", smooth: "Smooth", straighten: "Straighten" },
        (mode) => set("mode", mode),
      );
      drawingSettings(settings, set);
      if (settings.mode !== "ink") {
        const strength = field(
          settings.mode === "smooth" ? "Smoothing" : "Straightening",
          settings.strength,
          (v) => set("strength", Math.max(0, Math.min(100, v))),
          "number",
        );
        Object.assign(strength, { min: 0, max: 100 });
      }
      field(
        "Stroke color",
        $("paint").value,
        (v) => ($("paint").value = v),
        "color",
      );
      field(
        "Stroke width",
        settings.width,
        (n) => set("width", Math.max(0.1, Math.min(200, n))),
        "number",
      );
      return;
    }
    if (session.tool === "polystar") {
      polyControls(session.polyTool);
      field("Fill", $("paint").value, (v) => ($("paint").value = v), "color");
      field(
        "Outline",
        session.polyTool.outline,
        (n) => (session.polyTool.outline = Math.max(0, n)),
        "number",
      );
      field(
        "Outline color",
        session.polyTool.lineColor,
        (c) => (session.polyTool.lineColor = c),
        "color",
      );
      return;
    }
    const p = current();
    $("convert").disabled = !p || !!p.locked;
    if (!p) return documentControls(box);
    layerControls(box, p);
    if (p.locked) return;
    const d = symbol(p),
      v = pose(p, session.frame);
    symbolControls(box, p, d, v);
    rigAndMaskControls(box, p, d, v);
    guideControls(box, p, d);
    accessControls(p, d);
    transformControls(box, p, d, v);
    geometryControls(box, p, d, v);
    textControls(box, p, d);
    artControls(box, p, d, v);
    playbackControls(box, p, d);
    instanceControls(box, p, d, v);
  }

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

  function symbolControls(box, p, d, v) {
    field(
      "Library name",
      d.title ?? p.symbol,
      (n) => (d.title = n.trim() || p.symbol),
    );
    bitmapTools(box, p, d);
    sliceSettings(box, p, d);
    if (p.erasures)
      button(box, "Restore erased areas", () => {
        checkpoint("Restore erased areas");
        delete p.erasures;
        refresh();
      });
    if (d.video) {
      if (d.frames > 1) {
        options(
          "Video controls",
          p.player?.skin ?? "",
          {
            "": "Standard timeline",
            dark: "Player · dark",
            light: "Player · light",
            hidden: "Player · no controls",
          },
          (skin) => {
            if (!skin) delete p.player;
            else {
              delete p.sync;
              p.player = { start: "once", ...p.player, skin };
            }
          },
        );
        if (p.player) {
          options(
            "Video start",
            p.player.start,
            {
              once: "Autoplay once",
              paused: "Wait for Play",
              loop: "Autoplay and loop",
            },
            (value) => (p.player.start = value),
          );
          const hint = document.createElement("small");
          hint.className = "wide";
          hint.textContent =
            "Controls appear in Test Movie and published HTML. Separate timeline sound stays on its timeline.";
          box.append(hint);
        }
      }
      button(box, "Video cue points…", () => videoMarkers(p, d)).className =
        "wide";
      button(box, d.videoSource ? "Relink video…" : "Replace video…", () =>
        chooseVideo(p.symbol),
      ).className = "wide";
      if (session.scene.sounds) {
        options(
          "Source soundtrack",
          d.soundtrack ?? "",
          {
            "": "None",
            ...Object.fromEntries(
              Object.entries(session.scene.sounds).map(([key, asset]) => [
                key,
                asset.name,
              ]),
            ),
          },
          (key) => {
            if (key) d.soundtrack = key;
            else delete d.soundtrack;
          },
        );
      }
      if (hasSoundtrack(d)) {
        const replace = button(
          box,
          d.videoSource
            ? "Relink video + soundtrack…"
            : "Replace video + soundtrack…",
          () => chooseVideo(p.symbol, true),
        );
        replace.className = "wide";
        replace.title = soundtrackHint(d);
      }
      if (d.videoSource && d.video.length)
        button(box, "Embed video", () => {
          checkpoint("Embed video");
          delete d.videoSource;
          refresh();
        }).className = "wide";
    }
    if (!d.button && !d.field && !d.bitmap && !d.bitmapFill && !d.video)
      field("AS3 class", d.linkage ?? "", (value) => {
        const name = value.trim();
        if (!name) {
          delete d.linkage;
          return;
        }
        if (
          !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
          Object.hasOwn(session.doc.sources ?? {}, name) ||
          Object.values(session.scene.symbols).some(
            (def) => def !== d && def.linkage === name,
          )
        )
          return note(
            "Choose a unique AS3 class starting with a capital letter.",
          );
        d.linkage = name;
      });
    const choices = {};
    for (const [id, def] of Object.entries(session.scene.symbols)) {
      if (
        !recursive(id) &&
        def.field === d.field &&
        !!def.button === !!d.button
      )
        choices[id] = def.title ?? id;
    }
    options("Swap symbol", p.symbol, choices, (id) => {
      session.editingStroke = null;
      p.symbol = id;
      fitVideo(p, symbol(p));
      if (p.scale9 && !canSlice(symbol(p))) delete p.scale9;
    });
  }

  function rigAndMaskControls(box, p, d, v) {
    if (!d.field && !d.button) {
      colorEffectControls(p);
      options(
        "Blend mode",
        p.blendMode ?? "normal",
        {
          normal: "Normal",
          layer: "Layer",
          multiply: "Multiply",
          screen: "Screen",
          lighten: "Lighten",
          darken: "Darken",
          difference: "Difference",
          add: "Add",
          overlay: "Overlay",
          hardlight: "Hardlight",
        },
        (value) => (p.blendMode = value),
      );
      const masks = { "": "No mask" };
      for (const layer of session.items)
        if (
          layer !== p &&
          (["ellipse", "circle", "rect"].includes(symbol(layer).kind) ||
            symbol(layer).children?.length ||
            symbol(layer).inlineArt)
        )
          masks[layer.name] = layer.name;
      const available = session.items.filter(
        (other) =>
          other !== p &&
          !other.ik &&
          !session.items.some(
            (owner) => owner !== p && usesBone(owner, other.name),
          ),
      );
      if (!session.items.some((owner) => usesBone(owner, p.name))) {
        const choices = (...exclude) =>
          Object.fromEntries(
            available
              .filter((o) => !exclude.includes(o.name))
              .map((o) => [o.name, o.name]),
          );
        options(
          "Lower bone",
          p.ik?.lower ?? "",
          { "": "No rig", ...choices("") },
          (lower) => {
            releaseBranches(p.name);
            if (!lower) {
              delete p.ik;
              return;
            }
            p.ik = { lower, target: "", a: 80, b: 80, reverse: false };
          },
        );
        if (p.ik) {
          const rig = p.ik;
          options(
            "Third bone",
            rig.hand ?? "",
            { "": "Two bones", ...choices(rig.lower, rig.target) },
            (hand) => {
              if (hand) {
                rig.hand = hand;
                rig.c ??= 40;
              } else {
                for (const branch of session.items)
                  if (
                    branch.ik?.parent === p.name &&
                    branch.ik.joint === "wrist"
                  )
                    branch.ik.joint = "tip";
                delete rig.hand;
                delete rig.handOffset;
                delete rig.c;
                delete rig.wristLimits;
                if (rig.skin?.bindings)
                  for (const [key, links] of Object.entries(
                    rig.skin.bindings,
                  )) {
                    const remaining = links.filter((id) => id !== 2);
                    if (remaining.length) rig.skin.bindings[key] = remaining;
                    else delete rig.skin.bindings[key];
                  }
              }
            },
          );
          if (rig.hand)
            field(
              "Third length",
              rig.c,
              (n) => (rig.c = Math.max(1, n)),
              "number",
            );
          const poses = resolvedPoses();
          const c = poses[session.selected]._chain;
          if (rig.target) branchControls(box, p, poses);
          if (c) {
            boneTiming(box, p, c.target.placement);
            for (const [name, prop, angle] of [
              ["Shoulder", "shoulderLimits", c.angle - c.base],
              ["Elbow", "elbowLimits", c.elbow],
              ...(c.hand ? [["Wrist", "wristLimits", c.wrist]] : []),
            ]) {
              slideFields(box, p, v, name, angle);
              const limits = rig[prop];
              options(
                name + " rotation",
                !limits ? "free" : limits[0] === limits[1] ? "fixed" : "range",
                { free: "Free", range: "Constrain", fixed: "Lock angle" },
                (mode) => {
                  if (mode === "free") delete rig[prop];
                  else if (mode === "range") rig[prop] = [-180, 180];
                  else {
                    const v = degrees(
                      Math.atan2(Math.sin(angle), Math.cos(angle)),
                    );
                    rig[prop] = [v, v];
                  }
                },
              );
              if (limits) {
                if (limits[0] === limits[1])
                  field(
                    name + " fixed angle",
                    limits[0],
                    (n) => {
                      limits[0] = limits[1] = Math.max(-180, Math.min(180, n));
                    },
                    "number",
                  );
                else {
                  field(
                    name + " minimum",
                    limits[0],
                    (n) => (limits[0] = Math.max(-180, Math.min(limits[1], n))),
                    "number",
                  );
                  field(
                    name + " maximum",
                    limits[1],
                    (n) => (limits[1] = Math.min(180, Math.max(limits[0], n))),
                    "number",
                  );
                }
              }
            }
            const skin = rig.skin;
            const sources = { "": "Rigid pieces", "@solid": "Smooth fill" };
            for (const [id, def] of Object.entries(session.scene.symbols)) {
              if ((def.art || def.bitmap) && def.w && def.h)
                sources[id] = def.title ?? id;
            }
            options("Deformation", skin?.source ?? "", sources, (source) => {
              if (!source) delete rig.skin;
              else
                rig.skin = {
                  width: 24,
                  tip: 16,
                  softness: 20,
                  color: "#39adc4",
                  ...skin,
                  source,
                };
            });
            if (skin) {
              const bind = document.createElement("button");
              bind.textContent =
                session.bindingSkin === skin ? "Finish binding" : "Bind points";
              bind.onclick = () => {
                session.bindingSkin =
                  session.bindingSkin === skin ? undefined : skin;
                session.bindingIndex = 0;
                refresh();
              };
              $("properties").append(bind);
              if (session.bindingSkin === skin) {
                const point = document.createElement("select");
                point.setAttribute("aria-label", "Selected mesh point");
                for (let i = 0; i < 98; i++)
                  point.add(new Option("Point " + (i + 1), i));
                point.selectedIndex = session.bindingIndex;
                point.onchange = () => {
                  session.bindingIndex = point.selectedIndex;
                  refresh();
                };
                $("properties").append(point);
                options(
                  "Bound bones",
                  skin.bindings?.[session.bindingIndex]?.join(",") ?? "",
                  {
                    "": "Automatic",
                    0: "Upper",
                    1: "Lower",
                    "0,1": "Upper + lower",
                    ...(rig.hand
                      ? {
                          2: "Third",
                          "0,2": "Upper + third",
                          "1,2": "Lower + third",
                          "0,1,2": "All three",
                        }
                      : {}),
                  },
                  (value) => {
                    skin.bindings ??= {};
                    if (value)
                      skin.bindings[session.bindingIndex] = value
                        .split(",")
                        .map(Number);
                    else delete skin.bindings[session.bindingIndex];
                  },
                );
              }
              for (const [key, title] of [
                ["width", "Root width"],
                ["tip", "Tip width"],
                ["softness", "Bend radius"],
              ])
                field(
                  title,
                  skin[key],
                  (n) => (skin[key] = Math.max(1, n)),
                  "number",
                );
              if (skin.source === "@solid")
                field(
                  "Skin color",
                  skin.color,
                  (value) => (skin.color = value),
                  "color",
                );
            }
            options(
              "Kinematics",
              v.fk ? "fk" : "ik",
              { ik: "IK · reach", fk: "FK · rotate" },
              (mode) => {
                if (mode === "fk")
                  keyJoint(p, {
                    fk: true,
                    shoulder: degrees(c.angle - c.base),
                    flex: degrees(c.elbow),
                    wrist: degrees(c.wrist),
                  });
                else {
                  keyJoint(p, { fk: false });
                  rig.reverse = Math.sin(c.elbow) < 0;
                  keyJoint(c.target.placement, {
                    x: c.target.x,
                    y: c.target.y,
                  });
                }
              },
            );
            if (v.fk) {
              field(
                "Upper angle",
                v.shoulder,
                (n) => keyJoint(p, { shoulder: n }),
                "number",
              );
              if (c.hand)
                field(
                  "Wrist angle",
                  v.wrist,
                  (n) => keyJoint(p, { wrist: n }),
                  "number",
                );
              field(
                "Bend angle",
                v.flex,
                (n) => keyJoint(p, { flex: n }),
                "number",
              );
            }
          }
          options(
            "IK target",
            rig.target,
            { "": "Choose target", ...choices(rig.lower, rig.hand) },
            (s) => {
              if (!s) releaseBranches(p.name);
              rig.target = s;
            },
          );
          options(
            "Elbow",
            rig.reverse ? "reverse" : "normal",
            { normal: "Normal", reverse: "Reverse" },
            (s) => (rig.reverse = s === "reverse"),
          );
          field(
            "Upper length",
            rig.a,
            (n) => (rig.a = Math.max(1, n)),
            "number",
          );
          field(
            "Lower length",
            rig.b,
            (n) => (rig.b = Math.max(1, n)),
            "number",
          );
        }
      }
      options("Mask layer", p.mask ?? "", masks, (name) => (p.mask = name));
    }
  }

  function guideControls(box, p, d) {
    motionControls(box, p, d);
    if (!p.guide) {
      const guides = session.items.filter((g) => g.guide && symbol(g).points);
      if (guides.length) {
        options(
          "Motion guide",
          p.motionGuide ?? "",
          {
            "": "No path",
            ...Object.fromEntries(guides.map((g) => [g.name, g.name])),
          },
          (name) => {
            delete p.motionPath;
            delete p.rovingPath;
            p.motionGuide = name;
          },
        );
        if (p.motionGuide) {
          for (const [key, label] of [
            ["orientPath", "Orient to path"],
            ["reversePath", "Reverse path"],
            ["followWidth", "Follow guide width"],
            ["followColor", "Follow guide color"],
          ])
            button(
              box,
              label,
              () => {
                checkpoint(label);
                p[key] = !p[key];
                refresh();
              },
              p[key],
            );
        }
      }
    }
    filters(box, p);
  }

  function accessControls(p, d) {
    options(
      "Screen reader",
      p.decorative ? "hide" : p.hideChildren ? "self" : "all",
      {
        all: "Object and children",
        self: "Object only",
        hide: "Decorative",
      },
      (value) => {
        p.decorative = value === "hide";
        p.hideChildren = value === "self";
      },
    );
    if (!p.decorative) {
      field(
        "Accessible name",
        p.accessibleName ?? "",
        (name) => (p.accessibleName = name.trim()),
      );
      field(
        "Description",
        p.description ?? "",
        (value) => (p.description = value.trim()),
      );
      options(
        "Keyboard focus",
        p.tabEnabled === false ? "skip" : "auto",
        { auto: "Automatic", skip: "Skip in tab order" },
        (value) => (p.tabEnabled = value === "auto"),
      );
      if (d.children)
        options(
          "Tab children",
          p.tabChildren === false ? "skip" : "include",
          { include: "Include children", skip: "Skip children" },
          (value) => (p.tabChildren = value === "include"),
        );
      field(
        "Tab index",
        p.tabIndex ?? 0,
        (value) =>
          (p.tabIndex = Math.min(65535, Math.max(0, Math.round(value)))),
        "number",
      );
    }
    field("Instance", p.name, (n) => {
      if (!/^[A-Za-z_]\w*$/.test(n) || session.items.some((i) => i.name === n))
        return note("Use a unique AS3 identifier.");
      for (const layer of session.items) {
        if (layer.mask === p.name) layer.mask = n;
        if (layer.motionGuide === p.name) layer.motionGuide = n;
        for (const key of armatureReferences)
          if (layer.ik?.[key] === p.name) layer.ik[key] = n;
      }
      for (const cue of Object.values(session.root.cues ?? {}).flat())
        if (cue.layer === p.name) cue.layer = n;
      delete p.layerName;
      p.name = n;
    });
  }

  function transformControls(box, p, d, v) {
    field("X", Number(v.x.toFixed(3)), (x) => move(p, x, v.y), "number");
    field("Y", Number(v.y.toFixed(3)), (y) => move(p, v.x, y), "number");
    for (const [k, label] of Object.entries({
      scaleX: "Scale X %",
      scaleY: "Scale Y %",
      rotation: "Rotation",
      alpha: "Opacity %",
    })) {
      const factor = k === "rotation" ? 1 : 100;
      field(
        label,
        Number((v[k] * factor).toFixed(3)),
        (n) => {
          const value = n / factor;
          if (session.freeOwner === p && k !== "alpha")
            return anchoredTransform(p, v, { [k]: value });
          if (p.track?.[0] === k) delete p.track;
          const target = p.keys ? (p.keys[session.frame] = { ...v }) : p;
          if (target.channels && !target.channels.includes(k))
            target.channels.push(k);
          target[k] = k === "alpha" ? Math.max(0, Math.min(1, value)) : value;
        },
        "number",
      );
    }
    freeSettings(box, p, v);
    field("Pivot X", p.pivotX ?? 0, (n) => (p.pivotX = n), "number");
    field("Pivot Y", p.pivotY ?? 0, (n) => (p.pivotY = n), "number");
    button(box, "Center pivot", () => {
      checkpoint("Center pivot");
      const b = bounds(p);
      p.pivotX = (d.left ?? 0) + b.w / 2;
      p.pivotY = (d.top ?? 0) + b.h / 2;
      refresh();
    });
    button(box, "Reset pivot", () => {
      checkpoint("Reset pivot");
      delete p.pivotX;
      delete p.pivotY;
      refresh();
    });
    builtInMotion(box, p);
    motionTransfer(box, p);
    button(box, "Copy pose", () => {
      session.copiedPose = clone(v);
      refresh();
    });
    button(box, "Paste pose", () => {
      checkpoint("Paste pose");
      p.keys ??= { 1: pose(p, 1) };
      delete p.track;
      p.keys[session.frame] = clone(session.copiedPose);
      refresh();
    }).disabled = !session.copiedPose;
    if (p.keys?.[session.frame])
      button(box, "Clear key · ⇧F6", clearKey).className = "wide";
    const span = graphSpan(p);
    if (span || p.keys?.[session.frame]?.tween) motionChannel();
    if (span) propertyGraph(box, p, span);
    if (p.keys?.[session.frame]?.tween) {
      const key = p.keys[session.frame];
      spinControls(box, p, key, span);
      options(
        "Easing",
        Array.isArray(key.ease) ? "custom" : (key.ease ?? "linear"),
        {
          linear: "Linear",
          in: "Ease in",
          out: "Ease out",
          smooth: "Ease in and out",
          custom: "Custom Bézier",
        },
        (mode) => {
          if (mode === "custom") session.property = "all";
          key.ease = mode === "custom" ? customEase() : mode;
        },
      );
      curveEditor(box, key);
      field("Bend X", key.bendX ?? 0, (n) => (key.bendX = n), "number");
      field("Bend Y", key.bendY ?? 0, (n) => (key.bendY = n), "number");
    }
  }

  function geometryControls(box, p, d, v) {
    if (d.anchors) penControls(box, p, d);
    if (d.w && !d.children && d.kind !== "path") {
      const rememberSize = () => {
        if (["rect", "ellipse", "circle"].includes(d.kind))
          d.primitiveSize ??= [d.w, d.h];
      };
      field(
        "Width",
        d.w,
        (w) => {
          rememberSize();
          d.w = Math.max(1, w);
          if (d.field) d.extending = false;
          if (d.kind === "circle") d.h = d.w;
          updateArt(d);
        },
        "number",
      );
      if (d.kind !== "circle")
        field(
          "Height",
          d.h,
          (h) => {
            rememberSize();
            d.h = Math.max(1, h);
            updateArt(d);
          },
          "number",
        );
    }
    if (d.points) {
      button(
        box,
        session.editingStroke === p ? "Finish path" : "Edit path",
        () => {
          choose("select");
          session.widthOwner = undefined;
          session.editingStroke = session.editingStroke === p ? null : p;
          refresh();
        },
      ).className = "wide";
      if (session.editingStroke === p && d.kind === "pencil" && !d.quadratic)
        pathCommands(box, d);
      widthInspector(box, p, d);
      const choices = { "": "Uniform", custom: "Custom" };
      if (!d.quadratic)
        Object.assign(choices, { taper: "Taper", brush: "Thin ends" });
      if (d.samples)
        Object.assign(choices, {
          pressure: "Pen pressure",
          tilt: "Pressure and tilt",
        });
      options("Width profile", d.profile ?? "", choices, (v) => {
        if (v === "custom") return enableWidths(d);
        d.profile = v;
        delete d.pattern;
        updateArt(d);
      });
    }
    if (d.points)
      field(
        "Stroke width",
        d.stroke,
        (n) => {
          d.stroke = Math.max(0.1, n);
          updateArt(d);
        },
        "number",
      );
  }

  function textControls(box, p, d) {
    if (d.field) {
      textBreakControls(box, p, d);
      field("Text", d.text, (t) => (d.text = t));
      options(
        "Field sizing",
        d.extending ? "extend" : "fixed",
        { fixed: "Fixed width", extend: "Extending" },
        (value) => (d.extending = value === "extend"),
      );
      if (d.field === "output")
        options(
          "Text selection",
          d.selectable === false ? "off" : "on",
          { on: "Selectable", off: "Disabled" },
          (value) => (d.selectable = value === "on"),
        );
      options(
        "Alignment",
        d.align ?? "start",
        { start: "Start", center: "Center", end: "End" },
        (v) => (d.align = v),
      );
      options(
        "Direction",
        d.direction ?? "auto",
        { auto: "Automatic", ltr: "Left to right", rtl: "Right to left" },
        (v) => (d.direction = v),
      );
      field("Tracking", d.spacing ?? 0, (v) => (d.spacing = v), "number");
      if (d.field === "input") {
        options(
          "Entry mode",
          d.mode ?? "single",
          {
            single: "Single line",
            multiline: "Multiline",
            nowrap: "Multiline · no wrap",
            password: "Password",
          },
          (v) => (d.mode = v),
        );
        field(
          "Max characters",
          d.maxChars ?? 0,
          (v) => (d.maxChars = Math.max(0, Math.floor(v))),
          "number",
        );
      }
    }
    if (d.button) {
      field("Caption", d.button, (t) => (d.button = t || "Button"));
      field("Over", d.over ?? "#ffcc77", (c) => (d.over = c), "color");
      field("Down", d.down ?? "#d68d22", (c) => (d.down = c), "color");
      field(
        "Hit padding",
        d.hit ?? 0,
        (n) => (d.hit = Math.max(0, n)),
        "number",
      );
    }
    if (d.field || d.button) {
      const typography = (key) => (value) => {
        d[key] = value;
        if (typefaces.has(d.font))
          loadTypeface(d).then(() => {
            if (current() && symbol(current()) === d) paint();
          });
      };
      options(
        "Typeface",
        d.font ?? "system-ui",
        {
          "system-ui": "System",
          serif: "Serif",
          "sans-serif": "Sans serif",
          monospace: "Monospace",
        },
        typography("font"),
      );
      options(
        "Weight",
        d.weight ?? "600",
        { 400: "Regular", 600: "Semibold", 700: "Bold" },
        typography("weight"),
      );
      field("Type size", d.size ?? 18, (t) => (d.size = t), "number");
      field("Text color", d.ink ?? "#122633", (c) => (d.ink = c), "color");
    }
  }

  function artControls(box, p, d, v) {
    if (["rect", "ellipse", "circle", "path", "polystar"].includes(d.kind)) {
      button(box, "Shape key", () => {
        const silhouette = keySilhouette(d);
        if (!silhouette) return note("Choose one closed vector shape.");
        checkpoint("Key shape");
        p.keys ??= { 1: pose(p, 1) };
        p.keys[session.frame] = {
          ...v,
          visible: true,
          shape: v.shape ?? { ...silhouette, fill: d.fill },
        };
        refresh();
      }).className = "wide";
      const shape = p.keys?.[session.frame]?.shape;
      if (shape) {
        const choices = {
          rect: "Rectangle",
          ellipse: "Ellipse",
          diamond: "Diamond",
        };
        button(
          box,
          session.editingStroke === p ? "Finish contour" : "Edit contour",
          () => {
            choose("select");
            session.editingStroke = session.editingStroke === p ? null : p;
            refresh();
          },
        ).className = "wide";
        if (shape.kind === "custom") choices.custom = "Custom";
        options("Key shape", shape.kind, choices, (kind) => {
          shape.kind = kind;
          shape.points = contour(kind);
        });
        shapeControls(box, p, d, shape);
        shapeHintControls(box, p);
        field("Key fill", shape.fill, (c) => (shape.fill = c), "color");
      }
    }
    if (d.points || gradientShapes.includes(d.kind)) {
      options(
        "Paint style",
        d.bitmapFill ? "bitmap" : (d.gradient ?? ""),
        {
          "": "Solid",
          linear: "Linear gradient",
          radial: "Radial gradient",
          ...(d.bitmapFill ? { bitmap: "Bitmap" } : {}),
        },
        (kind) => {
          const previous = d.gradient && gradientGeometry(d);
          delete d.bitmapFill;
          delete d.gradientAxis;
          if (previous && kind) {
            // A linear span covers the full diameter. A radial span is one radius.
            setGradientAxis(d, {
              ...previous,
              radial: kind === "radial",
              size: previous.size * (previous.radial ? 2 : 0.5),
            });
          }
          if (!kind) {
            delete d.gradientStops;
            delete d.gradientFocal;
          }
          d.gradient = kind;
        },
      );
      if (d.gradient) {
        gradientControls(box, p, d);
        field(
          "End color",
          d.endColor ?? "#ffffff",
          (c) => {
            d.endColor = c;
            if (d.gradientStops) d.gradientStops.at(-1).color = c;
          },
          "color",
        );
      }
      if (!d.points) {
        field(
          "Outline",
          d.outline ?? 0,
          (n) => (d.outline = Math.max(0, n)),
          "number",
        );
        if (d.outline)
          field(
            "Outline color",
            d.lineColor ?? "#000000",
            (c) => (d.lineColor = c),
            "color",
          );
      }
      if (d.points || d.outline) strokeOptions(box, p, d);
      if ((d.points && !d.profile) || d.outline)
        options(
          "Line style",
          d.pattern ?? "",
          { "": "Solid", dash: "Dashed", dot: "Dotted" },
          (v) => (d.pattern = v),
        );
      if (d.kind === "polystar") polyControls(d, p);
      else if (!d.points && d.kind !== "path") primitiveControls(box, d);
    }
    if (d.fill && !d.bitmapFill)
      field(
        "Fill",
        d.fill,
        (c) => {
          d.fill = c;
          if (d.gradientStops) d.gradientStops[0].color = c;
          if (d.combined)
            for (const face of d.combined) face.fill = c + face.fill.slice(7);
          updateArt(d);
        },
        "color",
      );
  }

  function playbackControls(box, p, d) {
    if (!d.field && !d.button && !d.stateButton) {
      options(
        "Playback",
        p.sync ?? "",
        {
          "": "MovieClip · independent",
          loop: "Graphic · loop",
          once: "Graphic · play once",
          single: "Graphic · single frame",
        },
        (mode) => {
          if (mode) {
            p.sync = mode;
            delete p.player;
            if (p.videoTrim) fitVideo(p, d);
          } else delete p.sync;
        },
      );
      if (d.video && p.sync) trimVideo(box, p, d);
      if (d.frames > 1) {
        const grid = document.createElement("div");
        grid.className = "wide poses";
        button(box, "Pick frame", () =>
          framePicker(grid, p, 1 + 9 * Math.floor(((p.start ?? 1) - 1) / 9)),
        ).className = "wide";
        if (!d.video && !p.locked) {
          button(box, "Key drawing", () => {
            const current = graphicFrame(p, session.frame, d.frames);
            framePicker(grid, p, 1 + 9 * Math.floor((current - 1) / 9), true);
          }).title =
            "Select a drawing to hold from this frame. Switches to single-frame Graphic playback.";
          if (p.drawings?.[session.frame])
            button(box, "Remove drawing key", () => {
              checkpoint("Remove drawing key");
              delete p.drawings[session.frame];
              if (!Object.keys(p.drawings).length) delete p.drawings;
              refresh();
            });
        }
        box.append(grid);
      }
      field(
        "First frame",
        p.start ?? 1,
        (n) => {
          p.start = Math.round(n);
          fitVideo(p, d);
        },
        "number",
      );
    }
  }

  function instanceControls(box, p, d, v) {
    if (!d.field && !d.button && !d.video)
      button(box, "Edit symbol", () =>
        navigate([...session.path, p.symbol]),
      ).className = "wide";
    if (!d.field && !d.button && !d.video && !p.hidden && v.visible)
      button(box, "Edit in place", editInPlace).className = "wide";
    button(box, "Make unique", () => {
      checkpoint("Make unique");
      p.symbol = duplicateDefinition(p.symbol);
      refresh();
    }).className = "wide";
    if (
      d.frames === 1 &&
      d.children?.length &&
      !d.art &&
      !d.bitmap &&
      !Object.keys(d.actions ?? {}).length &&
      !p.keys &&
      !p.show &&
      !p.track &&
      !p.mask &&
      !p.pivotX &&
      !p.pivotY &&
      !p.rotation &&
      !p.blendMode &&
      p.alpha === undefined &&
      p.scaleX === undefined &&
      p.scaleY === undefined &&
      d.children.every((c) => !c.keys && !c.track && !c.mask)
    ) {
      button(box, "Break apart", () => {
        checkpoint("Break apart symbol");
        const parts = clone(d.children);
        for (const part of parts) {
          const pos = pose(part, 1);
          part.x = pos.x + v.x;
          part.y = pos.y + v.y;
          if (session.items.some((i) => i.name === part.name))
            part.name = "item" + crypto.randomUUID().slice(0, 8);
        }
        session.items.splice(session.selected, 1, ...parts);
        refresh();
      }).className = "wide";
    }
    button(box, "Duplicate", () => {
      checkpoint("Duplicate instance");
      const copy = clone(p);
      duplicateMarkers(copy);
      delete copy.ik;
      copy.name = "item" + crypto.randomUUID().slice(0, 6);
      session.items.splice(++session.selected, 0, copy);
      refresh();
    });
    button(box, "Delete", () => {
      checkpoint("Delete instance");
      for (const layer of session.items) {
        if (layer.mask === p.name) delete layer.mask;
        if (usesBone(layer, p.name)) {
          releaseBranches(layer.name);
          delete layer.ik;
        }
      }
      releaseBranches(p.name);
      detachSoundLayer(p);
      session.items.splice(session.selected, 1);
      session.selected = -1;
      refresh();
    });
  }
}
