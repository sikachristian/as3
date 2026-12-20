import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const base = process.cwd();
const work = mkdtempSync(join(tmpdir(), "flashERAS-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
process.stdin.once("end", () => process.exit(0));
process.stdin.resume();
mkdirSync(join(work, ".tools"));
for (const path of ["packages", "apps", "examples", "demos", "assets", "node_modules",
  ".tools/royale", ".tools/formatter-0.9.12.jar"])
  symlinkSync(join(base, path), join(work, path));
process.chdir(work);
await import("./studio.js");
