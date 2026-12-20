import assert from "node:assert/strict";
import { decode } from "@jridgewell/sourcemap-codec";

export async function checkDebug(page, upload, click) {
  await click("blank");
  await click("actions");
  await click("frameSource");
  const script = `stop();
var total:int = 3;
function increment(value:int):int {
    var next:int = value + 1;
    return next;
}
total = increment(total);
trace("debugged", total);`;
  await page.fill("#script", script);
  const line = page.locator('#lineNumbers [data-line="7"]');
  await line.click();
  await line.click();
  await line.click();
  await page.locator("#lineNumbers").dispatchEvent("click");
  await page.fill("#script", script + "\n// tail");
  await page.locator('#lineNumbers [data-line="9"]').click();
  await page.fill("#script", script);
  await page.fill("#script", "// inserted\n" + script);
  assert.equal(await page.textContent("#lineNumbers .breakpoint"), "8");
  const response = page.waitForResponse((r) => r.url().endsWith("/compile"), {
    timeout: 45000,
  });
  await click("debugMovie");
  const html = await (await response).text();
  assert.ok(html.startsWith("<!doctype"), html.slice(0, 500));
  await page.locator("#outputLog").filter({ hasText: "debugged 4" }).waitFor();
  await page.click("#movie [data-close]");
  const preview = await page.context().browser().newPage();
  try {
    const session = await preview.context().newCDPSession(preview);
    await session.send("Debugger.enable");
    const paused = () =>
      new Promise((resolve) =>
        session.once("Debugger.paused", (e) => resolve(e.callFrames[0])),
      );
    const first = paused();
    await preview.route("**/debug.html", (r) =>
      r.fulfill({ contentType: "text/html", body: html }),
    );
    const navigation = preview.goto(new URL("/debug.html", page.url()).href, {
      timeout: 20000,
    });
    const frame = await Promise.race([
      first,
      navigation.then(() => {
        throw new Error("Missing AS3 breakpoint");
      }),
    ]);
    const { scriptSource } = await session.send("Debugger.getScriptSource", {
      scriptId: frame.location.scriptId,
    });
    const map = JSON.parse(
      Buffer.from(
        scriptSource
          .split("sourceMappingURL=data:application/json;base64,")
          .at(-1),
        "base64",
      ),
    );
    const mappings = decode(map.mappings);
    const verify = async ({ location, scopeChain }, line, variable, value) => {
      const segment = mappings[location.lineNumber].findLast(
        (s) => s[0] <= location.columnNumber,
      );
      assert.equal(map.sources[segment[1]], "as3://studio/frame1.as");
      assert.equal(segment[2] + 1, line);
      const { result } = await session.send("Runtime.getProperties", {
        objectId: scopeChain.find((s) => s.type === "local").object.objectId,
        ownProperties: true,
      });
      assert.equal(result.find((p) => p.name === variable)?.value.value, value);
    };
    await verify(frame, 8, "total", 3);
    const call = paused();
    await session.send("Debugger.stepOver");
    await verify(await call, 8, "total", 3);
    const inside = paused();
    await session.send("Debugger.stepInto");
    await verify(await inside, 5, "value", 3);
    const after = paused();
    await session.send("Debugger.stepOver");
    await verify(await after, 6, "next", 4);
    await session.send("Debugger.resume");
    await navigation;
  } finally {
    await preview.close();
  }
  // Check the file path sent for document and symbol actions independently
  // of the executable root breakpoint tested above.
  const requests = [];
  const capture = (route) => {
    requests.push(route.request().postDataJSON().debug.file);
    return route.fulfill({ status: 400, body: "Test diagnostic" });
  };
  await page.route("**/compile", capture);
  for (const source of ["mainSource", "frameSource"]) {
    if (source === "frameSource") {
      await page.keyboard.press("Control+F8");
      await click("createSymbol");
    }
    await click("actions");
    await click(source);
    await click("debugMovie");
    await page
      .locator("#error")
      .filter({ hasText: "Test diagnostic" })
      .waitFor();
    await page.click("#movie [data-close]");
  }
  await page.unroute("**/compile", capture);
  assert.equal(requests[0], "Main.as");
  assert.match(requests[1], /^[^/]+\/frame1\.as$/);
  await click("projects");
}
