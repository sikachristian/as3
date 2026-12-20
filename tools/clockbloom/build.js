import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compilePlayer } from "../../apps/desktop/server.js";

export async function buildProof(directory) {
  const project = await readFile("examples/Clockbloom.as3studio");
  const asset = async path => (await readFile(path)).toString("base64");
  const parts = {
    ...await compilePlayer(JSON.parse(project)),
    project: project.toString("base64"),
    logo: await asset("assets/flash-eras/Logo-Dark.svg"),
    icon: await asset("assets/flash-eras/Icon.svg"),
    viewer: await asset(new URL("viewer.js", import.meta.url)),
  };
  const template = await readFile(new URL("index.html", import.meta.url), "utf8");
  const file = join(directory, "flashERAS - Clockbloom.html");
  await mkdir(directory, { recursive: true });
  await writeFile(file, template.replace(/{{(\w+)}}/g, (_, name) => parts[name]));
  return file;
}

if (import.meta.main) console.log(await buildProof("build/clockbloom"));
