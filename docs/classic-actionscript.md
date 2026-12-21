# ActionScript 1, 2 and 3 in flashERAS

Build 1017 adds an interpreter for classic ActionScript source. One language applies to the entire project. AS3 remains the default, including for existing `.as3studio` projects with no language setting. AS3 continues to use Apache Royale and the flashERAS player. All three languages share the Stage, timeline, Test Movie and standalone HTML workflow.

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
- Select the original frame on the correct timeline. Open **Actions** to inspect the editable copy. **Recovered frame** loads the archived frame source into the editor. Use this for ambiguous records after choosing the language. Confirm with **Apply**. For a placed clip, select it and open **Selected instance**. Review missing bindings and external dependencies manually.
- The archive retains recognized source separately from edits. Unknown owners, unsupported records and source marked AS3 can remain unlinked. The binary reader recovers supported Flash 8, CS3 and CS4 record layouts on the first page, up to 2,000 frames. XFL can combine multiple scenes. See [binary recovery](binary-recovery.md) and [opening an FLA](opening-fla.md) for media and artwork limits.
- Opening a file, scrubbing or pressing **Play** previews artwork without running imported actions. Review unfamiliar source before **Test Movie** or **Publish**. Check the build error or Output for the failing symbol, frame, class or call. An action count measures recovered bindings. It cannot establish that all their calls work.
- Choose **File → Export Project** to keep a portable editable copy. **Publish → Standalone HTML** embeds a browser player that works offline. The limited XFL writer supports simple rectangle layers and classic action text. Use the project format to keep classes, the recovery archive and richer artwork.

## Compatibility by feature

The interpreter parses source into a restricted syntax tree and runs it against the flashERAS player. Coverage below refers to tested operations. Flash Player and its full AVM1 execution model are outside this implementation.

| Area | Supported examples | Important limits |
| --- | --- | --- |
| AS1 syntax | Case-insensitive lookup, `eq`, `ne`, `lt`, `le`, `gt`, `ge`, `add`, `and`, `or`, `not`, property tokens, `tellTarget`, `ifFrameLoaded` | Bundled timelines are treated as loaded. Version-specific coercions and historical parser quirks can differ. |
| Shared language | Variables, object and array literals, expressions, loops, functions, closures, prototype methods, `with`, exceptions, Math, Date, string and array operations | Unsupported syntax can fail at build time. Unsupported calls can fail when reached. |
| AS2 types | Annotations, constructors, inheritance, methods, class and interface declarations, registered Library classes | Type annotations do not provide full static checking. The AS3 formatter, assistant, Main.as and breakpoint UI are AS3 tools. |
| Timeline and clips | Frame numbers, labels, stop/play, nested targets, `_root`, `_parent`, placement names, attachment, duplication, removal, depth, hit tests, drag and drawing | Scripting and event order may differ from Flash, especially around dynamic children, nested jumps and loading. |
| Input and sound | Button and clip handlers, Key, Mouse, Stage, AsBroadcaster, timers and embedded library sounds | Browser input and audio rules apply. External audio and streaming services are unavailable. |
| Text and graphics | Variable-bound XFL text, whole-field TextFormat, Color, Point, Rectangle, Matrix, ColorTransform, basic BitmapData pixels, fill, copy, scroll, clone and attachment | Rich HTML, individual text runs, complex filters, advanced bitmap effects and BitmapData.draw are incomplete or unavailable. |
| Local data | XML trees, LoadVars decoding and local SharedObject data | No remote fetch, sockets, device access, native commands or arbitrary external code. Test Movie can use memory only. Check `flush()` before relying on persistence in a published player. |
| Interchange | Selected binary and ZIP FLA records, XFL folders, editable projects, standalone HTML | No compiled SWF action playback, ActionScript bytecode import, complete legacy component library or guaranteed Adobe round trip. |

Each source block is limited to 1,048,576 characters. The interpreter budgets 100,000 instructions per entry and 64 call levels. Dynamic creation has a 4,096-clip budget and a 128-level subtree limit. BitmapData allows up to 2,880 pixels per axis and 16,777,216 pixels per movie. Local storage allows 128 SharedObjects and 100 KiB of serialized data per object. Save data depends on the player location and browser storage policy.

## Run the checks

From the repository root after [setup](../README.md#run-locally), run the following commands.

```sh
node tests/classic.js
npm run test:languages
npm test
```

The language suite uses synthetic binary and ZIP documents and an XFL folder. It tests frame and instance editing, AS2 classes and interfaces, multi-scene imports, saving, reopening, standalone HTML, real mouse events and switching back to AS3. Set `WEBKIT_BIN` to a Playwright WebKit launcher to run the language suite in WebKit. Use `CANDY_FLA="/path/to/CandyBarAdventure.fla" npm run test:languages` for the optional original-file test. It checks 18 bindings and clicks through stops at frames 46, 148, 392, 212, 392 and 455. The original artwork stays local.

The [Mac](../tools/mac/README.md) and [Windows](../tools/windows/README.md) guides describe package checks. A browser test against the Windows tools under Wine does not establish native WebView2 behavior.
