import vm from "node:vm";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { instrument } from "./collect.js";
import { readKit } from "../apps/desktop/figma.js";
export async function checkKit(map) {
  const fixture = JSON.parse(readFileSync("tests/fixtures/kit.json"));
  const manifest = JSON.parse(readFileSync("apps/figma/manifest.json"));
  assert.ok(manifest.editorType.includes("figma"));
  assert.ok(manifest.editorType.includes("dev"));
  assert.ok(manifest.capabilities.includes("inspect"));
  assert.equal(manifest.main, "export.js");
  const file = "apps/figma/" + manifest.main;
  const code = instrument(file, file);
  const context = {
    figma: {
      closePlugin: (msg) => (context.message = msg),
      showUI: (html) => (context.html = html),
      currentPage: { selection: [] },
    },
  };
  const run = () => vm.runInNewContext(code, context);
  await run();
  assert.match(context.message, /Select/);
  context.figma.currentPage.selection = [
    {
      id: "7",
      exportAsync: async () => {
        throw Error("offline");
      },
    },
  ];
  await run();
  assert.equal(context.message, "offline");
  context.figma.currentPage.selection = [
    {
      id: "1:1",
      exportAsync: async (opt) => {
        assert.equal(opt.format, "JSON_REST_V1");
        return fixture;
      },
    },
  ];
  await run();
  const data = JSON.parse(
    decodeURIComponent(context.html.match(/base64,|utf-8,([^"]+)/)[1]),
  );
  writeFileSync("coverage/selection.json", JSON.stringify(data));
  map.merge(context.__coverage__);
  const { kit, warnings } = readKit(fixture);
  assert.equal(kit.length, 6);
  assert.equal(kit[1].layers[1].x, 40);
  assert.equal(kit[0].layers[0].definition.button, "Save item");
  assert.equal(kit[2].layers[0].definition.field, "input");
  assert.match(warnings.join(" "), /unsupported IMAGE/);
  assert.deepEqual(readKit(data).kit, kit);
  assert.throws(
    () => readKit({ type: "FRAME", name: "invalid" }),
    /No supported/,
  );
  const plain = {
    type: "RECTANGLE",
    name: "Button",
    absoluteBoundingBox: { x: 0, y: 0, width: 20, height: 20 },
    fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
  };
  assert.equal(readKit(plain).kit[0].layers[0].definition.button, "Button");
}
