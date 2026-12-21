// Optional check against an author's private collection. Report counts and
// diagnostics only. No source or artwork is written into the repository.
import { once } from "node:events";
import { readdir, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { chromium, webkit } from "playwright-core";
import { studio } from "../../apps/desktop/server.js";

if (!process.argv[2])
  throw Error("Pass a folder of FLAs to npm run test:fla -- <folder>");
const folder = resolve(process.argv[2]);
async function* scan(root) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) yield* scan(path);
    if (entry.isFile() && /\.fla$/i.test(path)) yield path;
  }
}

const browser = process.env.WEBKIT_BIN
  ? await webkit.launch({ executablePath: process.env.WEBKIT_BIN })
  : await chromium.launch(
      process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN }
        : { channel: "chrome" },
    );
const server = studio().listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const totals = {
  files: 0,
  imported: 0,
  classic: 0,
  compiled: 0,
  linked: 0,
  recovered: 0,
  failed: 0,
};
try {
  for await (const file of scan(folder)) {
    totals.files++;
    const page = await browser.newPage();
    const name = relative(folder, file);
    try {
      // Use only the editor's local import modules, without opening a
      // project in Saved Projects or executing any recovered source.
      await page.route(base + "/fixture", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<input type="file">',
        }),
      );
      await page.goto(base + "/fixture");
      if ((await stat(file)).size > 1024 ** 3)
        throw Error("File exceeds 1 GiB");
      await page.setInputFiles("input", file);
      const result = await page.evaluate(async (capability) => {
        const { readXfl } = await import("/xfl.js");
        const { nameImport, stageClipLayers } =
          await import("/import-names.js");
        const { projectBitmaps } = await import("/player.js");
        const doc = stageClipLayers(
          nameImport(
            await readXfl(document.querySelector("input").files[0], ""),
          ),
        );
        const { scene, legacy, actionScriptVersion: version } = doc;
        projectBitmaps(scene.symbols);
        const summary = {
          version,
          frames: scene.symbols[scene.root].frames,
          recovered: legacy?.scripts?.length ?? 0,
          linked: legacy?.importReport?.boundActions ?? 0,
        };
        if (version === 1 || version === 2) {
          // Force parsing, linkage and bundling, but do not mount the movie.
          const response = await fetch("/compile", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-AS3-Studio-Capability": capability,
            },
            body: JSON.stringify({ ...doc, legacy: undefined }),
          });
          if (!response.ok)
            summary.buildError =
              (await response.text()).slice(0, 250) ||
              "HTTP " + response.status;
          else await response.body.cancel();
        }
        return summary;
      }, server.capability);
      totals.imported++;
      totals.linked += result.linked;
      totals.recovered += result.recovered;
      if (result.version === 1 || result.version === 2) {
        totals.classic++;
        if (!result.buildError) totals.compiled++;
      }
      if (result.buildError) totals.failed++;
      console.log(JSON.stringify({ name, ...result }));
    } catch (error) {
      totals.failed++;
      console.error(
        JSON.stringify({ name, error: error.message.slice(0, 250) }),
      );
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(totals));
if (totals.failed || !totals.files) process.exitCode = 1;
