# Opening an FLA in flashERAS

**flashERAS 1.0 RC · Build 1019**

Studio accepts binary and ZIP-based FLAs up to **1 GiB (1,073,741,824 bytes)** per file, including each file in a companion pair. Large documents need additional memory for decoded media and timelines. Limits on decoded content and unsupported records still apply.

## Open and check a source file

1. Keep the original FLA and its neighboring assets together. Save any edits in Studio before refreshing the browser after an importer update.
2. On the welcome screen choose **Open project…** and select the original `.fla`. For an unpacked XFL project, choose **Open XFL folder…** and select the folder containing `DOMDocument.xml`. Resume autosave restores an earlier conversion and skips the importer.
3. Read the import warning. Check the stage dimensions, FPS, frame count and layer names against the source. Use the **Frame** field to inspect the start, middle, end and transitions. Studio may open on a populated frame so artwork is immediately visible.
4. Inspect the Library for missing symbols. For a long binary timeline, each main row controls a synchronized symbol. Open that symbol to edit the individual placements. Blank exposures, audio cues and script-only rows can have keys without visible art.
5. Check the language and the number of linked actions. Open **Actions → Current frame** or select a symbol and choose **Selected instance**. Click **Recovered instance** to review the archived handler. Open **Actions → Local files** to inspect attached `.as` files from classic XFL folders and ZIP FLAs. Review the source before running it. If a frame was archived without a language, select the correct language, click **Recovered frame** and **Apply**. See the [AS1 and AS2 guide](classic-actionscript.md).
6. Choose **File → Export Project** for a separate editable `.as3studio` copy. Use **Test Movie** for Studio playback. **Publish** produces browser HTML. Choose **Projects → Play SWF** to compare interaction and sound against the original compiled movie. Studio’s SWF image import cannot recover the authoring timeline.

## Recover missing symbols with a companion FLA

Choose **Pair FLAs…** on the welcome screen. Select the file whose stage and timeline you want as **Main document**. Select a related binary FLA as **Companion**. You can choose files from different folders. If you select two FLAs together through **Open project…**, check the order and use **Swap files** if needed. Choose **Import**.

Studio compares the names and bytes of the symbols that contain missing placements. A matching companion can supply a missing assembly that references existing local symbols by ID and name. Studio keeps the main file’s artwork and rejects assemblies with scripts, sound cues or external media placements. A matching numeric ID alone is insufficient. Unverified placements remain flagged in the import report.

Save the recovered project to keep the result. The original files stay unchanged. Opening the original FLA alone runs a fresh import without any companion. ZIP-based FLAs and XFL folders use the regular single-document import.

To repeat the optional source-file test with local copies, run `node tests/chase-import.js /path/to/chase.fla /path/to/17-7.fla`. The standard suite uses generated binary fixtures.

## Troubleshooting map

| Symptom | What Studio now does | How to check |
| --- | --- | --- |
| A solid silhouette obscures artwork | Reads binary mask relationships and clips nested vectors using the synchronized mask | Check what appears at the edge of the character as it moves |
| Holes in eyes, hands or wrappers | Joins contour endpoints within one Flash twip and tracks strokes separately from fills | Zoom in on closed curves and outlines |
| Flat or missing sky and title | Reads gradient matrices, color stops and alpha | Compare the title and background with the SWF |
| Missing rows or drifting timing | Reads Flash 8 frame durations independently of geometry, including blank and sound frames | Compare row counts and scrub across cuts |
| Poses jump or stay frozen | Reads graphic start frames and loop modes and interpolates supported single-symbol tweens | Compare consecutive frames inside a motion span |
| Sound row appears empty | Imports recognized embedded Flash 8 PCM WAV cues within the preview budget | Check the music markers and test playback from just before a cue |
| Names are generic or repeated | Assigns distinct names and updates mask links while retaining original layer labels | Compare Library names with instance names before reconnecting external code |

## Stage size and large timelines

Studio reads the document rectangle from a legacy FLA in twips, with 20 twips per pixel. XFL uses the stage dimensions in DOMDocument.xml. SWF image recovery uses the movie rectangle. Zoom to fit changes only the view. Adding a new video at the document root resizes the stage to the video pixels. Nested video imports and replacements leave the document dimensions alone.

| Symptom | Importer change | Verification |
| --- | --- | --- |
| A 16∶9 clip opens at 550 × 400 | Read native document bounds before HTML publishing preferences | Weekend 1 cutscene opens at 1920 × 1080 |
| Rough drawings appear but finished art is gray | Decode lossless bitmap streams, retain original JPEG bytes and reuse library assets | Ending P1 includes 14 bitmaps and 150 source symbols |
| Main and back layers drift or collapse | Read frame trailers independently of shape tables | Ending P1 has 313 frames with 86 keys on the main animation row and 74 on back |
| A large document drops later drawings | Separate the vector budget from browser autosave capacity and limit nested preview work to active exposures | Check the import report and save an editable local copy |
| Missing library symbol | Use **Pair FLAs…** to recover verified placements from a related binary FLA. | The [BFDI source archive](https://bfdi.tv/assets/) provides 17-7.fla. It restores all 14 references in the unused Malfunctioning BRC library clip of chase.fla. |

### Ending P1 checks

Open the original Ending P1.fla. Check 1920 × 1080, 24 fps, 17 rows and 623 layer keyframes. Inspect frames 1, 150 and 313. Save to disk because this project exceeds local browser autosave capacity. The large-project compiler accepts up to 96 MiB. An import report of zero omissions covers recognized records only. Compare visually against the original before publishing.

Run the integration test with a local copy of the source.

```sh
node tests/ending-import.js "/path/to/Ending P1.fla"
```

## CandyBar Adventure verification

The [BFDI source archive](https://bfdi.tv/assets/) provides separate files for Firey’s Candy Bar Adventure. The source is unfinished. Keep both files so you can compare the imported project with the original game.

- **Original game.** Choose **Projects → Play SWF** and select `CandyBarAdventure.swf`. Click **Play** and look for **Eat!** and **Unwrap**. The bundled Ruffle player runs the compiled movie locally with network access disabled.
- **Editable source.** Choose **Open project…** and select `CandyBarAdventure.fla`. The import status should read **AS2 · 18 of 18 actions linked**. Use **Fit** to see the full timeline. Check **Actions → Current frame** at frame 46, then close Actions. **Test Movie** and **Publish → Standalone HTML** run the recovered scripts through the flashERAS interpreter.

### Test Movie on Mac

Both [desktop installers](../README.md#get-flasheras-10-rc) include the preview fix in build 1019. The editor hides the inactive workspace while Actions, Publish or Test Movie is open. This prevents WebKit from getting stuck checking thousands of timeline buttons behind the dialog.

1. With the timeline fitted, select frame 46. Open **Actions → Current frame**, look for `stop()` and press **Escape**.
2. Press **⌘R** to run **Test Movie**. Click **Play** on the wrapper and wait for **Eat!** and **Unwrap** to appear.
3. Click **×** to close the preview. The editor should still show frame 46 with **Fit** selected. When the game has keyboard focus, it can receive **Escape** itself.

If build 1018 stalls at **Compiling ActionScript…**, save any edits if possible. **Window → Reload Editor…** returns to Projects and can discard unsaved edits. Quit the app and install build 1019 before retrying.

### Check the imported timeline

- Stage size is 550 × 400 at 18 fps. The document has 26 layers, 1,040 frames and 1,396 layer keyframes including blank exposures.
- Frame 1 shows the sky. Check the title at 41, the character holding the wrapper at 135, and the ending at 1,040.
- Groozy masks Foozy, Roozy and Kabloozy. The two Poozy rows are distinct source layers.
- Sound markers fall on frames 78, 149, 213, 393 and 456. The imported previews are mono at 11,025 Hz. The source retains full-quality audio.

### Repeat the playback checks

After [local setup](../README.md#run-locally), run these commands from the repository root in a POSIX shell. Use trusted local copies. You can omit either environment variable to skip that file’s browser check.

```sh
node tests/candybar-import.js "/path/to/CandyBarAdventure.fla"
CANDY_FLA="/path/to/CandyBarAdventure.fla" \
ORIGINAL_SWF="/path/to/CandyBarAdventure.swf" \
npm run test:languages
```

Even without the original files, `npm run test:languages` opens a generated 1,040-frame AS2 project, checks Actions and Publish, simulates a failed compile, then retries Test Movie and verifies the frame and zoom after closing it.

With `CANDY_FLA` set, the test checks the script at frame 46 and follows the same five clicks in Test Movie and in the offline HTML export. It waits for the title at frame 46, then checks that the movie stops at frames 148, 392, 212, 392 and 455 in order. The separate SWF check starts the player, waits for its canvas, pauses and closes it. Try the [first choice](../README.md#play-an-original-as2-game) yourself to check the SWF controls.

## Resaved files and detailed vector exports

The binary reader accepts a bounded number of spare allocation table pages left by earlier saves. ZIP and folder imports handle auxiliary edge records without a drawable path, and the timeline reader allows 1,048,576 edge commands per document. Reopen the original file after upgrading so these improvements apply.

## Recovery limits

Binary FLA recovery is approximate. Original scripts do not run automatically. The Frame Actions row marks timing. Supported AS1 and AS2 scripts are linked to the actual frames or placements when the reader can resolve their owners. Text, effects, complex tweens, other media formats and additional scenes may be missing. The binary reader limits timeline recovery to the first page and 2,000 frames, with additional limits on artwork complexity and sound size. Keep the source if the import warning reports omissions. A converted Studio project cannot restore discarded records. Reopen the original after any importer fix.

## Checking nested artwork

When poses look stretched or doubled, open the symbol and inspect its layer switches. Studio now keeps hidden rows inside nested timelines and preserves the shear component of each placement matrix. Hidden artwork stays editable. A single main layer can contain many animated symbols.

For Pico Christmas assetss.fla, expect a 1920 × 1080 stage, 330 frames at 24 fps, 27 main keys, 160 library symbols and 556 symbol placements across the document. Check the opening pose, the transition at frames 50–55 and the final pose at 330. The regression test checks the original transform coefficients and 29 hidden layers.

```sh
node tests/pico-import.js "/path/to/Pico Christmas assetss.fla"
```

### Checking a suspected dropped frame

Watch the frame number while playing. A source hold repeats a pose while the frame number advances. A missing exposure has no visible drawing. If a solid tint obscures the underlying artwork, check the instance blend mode. The importer reads supported blend modes on unfiltered binary placements. Pico Christmas uses Hard Light at frame 81. The regression check walks all 330 exposures and verifies that each contains visible artwork.
