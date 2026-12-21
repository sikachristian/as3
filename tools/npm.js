import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";

// Windows npm.cmd needs a shell. Invoke the CLI directly with discrete arguments.
export function npm(...args) {
  const cli = process.env.npm_execpath ||
    (process.platform === "win32" && join(dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"));
  const command = cli ? [process.execPath, cli] : ["npm"];
  return execFileSync(command[0], [...command.slice(1), ...args], {
    encoding: "utf8", windowsHide: true,
  }).trim();
}
