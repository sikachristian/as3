import { solveBones, pose } from "./player.js";

export function createArmatures(
  session,
  {
    $,
    clone,
    note,
    checkpoint,
    choose,
    button,
    field,
    options,
    folderTree,
    saveTree,
    refresh,
    retimeMarkers,
  },
) {
  function resolvedPoses(at = session.frame) {
    const poses = session.items.map((layer) => ({
      ...pose(layer, at),
      placement: layer,
      name: layer.name,
    }));
    solveBones(poses, at, session.scene.fps);
    return poses;
  }
  $("bones").onchange = () => choose(session.tool);
  const boneReferences = ["lower", "hand", "target"];
  const armatureReferences = [...boneReferences, "parent"];
  function releaseBranches(name) {
    for (const layer of session.items) {
      if (layer.ik?.parent !== name) continue;
      delete layer.ik.parent;
      delete layer.ik.joint;
    }
  }
  function armatureFolder(p, family) {
    const names = new Set();
    for (const layer of family) {
      names.add(layer.name);
      for (const key of boneReferences)
        if (layer.ik[key]) names.add(layer.ik[key]);
    }
    const tree = folderTree();
    function group(parent) {
      const children = parent.children.filter(
        (n) => !n.children && names.has(n.value.name),
      );
      if (!children.length)
        return parent.children.some((n) => n.children && group(n));
      if (children.length !== names.size) return false;
      checkpoint("Create armature folder");
      parent.children.splice(parent.children.indexOf(children[0]), 0, {
        value: { name: "Armature · " + p.name, id: crypto.randomUUID() },
        children,
      });
      parent.children = parent.children.filter((n) => !children.includes(n));
      saveTree(tree);
      return true;
    }
    if (!group(tree))
      note("Move all armature layers into the same folder first.");
  }
  function branchControls(box, p, poses) {
    const rig = p.ik;
    const roots = poses.filter((u) => u._chain).map((u) => u.placement);
    const descendants = new Set([p.name]);
    for (const name of descendants)
      for (const layer of roots)
        if (layer.ik.parent === name) descendants.add(layer.name);
    const parents = roots.filter((layer) => !descendants.has(layer.name));
    const parent = parents.find((layer) => layer.name === rig.parent);
    if (parents.length || rig.parent)
      options(
        "Branch parent",
        rig.parent ?? "",
        {
          "": "Independent armature",
          ...Object.fromEntries(
            parents.map((layer) => [layer.name, layer.name]),
          ),
        },
        (value) => {
          if (value) {
            rig.parent = value;
            rig.joint = "elbow";
          } else {
            delete rig.parent;
            delete rig.joint;
          }
        },
      );
    function link(label, layer) {
      button(box, label + layer.name, () => {
        session.selected = session.items.indexOf(layer);
        refresh();
      }).className = "wide";
    }
    if (parent) {
      options(
        "Branch joint",
        rig.joint,
        {
          shoulder: "Shoulder",
          elbow: "Elbow",
          ...(parent.ik.hand ? { wrist: "Wrist" } : {}),
          tip: "Tip",
        },
        (value) => (rig.joint = value),
      );
      link("Select parent · ", parent);
      for (const sibling of roots)
        if (sibling !== p && sibling.ik.parent === parent.name)
          link("Select sibling · ", sibling);
    }
    for (const layer of roots)
      if (layer.ik.parent === p.name) link("Select branch · ", layer);
    if (!rig.parent)
      button(box, "Create armature folder", () =>
        armatureFolder(
          p,
          roots.filter((layer) => descendants.has(layer.name)),
        ),
      ).className = "wide";
  }
  function usesBone(owner, name) {
    return boneReferences.some((key) => owner.ik?.[key] === name);
  }
  // Armature pose markers live on both the root and the reach target.
  // Preserve the other channels in each key and move both or neither.
  function shiftArmaturePose(p, from, to, copy) {
    const target = session.items.find((layer) => layer.name === p.ik.target);
    if (!target?.keys?.[from] || !p.keys?.[from])
      return note("Insert a pose on the root and IK target first.");
    if (p.locked || target.locked)
      return note("Unlock the root and IK target first.");
    if (!copy && from === 1)
      return note("Keep the first pose at frame 1 or copy it.");
    if (!Number.isInteger(to) || to < 1 || to > session.root.frames)
      return note("Choose an existing timeline frame.");
    if (p.keys[to] || target.keys[to])
      return note("Choose a frame with no root or IK target key.");
    checkpoint("Retime pose");
    for (const layer of [p, target]) {
      retimeMarkers(layer, [from], to - from, copy);
      layer.keys[to] = clone(layer.keys[from]);
      if (!copy) delete layer.keys[from];
    }
    session.frame = to;
    session.selected = session.items.indexOf(p);
    refresh();
  }
  function boneTiming(box, p, target) {
    const rig = p.ik;
    const group = document.createElement("div");
    group.className = "wide";
    group.setAttribute("aria-label", "Bone timing");
    box.append(group);
    const insert = button(group, "Insert pose", () => {
      checkpoint("Insert pose");
      for (const layer of [p, target]) {
        layer.keys ??= { 1: pose(layer, 1) };
        const key = pose(layer, session.frame);
        layer.keys[session.frame] = { ...key, tween: true };
        const previous = Object.keys(layer.keys)
          .map(Number)
          .findLast((n) => n < session.frame);
        if (previous) layer.keys[previous].tween = true;
      }
      refresh();
    });
    insert.disabled = !!(p.locked || target.locked);
    if (p.keys?.[session.frame] && target.keys?.[session.frame]) {
      const label = document.createElement("label");
      label.textContent = "Pose frame";
      const input = document.createElement("input");
      Object.assign(input, {
        type: "number",
        min: 1,
        max: session.root.frames,
        value: session.frame,
      });
      label.append(input);
      group.append(label);
      for (const copy of [false, true]) {
        button(group, copy ? "Copy pose here" : "Move pose here", () =>
          shiftArmaturePose(p, session.frame, input.valueAsNumber, copy),
        );
      }
      group.title =
        "Ctrl or Command-drag a root key to move the pose. Hold Alt or Option to copy.";
    }
    const spring = rig.spring;
    const toggle = button(
      group,
      "Bone spring",
      () => {
        checkpoint("Toggle bone spring");
        rig.spring ??= { enabled: false, strength: 45, damping: 35 };
        rig.spring.enabled = !rig.spring.enabled;
        refresh();
      },
      spring?.enabled,
    );
    toggle.setAttribute("aria-pressed", String(!!spring?.enabled));
    if (spring) {
      for (const [name, prop] of [
        ["Bone strength", "strength"],
        ["Bone damping", "damping"],
      ]) {
        const input = field(
          name,
          spring[prop],
          (value) => (spring[prop] = Math.max(0, Math.min(100, value))),
          "number",
        );
        input.min = 0;
        input.max = 100;
        input.disabled = !spring.enabled;
      }
    }
  }
  function keyJoint(layer, patch) {
    if (session.frame > 1 || layer.keys) {
      layer.keys ??= { 1: pose(layer, 1) };
      layer.keys[session.frame] = {
        ...(layer.keys[session.frame] ?? pose(layer, session.frame)),
        ...patch,
      };
    } else Object.assign(layer, patch);
  }
  const degrees = (a) => (a * 180) / Math.PI;
  return {
    resolvedPoses,
    boneReferences,
    armatureReferences,
    releaseBranches,
    branchControls,
    usesBone,
    shiftArmaturePose,
    boneTiming,
    keyJoint,
    degrees,
  };
}
