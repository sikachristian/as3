# ActionScript 1, 2 and 3 in flashERAS

Build 1017 introduced the classic source interpreter. Source build 1018 extends it and adds separate local playback for compiled SWFs. The download links for build 1017 predate those changes. One language applies to the entire project. AS3 remains the default, including for existing `.as3studio` projects with no language setting. AS3 continues to use Apache Royale and the flashERAS player. All three languages share the Stage, timeline, Test Movie and standalone HTML workflow.

## Try a frame action

1. Choose **New Project → ActionScript 1.0**. Select frame 1 and open **Actions → Current frame**.
2. Enter the following script. Choose **Apply** and then **Test Movie**. Look for `Hello, Flash` in Output.

```actionscript
stop();
var Greeting = "Hello";
if (greeting eq "Hello" and not false) {
    trace(GREETING add ", Flash");
}
```

This example uses AS1's case-insensitive names and word operators. To switch languages, use **Actions → Current frame** and select **ActionScript 2.0**. Replace the example with the AS2 example below before pressing **Apply**. The editor keeps the original text of other frames. It does not translate them.

## Make a clickable clip in AS2

Place a MovieClip on the Stage and give it the instance name `pad` in Properties. In **Actions → AS2 classes**, enter `Counter`, add a class and replace the template. Choose **Apply files**.

```actionscript
class Counter {
    private var count:Number = 0;
    public function next():Number {
        count++;
        return count;
    }
}
```

On **Current frame**, enter the following code. The callback retains the counter between clicks.

```actionscript
stop();
var counter:Counter = new Counter();
pad.onRelease = function() {
    trace(counter.next());
    this._rotation += 15;
};
```

Apply and test. Each click turns the clip and prints the next number. **Apply files** commits class definitions separately. **Apply** commits pending frame and instance edits together. Close without applying to discard those edits.

To author an event directly on a placement, remove the frame callback, select the MovieClip and choose **Actions → Selected instance**. Enter `on (release) { pad._rotation += 15; }` for a button or `onClipEvent (enterFrame) { this._x += 1; }` for a clip. Button actions use the containing timeline’s scope, so use the placement name to target the clip. Clip events use the clip itself as `this`.

Under Properties, **Linkage ID** is the Library identifier used by `attachMovie` or `Object.registerClass`. **AS2 class** binds a MovieClip class to a symbol. Class files are project-local. Use one class or interface per file, with a unique capitalized file name matching the simple type name. Add the dependencies in the project too. Imported declarations do not fetch external files.

## Open a classic project

- Keep the source FLA and related files. Choose **Open Project** for a binary or ZIP FLA, or **Open XFL folder** for the folder containing `DOMDocument.xml`. Reopen the original to run the latest importer. A saved conversion retains the results from its earlier import.
- Check the import message for the language and linked action count. The importer reads supported binary document settings, XFL document attributes and `PublishSettings.xml`. In the absence of a version, characteristic handlers or classic timeline references can suggest AS2. Check this choice, especially for AS1 files.
- Select the original frame on the correct timeline. Open **Actions** to inspect the editable copy. **Recovered frame** loads the archived frame source into the editor. Use this for ambiguous records after choosing the language. Confirm with **Apply**. For a placed clip, select it and open **Selected instance → Recovered instance**. You can inspect the original handlers even after changing their editable copy. Canceling the Actions dialog discards the pending frame and instance drafts.
- The archive retains recognized source separately from edits. Unknown owners, unsupported records and source marked AS3 can remain unlinked. The binary reader recovers supported Flash 8, CS3 and CS4 record layouts on the first page, up to 2,000 frames. XFL can combine multiple scenes. See [binary recovery](binary-recovery.md) and [opening an FLA](opening-fla.md) for media and artwork limits.
- Opening a file, scrubbing or pressing **Play** previews artwork without running imported actions. Review unfamiliar source before **Test Movie** or **Publish**. Check the build error or Output for the failing symbol, frame, class or call. An action count measures recovered bindings. It cannot establish that all their calls work.
- Choose **File → Export Project** to keep a portable editable copy. **Publish → Standalone HTML** embeds a browser player that works offline. The limited XFL writer supports simple rectangle layers, classic actions and companion `.as` files. Use the project format to keep local media files, the recovery archive and richer artwork.

## Attach local source and data

Choose **Actions → Local files** in an AS1 or AS2 project. **Add files** uses each filename as a key. **Add folder** keeps paths relative to that folder. Use a dedicated folder for the movie. Hidden files and unsupported extensions are skipped. Review the file list and remove anything you want to keep private before clicking **Apply files**. This change is undoable separately from the open frame draft.

The editor stores the selected files in the exported project. It bundles data and media with the HTML player. The movie can look up these names locally. It cannot follow a path to an arbitrary file on the computer. Changing the original file on disk leaves the embedded copy unchanged. To replace it, remove the entry and attach the new file.

| Files | How to use them |
| --- | --- |
| `.as` | Select the name in Local files to edit it. AS2 classes and interfaces use one unique simple type name per project. Attached definitions appear in Local files. Use **AS2 classes** for classes created inside the editor. Avoid defining a type in both places. |
| `.xml`, `.vars`, `.txt`, `.json`, `.csv` | Read UTF-8 text with XML or LoadVars. Use `onData` for raw text. Default LoadVars decoding expects URL-encoded name/value pairs. |
| `.png`, `.jpg`, `.jpeg`, `.gif` | Use `MovieClip.loadMovie` or `MovieClipLoader` for still images. Use `BitmapData.loadBitmap` for a bitmap with a Library linkage ID. |
| `.wav`, `.mp3` | Use `Sound.loadSound` with the relative path. Existing Library sounds can still use `attachSound`. |
| Library video | Import video into the Library first. Use `NetConnection.connect(null)`, create a `NetStream`, attach it to a clip with `attachVideo` and call `play` with the embedded video's title. |

To try a local include, put `var heading = "Score";` in `labels.as` and `points=42` in `score.vars`. Attach both files. Put this code on frame 1 and choose **Apply → Test Movie**. Output should show `Score 42`.

```actionscript
stop();
#include "labels.as"
var data = new LoadVars();
data.onLoad = function(ok) {
    if (ok) trace(heading, this.points);
};
data.load("score.vars");
```

The importer collects eligible local `.as` files from classic XFL folders and ZIP FLAs. Check **Local files** before running an imported project. Binary FLAs need separate companion files. Includes resolve from the including file's directory. A missing, ambiguous, circular or out-of-folder path stops the build. A project can contain 256 files and 12 MiB of local attachments, with up to 1 MiB per source or data file. The compiler allows 32 include levels, 4,096 directives and an aggregate expansion budget of 8,388,608 characters.

## Try formatted text and an AS2 component

Start a new AS2 project and put this code on frame 1. Click **Toggle** to switch the caption between two states. The AS2 click callback runs in the same interpreter as imported frame actions.

```actionscript
stop();
var caption = createTextField("statusField", 10, 24, 18, 270, 44);
caption.htmlText = "<b>Ready</b>";
var button = createClassObject(mx.controls.Button, "toggleButton", 11,
    {label:"Toggle", _x:24, _y:74, toggle:true});
button.addEventListener("click", function(event) {
    caption.htmlText = event.target.selected ?
        "<font color='#00865c'><b>On</b></font>" : "<i>Off</i>";
});
```

## Run a compiled SWF

From **Projects** choose **Play SWF** and select a local FWS or CWS movie of at most 64 MiB before and after decompression. The bundled [Ruffle](https://ruffle.rs/) player runs in a separate sandbox with external networking, page scripting and URL navigation disabled. No Flash plug-in or remote player download is needed. Interact with the movie to enable sound if required. **Pause**, **Resume**, **Restart** and **Close** control this session. The status line shows the latest trace.

**Open Project** still extracts supported embedded images for editing. A SWF preview cannot reconstruct source files or restore an FLA timeline. ZWS movies and external companion loads in the SWF player are unavailable. Check the FLA and SWF separately when comparing an imported project with its published movie.

## Compatibility by feature

The interpreter parses source into a restricted syntax tree and runs it against the flashERAS player. The examples below describe operations covered by tests. Exact Adobe Flash Player behavior across all versions remains unverified.

| Area | Supported examples | Important limits |
| --- | --- | --- |
| AS1 syntax | Case-insensitive lookup, word operators, property tokens, `tellTarget`, `ifFrameLoaded`, line-oriented Flash 4 Set Variable, Set Property, Call, jumps, loops and button actions | Bundled timelines are treated as loaded. Historical coercion and syntax variants may differ. |
| Shared language | Variables, arrays, closures, prototypes, labeled loops, `with`, exceptions, Math, Date, string and array operations | Unsupported syntax can fail at build time. Unsupported calls can fail when reached. |
| AS2 classes | Project-local imports, constructors, inheritance, interface contracts, getters, setters, static members, typed catches and Library linkage | Use unique simple names. Interface checks cover method contracts. Type annotations have limited enforcement. Some metadata is ignored. |
| Timeline and input | Labels, playhead control, nested targets, `_root`, `_parent`, depth, drag, Key, Mouse, Stage, Selection, timers and broadcasters | Event ordering, browser key handling and focus can differ, especially for nested jumps, dynamic children and loads. |
| MX | Delegate, EventDispatcher, Tween, None, Regular, Strong, Back, Bounce and Elastic easing, Button, CheckBox, ComboBox, List and Label | These components support selected operations. Their appearance, skinning and behavior differ from the full component library. |
| Text | Variable binding, TextFormat ranges, selection replacement, measurements, mixed XFL styles, `htmlText` with font, b, i, u, p and br | Inputs retain one native style. HTML layout, line fitting and metrics can differ. Links and arbitrary web content are inactive. |
| BitmapData and transforms | Vector and bitmap drawing, loadBitmap, copyPixels and channels, flood fill, threshold, noise, Perlin noise, pixel dissolve, Transform and ColorTransform | Rendering, seeded noise and alpha compositing can differ from older players. |
| Filters | Blur, glow, drop shadow, bevel, gradient bevel, gradient glow, color matrix, convolution and displacement map | Use up to eight filters. Parameter handling and pixel sampling can differ. |
| Audio and video | Sound.attachSound, local loadSound, NetConnection with a null endpoint, embedded NetStream playback, pause, seek, metadata and cues | Audio may require a user gesture. Live streaming, network endpoints and device capture are unavailable to classic source. |
| Local data | XML trees, LoadVars, still-image loading, local SharedObject saves including dates and shared references | Test Movie may use memory only. Check `flush()` before relying on persistence. Remote fetch, sockets and native commands are unavailable. |
| Interchange | Supported binary and ZIP FLA records, XFL folders, editable projects, standalone HTML and local SWF playback | Compiled SWFs play separately. No bytecode-to-source import or guaranteed Adobe round trip. |

Each source block is limited to 1,048,576 characters. The interpreter budgets 100,000 instructions per entry and 64 call levels. Dynamic creation has a 4,096-clip budget and a 128-level subtree limit. BitmapData allows up to 2,880 pixels per axis and 16,777,216 pixels per movie. Local storage allows 128 SharedObjects and 100 KiB of serialized data per object. Save data depends on the player location and browser storage policy.

## Build 1018 checks

| Check | Observed result |
| --- | --- |
| Import | Chrome and WebKit opened all 92 FLAs in one local collection. The frame, language, script and linkage reports matched for each file. |
| Compile | All 52 projects identified as AS2 built. Six contained recovered actions. All 23 actions in those six projects linked to their timelines or instances. |
| Play | A separate test ran an original binary adventure through five mouse clicks. Synthetic AS1 binary and AS2 ZIP files produced the expected output in Chrome, Playwright WebKit and the Mac system WKWebView. |
| Compiled movies | Generated Flash 5 and Flash 8 movies produced the expected AVM1 traces in all three environments. |

The other 40 projects had no active AS1 or AS2 setting. Six of those contained 54 script records that stayed inactive. The collection check stops before playback and keeps the files outside the repository. Rendering accuracy, event timing and native Windows WebView2 behavior still require separate checks.

## Run the checks

From the repository root after [setup](../README.md#run-locally), run the following commands.

```sh
node tests/classic.js
node tests/project-files.js
npm run test:languages
npm test
```

The language suite uses synthetic binary and ZIP documents and an XFL folder. It tests frame and instance editing, AS2 classes and interfaces, multi-scene imports, saving, reopening, standalone HTML, real mouse events and switching back to AS3. Set `WEBKIT_BIN` to a Playwright WebKit launcher to run the language suite in WebKit. Use `CANDY_FLA="/path/to/CandyBarAdventure.fla" npm run test:languages` for the optional original-file test. It checks 18 bindings and clicks through stops at frames 46, 148, 392, 212, 392 and 455. The original artwork stays local.

For a collection, run `npm run test:fla -- "/path/to/folder"`. It walks local FLA files, exercises the browser importer, checks image limits and builds projects identified as AS1 or AS2. The report counts recovered scripts separately from linked actions. The collection check does not execute those scripts or save copies.

To include a synthetic 1 GiB binary FLA in the stream reader tests, run `AS3_TEST_GIB=1 node tests/binary-streams.js` in a POSIX shell. This checks the last sector and the extended allocation table.

The language tests also run generated Flash 5 and Flash 8 movies, verify trace output, read canvas pixels, click controls and check local movie loading with network access disabled. Set `ORIGINAL_SWF` to the path of a trusted SWF to include a separate playback check.

The [Mac](../tools/mac/README.md) and [Windows](../tools/windows/README.md) guides describe package checks. A browser test against the Windows tools under Wine does not establish native WebView2 behavior.
