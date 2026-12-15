import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function checkSourceFiles(page, upload, click, download) {
  await click("blank");
  await click("actions");
  const script =
    'var thing:Caption = new Greeting(); trace("class",thing.label());';
  await page.fill("#script", script);
  await click("manageSources");
  const create = async (type, name) => {
    await page.fill("#sourceName", name);
    await click("add" + type);
  };
  assert.ok(await page.isDisabled("#sourceBody"));
  for (const name of ["../Name", "Main"]) {
    await create("Class", name);
    assert.match(await page.textContent("#sourceHelp"), /unique/);
  }
  await create("Interface", "Caption.as");
  const iface = "package {public interface Caption {function label():String;}}";
  await page.fill("#sourceBody", iface);
  await create("Class", "Greeting");
  const source =
    'package {public class Greeting implements Caption {public function label():String {return "hello";}}}';
  await page.fill("#sourceBody", source);
  await create("Class", "Greeting");
  assert.match(await page.textContent("#sourceHelp"), /unique/);
  await page.selectOption("#sourcePicker", "Caption");
  assert.equal(await page.inputValue("#sourceBody"), iface);
  await click("saveSources");
  assert.equal(await page.inputValue("#script"), script);
  await click("apply");
  await click("actions");
  await click("manageSources");
  await click("removeSource");
  await click("saveSources");
  await page.keyboard.press("Escape");
  await click("undo");
  const saved = JSON.parse(
    await readFile(await (await download("save")).path(), "utf8"),
  );
  assert.deepEqual(saved.sources, { Greeting: source, Caption: iface });
  await click("projects");
  await upload(saved);
  await click("actions");
  await click("manageSources");
  await page.selectOption("#sourcePicker", "Greeting");
  assert.equal(await page.inputValue("#sourceBody"), source);
  await click("removeSource");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await click("test");
  await page
    .locator("#outputLog")
    .filter({ hasText: "class hello" })
    .waitFor({ timeout: 30000 });
  await page.click("#movie [data-close]");
  const file = "coverage/classes.html";
  await (await download("publish")).saveAs(file);
  const movie = await page.context().browser().newPage();
  try {
    const seen = movie.waitForEvent("console", {
      predicate: (m) => m.text() === "class hello",
    });
    await movie.goto(pathToFileURL(file).href);
    await seen;
  } finally {
    await movie.close();
  }
  for (const sources of [{ "../bad": "x" }, { Main: "x" }, { Name: 1 }]) {
    const text = await page.evaluate(
      async (input) =>
        (
          await fetch("/compile", {
            method: "POST",
            body: JSON.stringify(input),
            headers: { "Content-Type": "application/json" },
          })
        ).text(),
      { ...saved, sources },
    );
    assert.match(text, /Invalid project source/);
  }
  await click("projects");
}
