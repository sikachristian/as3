import { checkFlaSize, streams } from "./binary-container.js";
import { metadata, records } from "./binary-records.js";

// Only recover a missing assembly if both files contain the same owner
// stream and the assembly exclusively places matching local library items.
// Numeric IDs by themselves are not portable between Flash documents.
export async function companionSymbols(files, index, allowance, companion) {
  if (!companion) return [];
  checkFlaSize(companion);
  const donor = streams(await companion.arrayBuffer());
  const names = metadata(donor.get("Contents")).names;
  const missing = new Map();
  for (const [owner, def] of index)
    for (const layer of def.layers)
      for (const { items } of layer.row)
        for (const { ref } of items) {
          if (!ref || index.has("clip" + ref)) continue;
          if (!missing.has(ref)) missing.set(ref, []);
          missing.get(ref).push(owner);
        }

  const matches = new Map();
  function sameOwner(owner) {
    if (!matches.has(owner)) {
      const key = "Symbol " + owner.slice(4);
      const a = files.get(key),
        b = donor.get(key);
      matches.set(
        owner,
        owner.startsWith("clip") &&
          a &&
          b &&
          names.get(key) === index.get(owner).title &&
          a.length === b.length &&
          a.every((byte, i) => byte === b[i]),
      );
    }
    return matches.get(owner);
  }

  const recovered = [];
  for (const [ref, owners] of missing) {
    const key = "Symbol " + ref,
      bytes = donor.get(key),
      title = names.get(key);
    if (!bytes || !title || bytes.length > 262144 || !owners.every(sameOwner))
      continue;
    const id = "clip" + ref,
      scripts = [];
    // Detect foreign bitmap placements even if their IDs exist locally.
    const budget = {
      ...allowance,
      media: { has: () => true },
      videoPlacements: [],
      skips: 0,
    };
    let layers;
    try {
      layers = records(bytes, budget, title, scripts, id);
    } catch {
      continue;
    }
    const rows = layers.flatMap((layer) => layer.row);
    const items = rows.flatMap((row) => row.items);
    if (
      !items.length ||
      scripts.length ||
      budget.skips ||
      budget.videoPlacements.length ||
      rows.some((row) => row.sound) ||
      !items.every(({ ref: dep }) => {
        const name = names.get("Symbol " + dep);
        return (
          name &&
          index.get("clip" + dep)?.title === name &&
          !owners.includes("clip" + dep)
        );
      })
    )
      continue;
    recovered.push({
      id,
      title,
      layers,
      file: companion.name,
      placements: owners.length,
    });
  }
  // Resolve against the original library only, regardless of donor order.
  return recovered.map(({ layers, ...item }) => {
    index.set(item.id, { title: item.title, layers });
    return item;
  });
}
