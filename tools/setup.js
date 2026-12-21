import { execFileSync as run } from "node:child_process";
import {
  writeFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { npm } from "./npm.js";

mkdirSync(".tools", { recursive: true });
process.chdir(".tools");
function verify(path, alg, encoding, expected) {
  assert.equal(
    createHash(alg).update(readFileSync(path)).digest(encoding),
    expected,
    path,
  );
}
if (
  !process.env.JAVA_HOME &&
  process.platform === "darwin" &&
  process.arch === "arm64"
) {
  const jar = "java.tar.gz";
  if (!existsSync(jar))
    run("curl", [
      "-fsSL",
      "--retry",
      "3",
      "-o",
      jar,
      "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jre_aarch64_mac_hotspot_17.0.21.1_2.tar.gz",
    ]);
  verify(
    jar,
    "sha256",
    "hex",
    "398046289ca1acef2d3800d74c55a31f08b2fee32a17ee7c1c4e4ad7489f8311",
  );
  run("tar", ["xzf", jar]);
}
// Verify the upstream archive, then extract only the JS compiler's classpath and Closure sources.
const archive = "apache-royale-royale-js-0.9.12.tgz";
if (!existsSync(archive))
  npm(
    "pack",
    "@apache-royale/royale-js@0.9.12",
    "--ignore-scripts",
    "--silent",
  );
verify(
  archive,
  "sha512",
  "base64",
  "CoNQ8bYEeRPE56I7UfDNcGNmGJx9YP+pIqGYmJuYVl1V/G21YR83ofF1P30sysIcyrV984wKbMaeTkjvA1Vzrg==",
);
const paths = [
  "LICENSE",
  "NOTICE",
  "js/lib/google/closure-library",
  "js/lib/google/closure-compiler/compiler.jar",
  ...["mxmlc", "jsc", "args4j"].map((n) => "js/lib/" + n + ".jar"),
  "js/lib/args4j-LICENSE.txt",
  "lib/compiler.jar",
  "lib/compiler-common.jar",
  ...[
    "antlr",
    "commons-cli",
    "commons-io",
    "commons-lang-2.6",
    "failureaccess",
    "guava",
    "flex-tool-api",
    "lzma-sdk",
  ].map((n) => "lib/external/" + n + ".jar"),
  ...["antlr", "failureaccess", "flex-tool-api", "lzma-sdk"].map(
    (n) => "lib/external/" + n + "-LICENSE.html",
  ),
];
rmSync("royale", { recursive: true, force: true });
mkdirSync("royale/frameworks", { recursive: true });
run("tar", [
  "xzf",
  archive,
  "-C",
  "royale",
  "--strip-components",
  "2",
  ...paths.map((p) => "apache-royale-0.9.12-bin-js/royale-asjs/" + p),
]);
rmSync(archive);

writeFileSync(
  "java-home",
  process.env.JAVA_HOME || ".tools/jdk-17.0.21.1+2-jre/Contents/Home",
);

// The ActionScript formatter shares the compiler's runtime dependencies.
const formatter = "formatter-0.9.12.jar";
if (!existsSync(formatter))
  run("curl", [
    "-fsSL",
    "--retry",
    "3",
    "-o",
    formatter,
    "https://repo.maven.apache.org/maven2/org/apache/royale/compiler/formatter/0.9.12/" +
      formatter,
  ]);
verify(
  formatter,
  "sha256",
  "hex",
  "86c6ae82035645fcf3c96f8e5c678b7e786a1b7ac0a1f54a619563e8d792002f",
);
