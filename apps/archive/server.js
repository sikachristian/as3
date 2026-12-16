import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const hash = (key) => createHash("sha256").update(key).digest("hex");
export function database(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, "projects.sqlite"));
  db.exec(`
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(owner TEXT PRIMARY KEY, credential TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS projects(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(owner),
      revision TEXT NOT NULL, saved INTEGER NOT NULL, name TEXT NOT NULL,
      frame INTEGER NOT NULL, preview TEXT, document TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS recent ON projects(owner, saved DESC);
  `);
  return db;
}
export function issueKey(db) {
  const key = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO users VALUES (?,?)").run(randomUUID(), hash(key));
  return key;
}

export function archiveServer(db) {
  return createServer(async (req, res) => {
    function send(status, value) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value));
    }
    try {
      if (req.method !== "POST" || req.url !== "/projects")
        return send(404, "Unknown endpoint");
      const token = /^Bearer ([a-f0-9]{64})$/.exec(
        req.headers.authorization,
      )?.[1];
      const user =
        token &&
        db
          .prepare("SELECT owner FROM users WHERE credential=?")
          .get(hash(token));
      if (!user) return send(401, "Invalid archive key");
      const { owner } = user;
      if (
        req.headers["content-type"] !== "application/json" ||
        !Number.isSafeInteger(+req.headers["content-length"])
      )
        return send(400, "Expected JSON with a length");
      if (+req.headers["content-length"] > 128 * 1024 * 1024)
        return send(413, "Project exceeds 128 MiB");
      let body = "";
      for await (const chunk of req.setEncoding("utf8")) body += chunk;
      const {
        action,
        id,
        revision,
        project,
        frame,
        preview,
        offset = 0,
      } = JSON.parse(body);
      if (action === "list") {
        if (!Number.isSafeInteger(offset) || offset < 0)
          return send(400, "Invalid page");
        const entries = db
          .prepare(
            "SELECT id,name,saved,frame,preview FROM projects WHERE owner=? ORDER BY saved DESC,id LIMIT 25 OFFSET ?",
          )
          .all(owner, offset);
        return send(200, {
          entries: entries.slice(0, 24),
          more: entries.length > 24,
        });
      }
      if (id != null && typeof id !== "string")
        return send(400, "Invalid project ID");
      if (action === "open" && id) {
        const row = db
          .prepare(
            "SELECT revision,document FROM projects WHERE owner=? AND id=?",
          )
          .get(owner, id);
        if (!row) return send(404, "Project unavailable");
        return send(200, {
          id,
          revision: row.revision,
          project: JSON.parse(row.document),
        });
      }
      const scene = project?.scene;
      const root = scene?.symbols?.[scene.root];
      if (
        action !== "save" ||
        scene?.version !== 1 ||
        !Array.isArray(root?.children) ||
        typeof project.main !== "string" ||
        !project.actions ||
        typeof project.name !== "string" ||
        !Number.isInteger(frame) ||
        frame < 1 ||
        !(frame <= root.frames) ||
        (preview != null &&
          (typeof preview !== "string" ||
            preview.length > 240000 ||
            !/^data:image\/(?:webp;base64,|png;base64,iVBORw0KGgo)[A-Za-z0-9+/]+=*$/.test(preview)))
      )
        return send(400, "Invalid project or preview");
      const next = randomUUID();
      const values = [
        next,
        Date.now(),
        project.name.slice(0, 256),
        frame,
        preview ?? null,
        JSON.stringify({ ...project, initialFrame: frame }),
      ];
      const target = id ?? randomUUID();
      if (id == null)
        db.prepare("INSERT INTO projects VALUES (?,?,?,?,?,?,?,?)").run(
          target,
          owner,
          ...values,
        );
      else if (
        typeof revision !== "string" ||
        !db
          .prepare(
            "UPDATE projects SET revision=?,saved=?,name=?,frame=?,preview=?,document=? WHERE owner=? AND id=? AND revision=?",
          )
          .run(...values, owner, id, revision).changes
      )
        return send(
          409,
          "Project changed or unavailable. Use Save As to keep your edits.",
        );
      send(200, { id: target, revision: next });
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError)
        return send(400, "Invalid request");
      console.error("Archive error", error.code);
      send(500, "Archive storage error");
    }
  });
}
