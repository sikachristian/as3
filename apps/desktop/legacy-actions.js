// Preserve the archive and its symbol/layer names verbatim. Editable copies
// are tied to IDs, since two source symbols may have the same display title.
// Only Test Movie or Publish can run a script, never opening or scrubbing.
export function recoverActions(project, version, owners) {
  const { scene, legacy } = project;
  const { scripts, warnings } = legacy;
  if (
    !version &&
    scripts.some(({ source }) =>
      /\b(?:onClipEvent|on)\s*\(|\b(?:_root|_level0|_parent)\s*\.|\bon(?:Release|EnterFrame)\s*=/i.test(
        source,
      ),
    )
  )
    version = 2;
  if (version === 1 || version === 2) project.actionScriptVersion = version;
  if (!scripts.length) return project;
  legacy.frameOwners = owners;
  const classic = !!project.actionScriptVersion;
  let bound = 0;
  const originals = new Map();
  for (const def of Object.values(scene.symbols)) {
    for (const p of def.children ?? []) {
      if (p.actionSource) {
        // Multiple handlers on a single placement are edited as one block.
        // Keep its original available even when the language is ambiguous.
        if (!originals.has(p.actionSource))
          originals.set(p.actionSource, originals.size);
        p.archivedAction = originals.get(p.actionSource);
        if (classic) {
          p.instanceActions = p.actionSource;
          bound++;
        }
        delete p.actionSource;
      }
    }
  }
  if (originals.size) legacy.instanceSources = [...originals.keys()];
  if (!classic) {
    warnings.push("ActionScript preserved as inactive source");
    return project;
  }
  for (const [i, { frame, source, kind }] of scripts.entries()) {
    if (kind === "instance") continue;
    const id = owners[i],
      def = scene.symbols[id];
    if (!def || frame > def.frames) continue;
    const actions = id === scene.root ? project.actions : (def.actions ??= {});
    actions[frame] = actions[frame] ? actions[frame] + "\n" + source : source;
    bound++;
  }
  legacy.importReport.boundActions = bound;
  warnings.unshift(
    "AS" +
      version +
      " · " +
      bound +
      " of " +
      scripts.length +
      " actions linked. Review in Actions before Test Movie. Some Flash features may be unavailable.",
  );
  return project;
}
