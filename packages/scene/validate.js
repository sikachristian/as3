import assert from "node:assert/strict";
export function validateScene(scene) {
  const root = scene.symbols[scene.root];
  const id = /^[a-zA-Z_]\w*$/;
  const valid = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
  function validate(key, parents = []) {
    const s = scene.symbols[key];
    assert(
      s && !parents.includes(key) && valid(s.frames, 1e6),
      "Missing, cyclic or invalid symbol " + key,
    );
    if (s !== root) assert(!s.scripts, "Only document scripts are supported");
    if (s.kind === "video" || s.video)
      assert(
        s.kind === "video" &&
          Array.isArray(s.video) &&
          s.video.length === s.frames &&
          s.video.every((data) => typeof data === "string" && data.length > 0),
        "Invalid embedded video",
      );
    if (s.bitmapFill) {
      const f = s.bitmapFill;
      assert(
        scene.symbols[f.source]?.bitmap &&
          [f.x, f.y, f.rotation, f.skew, f.w, f.h].every(Number.isFinite) &&
          f.w > 0 &&
          f.h > 0,
        "Invalid bitmap fill",
      );
    }
    if (s.sceneStarts) {
      const names = new Set();
      for (const [f, name] of Object.entries({
        1: "Scene 1",
        ...s.sceneStarts,
      })) {
        assert(
          valid(+f, s.frames) &&
            typeof name === "string" &&
            name.trim() &&
            !names.has(name),
          "Invalid or duplicate scene",
        );
        names.add(name);
      }
    }
    for (const f of Object.values(s.labels || {}))
      assert(valid(f, s.frames), "Invalid label");
    const names = new Set();
    for (const c of s.children || []) {
      assert(
        id.test(c.name) && !names.has(c.name) && !(c.name in Object.prototype),
        "Invalid or duplicate instance " + c.name,
      );
      names.add(c.name);
      validate(c.symbol, [...parents, key]);
      assert(valid(c.start ?? 1, scene.symbols[c.symbol].frames), "Bad start");
      if (c.sync)
        assert(
          ["single", "loop", "once"].includes(c.sync) &&
            !scene.symbols[c.symbol].field &&
            !scene.symbols[c.symbol].button,
          "Invalid Graphic placement",
        );
      if (c.show)
        assert(
          valid(c.show[0], c.show[1]) && valid(c.show[1], s.frames),
          "Bad visibility range",
        );
      if (c.track) {
        const [prop, a, b, x, y, ease] = c.track;
        assert(
          ["x", "y", "rotation"].includes(prop) &&
            valid(a, b - 1) &&
            valid(b, s.frames) &&
            [x, y].every(Number.isFinite) &&
            ["linear", "quad"].includes(ease),
          "Bad track",
        );
      }
    }
  }
  assert(
    scene.version === 1 &&
      valid(scene.fps, 120) &&
      valid(scene.width, 8192) &&
      valid(scene.height, 8192),
  );
  validate(scene.root);
  const classes = new Set();
  function vector(symbol) {
    const def = scene.symbols[symbol];
    return (
      !def.video &&
      !def.bitmap &&
      !def.bitmapFill &&
      !def.button &&
      !def.field &&
      (def.children ?? []).every((p) => vector(p.symbol))
    );
  }
  for (const [id, def] of Object.entries(scene.symbols))
    if (def.linkage) {
      const name = def.linkage;
      assert(
        typeof name === "string" &&
          /^[A-Z][A-Za-z0-9_]*$/.test(name) &&
          !/^StudioSymbol/.test(name) &&
          ![
            "Map",
            "Main",
            "Array",
            "Object",
            "String",
            "Number",
            "Boolean",
            "MovieClip",
            "TextField",
            "Function",
            "Class",
            "Proxy",
          ].includes(name) &&
          !classes.has(name),
        "Invalid or duplicate linkage class",
      );
      classes.add(name);
      assert(def !== root, "Document class must be Main");
      validate(id);
      assert(
        vector(id),
        "Linkage requires a vector symbol without bitmaps or native controls",
      );
    }
}
