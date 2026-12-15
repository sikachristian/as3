import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { settings, generate } from "../apps/desktop/agent.js";
export const mockAnswer = (plan) =>
  Response.json({
    status: "completed",
    output: [
      { type: "reasoning" },
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: JSON.stringify({
              summary: "Test proposal",
              target: "",
              kind: "script",
              code: "stop();",
              ...plan,
            }),
          },
        ],
      },
    ],
  });
export async function checkAssistant() {
  writeFileSync(
    "coverage/key-fixture",
    "OPENAI_API_KEY=example\nOPENAI_MODEL=test-model\n",
  );
  assert.equal(settings({}, "coverage/key-fixture").model, "test-model");
  assert.equal(
    settings(
      { OPENAI_API_KEY: "env", OPENAI_MODEL: "override" },
      "coverage/key-fixture",
    ).key,
    "env",
  );
  assert.equal(settings({}, "coverage/no-file").model, "gpt-5.4-mini");
  settings();
  await assert.rejects(generate({ prompt: "" }), /prompt/);
  const project = {
    main: "PRIVATE",
    actions: { 1: "trace('keep');" },
    scene: {
      width: 640,
      height: 400,
      root: "app",
      symbols: {
        app: {
          children: [
            { name: "studioOrb", symbol: "clip" },
            { name: "label", symbol: "label" },
            { name: "go", symbol: "go" },
          ],
          frames: 5,
        },
        clip: { title: "Fun Movie Clip", frames: 3, children: [] },
        label: { field: "input", frames: 1 },
        go: { button: "Go", frames: 1 },
        spare: { title: "Other", frames: 2 },
      },
    },
  };
  const run = (opts = {}, request, key = "mock") =>
    generate(
      {
        project: structuredClone(project),
        id: "app",
        frame: 1,
        prompt: "Play clip",
        ...opts,
      },
      async () => {},
      { key, model: "test", request },
    );
  const test = await run({}, async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer mock");
    const data = JSON.parse(options.body);
    assert(!data.input.includes("PRIVATE"));
    assert(!data.input.includes("trace"));
    assert.equal(data.store, false);
    assert.equal(data.text.format.strict, true);
    return mockAnswer({});
  });
  assert.equal(test.code, "trace('keep');\n\nstop();");
  await assert.rejects(run({ prompt: "" }), /prompt/);
  await assert.rejects(run({ frame: 0 }), /timeline/);
  await assert.rejects(run({}, null, ""), /key missing/);
  await assert.rejects(
    run({}, async () => {
      throw Error("secret");
    }),
    /reach OpenAI/,
  );
  await assert.rejects(
    run({}, async () => new Response("private", { status: 429 })),
    /HTTP 429/,
  );
  await assert.rejects(
    run({}, async () => Response.json({ output: [] })),
    /no complete/,
  );
  await assert.rejects(
    run({}, async () => mockAnswer({ kind: "explain" })),
    /Test proposal/,
  );
  await assert.rejects(run({ local: true }), /Local recipe/);
  const linked = await run({ local: true, prompt: "Create a button" });
  assert.match(linked.code, /studioOrb.gotoAndPlay/);
  assert.equal(linked.additions.length, 0);
  const place = await run({ local: true, prompt: 'Button "Other"' });
  assert.equal(place.additions[0].symbol, "spare");
  const nested = await run({
    id: "clip",
    local: true,
    prompt: 'button "example"',
  });
  assert.equal(nested.additions.length, 1);
  const rig = await run({
    selection: "studioOrb",
    local: true,
    prompt: "skeleton",
  });
  assert.equal(rig.additions.filter((a) => a.ik).length, 4);
  const repeated = structuredClone(project);
  repeated.scene.symbols.rigExtra = { frames: 1 };
  const again = await run({ project: repeated }, async () =>
    mockAnswer({ kind: "skeleton" }),
  );
  assert.equal(again.additions[0].name, "rigXTorso");
  const quoted = await run({ prompt: 'play "fun movie clip"' }, async () =>
    mockAnswer({ kind: "orb", target: "wrong" }),
  );
  assert.match(quoted.code, /studioOrb.gotoAndPlay/);
  const suggestion = await run({}, async () =>
    mockAnswer({ kind: "orb", target: "Other" }),
  );
  assert.equal(suggestion.additions[0].symbol, "spare");
  const input = {
    project: structuredClone(project),
    id: "app",
    frame: 1,
    prompt: "stop",
  };
  let attempts = 0;
  const repaired = await generate(
    input,
    async (doc) => {
      if (++attempts === 1) throw Error("secret-source-text");
      assert.match(doc.actions[1], /stop/);
    },
    {
      key: "mock",
      request: async (url, options) => {
        assert(!options.body.includes("secret-source-text"));
        return mockAnswer({ code: attempts ? "stop();" : "badAPI();" });
      },
    },
  );
  assert.equal(attempts, 2);
  assert.equal(repaired.code, "trace('keep');\n\nstop();");
  await assert.rejects(
    generate({ ...input, local: true, prompt: "button" }, async () => {
      throw Error("invalid clip");
    }),
    /invalid clip/,
  );
}
