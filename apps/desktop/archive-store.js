// Resume switches to the large draft only after the transaction commits.
function draft(value) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("as3-studio-draft", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("project");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("project", value ? "readwrite" : "readonly");
      const store = tx.objectStore("project");
      const op = value ? store.put(value, "current") : store.get("current");
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
let revision = 0,
  pending;
export function saveDraft(key, value, note) {
  const version = ++revision;
  try {
    localStorage.setItem(key, value);
    pending = null;
  } catch {
    pending = draft(value)
      .then(() => {
        if (version === revision) localStorage.setItem(key, "indexed");
      })
      .catch(() =>
        note("Browser storage unavailable. Use Save to keep a local copy."),
      );
  }
}
export async function restoreDraft(key, openProject, note) {
  await pending;
  try {
    const saved = localStorage.getItem(key);
    await openProject(JSON.parse(saved === "indexed" ? await draft() : saved));
  } catch {
    note("Autosave unavailable. Open a saved project.");
  }
}
