// Use the same AS3 compiler and HTML publisher as Test Movie.
import "../examples/cutroom/build.js";
import { readFileSync, writeFileSync } from "node:fs";
import { compile } from "../apps/desktop/server.js";

const project = JSON.parse(readFileSync("examples/Cutroom.as3studio"));
const html = await compile(project);
writeFileSync(
  "demos/Cutroom.html",
  html.replace("<title>AS3 player", "<title>Cutroom · flashERAS"),
);
