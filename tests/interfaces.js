import { cpSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const named =
  "package { public interface Named { function greet(prefix:String):String; } }";
const greeter = `package {
 public class Greeter implements Named {
   private var name:String;
   protected var code:int=1;
   public function Greeter(name:String){this.name=name;}
   public function greet(prefix:String):String {return prefix+name;}
 }
}`;
const specific = `package {
 public class Specific extends Greeter {
   public function Specific(name:String){super(name);}
   override public function greet(prefix:String):String {return super.greet(prefix)+" "+code;}
 }
}`;
export function addHelpers(dir) {
  for (const [name, source] of Object.entries({
    Named: named,
    Greeter: greeter,
    Specific: specific,
    Unused: "package { public class Unused {} }",
  }))
    writeFileSync(dir + "/src/" + name + ".as", source);
  writeFileSync(dir + "/src/README.md", "Unused source directory notes");
}
export function invalidHelpers(build) {
  const dir = "coverage/typing";
  cpSync("examples/station", dir, { recursive: true });
  addHelpers(dir);
  writeFileSync(
    dir + "/frames/start.as",
    'var helper:Named=new Specific("Ada");',
  );
  for (const [source, expected] of [
    [specific.replace("override public", "public"), /not marked for override/i],
    [
      specific.replace("return super.greet(prefix)", "return name"),
      /inaccessible property name/,
    ],
    [
      specific.replace("prefix:String", "prefix:int"),
      /override|signature|incompatible/i,
    ],
  ]) {
    writeFileSync(dir + "/src/Specific.as", source);
    assert.match(build([dir]), expected);
  }
  writeFileSync(dir + "/src/Specific.as", specific);
  writeFileSync(
    dir + "/src/Greeter.as",
    greeter.replace("function greet(", "function hello("),
  );
  assert.match(build([dir]), /interface method greet.*not implemented/);
  writeFileSync(dir + "/src/Named.as", 'include "outside.as";');
  assert.match(build([dir]), /File inclusion is disabled/);
  writeFileSync(dir + "/src/Named.as", named);
  writeFileSync(dir + "/src/Error.as", named);
  assert.match(build([dir]), /reserved AS3 helper/);
  writeFileSync(dir + "/src/-bad.as", named);
  assert.match(build([dir]), /reserved AS3 helper/);
}
