# flashERAS for Windows x64

**1.0 RC · Build 1019** targets Windows 10 and Windows 11 on x64. The launcher and installer use file version `1.0.0.1019`. Check **Help → About flashERAS** for the installed build. See [Install on Windows](../../README.md#install-on-windows) for system requirements, checksums and shortcuts.

The Windows preview uses WinForms and Microsoft Edge WebView2. The [shared desktop package](../desktop.py) supplies the same editor, [AS1 and AS2 interpreter](../../docs/classic-actionscript.md), AS3 compiler and player, examples, Cutroom sample and menu commands as the Mac build. The host starts its bundled Node server on a private loopback address. Its input pipe closes when the window exits. AS3 compilation uses a separate temporary directory per request and needs no npm installation or symlink privilege.

Build 1019 includes the shared fix for long FLA timelines. Press **Ctrl+R** to run **Test Movie** and close it with **×** to return to the selected frame and zoom. **Projects → Play SWF** and **Actions → Local files** remain available for AS1 and AS2 projects. The installer includes Ruffle and its licenses.

## Build the installer

Use a clean checkout, Node 24, npm 11, Python 3.9 or newer, curl, tar and NSIS 3. On Windows use .NET Framework 4.8 and the 64-bit framework C# compiler. On macOS install Mono and NSIS with `brew install mono makensis`. Java 17 is required for running the source editor or its tests. Setup can provision it on Apple silicon.

Run these commands at the repository root. On macOS use `python3` for the last command.

```sh
npm ci --ignore-scripts
npm run setup
python tools/windows/package.py
```

The package script checks pinned SHA-256 digests for Windows Node, Temurin 17, esbuild, the WebView2 SDK and the Microsoft Evergreen bootstrapper. It caches them under `.tools/windows`. If an upstream download changes, verify the new release and update its URL and digest together. Keep the esbuild executable version in step with the JavaScript dependency. The ICO contains the PNGs from the existing flashERAS Mac icon.

The result is `artifacts/windows/flashERAS-1.0-RC-Setup-x64.exe` with a matching `SHA256.txt`. Treat this unsigned preview as a test build. Keep Windows signing keys outside the repository. The installer uses the [Evergreen deployment procedure](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) and requests internet access only when WebView2 needs installation.

## Preview test scope

Build 1019 was packaged on macOS. The package tests used Chrome on macOS with the editor files extracted from the Windows installer. They covered AS1 and AS2 imports, AS3 playback, local SWF playback, project save and reopen, standalone exports and the Cutroom sample.

In an isolated Wine 11 test, the build 1017 installer rejected missing prerequisites. With the .NET and WebView2 presence checks simulated, silent installation, reinstallation and removal preserved the saved project database and a separate user file. The installed Windows Node, Java, Royale and esbuild tools served the editor to Chrome on macOS. The package checks cover symbol creation, AS3 formatting, playback, save and reopen, project transfer, offline HTML and Cutroom. Build 1017 also passed the AS1 binary and AS2 ZIP import tests, class and instance edits, an original AS2 FLA click-through, and switching back to AS3 with the installed Windows tools.

Native Windows startup, WebView2 rendering, native dialogs and prerequisite installation still need a Windows run. The checks below cover a separate Windows environment.

## Verify a build

On a fresh Windows test account with Chrome installed, run `./tools/windows/test-install.ps1` in PowerShell 7. The script installs silently, verifies the Start menu shortcut and uninstall entry, tests the installed editor, reinstalls, then uninstalls and checks that an unrelated file survived. It refuses to replace an existing installation. The [Windows workflow](../../.github/workflows/windows.yml) performs these checks on a GitHub-hosted runner and saves the installer only on success.

To test an already staged package without installing, run `node tests/desktop-package.js`. The test creates a temporary project archive, exercises Library symbol creation and AS3 formatting, saves and reopens the document, tests AS1 binary and AS2 ZIP FLA playback, exports and imports a project, publishes offline HTML and loads the Cutroom sample. On Windows it also starts the native WebView2 window for a separate pass using an isolated test profile. Only the test enables the temporary debugging port. On macOS it uses host Node, Java, esbuild and Chrome against the staged Studio directory. That pass checks the shared files and deliberately excludes the Windows binaries.

Before distributing a release, test the Windows file and folder pickers, cancel and overwrite in the native save dialog, keyboard shortcuts, reload and quit confirmations, WebView2 setup on a machine without it, and media conversion with FFmpeg on PATH. The archive is independent of the installation under `%LOCALAPPDATA%\Programs\flashERAS`. The WebView2 profile lives in `%LOCALAPPDATA%\flashERAS\WebView2`. See the [user guide](../../README.md#install-on-windows) for shortcuts and project locations.
