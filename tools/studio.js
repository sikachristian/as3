import { studio } from "../apps/desktop/server.js";
import { settings } from "../apps/desktop/agent.js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

async function connectArchive() {
  const url = process.env.AS3_ARCHIVE_URL;
  const key = process.env.AS3_ARCHIVE_KEY;
  if (url || key) return { url, key };
  const { database, issueKey, archiveServer } =
    await import("../apps/archive/server.js");
  const directory =
    process.env.AS3_ARCHIVE_DIR || join(homedir(), ".as3-studio");
  const db = database(directory);
  const file = join(directory, "desktop.key");
  if (!existsSync(file))
    writeFileSync(file, issueKey(db), { mode: 0o600, flag: "wx" });
  const server = archiveServer(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  return {
    url: "http://127.0.0.1:" + server.address().port,
    key: readFileSync(file, "utf8").trim(),
  };
}
const archive = await connectArchive().catch((error) =>
  console.error("Archive unavailable", error.message),
);
const server = studio({ ...settings(), archive });
server.listen(0, "127.0.0.1", () => {
  const url =
    "http://127.0.0.1:" +
    server.address().port +
    "/#" +
    server.capability;
  const launchFile = process.env.AS3_STUDIO_LAUNCH_FILE;
  if (!launchFile) {
    console.log(url);
    return;
  }
  const redirect = JSON.stringify(url).replaceAll("<", "\\u003c");
  writeFileSync(
    launchFile,
    '<!doctype html><meta charset="utf-8"><title>Opening AS3 Studio</title>' +
      "<script>location.replace(" +
      redirect +
      ")</script>",
    { mode: 0o600, flag: "wx" },
  );
  console.log("Studio launch prepared.");
});
