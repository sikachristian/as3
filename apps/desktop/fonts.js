// Only catalog entries may contribute URLs, paths or CSS. Imported documents
// may also have arbitrary local font names or CSS fallback stacks.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("./fonts/", import.meta.url));
const catalog = JSON.parse(readFileSync(root + "catalog.json", "utf8"));
export const fontFiles = Object.fromEntries(
  catalog.flatMap((f) =>
    Object.values(f.faces).map((name) => ["/fonts/" + name, root + name]),
  ),
);
export const families = catalog.map((f) => f.family);

function rules(font, embed) {
  return Object.entries(font.faces)
    .map(([weight, file]) => {
      const url = embed
        ? "data:font/woff2;base64," + readFileSync(root + file, "base64")
        : "/fonts/" + file;
      return (
        '@font-face{font-family:"' +
        font.family +
        '";font-style:normal;font-weight:' +
        weight +
        ';font-display:swap;src:url("' +
        url +
        '") format("woff2")}'
      );
    })
    .join("\n");
}
export const fontSheet = catalog.map((f) => rules(f, false)).join("\n");

export function embeddedFonts(scene) {
  const used = new Set(Object.values(scene.symbols).map((d) => d.font));
  const fonts = catalog.filter((f) => used.has(f.family));
  if (!fonts.length) return "";
  return (
    "<style>" +
    fonts.map((f) => rules(f, true)).join("\n") +
    "</style>" +
    '<template id="font-licenses">' +
    fonts
      .map((f) =>
        readFileSync(root + f.license, "utf8")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;"),
      )
      .join("\n") +
    "</template>"
  );
}
