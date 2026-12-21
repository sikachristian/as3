import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { delimiter, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import * as fs from "node:fs/promises";

export async function formatAS3(source) {
  if (typeof source !== "string" || source.length > 1024 * 1024)
    throw Error("Choose an AS3 file under 1 million characters.");
  if (!source.trim()) return source;
  const jar = ".tools/formatter-0.9.12.jar";
  await fs.access(jar).catch(() => {
    throw Error("Run npm run setup to install the ActionScript formatter.");
  });
  const home =
    process.env.JAVA_HOME ||
    (await fs.readFile(".tools/java-home", "utf8")).trim();
  const cwd = await fs.mkdtemp(join(tmpdir(), "flashERAS-format-"));
  const file = cwd + "/Source.as";
  try {
    await fs.writeFile(file, source);
    const { stderr, stdout } = await promisify(execFile)(
      resolve(home, "bin/java"),
      [
        "-Xmx256m",
        "-Dfile.encoding=UTF-8",
        "-cp",
        [jar, ".tools/royale/lib/*", ".tools/royale/lib/external/*"]
          .map((p) => resolve(p))
          .join(delimiter),
        "org.apache.royale.formatter.FORMATTER",
        "-skip-local-config-file=true",
        "-insert-spaces=true",
        "-semicolons=ignore",
        "-write-files=true",
        "Source.as",
      ],
      { cwd, timeout: 15000, windowsHide: true },
    );
    // Royale can report syntax errors even when the CLI exits successfully.
    const diagnostics = (stderr + stdout).trim();
    if (diagnostics)
      throw Error(
        diagnostics.replaceAll(resolve(file), "Source.as").slice(0, 500),
      );
    const result = await fs.readFile(file, "utf8");
    if (!result.trim()) throw Error("Formatter returned an empty file.");
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
