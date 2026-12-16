# Saved projects

**AS3 Studio 1.0 RC**

Run `npm start` with Node 24. By default the desktop process starts a private archive HTTP service on a random loopback port. It uses SQLite in `~/.as3-studio/projects.sqlite` and a generated key in `~/.as3-studio/desktop.key`. No uploads leave the machine in this mode. Set `AS3_ARCHIVE_DIR` to use a different data directory.

**Save** creates an entry for a new document and updates that entry on subsequent saves. **Save As** (Shift+⌘S or Ctrl+Shift+S) switches to an independent copy. Names can repeat. The Studio logo returns to the gallery, ordered by last save. Projects open on the saved frame. When editing a nested symbol, Studio uses the enclosing stage frame or frame 1 for isolated symbols.

Each save includes the editable document and a small WebP stage preview. Native text and buttons are approximations. A missing preview does not block saving. Linked videos still require relinking. The request limit is 128 MiB including the preview. Use **Download .as3studio** for an independent backup or when the service is unavailable. Save replaces the prior revision. There is no version history. If another window has saved since you opened the project, use Save As to retain your edits.

Browser recovery is separate. It keeps a single draft per browser profile and editor origin, including the archive reference for saved projects. Use separate browser profiles for separate users on a shared computer.

## Test a standalone service

Use an isolated directory and keep the generated bearer key private. In one terminal at the repository root run

```sh
export AS3_ARCHIVE_DIR="$HOME/.as3-archive-test"
node tools/archive.js issue-key
node tools/archive.js
```

The service binds to 127.0.0.1 on port 4175 by default. Each issue-key invocation creates a new user. In a second terminal, with any existing Studio instance stopped, set the following process environment and launch the desktop editor.

```sh
export AS3_ARCHIVE_URL=http://127.0.0.1:4175
export AS3_ARCHIVE_KEY='<the generated key>'
npm start
```

Only the desktop Node process sends the key. A second installation using the same service and key sees the same projects. Keep the key and database backed up. With the service stopped, copy the data directory to a private backup location. The database stores only a hash of each credential.

For future hosting, expose only the archive service behind HTTPS with persistent storage. Keep the desktop server on loopback. This prototype requires manual user provisioning. Public signup, account recovery, per-user quotas, rate limiting and automated backups remain deployment work.

## Verification

`node tests/browser/archive.js` starts temporary archive and desktop servers, runs Chrome against them and removes the test data. It covers separate users, save conflicts, gallery pagination, restart persistence, copies, previews, downloads and draft recovery.
