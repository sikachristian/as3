import assert from "node:assert/strict";
import { classicXml } from "../language-fixtures.js";
import { pack } from "../xfl.js";

export async function checkLocalFiles({
  p,
  open,
  click,
  save,
  run,
  output,
  close,
  published,
}) {
  const movie = classicXml();
  movie.push([
    "lib/Caption.as",
    'class lib.Caption { function value() { #include "../return.as" } }',
  ]);
  movie.push(["return.as", 'return "attached";']);
  await open("Files.fla", pack(movie));
  await click("actions");
  await click("manageLocal");
  await p.selectOption("#fileList", "return.as");
  assert.match(await p.inputValue("#localSource"), /attached/);
  await p.locator("#localSource").evaluate((el) => {
    el.value = "x".repeat(1048577);
    el.dispatchEvent(new Event("input"));
  });
  await click("saveLocal");
  assert.match(await p.innerText("#fileHint"), /1 MiB/);
  await p.fill("#localSource", 'return "edited";');
  async function add(...entries) {
    const event = p.waitForEvent("filechooser");
    await click("chooseFilesButton");
    await (
      await event
    ).setFiles(
      entries.map(([name, body]) => ({
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from(body),
      })),
    );
    await p.waitForSelector("#localFiles:not([inert])");
  }
  await add(["return.as", ""]);
  assert.match(await p.innerText("#fileHint"), /before replacing/);
  await add(
    ["remove.as", ""],
    ["state.vars", "score=42"],
    ["extra.as", 'trace("nested file");'],
  );
  await p.selectOption("#fileList", "remove.as");
  await click("removeLocal");
  const choose = p.waitForEvent("filechooser");
  await click("chooseDirectoryButton");
  await choose;
  // The browser supplies this relative name only for directory uploads.
  await p.locator("#chooseDirectory").evaluate(async (input) => {
    const image = document.createElement("canvas");
    image.width = 3;
    image.height = 2;
    const pixel = await new Promise((resolve) => image.toBlob(resolve));
    const files = [
      ["Demo/pics/bg.png", pixel],
      ["Demo/.hidden/local.txt", "ignored"],
      ["Demo/music.exe", "ignored"],
    ];
    const list = new DataTransfer();
    for (const [path, bytes] of files) {
      const file = new File([bytes], path.split("/").pop());
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      list.items.add(file);
    }
    input.files = list.files;
    await input.onchange();
  });
  await p.selectOption("#fileList", "pics/bg.png", { timeout: 3000 });
  assert(await p.isHidden("#localSource"));
  await click("saveLocal");
  await p.fill(
    "#script",
    `stop();
    #include "extra.as"
    var label = new lib.Caption();
    trace(label.value());
    var data = new LoadVars();
    data.onLoad = function(success) { trace("vars="+this.score); };
    data.load("state.vars");
    var tile = createEmptyMovieClip("thumbnail", 7);
    tile.onData = function() { trace("width="+this._width); };
    tile.loadMovie("pics/bg.png");
    Mouse.hide();`,
  );
  await click("apply");
  const archived = await save();
  const files = JSON.parse(archived).classicFiles;
  assert.deepEqual(Object.keys(files).sort(), [
    "extra.as",
    "lib/Caption.as",
    "pics/bg.png",
    "return.as",
    "state.vars",
  ]);
  assert.equal(files["return.as"], 'return "edited";');
  await click("projects");
  await open("Saved.as3studio", archived);
  await run();
  for (const message of ["nested file", "edited", "vars=42", "width=3"])
    await output(message);
  const surface = p.frameLocator("#movie iframe").locator("canvas").first();
  await surface.hover();
  assert.equal(await surface.evaluate((canvas) => canvas.style.cursor), "none");
  await close();
  const page = await published();
  await page.waitForFunction(() =>
    player.root.children.some((clip) => clip.bitmap?.width === 3),
  );
  await page.close();
  await click("projects");
  console.log(
    "Local classes, folder imports, includes, LoadVars, image loading and offline publishing passed",
  );
}
