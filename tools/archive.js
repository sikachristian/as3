import { archiveServer, database, issueKey } from "../apps/archive/server.js";
import { homedir } from "node:os";
import { join } from "node:path";

const db = database(
  process.env.AS3_ARCHIVE_DIR || join(homedir(), ".as3-studio"),
);
if (process.argv[2] === "issue-key") {
  console.log(issueKey(db));
  db.close();
} else {
  const port = Number(process.env.PORT || 4175);
  archiveServer(db).listen(port, "127.0.0.1", () =>
    console.log("Archive listening on loopback port", port),
  );
}
