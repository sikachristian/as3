// Only trim the disposable canvas preview. The editable timelines and
// published movie retain every key. A shared graphic can show several
// different frames concurrently, so visit each (symbol, frame) pair once.
export function previewExposures(copy, frame, graphicFrame, expanded) {
  if (!(expanded > 6000)) return;
  const active = new Map();
  function visit(id, at) {
    if (!active.has(id)) active.set(id, new Set());
    const frames = active.get(id);
    if (frames.has(at)) return;
    frames.add(at);
    for (const p of copy.symbols[id].children ?? []) {
      if (p.show && (at < p.show[0] || at > p.show[1])) continue;
      const child = copy.symbols[p.symbol];
      visit(
        p.symbol,
        p.sync ? graphicFrame(p, at, child.frames) : (p.start ?? 1),
      );
    }
  }
  visit(copy.root, frame);
  for (const [id, frames] of active) {
    const d = copy.symbols[id];
    if (!d.children) continue;
    const times = [...frames];
    d.children = d.children.filter(
      (p) => !p.show || times.some((at) => at >= p.show[0] && at <= p.show[1]),
    );
  }
}
