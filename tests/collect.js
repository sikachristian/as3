import { registerHooks } from "node:module";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, readFileSync } from "node:fs";
import instrumentation from "istanbul-lib-instrument";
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
