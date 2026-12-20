import { registerHooks } from "node:module";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, readFileSync } from "node:fs";
import instrumentation from "istanbul-lib-instrument";
// All shipped runtime modules must contribute coverage when loaded in Chrome.
export const runtimeFiles = JSON.parse(readFileSync("packages/runtime/package.json", "utf8"))
  .files.filter(name => name.endsWith(".js") && name !== "index.js");

export async function measureRuntime(page) {
  for (const name of ["player.js", ...runtimeFiles]) {
    const id = "packages/runtime/" + (name === "player.js" ? "index.js" : name);
    const body = instrument("dist/" + name, id);
    await page.route("**/" + name, route =>
      route.fulfill({ contentType: "text/javascript", body }));
  }
}

const instrumenter = instrumentation.createInstrumenter({
  esModules: true,
  coverageGlobalScope: "globalThis",
  coverageGlobalScopeFunc: false,
});
export const instrument = (path, id) =>
  instrumenter.instrumentSync(readFileSync(path, "utf8"), id);
registerHooks({
  load(url, context, next) {
    if (url.startsWith("file:")) {
      const path = relative(process.cwd(), fileURLToPath(url));
      if (/^(packages|apps)\/.*\.js$/.test(path))
        return {
          format: "module",
          shortCircuit: true,
          source: instrument(path, path),
        };
    }
    return next(url, context);
  },
});
process.on("exit", () =>
  writeFileSync(
    "coverage/" + process.pid + ".json",
    JSON.stringify(globalThis.__coverage__),
  ),
);
