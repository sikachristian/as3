import assert from "node:assert/strict";
import { request } from "node:http";

// Announce a file one byte over the limit. The server must reject the
// headers without reading or allocating the body.
export async function checkArchiveLimits(url, key, db) {
  const headers = {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
  };
  const status = await new Promise((resolve, reject) => {
    const req = request(
      url + "/projects",
      {
        method: "POST",
        headers: { ...headers, "Content-Length": 128 * 1024 * 1024 + 1 },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      },
    );
    req.on("error", reject);
    req.end();
  });
  assert.equal(status, 413);
  // Temporarily simulate a storage failure without changing project data.
  db.exec("ALTER TABLE projects RENAME TO maintenance");
  try {
    const response = await fetch(url + "/projects", {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "list" }),
    });
    assert.equal(response.status, 500);
    assert.equal(await response.json(), "Archive storage error");
  } finally {
    db.exec("ALTER TABLE maintenance RENAME TO projects");
  }
}
