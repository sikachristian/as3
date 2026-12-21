# flashERAS editor guide

**flashERAS 1.0 RC**

[Download the signed and notarized Mac app](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/flashERAS-1.0-RC-arm64.dmg) for Apple silicon and macOS 14 or later. Drag flashERAS to Applications and launch it there. The editor opens in its own WebKit window. To run the development server instead, follow the [source setup](../../README.md#run-locally).

Choose **Orbit Mixer** or **Pulse Grid** and click **Test Movie** to try the interactive controls. Use **Publish → Installable PWA · ZIP** to package an offline-capable app, or **File → Export Video** on Mac for timeline rendering. See the [export guide](../../README.md#publish-an-app-or-render-a-movie) for hosting and optional headless Chrome instructions.

## Choose ActionScript 1, 2 or 3

In **New Project** select a language. Existing projects without a language setting use AS3. To change the entire project, choose **Actions → Current frame**, switch the language and click **Apply**. The editor keeps the source in its original syntax. Check the other frames and symbols before running it.

For AS1 and AS2, select a clip and open **Actions → Selected instance** for button or clip events. Set **Linkage ID** in Properties for `attachMovie`. For AS2, use **Actions → AS2 classes** to add a class or interface, then set **AS2 class** in Properties to bind a clip. **Apply files** saves those definitions separately. **Apply** commits both frame and instance edits.

In the source build, open **Actions → Local files** to attach classes, includes, data, images and sounds to a classic project. Use **Add folder** to preserve subfolders. Check the list, select a source file to edit it, then click **Apply files**. Your frame draft stays open. See [classic ActionScript](../../docs/classic-actionscript.md) for examples and limits.

When opening an older FLA, check how many actions were linked. **Recovered frame** loads the original frame text for review. For a placed handler, choose **Selected instance → Recovered instance**. You can close the dialog to discard edits. Scrubbing and **Play** preview the artwork. **Test Movie** runs scripts and **Publish → Standalone HTML** produces an offline player. See the [examples, limits and recovery guide](../../docs/classic-actionscript.md).

## Cutroom video editor

On Mac or Windows, choose **Examples → Interactive → Cutroom → Test Movie**. Import media into the movie, drag video to V1 or V2 and music to A1 or A2. Save the edit with **Save project** or render with **MP4** or **WebM**. Click **Save Sequence…** above the Stage for each result. Publish HTML to use the editor offline. See the [narrated tutorial, AS3 source and exercise files](../../examples/cutroom/README.md).

## Editor help

Press **?** outside a text field or click the keyboard icon in the editor header. Search by action or shortcut, such as “keyframe” or “Shift F6”. Hover over a stage tool or focus it with Tab for a description.

Choose **Tour** to see eight animated examples alongside the editor. Use the left and right arrow keys to change steps and Escape to close. The walkthrough stops timeline playback and leaves your artwork unchanged. Examples start paused when your system requests reduced motion.

## Editor layout

Open **Properties** for the current selection or **Library** for symbols, images and imported kits. The inspector opens one section at a time. Select an empty area of the stage for document settings and exports.

Use **−** and **+** below the stage to zoom. Click the percentage to restore automatic sizing. **Onion skin** reveals its range, outline and pin controls.

Use the side panel icon to collapse the right dock. Drag the dock’s left edge or focus the divider and press the left and right arrow keys to resize it. Double-click the divider to return to 328 px. The timeline button hides the rows and keeps playback available. Both controls leave the project unchanged.

The editor follows the system’s reduced motion preference. The [Figma kit](https://www.figma.com/design/34nDU5oeDUniyByKo8peuR/AS3?node-id=15-4112) and [interactive examples](https://www.figma.com/proto/34nDU5oeDUniyByKo8peuR/AS3?node-id=19-4278) use ArcUI’s dark palette and compact controls. Inter and Lucide assets are bundled locally. See Inter-LICENSE.txt and Lucide-LICENSE.txt.

## Google Fonts

Select a text field or button, open **Properties**, then choose **Typeface → Google Fonts · Most popular**. The 100 families appear in popularity order. Choose Regular, Semibold or Bold under **Weight**. A family with fewer weights uses the closest browser match. The bundled faces are upright.

Studio loads font files locally. Editable projects store the family and weight. **Test Movie** and **Publish** embed the families referenced by project symbols along with their licenses, so the HTML works offline. Large character sets can add several megabytes per family. The command-line build does not embed these fonts.

The [catalog](fonts/catalog.json) records the first 100 families sorted by the [Google Fonts popularity field](https://fonts.google.com/metadata/fonts) on December 15, 2026. Google’s rank values have gaps. Each entry lists the original files from [google/fonts](https://github.com/google/fonts/tree/99c71a05dd6b9e1224bd42d3ecef52ad91f72f65) and its local license. The fonts were converted to WOFF2 with FontTools, retaining the original character sets and variable weights where available.

## Create an animation

1. Choose **New project**, enter a name, choose a stage preset and click **Create**. Edit the dimensions, background, frame count and fps in Properties.
2. Choose the square, drag on stage and give the layer a unique AS3 name. Use the arrow to drag existing objects. A faint eight-unit grid and snapping can be switched separately.
3. Choose the first cell and press Tween. Choose frame 24 on the same row, click the key icon or press F6, and change X. Scrub the cells or use Play. F7 creates a blank state. F5 inserts time after the current frame. F8 opens Convert to symbol. Name the symbol, choose MovieClip, Graphic or Button and set the registration point. Clicking a library entry places another linked copy on a new layer.
4. For code, choose Actions, enter stop(); on frame 24 and Apply. Timeline playback deliberately ignores code. Test Movie compiles and executes AS3. Close the preview to return.
5. **Save** (⌘S or Ctrl+S) adds the project to **Saved projects** or updates its existing entry. Click the Studio logo to return home. Choose a preview to reopen at the saved frame. The arrow beside Save offers **Save As** for an independent copy and **Download .as3studio** for a portable file. **Open project** reads that file as a new document. Portable files are limited to 64 MiB. Studio checks embedded images before decoding and allows up to 1,200 unique assets, 64 MiB of encoded data and 128 megapixels total. Save before switching projects or quitting. The browser keeps one recovery draft per launch. See [archive setup](../../docs/project-archive.md). Publish downloads a standalone HTML file with the same player and compiled code.

## Build an app

In **Actions**, choose **Format** to indent the current frame or Main.as with the local Apache Royale formatter. **Classes & interfaces** has its own **Format** button for the selected file. Review changes before choosing **Apply** or **Apply files**. Use Cmd+Z or Ctrl+Z in the editor to undo formatting. Syntax errors leave the draft intact.

Welcome form uses frame labels as screens. On frame 1 the continueButton click handler reads firstName.text, writes greeting.text and navigates to complete. On frame 2 backButton returns to start. Edit names and text in Properties and the source in Actions. Update script references when renaming instances. New objects drawn on a later frame start hidden. Use blank keyframes on subsequent screens to hide earlier elements. Use the native button, input and text tools or [import a Figma selection](../figma/README.md).

Only run projects and scripts you trust. Test Movie uses a sandboxed iframe without same-origin privileges. This release candidate does not guarantee recovery from runaway code, fully isolate compilation, or validate arbitrary files for hostile content. Published HTML executes code. Keep the server on loopback.

## Work with symbols

Click **Library → +**, right-click the stage and choose **New symbol**, or press **⌘F8** on Mac or **Ctrl+F8** on Windows. Name the symbol in the Library, choose MovieClip, Graphic or Button and press **Enter**. The symbol opens for editing. Use the scene breadcrumb to return. The stage remains available while you edit the name. Click **Cancel**, press **Escape** in the form or click **+** again to dismiss it.

**Library → Auto-sort into type folders** files existing and incoming items in MovieClips, Symbols (graphics), Buttons, Text, Inputs, Images, Videos, Sounds or Components. The setting travels with the project. The document timeline and inline drawings stay out of the Library. Expand a folder to see its contents. Searching a name or path temporarily expands matching folders.

In **Organize…**, select a symbol, enter a folder such as `Clock/Hands` and click **Apply name and folder**. With sorting enabled, a MovieClip goes to `MovieClips/Clock/Hands`. Existing paths are preserved beneath the type and ActionScript identifiers stay unchanged. Turn off the switch to keep the current paths and file new items manually. Undo immediately after sorting to recover the old paths.

1. Select a placement and press F8. Choose MovieClip and Create to wrap the placement with a child named `content`. The wrapper retains its instance name. Double-click the instance on stage or choose **Edit in place** to work against the dimmed parent scene. Choose **Edit symbol** for an isolated view. The crosshair marks its local origin. The breadcrumb returns to the parent. Edit its frame count, add children and write Actions on its own frames. A script on a nested timeline resolves instance names inside that timeline.
2. Drag a library entry onto the stage to position another linked instance, or click the entry for default placement. **Duplicate** copies the placement, including keys, at its existing position. Move it with X and Y. **Make unique** copies its definition and keeps nested references linked. Search and **Library name** affect display names. **Instance** changes the identifier used by AS3. **Swap symbol** preserves that identifier and the placement animation. Ancestors are excluded to prevent recursive symbol trees.
3. Use **Playback** to choose independent MovieClip playback or Graphic loop, play once or single frame. **First frame** sets the starting offset. Graphic playback follows the parent. Use MovieClip mode for frame scripts.
4. Use **Raise layer** and **Lower layer** for stacking. Lock blocks stage selection and direct key edits. Hide affects the editor. Publish hidden layers controls export. Use blank keys or AS3 `visible` for animated visibility. Choose a sibling rectangle, circle or ellipse in **Mask layer** to clip vector art. The mask can have its own keys. Native form elements remain above the canvas.
5. To animate an instance, press Tween at the start, then F6 at the end. Change X, Y, Rotation, Opacity or Scale on the end key. Return to the starting key for easing and Bend X and Y. A bend of −50 in Y offsets the middle of the spatial path by 50 stage units upwards. Ease changes when the object reaches that point.
6. Button Fill is the resting color. Over and Down set hover and pressed colors. Hit padding grows the invisible target in stage units. Use Test Movie to interact. The inspector edits button colors on the linked definition.

## Run the examples

Choose **Examples → Interactive → Petal Post → Test Movie** or open [Petal Post.as3studio](../../examples/Petal%20Post.as3studio) and press **⌘R** on Mac or **Ctrl+R** on Windows. Move the pointer to steer, click to jump and double-click to run. Open **Classes & interfaces → Routes** to change the letters and paths, then use **Publish → Standalone HTML** to make an offline copy.

Choose **Examples → Interactive → Clockbloom** and run **Test Movie**. Draw or tap the matching mark, pick an upgrade after each wave and stop the Brass Queen. Open **Actions** on frame 1 for game logic. The [Clockbloom guide](../../examples/interactive#clockbloom) covers shortcuts, gesture recognition and the standalone proof of concept.

Open **Ink** and choose **Test Movie**. Pick one of eight colors and a 2, 6, 12 or 24 px stroke. Brush draws freehand and Eraser covers just the area you drag across with the dark canvas color. Picker samples a palette color from the canvas and returns to Brush.

Draw a **Line** and select **Bézier**. Drag the lime handles to bend it or the white endpoints to reposition it. Click an older line to edit that one. Rectangle uses opposite corners. Circle starts at the center. **Bucket** fills a connected region, including the outside of an open shape. Fills record the region at the time of the click and stay in place if you reshape a line afterward.

Undo and Redo cover up to 100 changes, including Clear. Choose Actions on frame 1 to inspect the code, or publish an offline HTML drawing app. Drawings are session-only.

In **Welcome form**, type a name and press Enter or click Continue. Edit name returns to the input. In **Northbound**, click Depart and wait for Replay. Use Edit symbol on either clock to see its hand and nested tip.

## Script a nested clip

Place a MovieClip named `dial` with at least two frames on your main timeline. Put this in frame 1 of the main timeline. Click the artwork in Test Movie.

```actionscript
import flash.events.MouseEvent;
stop();
dial.stop();
dial.addEventListener(MouseEvent.CLICK, step);
function step(e:MouseEvent):void {
    if (dial.currentFrame == dial.totalFrames) dial.gotoAndStop(1);
    else dial.nextFrame();
    trace("Dial", dial.currentFrame);
}
```

[Supported APIs and limits](../../docs/compatibility.md) describe the current browser runtime.

## Editable primitives

With Rectangle selected, unlock the corners to edit each radius independently. Negative values cut into the corner. Use Oval to draw a sector, ring or open arc with start and end angles and an inner radius. Reset primitive returns the original size and shape settings. Conversion preserves the vector outline and removes the primitive controls. Converted SVG anchors cannot yet be edited individually.

Hold Shift to constrain a line to 45° increments or draw a square or circle. Alt or Option draws rectangles and ovals from the center. For PolyStar, choose Polygon or Star and set 3–32 sides. Drag from the center toward the first point. Change the first point angle or star point size in Properties.

## Edit paths and keys

Press **Enter** with the stage focused to play once or pause. **Home** rewinds, **End** jumps to the last frame, and comma and period step backward and forward. Right-click **Play** for these controls or to mute just the editor. A normal click plays continuously.

Choose **Eraser** (E) to cut existing vector artwork with a round or square tip. Normal affects both fills and strokes. Choose **Erase Fills**, **Erase Lines**, **Erase Selected Fills** or **Erase Inside** for narrower edits. **Faucet** clears a shape’s fill or stroke, including disconnected contours belonging to that shape. These cuts follow the placement throughout its exposure. Other instances of the same library symbol remain intact. Select the edited instance and choose **Restore erased areas** to remove its cuts.

Choose **Brush** (B) for a filled vector stroke. Choose a round or angled tip, adjust thickness and rotation, and enable pressure or tilt on supported tablets. **Fixed screen size** keeps the cursor diameter constant as you zoom. **Scale with stage** keeps the stroke size constant in document units. Name the brush and save it in the project.

**Paint Normal** creates a layer above the artwork. **Paint Behind** puts it at the bottom. **Paint Fills** paints below the upper stroke layers. **Paint Selection** clips the stroke to a selected fill. **Paint Inside** uses the fill beneath the initial press, or paints behind the artwork when starting outside. Clipped brushes retain a snapshot of one fill at paint time.

Choose **Pen** (P). Click to place corners or drag to draw cubic curves. Click the first point to close the path or press Enter to finish an open one. Select the drawing and choose **Edit anchors**. Drag a handle, split the pair for independent movement or convert between smooth and corner points. Click a segment to insert an anchor along its curve. **Continue path** extends from the last point. A closed outline can be filled or reopened. Joining two separate paths is still unsupported.

Choose **Pencil → Ink** for the sampled line, **Smooth** to soften jitter or **Straighten** to fit connected straight segments. Set strength before drawing. Select an existing stroke and use **Smooth**, **Straighten** or **Optimize** to refine its path. Undo restores its previous geometry.

Use **Pencil** (Y) for a freehand vector stroke, **Line** for a straight stroke and **Select** (V) to move a layer. Set stroke width, fill color and dimensions in Properties. **Copy pose** and **Paste pose** transfer the current transform and key properties between instances. **Shift-F6** clears the selected key. The blend selector composites a vector subtree with the layers behind it.

Select a uniform Line and open **Geometry → Edit path**. Drag the gold midpoint to bend the stroke into a quadratic Bézier. Drag green points to move endpoints or adjust the control point. A Pencil path exposes its original points. The **Snap 8** setting works in stage coordinates at any zoom. Use **Finish path** to hide handles, or Undo to revert a drag. A linked motion guide follows the new curve, and Test Movie renders the same stroke. These operations change the shared drawing. Choose **Make unique** before editing only one placement.

## Place a sound

Go to a frame, choose **Audio…**, import a short WAV or MP3, and set the range in seconds. The waveform shows the first channel. Gain ranges from zero to one. Plays includes the first pass. Event allows overlap, Start ignores an already playing instance of that asset and Stop ends matching voices. Assign the cue. Choose the same sound from the dialog library to reuse it on another frame. Select **No cue** to remove the assignment.

Drag the trim markers on the waveform to set the in and out points. Click an envelope to add a point, drag it to adjust its time and channel level, or drag an interior point outside the waveform to remove it.

Use **Play** in the sound editor to audition changes before assigning the cue. Switch between frames and seconds for trim values. Zoom magnifies the saved waveform up to 8×. Scroll horizontally to inspect a shorter interval. Set pan between −100 and 100 or select a channel, fade or custom envelope. Each custom point sets time and both channel levels as percentages. Use two to eight points in ascending order, starting at 0% and ending at 100%.

Use **Import sound to Library** for WAV or MP3 files without assigning a cue. Drop a file or a library sound on the stage or a timeline cell to assign it. Studio remembers the sync mode within a project. Choose a layer in Audio to assign one cue per layer per frame. The Timeline track can hold another cue. Put dialogue and music on separate layers to edit them independently. Stop silences all active voices of the same source. Guide sounds stay out of published playback.

Select **Extend timeline to stream length** for a finite Stream cue, or **Loop continuously** for repeated playback. An active stream ends at the next cue on its own track or the end of its timeline. Turn off continuous looping before splitting or extending a stream.

To cut a Stream sound, position the playhead inside its duration and choose **Audio → Split stream here**. Select the new cue and use **Move cue** to move the second segment to an empty frame. The segment retains its original position in the trim, repeats and envelope. **Remove cue** keeps its source in the library. **Replace source** affects every use shown by the sound dialog. Studio rejects a shorter clip if an existing trim or cut would be invalid.

Editor playback mixes the active timeline and its independent MovieClip instances. Right-click Play and choose **Enable sound scrubbing** to audition up to 80 ms at each frame you drag across. Each snippet plays forward, even when dragging backward. Choose **Disable sound scrubbing** to return to silent scrubbing. Click inside the published movie to enable sound. MP4 and QuickTime export mix the main timeline and independent MovieClips, including the chosen gain, pan, trims, repeats and envelope. Audio imports allow up to 64 MiB for the combined project. Keep a downloaded project copy for large sessions.

## Import a bitmap

In the library, choose **Image…** to import a PNG or JPEG. Each image is limited to 8,192 pixels per side and 32 megapixels. The image fits inside the stage and keeps its aspect ratio on import. Click the library entry for another linked placement. Edit its dimensions, position, timing and opacity. Save embeds the original bytes and Publish includes them in HTML. The browser decodes the embedded data without a network request.

### Bitmap fills

Choose an imported image on the stage. Under **Symbol**, select **Break apart** to turn that instance into an editable rectangular shape with a tiled image fill. The original image remains in the library. Under **Bitmap fill**, adjust the tile position, width, height, rotation and skew separately from the shape geometry. Choose **Reset bitmap fill** to restore the image dimensions and remove the transform.

To tile across adjacent shapes, select the same library image under **Bitmap fill** for each rectangle, ellipse or circle. Use identical tile values and enable **Lock fill** on each shape. Tile coordinates then refer to the containing timeline, so neighboring shapes show contiguous patches of the same image. Unlock to use each object's own coordinates. Set the bitmap selector to **None** to remove the pattern. The fill belongs to the shape definition, so choose **Make unique** before changing one linked copy independently. Bitmap fills are supported in Studio documents and HTML playback. The XFL subset cannot preserve them.

### Fixed and extending text

Click the stage with the text or input tool to make a field that grows as text changes. Drag to create a fixed box instead. Select a field and double-click its lower-right handle to switch modes. The round handle indicates extending text, and the square handle indicates fixed width. Drag either handle to resize in local coordinates and return to fixed sizing. Editing **Width** also fixes the width.

Use **Typography** to adjust tracking, field sizing and text selection for output fields. Input fields offer a multiline mode with automatic wrapping and a multiline mode that only breaks on explicit line endings. Test Movie supports native selection in input fields. Wrapping and glyph metrics depend on the browser's available fonts.

## Shorten a timeline

Use **− Frame** or Shift-F5 to delete the current frame across the open timeline. This also removes actions, labels, file triggers and keys on that frame. Later entries move one frame earlier. Undo restores the prior state. This works in a MovieClip as well as the main document. A timeline always retains at least one frame.

## Pivots and imported components

Set Pivot X and Pivot Y in the instance’s own coordinates. Center pivot uses the placement bounds and Reset pivot returns to the local origin. Scale and rotation use that point. For Figma components, enable **Place kit as MovieClip** before placing an entry marked +. Break apart expands simple static wrappers into their constituent layers. It is unavailable for animated, scripted or transformed groups that cannot be expanded safely.

Use **Effect** on a selected instance for blur, glow, drop shadow or color adjustment. The selected effect follows the instance. Canvas effects cover its vector subtree. Native text and button overlays use their own effects.

## Shape tweens

Draw a rectangle or circle and click **Shape key**. Choose the starting outline and Key fill, then click Tween. Move to a later frame and click Shape key again. Change Key shape and Key fill there. The player interpolates the contour and RGB color with the motion easing curve. An intermediate shape key captures the current outline. Use a primitive, a polygon, a star or a single closed path. Distributive blending samples around the perimeter. Angular blending pairs ordered corners when their counts match and otherwise uses distributive blending. Shape hints override automatic pairing. You can key two-stop gradients, strokes and centered cutouts. Different gradient types switch halfway through the span. Open paths, groups and arbitrary compound holes are unsupported.

## Recolor artwork

Use Eyedropper (I) to sample paint. Apply an outline with Ink Bottle (S) or a fill with Paint Bucket (K). Gap closing applies to the endpoints of one contour. Choose a tolerance of 0, 2, 4 or 8 stage pixels. Multiple disconnected strokes do not form a bucket boundary.

## Import a numbered image sequence

Choose **Library → Image…** and select PNG or JPEG files with one prefix and distinct trailing numbers. For example, walk01.png and walk03.png can hold the first image for frame 2, leave frame 2 blank or skip the gap. Studio sorts by number and builds a synchronized Graphic with editable exposures. Insert it at the playhead to extend the timeline or select **Add to Library only**. **Fit sequence to stage** scales the sequence. Imports are limited to 1,200 files, 1,200 frames, 48 MiB and 128 megapixels in total. A failed decode leaves the document intact.

## Navigate scenes

Select the document row. Move to the first frame of a section and give it a unique **Scene start** name. Use **Go to scene** to jump there. Clear the name to merge that section into its predecessor. The editor displays continuous frame numbers. AS3 uses scene-relative currentFrame, labels and jump destinations. For example, `gotoAndStop(2, "Credits");` opens frame two of Credits. Scenes share document layers, instance bindings and a single set of unique label names.

Choose Paint style on a shape or drawn line for a two-color gradient. Linear angles are in degrees, starting left to right. Radial gradients start at the center. Set Outline above zero to edit its color and line style. Corner radius rounds rectangles. These settings belong to the shared symbol.

Text fields support typeface, weight, alignment, direction and tracking. For input, choose single line, multiline or password and set a character limit (0 means unlimited). Password mode only masks typing. Keep secrets out of project files and exports. Use Event.CHANGE to handle user edits. Both fields support appendText and length. Input fields support setSelection, selectionBeginIndex, selectionEndIndex, caretIndex and replaceSelectedText.

### Two-bone inverse kinematics

Draw two horizontal limbs extending right from their pivots and a third instance for the hand or foot. Select the upper limb, choose Lower bone and IK target by instance name, then enter both lengths in parent pixels. Animate the target with position keys or AS3. The elbow can bend either way. The solver aligns the lower pivot and clamps unreachable poses. The target remains visible, so use actual artwork or set its opacity to zero. Each chain uses three separate sibling instances. Lengths are independent of artwork scaling. Removing a member releases the rig.

### Transparent sprites

Deselect all layers at the document root and choose **PNG sequence + sheet**. The ZIP contains one transparent PNG per frame, a uniform grid in sheet.png and sheet.json with frame rectangles, start times in seconds, labels and FPS. The export strips the document background rectangle and uses authored canvas animation. The export honors Publish hidden layers and omits guides, scripts and audio. Use Publish for DOM text and buttons. Reduce the frame count or stage dimensions for sheets over 32 million pixels or 16,384 pixels on one side.

For a symbol with multiple frames, click Pick frame in Properties. Earlier and Later page through nine canvas thumbnails at a time. Click a pose to change First frame for this instance. Labels appear beside the frame number. Thumbnails omit native controls and scripts.

Open **Reach** from Animation Labs and choose Test Movie. Drag the gold wrist to pose the arm. Play moves the wrist from A to B and back. Return to A stops at the home label. In the editor, change the wrist position on frame 25 or reverse the elbow on the shoulder layer. Open **Timing Lab** to compare an independent MovieClip against three synchronized Graphic modes.

### Motion paths

Choose **Edit motion path** on a tweened layer to drag its endpoints and bends directly on the stage. Shift-drag to move the entire path. Use **Always show motion paths** to compare layers. **Copy stroke as motion path** takes an open stroke from the stage. Choose the target tween and use **Paste motion path**. Orient the instance to the tangent, reverse the path or restore its keyed positions. **Rove motion keys** redistributes travel over the entire path by arc length. For individual waypoints, use **Rove position key** between two tweened spans.

### Motion curves

Choose a transform property under **Motion channel** to edit the value graph for a continuous tween. Scrub the graph, drag a property key or use **Add motion key** and **Delete motion key**. Copy a property curve, select a second tween and paste. Both paste commands adjust the key times to the destination span. **Paste property curve** keeps the source values. **Paste curve to fit range** rescales the values to the target range. Pasting is blocked if two keys would land on the same frame. Easing handles use a separate graph.

Select the starting key of a tween. Easing sets the default across channels. Choose a Motion channel, then override its Channel curve. Custom Bézier accepts two time and value pairs between zero and one. Drag either tangent handle on the graph to adjust the curve. Copy, paste or reverse the curve, or choose **Apply curve to all** to replace individual overrides. Each curve has one cubic segment. Choose Use tween easing to remove a channel override. Bend X and Y follow the progress of the respective axis.

In AS3, listen for MouseEvent.MOUSE_DOWN on a Sprite or MovieClip and call startDrag(). Pass true to align its registration point with the pointer, or false to retain the grab offset. An optional flash.geom.Rectangle constrains position in parent coordinates. Listen for MouseEvent.MOUSE_UP on the stage and call stopDrag(). Pointer tracking is limited to the player.

### Variable-width strokes

Draw with Pencil using a stylus to record pressure and tilt samples. After release, choose Pressure and tilt to widen the brush as the pen leans. Width profile also offers Taper and Thin ends for mouse-drawn paths. Switch to Uniform for dashed or dotted lines. The live sketch is a centerline. The finished profile appears on release.

### MP4 video

Choose **Export MP4** next to Test Movie, or deselect everything on the main stage and open Export in the inspector. The browser downloads a movie named after the project. Install FFmpeg with libx264 and AAC on the local server’s PATH and restart Studio if needed. On macOS with Homebrew, run `brew install ffmpeg`. No cloud encoding service is involved.

Studio renders one pass of the main timeline at its authored frame rate. It includes the background, respects Publish hidden layers and omits guides. Odd widths and heights gain one black pixel on the right or bottom for H.264. Use Publish for ActionScript, native text controls, buttons and other interactive behavior.

For interactive playback, select a video with at least two frames and choose **Video controls**. Choose a light or dark control bar, or hide the bar and drive the instance from ActionScript. **Video start** offers autoplay once, autoplay and loop, or wait for Play. Test Movie and published HTML support play, pause, seek, replay and the `complete` event. The controls operate on sampled frames. A separately assigned timeline soundtrack continues on its own clock. The controls do not appear in rendered video files.

Select a video instance and open **Video cue points** in Properties. **Add cue point** starts at the current source frame. Edit the frame, name and JSON parameters, then choose **Apply markers**. A marker belongs to one placement. Studio XML transfers these markers between placements. A shorter replacement leaves markers beyond the new duration inactive.

FLV import also reads navigation and event cues from supported AMF0 metadata. These markers belong to the source and are listed separately. Replacing the source updates its embedded markers. Studio XML transfers your editable markers only. Unsupported tags are skipped.

Test Movie and published HTML dispatch a bubbling `cuePoint` event as the video enters each marked frame. Repeating a held frame does not retrigger it. Put this listener in the document class and call `addEventListener("cuePoint", report)` from its constructor.

```actionscript
private function report(e:Object):void {
    trace(e["info"]["name"], e["info"]["time"]);
}
```

For rotoscoping, choose **Library → Video import options → Tracing guide** and optionally **Import soundtrack**. Studio locks the video guide so you can draw over it. Its sound cue carries a guide mark (⌖♪). Save the editable project to retain both. Test Movie, Publish and movie exports exclude guide placements and guide cues. Reusing the same footage or sound on an ordinary layer or cue keeps that use in the movie. Unlock the video layer and remove its guide flag to publish it. In the sound dialog, clear **Guide sound** and apply the cue to include its audio independently.

Place audio on the **main timeline** or in a nested **MovieClip**. The mixer handles Event, Start, Stop and Stream cues, gain, trim and repeats. It creates 44.1 kHz stereo AAC when cues are present. A project without cues produces a video-only MP4. Graphic symbols and scripted playback do not trigger their own cues in a rendered video. Use Import soundtrack to create an editable Stream cue when importing video.

Each export is limited to 2,000 frames, 10 minutes, 1–120 fps, 8,192 pixels per side, 16,777,216 pixels per frame and two billion pixels in total. The assembled PNG frames and PCM audio must fit in 256 MiB. FFmpeg runs one job at a time for up to two minutes. Relink missing video before exporting. For large projects, save a copy and shorten the timeline or reduce the stage size.

### QuickTime, frame ranges and duration

Right-click **Export MP4** or choose **Video export options…** in the document inspector. Choose the first frame and the number of frames to render. The dialog shows duration at the project frame rate. An active loop on the main timeline supplies the initial range. A count extending past the end repeats the main timeline. Independent MovieClips and their sound keep advancing across that boundary. Deselect Include timeline sound for a silent file.

QuickTime MOV stores lossless PNG frames with transparency and optional uncompressed stereo PCM. The exporter removes the stage background. Other opaque artwork remains visible. MP4 keeps the stage background. Both formats use the same local render limits.

### WebM with optional stereo sound

With no selection at document level, choose **Export WebM**. To set the frame range or turn off sound, choose **Video export options** and select WebM. Sound uses the timeline mix and requires an Opus encoder in the browser. If unavailable, deselect Include timeline sound or export MP4. The editor encodes the authored timeline at stage size and project FPS using the browser VP8 encoder. It includes the background and honors Publish hidden layers. Exports are limited to 250 MB of encoded frames. Publish HTML for forms and scripted interactions. The local WebM writer uses the [Matroska element registry](https://www.matroska.org/technical/elements.html) and [WebM container guidelines](https://www.webmproject.org/docs/container/).

### Create a library instance in AS3

Select a vector symbol on stage and enter a unique AS3 class name such as PanelCard. Use a capital letter first and omit packages. The class belongs to the definition, so it stays available after deleting its last placement. Use Make unique before assigning a different class. The vector tree can include nested clips and frame scripts. Native controls and bitmaps are unsupported in these constructors.

```actionscript
var panelCopy:PanelCard = new PanelCard();
panelCopy.x = 120;
panelCopy.y = 60;
addChild(panelCopy);
panelCopy.gotoAndStop(1);
```

Open **Symbol workshop** from Animation Labs and choose Test Movie. Add tokens and drag them around, then Clear. In Actions, the Main class uses new Token(), the AS3 is and as operators and bounded dragging. Every orb has its own nested animation.

## AS3 Assistant

Set OPENAI_API_KEY in the local server environment or in an owner-only .env.local at the project root. Never put a key in an AS3 file, prompt or project. OPENAI_MODEL overrides the default gpt-5.4-mini. The model must support the [Responses API](https://developers.openai.com/api/docs/quickstart) and [structured JSON](https://developers.openai.com/api/docs/guides/structured-outputs). Requests use store=false. API charges and provider data policies apply.

Choose **AS3 Assistant** on a frame. Describe the interaction and use exact instance names where possible. With **OpenAI** selected, the up arrow (Command or Control + Enter) sends the current prompt, selection, stage size, timeline labels, frame numbers and instance metadata. It omits artwork bytes and existing scripts. Choose **Local recipe** to use offline templates. **Stop generating** cancels the pending request. Each request is independent. The drawer shows previous prompts and summaries until you close it. Copy a draft before starting a new request if you want to keep the code. Both routes compile the proposed project locally before enabling Apply. Check the script, then apply it as a single undoable change. Use **Edit in Actions** to adjust a draft before applying it. **Undo** reverses an applied draft from the drawer. **Test Movie** runs the project. Compilation catches syntax and type errors. Review generated behavior before running or publishing.

Try a glowing button that plays "fun movie clip". Matching instances take precedence over library titles. If no asset matches, the assistant adds a clearly labeled sample. Script-drawn controls are visible during playback.

The assistant preserves a quoted target name for orb requests. If an OpenAI-authored script fails local compilation, the assistant can request one correction. That retry sends the previous model draft and a generic failure message. Source code and compiler logs stay on the server.

Choose Example · Character rig to make an editable skeleton with two arms, two legs and orange hand and foot controls. Select artwork first to place the skeleton over it. In Test Movie, drag the handles. For timeline animation, keyframe target positions. For custom character art, swap each limb symbol for a horizontal piece with its pivot at the joint, then adjust the bone lengths. This creates an armature and leaves existing artwork intact. For a continuous sleeve or leg, choose a single horizontal skin under Deformation.

To rig existing pieces, open the character timeline and name three sibling instances leftUpperArm, leftForearm and leftHand. Use leftThigh, leftShin and leftFoot for a leg. Replace left with right for the opposite side. Case and underscores are ignored. Set each pivot at the relevant joint before asking for a skeleton. Complete chains use your artwork and the current pose as the starting position. When no matching chain exists, the assistant proposes its own editable skeleton. Use the current frame to establish the pose.

### Pose directly on the stage

Use Select with Pose checked. Drag a shoulder or hip to translate the whole chain. Cyan handles indicate inverse kinematics (IK). Drag the hand or foot to reach, or drag the middle joint to switch to forward kinematics (FK) and rotate the upper bone. Amber handles indicate FK. The end handle now rotates the lower bone around the middle joint. Select the upper layer to switch Kinematics and enter precise angles. The bend angle is relative to the upper bone. Switching to FK brings an unreachable target back to the tip.

Each drag is one Undo step. On later frames, posing creates keys. Tween the upper layer for FK or the target for IK. Hide Pose to select artwork behind handles. The overlay stays out of exported movies. A scripted drag in Test Movie controls IK targets. FK keys determine the tip when FK is active.


### Deform a limb

Select the upper bone of a complete chain. In Deformation, choose Smooth fill for a solid tapered limb or select a static vector or bitmap symbol from the library. Prepare artwork horizontally, from shoulder at left to hand at right, with the joint at the split between the bone lengths. Adjust Root width, Tip width and Bend radius in parent pixels. The editor fits the artwork over 48 cross sections and bends it as you drag. Smooth fill also has a color control.

The skin replaces the two rigid fills. The hand or foot stays separate. Choose Rigid pieces to restore the original art. The upper layer controls skin visibility and opacity. Texture sources use their static drawing. Tight folds may overlap. This tool covers one two-bone chain per skin.

### Retime keys

Drag a key horizontally in its layer, including inside MovieClips. Option-drag on macOS or Alt-drag on Windows copies it. Shift-click selects the intervening keys. Command-click or Ctrl-click toggles individual keys. Drag any selected key to move the group with its spacing intact. The stage updates on release. A collision with an existing key is refused. Undo restores the previous timing. Dragging the initial exposure later leaves a blank key at frame 1. Layer keys retain pose, shape, curves and tween settings. Scene actions, labels and sounds remain anchored to the scene timeline.

### Convert several layers together

Select one layer, press F8 and expand Include more layers. Check the other unlocked layers. Choose a symbol type and select a registration point. Create moves the selected layers and their timing into a shared definition, at the frontmost selected depth. Include every linked bone, target and mask. The new instance keeps the active layer's name. The parent retains frame scripts, labels and sound. Adjust script paths to reach the children through the new instance. Prefer adjacent layers when stacking order matters. Undo restores the original layers.

### Author a four-state Button

Choose Button in the F8 dialog. Double-click the new symbol. Edit the face on Up, Over, Down and Hit by selecting a key and changing opacity, position, rotation or scale. Draw more layers and use blank keys to limit their exposure. Hit determines the clickable region and stays invisible in playback. Test Movie switches states on hover and press. The editor uses a four-frame MovieClip internally. AS3 code can also create SimpleButton instances with separate display objects. For a precise vector hit region use canvas artwork, since native form controls receive browser events separately.

### Start with an empty symbol

Choose ＋ in Library or press Command-F8 or Ctrl-F8. Name the MovieClip, Graphic or Button and choose Create. Draw relative to the centered registration crosshair. Return through the breadcrumb to place instances. Right-click a library entry to edit its definition or duplicate it without placing it. Nested symbols stay linked and a copy starts without an AS3 class linkage.

### Edit frame sequences

Double-click a cell for its span or Shift-click another cell to select a range. Use Frames… to select the entire layer, cut, copy, paste or reverse. Reverse requires keys at both ends. Complete copied tweens retain their interpolation. Reverse keeps complete visible transform tweens editable, mirroring timing curves and path bends. Mixed sequences and split tweens use sampled poses. Cut blanks the interval. Paste starts at the playhead and replaces that interval, extending regular timelines when necessary. Paste with no layer selected to add a layer. For different symbols, Studio blanks the destination interval and adds the copied artwork on its own timed layer. Shift-click across layers to select an unlocked rectangle. Select all frames includes every unlocked layer. Pasting a multi-layer selection inserts new layers in source order. Drag any selected key to move the rectangle across unlocked layers. Option or Alt copies it. A locked or missing destination cancels the whole drop. One undo restores every affected row. Parent actions and sound cues stay in place.

### Route AS3 mouse events

For a canvas MovieClip named card, set `card.buttonMode = true` and `card.mouseChildren = false` to target card when the pointer is over its artwork. Set `card.useHandCursor = false` to keep the normal cursor. Set `mouseEnabled` and `mouseChildren` both to false for a pass-through container. A Sprite can use a separate Sprite as its `hitArea`. Turn off mouse input on that area. An unparented area uses the owner's coordinates. An attached area uses its own transform. Invisible hit artwork is supported.

### Control layers in the timeline

Click the eye or padlock beside a layer to toggle visibility or locking. Click the corresponding header to change the entire timeline. Option-click or Alt-click a row control to isolate it. Repeat to restore all layers to visible or unlocked. Drag vertically across a column to apply a change to several rows. A single Undo restores the batch.

### Use reference artwork without publishing it

Right-click a layer name and choose Make guide. The crosshair marker shows which layers are for layout only. Repeat to remove guide status. The project keeps guide artwork. Test Movie, HTML, PNG sequences and WebM skip those placements. Hidden layers publish by default. To omit them throughout the document, deselect all objects at the root and choose Exclude under Publish hidden layers. Update actions that refer to an excluded instance before compiling.

### Drag and drop in AS3

During a drag, read `token.dropTarget` to identify the topmost artwork under the pointer, excluding the moving token and its descendants. The last target remains available after `stopDrag()`. For all matching descendants of a container, call `container.getObjectsUnderPoint(new Point(stage.mouseX, stage.mouseY))`. Results are ordered back to front in stage coordinates. This player has a single document and no cross-domain display loading.


### Edit symbols in context

Double-click an unlocked visible instance with the Select tool. The selected instance stays in its parent position while siblings dim. Draw or drag in the nested coordinate system, including inside rotated and scaled instances. Double-click empty space to step back one level or choose a breadcrumb. The editor returns to the original parent frame. Changes affect every instance of the definition. Zero-scale instances can be opened with Edit symbol in isolation.

### Compare and move several poses

Turn on Onion skin to see neighboring canvas artwork. The range menu shows one, two or five frames on each side, or the entire timeline. Drag either amber endpoint in the timeline header to adjust the interval. Pin keeps the endpoints in place while you scrub. Lock a static layer to leave it out of the preview.

Right-click **Edit range** or choose **Transform frames…** from a frame menu. Select frames first or use the onion markers. Enter relative movement, rotation, scale and opacity. Transforms use each instance’s pivot and skip blank poses and hidden or locked layers. A single undo restores the prior poses.

Select a frame interval and enable **Loop frames**. Drag the ruler markers to adjust the interval. With no selection, the loop spans the whole timeline. The loop controls editor playback and does not change published timing.

Enable Edit range, then drag a visible instance with Select. Its poses across the highlighted interval move by the same distance, including position keys between the endpoints. Undo reverses the range move. Turn off Edit range to drag one pose again. Native controls stay interactive only in playback and are omitted from onion imagery.

Toggle the square in a Timeline row for a colored outline. Change its color under Properties. Use the column header for all layers or Option-click a square for the other layers. Outlines in the onion toolbar affects adjacent frames. Native controls and images use bounding boxes. These previews leave Test Movie and publish fills intact.

Use Frame view in the Timeline to change cell width. Short reduces row height. Tint highlights tween sequences. Each layer also has a height multiplier in Properties. Cell width stays fixed for the named states inside a Button.

Drag across the numbered header to scrub the stage. Drag the ends of an onion span to adjust the range. Center brings the current frame back into view. Drag the border above Timeline to resize it or the divider after the header switches to widen layer names.

## Legacy SWF interchange

In the source build, **Projects → Play SWF** opens a local FWS or CWS movie up to 64 MiB expanded in the bundled [Ruffle player](https://ruffle.rs/). Use **Pause**, **Resume**, **Restart** and the close button. The filename and latest trace appear outside the movie. Network requests and script access to the editor are disabled. Playback accuracy depends on the movie. Code in the SWF stays compiled.

In Document Properties choose SWF bitmap frames to export a silent, script-free animation including the stage background. Save the editable project separately. Text controls and native buttons require HTML publishing. The export uses the PNG sheet size limits and a maximum side of 6,553 pixels.

Open project accepts .swf files. For FWS or CWS files, Studio extracts DefineBitsJPEG2 images in dictionary order. It creates one timed bitmap layer per image, uses the largest dimensions and rounds the original frame rate to an integer from 1 to 120. This reproduces the picture sequence from the bitmap exporter within the import limits. Other SWFs can use different placement, timing and scaling. The importer ignores scripts, vector shapes, audio and the original display list. It accepts up to 96 images, 2.4 MB of image records, 32 million decoded pixels and 16 MB of movie data. It cannot open ZWS.

## Experimental editable archives

In Document Properties, XFL beta and FLA beta write the same ZIP-based XML package under either extension. Open project reads this small subset from stored or deflated archives. Try two linked solid rectangles, key their positions, then reopen the archive and move either instance. Layers use identifier-style names. Transform animation is sampled into one key per frame. Scene names, labels, layer locks, guide status, visibility, comments and anchors survive when all scenes use the same ordered layers and one symbol per layer. Comments stay out of the playback label list. If every layer on a labeled frame already has a comment or anchor, export asks for a free layer. Use solid rectangular library artwork. The XML files use generated library names. Keep a Studio copy for unused assets and editor state. Keep the source file intact. CS6 interoperability is unverified.

For an uncompressed XFL project, choose Open XFL folder and select the directory containing DOMDocument.xml and LIBRARY. For a compressed project, open the ZIP-based FLA or XFL directly. Older compound documents open through [binary recovery](../../docs/binary-recovery.md). Choose Extract media for a ZIP containing the available images, WAV sounds, FLV footage and recovery report. The importer checks ZIP member sizes and CRCs and keeps imported scripts out of executable frame actions.

Nested artwork can include shared MovieClips, synchronized graphic instances, frame labels, dynamic text and frame-by-frame changes. Loop, play-once and single-frame graphic playback use the parent timeline. Filled line and quadratic contours, holes, alpha, gradient matrices and normal-scale solid or dashed strokes are supported in the vector reader. Unsupported features can include bitmap fills, special stroke scaling and unbaked tweens. Bake tweens to individual keys for transfer.

The first text run supplies the field style. Embedded fonts use local substitutes, so line lengths and baselines may change. Save a Studio copy before editing. Export covers a smaller subset than import.

## Filter stacks

Choose an Effect in Properties, then Add effect. Select a numbered filter to edit it. Choose None to remove it. Earlier and Later change the rendering order. Alt or Option toggles the other filters and Control toggles the entire stack. Copy effect or Copy all effects, then select a destination and use Paste effects to append independent copies.

Expand Filter presets to save the complete stack. Applying a preset replaces the destination stack and supports Undo. Save, rename, import and delete operate on the browser's local library across projects. Export XML produces a StudioPreset file for sharing with another Studio installation.

Open **Built-in motion** to preview Slide right, Arc jump, Full turn, Pulse or Drop and settle. Applying one creates editable keys.

Motion presets capture a layer's keyed transform animation, including easing, property curves and path bends. Select an instance and open Motion presets. Apply starts the motion at the current frame and position. Shift-apply anchors the end position instead. Later keys outside the pasted span stay intact. Use Undo for document changes. XML exchange uses StudioPreset.

## Motion guides

Draw with Pencil or Line and choose Make guide. On a different layer with two or more keys, select that stroke under Motion guide. Its registration point follows the path from the first key through the last. Orient to path rotates the layer along the tangent. Reverse path changes direction. Choose No path to recover the original positions. Multiple instances can share a guide. Guide artwork stays out of publication.

To reverse a guided animation, select its first key and Shift-click its last key. Choose **Reverse Frames**. The guide stays attached and its easing runs backward. Other objects sharing the guide keep their direction. Studio samples spans with interior keys at each frame to preserve separate timing curves. The selection must cover the complete keyed span without any trailing hold frames.

Choose Stream in Audio to synchronize a decoded clip with the timeline. Start playback with a click to enable audio. Seeking respects trim and repeat settings. Stopping the clip pauses the stream, and the next cue on that track or timeline end cuts it off.

Use the Timeline thumbnail menu to fit artwork to each cell with Preview or compare positions at stage scale with Preview in context. Only visible cells render. Native HTML controls are omitted. Choose No preview to restore the selected frame width.

Drag a key to another unlocked layer, or Shift-click a continuous range and drag from a selected key. Option or Alt copies. Different symbols use a separate linked layer and blank the destination over the transferred range. Undo restores both layers.

Right-click a frame in an unlocked layer to access frame commands. Enable Span based selection there to select a complete span with one click. The browser remembers this setting. Remove frame shortens the active timeline across layers.

Select the upper bone of a configured arm or leg. Shoulder rotation and Elbow rotation can be free, constrained to minimum and maximum degrees, or locked to an angle. The elbow is relative to the upper bone. With Bones visible, gold arcs show the range. IK targets can travel beyond reach. The constrained bones, FK rotation and deformed mesh share the same solver.

When a browser lacks native Canvas 2D filters, Studio and exported playback apply color adjustment, glow, drop shadow and blur on the isolated layer. The software blur approximates a Gaussian with three box passes. Large canvases can render more slowly, and edge pixels can vary by engine.

### Shape hints

Select the first shape key in a tween with a shape on the following key. In Shape keys, choose Add shape hint. Drag the red letter to the starting outline, then drag the same letter on the ending key to the matching point. The start turns yellow and the end turns green. Use up to 26 pairs, keeping the same order around each outline. Drag a letter off stage to remove its pair. Show shape hints controls visibility, and Remove all shape hints clears the active key's pairs.

### Layer folders

Right-click a layer name and choose Insert folder. The scene header also offers New folder and Paste layers, even on an empty timeline. Drag a layer or folder name onto a folder to nest it. Drop on a layer to move above it. Shift-drop on a folder to move above it. Click the disclosure triangle to collapse or expand a folder. Click a name to select it. Shift-click a second name for a range, or Command-click on macOS and Ctrl-click elsewhere to toggle individual names. Drag the selection or right-click a selected name for layer commands. Option-click or Alt-click a folder switch to isolate its contents. Folder visibility, lock and outline switches affect all descendant layers.

The folder context menu supports naming, subfolders, collapse all, expand all, dissolving a folder while keeping its contents, and editing the entire branch. Delete layers removes the folder and descendants. Duplicate layers creates linked instances with new names and remaps internal masks, motion guides and rig targets. Copy and paste work between timelines of the same project. Pasting into a button is limited to four frames. Undo restores edits.

## Editing several frames

Select a range of cells across layers with Shift. Turn on onion skinning, move the range markers and choose **Edit range**. Drag the artwork on the stage to change the selected layers across the marked frames. Locked and hidden layers keep their positions. Undo restores the edit in one step.

Right-click inside a visible motion tween and choose **Insert property key** to change a single transform channel without interrupting the curves on other channels. **Split motion** creates a selectable boundary. **Join motions** removes that boundary and retains the keyed values. Splitting an eased path can change the interpolation around the new key.

For a three-link armature, select the upper bone and assign **Third bone** to the hand layer. Set the wrist limit, enable the strip mesh and choose **Bind points**. Pick one of the 98 boundary points on stage or by number, then change **Bound bones**. Select Automatic to restore the default deformation. This model supports two or three links and a strip mesh.

## Painting

Press **J** to switch between Object Drawing and Merge Drawing. Object Drawing is the default. On frame 1, newly drawn solid rectangles and circles of the same color can join. Different colors cut overlapping areas out of the earlier fill. Curved boundaries use polygonal approximations. Disconnected fragments can share a selection. Transformed, masked, animated and linked artwork cannot participate in this operation.

Import an image and choose **Break apart** to edit it as a bitmap fill. Select the bitmap in the shape inspector, then adjust the fill transform. Use **Lock fill** to keep the pattern aligned as adjacent shapes move.

## Debugging ActionScript

Use **Actions → Classes & interfaces** for additional default-package source files. Give each file one public type whose name starts with a capital letter. Save the source draft and apply the frame or document script before testing.

Open Chrome DevTools before choosing **Debug Movie**. Click a line number next to an executable statement in Actions, then start the movie. In Sources, inspect the local scope, step into or over a call and resume. The compiler maps generated code back to the AS3 files under `as3://studio/`. A line that has no matching executable statement generates a diagnostic. Switching the source resets the gutter marks. Regular Test Movie and Publish omit debug maps and injected breakpoints.

In Test Movie, expand **Simulate device input**. Send a numeric key code, acceleration in g, a latitude and longitude, or a two-finger spread around stage coordinates. The preview sends a key down and up, individual sensor updates or two touch points with begin, move and end phases. Set `Multitouch.inputMode = MultitouchInputMode.TOUCH_POINT` for touch events. These are synthetic events. Published movies never ask for location or motion permission.

## Media and sprite sheets

Open the Library and expand **Video import options** before choosing **Video…**. Place a clip at the beginning or at the current frame. The timeline extends by default. The stage keeps its size unless you choose Match stage size to video. Deselect Place instance on stage to add only a library item. Embedded plays once, Graphic repeats in sync with the timeline, and Movie Clip advances independently during playback.

For FLV, F4V and soundtrack imports, Studio uses local FFmpeg. Select **Import soundtrack** for video with sound. The editor embeds a stereo 44.1 kHz WAV and assigns a Stream cue on the placement frame. If there is already a cue there, choose another frame or import to the Library and assign the sound separately. Relinking and replacing the picture leave existing audio edits intact. Silent MP4 and WebM imports normally use the browser decoder.

The importer samples up to 1,200 frames and 128 million pixels total. The local decoder accepts source files up to 64 MiB. Sampled PNG frames, sound and the rest of the project share a 64 MiB import budget. Linking stores only the picture filename on save. Relink after reopening before publishing. Extracted audio remains embedded.

Use **Sprite sheet options** to choose Basic or MaxRects packing, set padding and extrude edges. Trimming removes transparent margins from the sheet. Stacking lets identical frames share a rectangle. Restore each frame on a transparent canvas of `sourceW` by `sourceH` at `offsetX`, `offsetY` from the JSON. The individual PNG sequence retains full stage dimensions.

## AS3 audio and CreateJS

Resolve an embedded library sound by ID or exact filename with `new Sound(new URLRequest("bell.wav"))`. After user interaction, call `sound.play(900, 1, new SoundTransform(0.5, 0))` to start 900 milliseconds in with one repeat, half volume and centered pan. The returned SoundChannel supports stop and completion events. Remote sound streaming is unavailable.

Choose **CreateJS stage sprite** to download an offline EaselJS preview and sprite library. Read the [translation and reuse guide](../../docs/compatibility.md#export-a-createjs-stage-sprite) before migrating frame actions.

See [Recover an older FLA](../../docs/binary-recovery.md) for media extraction, script preservation and optional local video conversion.

## Organize symbols and update images

Choose **Library → Organize…**. Sort by name or placement count, choose a symbol and scrub its preview. Give it a folder path such as `Scenes/Harbor`. Each folder may have its own symbol named Boat. Changing the display name leaves instance names and AS3 references intact. A folder disappears when its last entry moves out.

**Replace all placements** swaps compatible instances across the document, including inside nested definitions. The original remains available. Cyclic substitutions, mismatched frame counts and incompatible symbol types are excluded. **Delete unused** protects placements, bitmap fills, armature textures and linked classes. Studio cannot detect every symbol name constructed dynamically by a script.

For bitmaps, **Update image…** changes the shared pixels while preserving display dimensions. Turn off **Smooth scaled bitmap** for hard-edged pixel art. Smoothing controls direct bitmap placements.

## Trace and select bitmap regions

Select an image and choose **Trace Bitmap** in Properties. Adjust Color Threshold and Minimum Area to combine similar pixels and remove specks. Curve Fit and Corner Threshold simplify the polygon outlines. Inspect and reshape the outer edges and holes, or recolor regions independently. Tracing accepts up to 4,194,304 pixels, 256 regions, 65,536 boundary edges per region and 32,768 outline vertices overall.

For a partial selection, choose **Break apart** on an image, then **Magic Wand** on its rectangular bitmap fill. Click matching areas in the preview to add connected pixels. Clear picks to start over. This workflow approximates smooth edges with polygons.

## Retime an armature

Select the root and choose **Insert pose**. On a paired key, enter a **Pose frame** and choose **Move pose here** or **Copy pose here**. Alternatively, Command-drag or Ctrl-drag the root key and hold Option or Alt to copy. The root and target move together. Choose an empty destination.

Enable **Bone spring** to adjust strength and damping for the armature. Preview a slow reach and a sudden change of direction before exporting. Studio uses its own spring model with one setting per armature.

## Sound on four-state buttons

Edit the button timeline and assign cues to Up, Over or Down. Hit defines the clickable area and stays silent. Use the Play context menu's **Preview buttons…** command, Test Movie or published HTML. A browser may require a click before rollover audio can play. A Stream imported on a button state plays as an Event. Passive video export has no pointer transitions.

## Import Photoshop artwork

Choose **Library → Photoshop…** and open an 8-bit RGB PSD. Visible layers with saved pixels are preselected. Check the layers you want and pick an import mode.

- **Separate layers** builds a Graphic with independently selectable bitmap placements. Studio keeps the saved offsets, opacity and supported blend modes. Photoshop group names become Library folders. Simple raster masks are applied to pixel alpha.
- **Keyframes** places one selected layer per frame, starting with the bottom layer. The Graphic begins at the playhead and extends the parent timeline as needed.
- **Saved composite** imports the file's merged preview. It ignores layer selection. Choose it to preserve the appearance of effects, clipping groups, group masks and adjustment layers when a current composite is available.

**Convert unmasked text to editable text** uses a single style per field. Local font availability, layout and kerning affect the result. Leave it off for the saved raster appearance. Studio does not reproduce the Photoshop compositor or import editable layer effects. The file limit is 48 MiB, with up to 256 layers including groups, 8,192 pixels per side and 64 megapixels across the canvas, layers and masks. PSD decoding uses [ag-psd](https://github.com/Agamnentzar/ag-psd) locally.

## Break text into artwork

Choose **Break apart** on a supported text field to separate visible characters. Combined characters stay together. Break apart an individual character again or choose **Outline remaining characters** to convert letters to editable polygon contours. Duplicate the original first to keep a live text copy. Outlines approximate the rendered font. Input fields, bitmap fonts and more than 256 visible characters per split are excluded.

## Trim a synchronized video

Use **Playback → Video in** and **Video out** to set the inclusive source frame range for this placement. Set First frame within the range. Looping and play-once playback use the same limits during scrubbing and export. **Reset video trim** restores the full source. Other placements are independent. Movie players ignore these limits until synchronized again. Trim separate audio on its own track. Relinking a shorter source clamps the picture range and leaves later custom cues inactive until a longer source is available.

## Select and arrange objects

Drag **Marquee** over the transformed bounds of visible, unlocked objects. With **Lasso** (L), draw a freehand loop or hold Alt or Option, click polygon corners and press Enter. Escape cancels. Hold Shift to add to the current selection. These tools select whole objects by their bounds, including empty portions of an irregular object's bounding rectangle.

Drag a selected object to move the selection together. **Align and distribute** uses the selection bounds or the Stage. Choose horizontal or vertical spacing to equalize the gaps. Convert to Symbol (F8) opens with the selected objects checked.

## Color, gradients and strokes

**Color and swatches** accepts six-digit hex colors and separate fill and stroke alpha percentages. Swap exchanges both paint and opacity. Black and white restores a white fill and a one-pixel black stroke. Add, copy and delete swatches, then Apply to save the palette with the document. Apply solid colors replaces the selected definition's gradient or bitmap fill. Leave that box clear to change drawing defaults only.

On a gradient-filled object, select a stop to edit its position, color and opacity. Use the onstage controls to move, turn and resize the gradient independently of the outline. A radial gradient also has a focal point. Radial resizing uses a uniform radius. Gradients extend their endpoint colors. Reflect and repeat are unavailable. Shape-key interpolation uses two stops.

For uniform strokes, choose the cap, join, miter limit and scaling behavior. **Convert stroke to fill** traces the stroke at its current width, including variable-width strokes. It creates editable polygon outlines. The original interior of a closed path remains separate.

## Constrain joint movement

Right-click a root, bend or wrist control to lock, release or constrain an axis. Drag the movement handles to set positions and the angular grips to change rotation limits. Root X and Y use stage coordinates. Child offsets are relative to their parent bone. An inserted offset key preserves other keyed properties.

## Export the current frame as SVG

Open the document inspector and choose **Export → SVG · Current frame**. The file includes paths, groups, supported gradient fills and clipping, text and embedded image pixels. It opens offline. The description records unsupported effects. Font substitution can change text layout. Scripts, audio and interactive behavior do not run in SVG.

## Edit width, drawing recognition and combined objects

Choose **Width tool** on a Line or Pencil stroke. Drag a center handle to slide a width point along the stroke or either edge to change the width. Up to 64 points describe a symmetric profile. Cubic Pen paths and independent left and right widths are excluded.

The Pencil inspector has per-document options for **Recognize lines**, **Recognize shapes**, **Connect lines** and **Click accuracy**. Enable the options individually. Shape recognition supports axis-aligned rectangles, ellipses and circles. Endpoint snapping keeps the strokes independently editable. Pressure and tilt drawings retain their samples.

Select closed, static solid fills, then right-click a selected object or layer. **Union** keeps visible color regions together. **Intersect** uses the front style. **Punch** subtracts the front shape and **Crop** keeps the portion inside it. Empty results leave the originals intact. Curves become editable polygons. Complex masks, textured fills, animated objects and rigs require separate editing.

## Animate easing and color

Choose a custom Bézier easing curve for all channels or one property. **Split curve** divides a segment without changing its timing. Drag the square between segments or edit its time and value. The round handles control the slopes. Up to 16 segments are supported. Removing a point joins the surrounding segments. Reverse mirrors both time and progress. Copy, paste and Studio motion preset XML retain the segments.

Choose **Instance color** to set brightness, tint or alpha on a placement or its current key. **Advanced** exposes red, green, blue and alpha multipliers and offsets. Tweened keys interpolate the coefficients before applying filters. The effect leaves the shared symbol unchanged. Transparent canvas pixels stay transparent. Positive alpha offsets can reveal bounds in SVG.

## Preserve corners when resizing

Choose **Enable nine-slice** and drag the four guides, or set each border numerically. Scale the instance to stretch its center and edges. The guides belong to the placement and survive compatible swaps. Use bounded canvas artwork at least three pixels wide and high. Native controls, videos and nested slice grids are excluded.

## Link armatures

On frame one, choose **Bone** and drag between unlocked, unkeyed pieces of artwork to connect them. Drag from the elbow to extend a chain to a third piece. Shift-drag to start a branch.

Select a child rig, choose **Branch parent**, then choose a shoulder, elbow, wrist or tip with **Branch joint**. A branch follows the parent joint position and rotation while retaining its own IK or FK controls. IK targets stay in stage space. Use an armature folder to organize the timeline layers.

## Transform artwork on the stage

Select an instance and press **Q** for Free transform. Drag a handle to scale, rotate or skew, or move the transform point to change the pivot. Use the Transform inspector for exact values. Use the dedicated motion path and bone controls for guided and rigged layers.

For a static closed shape with a solid fill, **Distort** moves the four corners. **Envelope** adds eight curve handles. Escape cancels a drag. **Reset envelope** restores the source contour. Studio saves the controls and renders the result as sampled vector outlines. Open paths, gradients, bitmap fills, traced artwork, erased shapes and compound styles are excluded.

## Rulers and alignment guides

Choose **Rulers** beside Grid. Pick a unit and set horizontal and vertical grid spacing separately. Drag out from either ruler and use Select to move a guide. Drag it back onto a ruler to remove it. **Clear guides** affects the active timeline. Document settings control visibility, locking, guide color, snapping and a tolerance of 2, 5 or 10 screen pixels. A nearby guide takes priority over the grid. Numeric inspector fields stay in pixels. Freehand strokes and some transforms bypass point snapping.

## Motion guides and roving

Draw a stroke, mark its layer as a guide and select it under **Motion guide** on the animated layer. **Follow guide width** multiplies both scale axes by the stroke's custom width relative to its base width. **Follow guide color** tints the instance with the solid color or the gradient stops along the path. Stop opacity multiplies the instance opacity. Reverse path reverses both effects. Remove the guide assignment to return to keyed values.

On a position key between two tweened spans, toggle **Rove position key**. Consecutive roving keys keep their positions as waypoints while travel is spread by distance between the surrounding fixed keys. The frame numbers of rotation, scale and opacity edits stay fixed. Pasted motion paths and linked guides take precedence.

## Bevel and gradient effects

Choose **Bevel**, **Gradient glow** or **Gradient bevel** in the filter list. Adjust direction, distance, softness, strength, quality and region. Knockout hides the source. The Canvas renderer uses the artwork's alpha mask. HTML form controls use approximate shadows. SVG export omits these filters.

## Export timeline sound

Choose **Export WAV…** in Export or open Video export options. Choose a first frame and frame count to save a 44.1 kHz, 16-bit stereo PCM file. Independent MovieClips continue across main timeline loops. A silent range produces silence of the requested length. The mix excludes scripts and interactive button sounds. The maximum is 2,000 frames and 128 MiB of PCM data.

## Rotate a flat layer in 3D

Select a canvas layer and choose **Transform → 3D rotation**. Set **Rotate X °** or **Rotate Y °** to tilt the artwork. The regular Rotation field spins it around Z. **Translate Z** moves positive values away from the viewer. With a focal length of 200, a flat layer at Z = 200 appears half size. Adjust the 3D pivot in local pixels. Global axes follow the parent timeline, while local axes follow the transformed artwork.

Set tilt and depth at separate keys and tween the span. The pivot, axes and focal length apply to the placement. Toggle 3D rotation off to return to the original flat view without discarding those keys.

The editor projects each layer as a flat surface in stacking order. Content outside the canvas before projection is clipped. Selection, hit testing and SVG use the unprojected geometry. Native controls, depth sorting, intersecting solids and a shared camera are outside this workflow.

## Distribute drawings to frames

Select two or more visible, unlocked drawings and place the playhead at the first exposure. Open **Align and distribute → Distribute to frames**, choose the number of frames per drawing and click **Create exposures**. Studio shows one drawing at a time from back to front, or in reverse if selected. The command replaces the selected layers’ exposure ranges, preserves registration and extends the timeline as needed. It skips locked and hidden objects. Keyed artwork, masks, guides, rigged pieces and button timelines are excluded.

## Preview at real time

Right-click Play and choose **Keep real time**. The playhead uses elapsed time, skipping intermediate previews if rendering is slow. **Show every frame** restores the default. Neither mode removes frames from an export.

## Import editable SVG

In the Library, choose **SVG artwork…** for SVG files exported by Illustrator or other drawing tools. Groups, basic shapes, paths, gradient stops, simple local clip paths and some text become editable objects. Compound paths and arcs keep their vector geometry without editable Pen handles. Text layout, masks, filters, winding and dashed strokes can differ. Review the import warnings. The importer does not load remote references or run embedded scripts.

Files are limited to 2 MiB, 1,200 XML elements and 32 nesting levels. Export native AI files to SVG first.

## Find and replace

Choose **Find and replace…** in the Library or press Command/Ctrl+F. Search literal text, editable font families or hexadecimal colors. Scope the search to the current timeline and its descendants or the whole document including unused Library items. Preview matches before changing them. A shared symbol appears once and changes everywhere it is used, including locked and hidden placements. Color changes preserve alpha. Scripts, media and named CSS colors stay unchanged.

## History

Choose **History** by the zoom controls. Click a named step or drag the slider to return to an earlier state. Dimmed steps can be restored until you make a new edit. The default history depth is 100 and can be set from 2 to 300 for the session. Clearing history requires confirmation. History resets when switching documents and is excluded from downloaded projects.

## Export animated GIF

Right-click **Export MP4**, select **Animated GIF**, and select a start frame and frame count. Choose whether to loop forever and whether to omit the background. GIF has no audio. The local FFmpeg encoder generates a separate palette for each frame and supports binary transparency. GIF timing rounds to hundredths of a second. Use 50 fps or slower. Prefer QuickTime for partial opacity.

## Reshape with Select

Drag the edge of an unselected, plain rectangle, ellipse, PolyStar or closed Pen path to bend it. Drag a corner to move it. Exactly shared edges and vertices move together in compatible Merge Drawing shapes. Press Escape to cancel. Hold Shift to bypass reshaping. Dragging an already selected drawing still moves it. Rounded rectangles, partial ovals, complex fills, open paths and rigged artwork retain their own controls.

## Move and duplicate scenes

Use the document inspector on the main timeline. **Duplicate scene** creates independent frame data for the active scene. **Move scene earlier** and **Move scene later** reorder the timeline. Copies of named frames get unique suffixes. Scripts retain their original text, including any jump destinations. Some sparse, curved or guided motion is sampled into keys. The commands move sound cues without creating new cues for streams that began in an earlier scene.

## Annotate frames

Select a frame on a layer, choose Label, Comment or Anchor, and enter text. Press Tab to apply. Comments stay in the project. Anchors become named frame destinations in the movie. Drag to move a marker or hold Alt/Option while dragging to copy. A copied anchor gets a unique suffix. Frame ranges carry markers through retiming, cut, paste and reverse. Browser-history navigation and XFL preservation of layer markers are unavailable.

## Continue and join Pen paths

With an open Pen path selected, edit anchors and choose **Continue path** or **Continue from start**. Green endpoints resume a path. Orange endpoints indicate another compatible path you can join. The receiving path determines the final stroke scale. Joining requires visible, unlocked, static paths with matching strokes, opacity and exposure. Masks, rigged objects and linked classes are excluded.

## Transfer motion

Choose **Copy motion** on the tweened source and **Paste motion** at the target frame. Shift-click Paste motion to anchor the end instead. This transfers the full keyed motion, including skew, 3D channels, authored color effects, individual roving keys and compatible easing curves. Transform and alpha values use offsets. An existing destination camera takes precedence. Rigging and guide bindings stay with the original layer.

## Copy symbols between projects

Use **Copy symbol** from a Library item's context menu or **Organize**. Open the destination project in the same Studio tab and choose **Organize → Paste…**. Review the suggested names for nested dependencies before pasting. A single undo removes the transfer. The copy is independent, so changing the source later does not update it.

Embedded images and video, bitmap fills, rig skins and referenced cue sounds travel with the copy. External video links, class links, scripted symbols, missing sounds and transfers over 64 MiB are rejected.

## Compress sound for standalone HTML

In **Publish → Sound compression** choose defaults for Event and Stream sounds. Event covers triggered sounds, including Start. Individual recordings can override both defaults. **Keep source** leaves the original bytes in the HTML. MP3 options are 48 kbps mono at 22.05 kHz, or 128 and 192 kbps stereo at 44.1 kHz. Conversion uses local FFmpeg with libmp3lame. If one recording uses both modes with different settings, the published movie carries both versions. They share one playback identity for Start and Stop.

The project retains original sound data. These choices affect HTML publishing only. WAV, MP4, MOV and WebM export use their own mix and encoder settings.

## Key individual drawings inside a tween

Use a multi-frame artwork symbol for a set of mouths, hands or expressions. Select the instance on a parent frame, choose **Playback → Key drawing**, then pick a thumbnail. The instance switches to Graphic single-frame playback. The chosen drawing holds until the next drawing key. **First frame** controls the initial drawing before the first key. Existing motion continues uninterrupted.

A diamond identifies the drawing change on the timeline. Drag a standalone drawing key to move it within the layer, or hold Option/Alt and drag to copy. Choose **Remove drawing key** to restore the preceding hold. Ordinary **Pick frame** edits the instance’s starting frame. Video clips retain their separate trim controls.

## Set a rotation direction and turn count

Select a tween's starting key and set **Tween rotation**. Auto uses the authored angles. Nearest follows the shorter arc. Clockwise and Counterclockwise follow the chosen direction and add **Extra turns** before reaching the end angle. None holds the starting angle until the next key. A position-only key leaves the rotation interval intact. Path orientation and shape keys use their own controls.

## Color onion skins

Right-click **Onion skin** to choose earlier and later tints, set the nearest opacity, and reduce opacity with distance. The drop is measured in percentage points per frame. Set the step to 2 to display every other frame. **Key drawings only** restricts the preview to exposure starts, drawing keys and keyframes on unlocked layers. These settings stay with the project and do not affect exported artwork.

## Import animated GIFs

Select **Image…** in the Library and open one GIF in a browser with WebCodecs ImageDecoder. Studio composites the source frames, stores each drawing as a Library bitmap and places a Graphic on the current timeline. Edit the symbol to change its exposures. Original pixels remain bitmap artwork. Use Trace Bitmap if you need vector contours.

Set the document frame rate before import. An animation whose timestamps match the document cadence within GIF’s hundredth-second precision gets one exposure per drawing. Other animations use accumulated frame delays sampled at document frame starts. Very short drawings can remain only in the Library. Extending a fractional looping cycle beyond the sampled timeline may shift phase. Zero delays default to 100 ms.

Limits are 48 MiB per GIF, 1,200 drawings, 128 million source pixels in total, 2,000 timeline frames and a 64 MiB estimated project size.

### Set the length of a movie or sound export

Choose a first frame in Video export options. **Frame count** sets a number of drawings, **Through timeline end** finishes on the last frame, and **Duration in seconds** accepts milliseconds up to 600 seconds within the 2,000-frame limit. A longer duration can repeat the timeline while nested movie clips keep playing. These linear exports skip scripts, including `stop()`. MP4, MOV and WebM can end partway through the last frame. GIF uses hundredths of a second with a two-hundredth minimum delay, so a shorter tail extends the preceding drawing. WAV uses the nearest sample.

### Audition and edit a sound

Switch the waveform ruler between Seconds, Frames and Samples. Samples refer to the 44.1 kHz Studio mix. Enable snapping to align trim handles, envelope points and playback to a frame or sample. Click the ruler or enter **Play from** to hear a section without changing the cue. Left and right gains share up to eight point times.

### Draw with a pen tablet

Brush and Eraser retain pressure and tilt when supplied by the browser. The tools use intermediate pointer samples between screen updates. A stretched or reflected symbol keeps the selected stage brush size while you edit inside it. Pressure and tilt tests use simulated input.

### Recover editable XFL artwork

The timeline importer preserves skew and reflection, gradient stop positions and opacity, tint and channel adjustments, guide and lock state, and the first frame of Graphic instances. Color and skew can change during a motion span. Check recovered projects against a reference render before relying on them for production.

The timeline importer reads classic static, dynamic and input text. Classic output fields can retain font, weight, size, color, italics and underline for individual runs. Spacing, alignment and opacity use the first run. Native input fields still use one style. Fonts resolve locally. Review line breaks when the original font is unavailable.

### XFL masks and filters

A vector mask layer becomes an editable Graphic with its own exposures. The artwork underneath keeps its timing, including across blank mask frames. Bitmap and text silhouettes and intersections of nested masks still need manual work.

Instance effects import in stack order. Studio reads blur, glow, drop shadow, bevel, gradient glow, gradient bevel and Adjust Color. Studio converts shadow angles to X and Y offsets and preserves unequal blur axes. Choose **Separate blur axes** to change horizontal and vertical softness independently. **Link blur axes** applies the horizontal value to both. Glow and shadow offer opacity, strength, inner and outer regions, and knockout. Hide shadow source leaves the entire shadow visible. Native form controls use a CSS approximation. Compare color adjustments and filter rendering with a reference before publishing. Review the import warnings for skipped effects and unsupported blend modes.

### Recover XFL motion and sound

ZIP-based FLA and unpacked XFL projects can carry local WAV and MP3 Library members. Studio reads declared sounds on demand, up to 32 MiB total and 16 MiB per item. Files over 8 MB must be PCM WAV at 22.05 kHz or higher with at least 16 bits per sample. Decoded channel data has a 256 MiB budget. The main timeline and symbol timelines recover Event, Start, Stop and Stream cues, repeat counts up to 99, continuous loops, trims and stereo envelopes. Missing, oversized or undecodable assets remain references. Studio does not follow file paths or URLs outside the project. Saving a Studio project retains its recovered sounds. The XFL writer does not export them.

Classic motion spans recover fractional project frame rates, acceleration and directed turns. The last drawn pose in an exposure is interpolated up to the next key. Custom easing and Motion XML still require review.

### Recover XFL media and shape animation

- Local JPEG, PNG and GIF artwork can be recovered from the Library in either an archive or a project folder. GIF artwork uses its first frame. When the source is missing, Studio can recover a lossless bitmap from the matching 0x0305 binary cache. Images are limited to 8,192 pixels per side and 32 megapixels in total.
- Timeline video can use local MP4 or WebM members. FFmpeg samples them at the project frame rate. Enable **Import XFL video soundtracks** before opening the project to extract local video audio as editable WAV assets. The option resets after opening. Overlapping authored sound cues take priority and optional audio never displaces the video frames. Studio limits this recovery to 16 sources, 64 MiB of input and 32 MiB of encoded frame data across 128 megapixels. Missing or undecodable media produce import warnings.
- When an original sound is missing, Studio checks the referenced binary cache. Supported layouts include 16-bit mono or stereo PCM marked 44 kHz and MP3 with a matching low-rate preview. The PCM metadata can disagree with the original recording. Check pitch, duration and sync against a reference.
- A shape tween between single closed, solid, opaque fills with up to 96 vertices becomes an editable contour animation. Studio preserves corners and interpolates color and geometry. Complex fills and multiple contours remain separate keyframes. Compare correspondence and timing before final export.


### Review recovered scenes

The public importer accepts up to 40 MiB of project XML and original images combined, with separate audio and video limits. A missing symbol file now produces a warning in the timeline importer. Studio skips unresolved instances and keeps the available artwork. A Graphic instance with an invalid first frame starts at the last available frame and produces a warning. Review these warnings before comparing playback.

### Shared curves, frame edits and capture

Subselection edits both sides of a shared edge in Merge Drawing when the full segments match. Handle and vertex movements and anchor insertion or deletion form one undo step. A partial overlap or a different segmentation can still require separate edits.

Drag a selected rectangle of timeline cells to move its artwork, annotations and layer sound cues. Hold Option or Alt to duplicate. You can also move an isolated sound cue on a held exposure. Reverse Frames mirrors cue starts while preserving forward audio playback. Detached and timeline-wide cues stay put.

Script-free movie and sprite capture advances independent MovieClips while skipping invisible drawing work. Synchronized Graphics seek to the correct parent frame when they reappear.

### Replace a video and its soundtrack

Use **Source soundtrack** to associate an existing Library sound with a video. New imports with extracted sound already have that association. **Replace video + soundtrack…** or **Relink video + soundtrack…** updates the picture and the sound used by every cue referencing that asset. Timing, envelopes and marker edits stay intact. If the new recording cannot cover an existing cue, the operation leaves both assets unchanged. Picture-only replacement remains available.

A shorter temporary video limits playback to its available frames. Relink the longer version to recover the previous in point, out point and starting frame. Editing a trim on the shorter copy replaces the remembered range.
