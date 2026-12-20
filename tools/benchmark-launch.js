import { once } from "node:events";
import { studio } from "../apps/desktop/server.js";

// Default to a private, empty Studio instance. A port still selects an
// existing instance for comparisons with earlier revisions.
export async function openBenchmark(page, port) {
  let capability = process.env.AS3_STUDIO_CAPABILITY;
  if (port == null) {
    const server = studio().listen(0, "127.0.0.1");
    await once(server, "listening");
    page.once("close", () => server.close());
    server.unref();
    port = server.address().port;
    capability = server.capability;
  }
  await page.goto("http://127.0.0.1:" + Number(port) + "/#" + (capability ?? ""), {
    waitUntil: "networkidle",
  });
  if (!(await page.locator("#station").count())) {
    throw Error("Check the Studio port and AS3_STUDIO_CAPABILITY, or omit the port for an isolated launch.");
  }
}
