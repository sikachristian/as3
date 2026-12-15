import assert from "node:assert/strict";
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
}
