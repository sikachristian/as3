# flashERAS 1.0 RC for Mac

The Swift launcher hosts the local editor in a WKWebView. It starts the bundled Node process on loopback and closes its input on quit. The project archive lives in `~/.as3-studio`. Use File → Save for the archive or File → Export Project for a portable copy.

**Window → Reload Editor…** works independently of the web editor. Save before reloading when possible. Confirming returns to Projects and can discard unsaved changes. If the WebKit content process exits, the launcher reopens Projects using the same local server.

## Build 1019

Build 1019 fixes a WebKit freeze on large FLA timelines. Open a long FLA, choose **Fit**, then open and close **Actions**. Press **⌘R** for **Test Movie**. Close it with **×** and check that the frame and zoom stayed the same. See the [AS2 game walkthrough](../../docs/opening-fla.md#test-movie-on-mac).

Choose **Projects → Play SWF** for local playback in the bundled Ruffle player. Choose **Actions → Local files** to include classic source and data files. To check your build, choose **flashERAS → About flashERAS**.

Choose **New Project** to select AS1, AS2 or AS3. **Open Project** recovers supported classic FLA actions. See the [language guide](../../docs/classic-actionscript.md). To repeat the import, editing and offline export checks against WebKit, set `WEBKIT_BIN` to the Playwright WebKit launcher and run `npm run test:languages`. The package includes the shared classic interpreter, so it needs no Flash Player.

Cutroom waits for WebKit to present the first video frame before drawing each thumbnail. Check both thumbnails in the media bin, then seek past the four-second marker. Source should show Clockbloom and Program should show Orbit Mixer.

Open Examples → Interactive → Cutroom. Choose Test Movie → Open sample to run the bundled Studio.cutroom edit. Press Space for playback. Use Open / Import for your own files. Click Save Sequence above the preview for each result, or publish HTML to run the editor offline. See the [build tutorial](../../examples/cutroom/README.md).

On an Apple silicon Mac, install the Swift 6 command line tools, Python 3 and universal Node.js v24.22.1. The packaging script verifies the Node license against a pinned SHA-256 and extracts the arm64 slice. From the repository root run:

```sh
npm ci --ignore-scripts
npm run setup
python3 tools/mac/package.py "$DEVELOPER_ID_APPLICATION"
```

Use the setup-managed Java 17 runtime recorded in `.tools/java-home`. The script stages a fresh app and signed DMG in a temporary directory. Use a Developer ID Application signing identity available in Keychain. Keep keys outside the repository.

## Release checks

Test Open Project, New Project, Save, Export Project, Test Movie and Publish on the staged app. Check that Saved Projects shows a thumbnail. Submit the printed DMG path with `xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait`. After acceptance, run:

```sh
xcrun stapler staple "$DMG"
xcrun stapler validate "$DMG"
spctl -a -vv -t open --context context:primary-signature "$DMG"
cd "$(dirname "$DMG")"
shasum -a 256 "$(basename "$DMG")" > SHA256.txt
```

Keep the public RC tag and asset filename stable. Record the source commit and build number in the release notes whenever the binary changes. Compare the downloaded file to the stapled DMG before retiring the previous asset.
