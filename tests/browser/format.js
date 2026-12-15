import assert from "node:assert/strict";

export async function checkFormatting(page, upload, click) {
  const ready = (id) =>
    page.waitForFunction(
      (key) => {
        const b = document.getElementById(key);
        return b.textContent === "Format" && !b.disabled;
      },
      id,
      { timeout: 20000 },
    );
  const format = async (id = "formatScript") => {
    await click(id);
    await ready(id);
  };
  const script = page.locator("#script");
  await click("blank");
  await click("actions");
  await click("frameSource");
  await script.fill("  ");
  await format();
  assert(await script.evaluate((s) => s === document.activeElement));

  // Use the actual local endpoint. Check remapping across new braces and
  // whitespace, repeat formatting, and undo through native text editing.
  const original = "if(true){\ntrace(42);}";
  await script.fill(original);
  await page.click('#lineNumbers [data-line="2"]');
  await script.evaluate((s) =>
    s.setSelectionRange(
      s.value.indexOf("trace"),
      s.value.indexOf("(", s.value.indexOf("trace")),
    ),
  );
  await format();
  const formatted = "if (true)\n{\n    trace(42);\n}";
  assert.equal(await script.inputValue(), formatted);
  assert.equal(
    await script.evaluate((s) =>
      s.value.slice(s.selectionStart, s.selectionEnd),
    ),
    "trace",
  );
  assert.equal(await page.textContent("#lineNumbers .breakpoint"), "3");
  await format();
  assert.equal(await script.inputValue(), formatted);
  await page.keyboard.press("ControlOrMeta+z");
  assert.equal(await script.inputValue(), original);

  // Exercise native insertion fallback, including the input event that
  // persists edits when switching between class files.
  await click("manageSources");
  for (const name of ["First", "Second"]) {
    await page.fill("#sourceName", name);
    await click("addClass");
  }
  const source = page.locator("#sourceBody");
  await source.fill("package{public class Second{}}");
  const endpoint = "**/format";
  const formattedClass = "package\n{\n    public class Second\n    {\n    }\n}";
  await page.route(
    endpoint,
    (route) => route.fulfill({ body: formattedClass.replaceAll("\n", "\r\n") }),
    { times: 1 },
  );
  await page.evaluate(() => {
    document.execCommand = () => false;
  });
  try {
    await format("formatSource");
  } finally {
    await page.evaluate(() => {
      delete document.execCommand;
    });
  }
  await page.selectOption("#sourcePicker", "First");
  await page.selectOption("#sourcePicker", "Second");
  assert.equal(await source.inputValue(), formattedClass);
  await page.keyboard.press("Escape");

  // The formatter accepts a standalone script, but the compiler requires
  // a project. Verify routing cannot treat the two bodies interchangeably.
  const status = await page.evaluate(
    async (source) =>
      (
        await fetch("/compile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source }),
        })
      ).status,
    original,
  );
  assert.equal(status, 400);
  const broken = "var broken:int=;";
  await script.fill(broken);
  const warning = page
    .waitForEvent("dialog", { timeout: 20000 })
    .then(async (d) => {
      const text = d.message();
      await d.accept();
      return text;
    });
  await format();
  assert.match(await warning, /Unable to format ActionScript.*Syntax error/s);
  assert.equal(await script.inputValue(), broken);

  // Hold responses until the user has edited, switched tabs or closed
  // the dialog. A late response must never overwrite the newer buffer.
  for (const change of ["edit", "switch", "close"]) {
    const pending = Promise.withResolvers();
    await page.route(endpoint, (route) => pending.resolve(route), { times: 1 });
    await click("formatScript");
    const route = await pending.promise;
    assert(await page.isDisabled("#formatScript"));
    if (change === "edit") await script.fill("play();");
    if (change === "switch") await click("mainSource");
    const current = await script.inputValue();
    if (change === "close") {
      await page.keyboard.press("Escape");
      await ready("formatScript");
      await route.abort();
    } else {
      await route.fulfill({ body: formatted });
      await ready("formatScript");
    }
    assert.equal(await script.inputValue(), current);
    if (change === "switch") {
      await click("frameSource");
      await script.fill("stop();");
    }
  }
  await click("projects");
}
