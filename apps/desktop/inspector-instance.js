import { pose, graphicFrame } from "./player.js";

export function createInstanceControls(
  session,
  {
    clone,
    note,
    symbol,
    checkpoint,
    armatureReferences,
    releaseBranches,
    usesBone,
    editInPlace,
    canSlice,
    sliceSettings,
    button,
    field,
    options,
    framePicker,
    bitmapTools,
    fitVideo,
    trimVideo,
    videoMarkers,
    navigate,
    recursive,
    duplicateDefinition,
    refresh,
    duplicateMarkers,
    detachSoundLayer,
    hasSoundtrack,
    soundtrackHint,
    chooseVideo,
  },
) {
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
    const version = session.doc.actionScriptVersion ?? 3;
    const classKey = version === 2 ? "classicClass" : "linkage";
    if (version !== 3)
      field("Linkage ID", d.classicLinkage ?? "", (value) => {
        const id = value.trim();
        if (id && Object.values(session.scene.symbols).some(other => other !== d && other.classicLinkage === id))
          return note("Use a unique Library linkage ID.");
        if (id) d.classicLinkage = id;
        else delete d.classicLinkage;
      });
    if (version !== 1 && !d.button && !d.field && !d.bitmap && !d.bitmapFill && !d.video)
      field("AS" + version + " class", d[classKey] ?? "", (value) => {
        const name = value.trim();
        if (!name) {
          delete d[classKey];
          return;
        }
        if (
          !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
          (version === 3 && Object.hasOwn(session.doc.sources ?? {}, name)) ||
          Object.values(session.scene.symbols).some(
            (def) => def !== d && def[classKey] === name,
          )
        )
          return note(
            "Choose a unique AS" + version + " class starting with a capital letter.",
          );
        d[classKey] = name;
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
  return { symbolControls, accessControls, playbackControls, instanceControls };
}
