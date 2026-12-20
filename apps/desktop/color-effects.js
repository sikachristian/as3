export function createColorEffects(session, { clone, field, options }) {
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
  return colorEffectControls;
}
