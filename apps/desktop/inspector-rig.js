export function createRigControls(
  session,
  {
    $,
    symbol,
    checkpoint,
    resolvedPoses,
    releaseBranches,
    branchControls,
    usesBone,
    boneTiming,
    keyJoint,
    degrees,
    motionControls,
    slideFields,
    button,
    field,
    options,
    colorEffectControls,
    filters,
    refresh,
  },
) {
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

  return { rigAndMaskControls, guideControls };
}
