import { text } from "./classic-library.js";

// Classic movies often add a cache-busting query to a relative filename.
// Resolve names only within the movie's embedded asset catalogue.
export function assetPath(value) {
  const raw = text(value);
  if (raw.length > 1024) return "";
  try {
    const path = decodeURIComponent(raw.split(/[?#]/, 1)[0]).replace(
      /^\.\//,
      "",
    );
    if (
      /[\x00-\x1f:\\]/.test(path) ||
      path.split("/").some((part) => !part || part === "." || part === "..")
    )
      return "";
    return path;
  } catch {
    return "";
  }
}

const textTypes = new Set([
  "text/plain",
  "text/xml",
  "application/xml",
  "application/json",
  "text/csv",
  "application/x-www-form-urlencoded",
]);

export function assetText(assets, value) {
  const path = assetPath(value);
  if (!path || !assets || !Object.hasOwn(assets, path)) return;
  const entry = assets[path];
  if (
    !textTypes.has(entry?.mime) ||
    typeof entry.data !== "string" ||
    entry.data.length > 1398104
  )
    return;
  try {
    const raw = atob(entry.data);
    if (raw.length > 1048576) return;
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    return {
      source: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      bytes: bytes.length,
    };
  } catch {
    return;
  }
}
