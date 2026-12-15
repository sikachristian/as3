import { studio } from "../../apps/desktop/server.js";
import { once } from "node:events";
import assert from "node:assert/strict";
export async function checkStudio(map) {
  await (await import("../figma.js")).checkKit(map);
  const server = studio().listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  try {
    const [station, form] = await (await fetch(origin + "/examples")).json();
    const post = (body, source = origin) =>
      fetch(origin + "/compile", {
        method: "POST",
        headers: { Origin: source, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    assert.equal((await fetch(origin + "/private")).status, 404);
    assert.equal((await fetch(origin + "/player.js")).status, 200);
    assert.equal((await post(form, "https://example.org")).status, 400);
    assert.equal((await post({ ...station, main: 'include "a"' })).status, 400);
    assert.equal(
      (await post({ ...station, actions: { "../x": "stop();" } })).status,
      400,
    );
    const response = await post(form);
    assert.match(await response.text(), /data:text\/javascript;base64,/);
    await (await import("./editor.js")).editor(origin, map);
  } finally {
    server.close();
  }
}
