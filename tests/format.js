import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { resolve } from "node:path";
import { formatAS3 } from "../apps/desktop/format.js";

export async function checkFormat() {
  const compact =
    'package{public class Test{public function f():void{var a:Vector.<int>=new Vector.<int>();trace("a   b");}}}';
  const formatted = await formatAS3(compact);
  assert.match(formatted, /\n {8}public function f\(\):void/);
  assert.ok(formatted.includes('trace("a   b");'));
  assert.equal(await formatAS3(formatted), formatted);
  const frame = await formatAS3("if(true){stop();}else{play();}");
  assert.match(frame, /if \(true\)\n\{\n    stop\(\);/);
  assert.match(
    await formatAS3("package{public interface I{function run():void;}}"),
    /\n {8}function run\(\):void;/,
  );
  await assert.rejects(formatAS3("var broken:int=;"), /Syntax error/);
  assert.equal(await formatAS3(""), "");
  assert.equal(await formatAS3("  \n"), "  \n");
  await assert.rejects(formatAS3(null), /AS3 file/);
  await assert.rejects(formatAS3("x".repeat(1024 * 1024 + 1)), /AS3 file/);

  // Model a missing installation and a formatter that exits successfully
  // after losing the source. Never modify the real toolchain.
  const cwd = process.cwd();
  const home = process.env.JAVA_HOME;
  const dir = await mkdtemp(resolve(".tools/format-test-"));
  try {
    process.chdir(dir);
    await mkdir(".tools");
    await assert.rejects(formatAS3("stop();"), /npm run setup/);
    await writeFile(".tools/formatter-0.9.12.jar", "");
    await mkdir("bin");
    await writeFile("bin/java", "#!/bin/sh\n: > Source.as\n");
    await chmod("bin/java", 0o700);
    await writeFile(".tools/java-home", dir + "\n");
    for (const fromEnv of [true, false]) {
      if (fromEnv) process.env.JAVA_HOME = dir;
      else delete process.env.JAVA_HOME;
      await assert.rejects(formatAS3("stop();"), /empty file/);
      assert.deepEqual(
        (await readdir(".tools")).filter((n) => n.startsWith("format-")),
        [],
      );
    }
  } finally {
    process.chdir(cwd);
    if (home === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = home;
    await rm(dir, { recursive: true, force: true });
  }
}
