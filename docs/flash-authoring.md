# Studio authoring review against Flash Professional CC 2015

**AS3 Studio 1.0 RC**

This is a test plan for the final Flash-branded generation. Adobe dates the change to Animate to February 2016 in its [product FAQ](https://www.adobe.com/products/flash/faq.html) and [release announcement](https://blog.adobe.com/en/publish/2015/11/30/welcome-adobe-animate-cc-a-new-era-for-flash-professional). Keep CS6 results separate. Features introduced with the renamed application are outside this comparison.

Page numbers below refer to the printed pages of [Adobe Flash Professional CC Help, June 12, 2015](https://helpx.adobe.com/pdf/flash_reference.pdf#page=7). Adobe may redirect this URL to newer documentation. Check the edition and footer before using a downloaded copy. The manual includes older tutorials and deprecated material. A section heading alone does not establish that a command shipped in 2015.

**98 of 98 Studio reviews complete · 16 December 2026.** Each check covers the behavior named in its review note or records a support limit. The longer scenario describes the Adobe comparison. Run `npm test` from the repository root for the linked regressions. See the [1.0 RC test report](verification.txt).

[Adobe parity status by feature](#adobe-parity-status)

## How to run the comparison

Use original test art and local media. Make matching 640 × 360 documents at 24 fps with 96 frames, two scenes and a nested eight-frame graphic. Use separate copies for ActionScript 3, HTML5 Canvas and WebGL where applicable. For timing tests, generate a four-second clip with a visible frame counter and a short audio click on each second. Include a second clip at 30 fps and a stereo recording with distinguishable left and right signals.

For a future reference run, record the reference build, OS, target, commands, expected and observed behavior, saved project, and evidence. Compare editable state, undo and redo, reopen, scrub, Test Movie and published playback where relevant. Use the same fonts, zoom and display scale for stills. Record frame numbers and audio offsets for timing discrepancies. Mark unsupported reference combinations separately and leave unverified comparisons open in the parity record.

## Stage, workspace and project durability

[Manual pp. 5, 7–8, 111–121, 127–135, 149–158](https://helpx.adobe.com/pdf/flash_reference.pdf#page=116)

- [x] **W01** Start from a template and a blank document. Change dimensions, frame rate and background. Save a copy and verify that the two documents can diverge independently.
  - **Studio review** · Project save, reload and archive copies. [editor](../tests/browser/editor.js) · [archive](../tests/browser/archive.js)
- [x] **W02** Zoom into a small corner, pan, fit the Stage, reveal offstage content and return to actual size. Check pointer-to-art alignment and confirm no transforms changed.
  - **Studio review** · Zoom controls and path edits after zooming. [editor](../tests/browser/editor.js) · [reshape](../tests/browser/reshape.js)
- [x] **W03** Set ruler units, drag guides, lock them and toggle grid visibility independently of snapping. Compare snap thresholds at two zoom levels.
  - **Studio review** · Ruler units, guides and snapping. [ruler-guides](../tests/browser/ruler-guides.js)
- [x] **W04** Dock, collapse, group and lock panels. Switch workspaces, restore the saved layout and verify that Properties follows the active selection.
  - **Studio review** · Dock collapse and inspector updates. Arbitrary saved panel groups are outside RC support. [ui-kit](../tests/browser/ui-kit.js) · [editor](../tests/browser/editor.js)
- [x] **W05** Run a sequence of drawing, timeline and library edits. Step backward and forward through History. Repeat an eligible operation and verify its selection scope.
  - **Studio review** · Undo, redo and operation history. [history](../tests/browser/history.js)
- [x] **W06** Search for a color, font and text string within one scene and across the document. Replace selected matches and confirm unrelated nested art survives.
  - **Studio review** · Search and replacement scope. [find-replace](../tests/browser/find-replace.js)
- [x] **W07** Save changes, leave the project idle and edit again. In a disposable copy, simulate a failed save, recover the latest changed document and verify successful saving clears stale recovery data.
  - **Studio review** · Draft recovery and stale write protection. Archive saves and local recovery have separate lifecycles. [binary-bitmap](../tests/browser/binary-bitmap.js) · [archive](../tests/browser/archive.js)

## Drawing and path editing

[Manual pp. 4, 219–221, 269–280, 303–314, 317, 335–344](https://helpx.adobe.com/pdf/flash_reference.pdf#page=274)

- [x] **D01** Overlap equal fills, then different fills, in Merge Drawing mode. Lift the top region and compare the remaining contours, holes and split strokes with the reference.
  - **Studio review** · Overlapping regions in Merge Drawing. [merge-drawing](../tests/browser/merge-drawing.js)
- [x] **D02** Repeat with Object Drawing enabled. Move each object without changing the other, enter isolation, edit one contour, then break it apart and repeat the overlap.
  - **Studio review** · Independent drawing objects and conversion. [drawing-more](../tests/browser/drawing-more.js) · [merge-drawing](../tests/browser/merge-drawing.js)
- [x] **D03** Draw lines at constrained angles, centered circles and squares, a rounded rectangle, a polygon and a star. Compare preview, final bounds and retained settings.
  - **Studio review** · Constrained geometry and primitive settings. [drawing-more](../tests/browser/drawing-more.js)
- [x] **D04** Change separate corner radii on a rectangle primitive. Edit inner radius, start angle, end angle and closure on an oval primitive. Reset both before conversion to paths.
  - **Studio review** · Primitive geometry and path conversion. [drawing-more](../tests/browser/drawing-more.js)
- [x] **D05** Draw the same uneven line with Pencil smoothing, straightening and ink options. Compare corner retention, closure and point counts.
  - **Studio review** · Freehand point handling. [pencil](../tests/browser/pencil.js)
- [x] **D06** Create an open Pen path using straight and curved segments. Continue it later, close it, split tangent handles, convert corners and insert and remove anchor points.
  - **Studio review** · Anchor edits and joining paths. [pen](../tests/browser/pen.js) · [pen-join](../tests/browser/pen-join.js)
- [x] **D07** Pull an edge with Selection, drag a shared vertex, then reshape one handle with Subselection. Compare adjacent fills and continuity on both sides.
  - **Studio review** · Dragging edges and shared vertices. [pull-path](../tests/browser/pull-path.js) · [shared-edge](../tests/browser/shared-edge.js)
- [x] **D08** Trace the same stroke at 50%, 100% and 400% with brush zoom scaling enabled and disabled. Measure width in document coordinates and compare the cursor preview.
  - **Studio review** · Brush preview and zoom scaling. [brush](../tests/browser/brush.js) · [stylus](../tests/browser/stylus.js)
- [x] **D09** Save, rename, reuse and remove a custom brush with a noncircular tip and rotation. For a supported pen, vary pressure and tilt. Record hardware limitations separately.
  - **Studio review** · Brush settings and simulated pen input. Physical pen response remains unverified. [stylus](../tests/browser/stylus.js) · [brush](../tests/browser/brush.js)
- [x] **D10** Paint across a fill, line and empty area using each paint mode. Repeat with a selected region and with a stroke beginning inside a closed outline.
  - **Studio review** · Paint targeting and stroke placement. [paint-tools](../tests/browser/paint-tools.js) · [brush](../tests/browser/brush.js)
- [x] **D11** Erase through nested fills, strokes and empty space using each eraser mode. Remove a single enclosed region with the Faucet and verify neighboring edges.
  - **Studio review** · Erasure modes and affected artwork. [eraser](../tests/browser/eraser.js)
- [x] **D12** Test gap closing at several opening widths with Paint Bucket. Recolor the outline with Ink Bottle and sample stroke, fill and gradient independently with Eyedropper.
  - **Studio review** · Fill boundaries and paint tools. [paint-tools](../tests/browser/paint-tools.js)
- [x] **D13** Apply Smooth, Straighten and Optimize to copies of one detailed curve. Compare point reduction, closed paths, corners and undo fidelity.
  - **Studio review** · Point reduction and undo. [reshape](../tests/browser/reshape.js)
- [x] **D14** Repeat a freehand outline with different drawing preferences. Record recognition of lines, corners and shapes, endpoint joining and selection tolerance.
  - **Studio review** · Drawing preferences and line recognition. [recognition](../tests/browser/recognition.js)

## Color, compositing and transforms

[Manual pp. 142–143, 147–148, 259–263, 291–297, 299–300, 318–328, 338–344](https://helpx.adobe.com/pdf/flash_reference.pdf#page=343)

- [x] **C01** Set a numeric fill, transparent stroke and saved swatch. Swap colors, restore defaults, duplicate and delete swatches, and reopen a second document to check palette scope.
  - **Studio review** · Palette edits and saved colors. [swatches](../tests/browser/swatches.js)
- [x] **C02** Build linear and radial gradients with partially transparent stops. Add, move and remove stops, shift the focal point, rotate and resize the gradient independently of the contour.
  - **Studio review** · Stop positions, colors and gradient output. [gradient-stops](../tests/browser/gradient-stops.js)
- [x] **C03** Use a tiled bitmap fill inside a clipped region. Scale, skew and rotate the fill, then move its containing shape and inspect seams at high zoom.
  - **Studio review** · Bitmap texture transforms. [bitmap-fill](../tests/browser/bitmap-fill.js)
- [x] **C04** Change stroke width, cap, join, miter limit and scale mode. Compare sharp corners after nonuniform resizing. Convert a stroke to a fill and inspect both edges.
  - **Studio review** · Stroke properties and outlines. [strokes](../tests/browser/strokes.js)
- [x] **C05** Apply a variable-width profile to a curved stroke. Move, duplicate and delete width controls and inspect the end caps when the path direction reverses.
  - **Studio review** · Width controls and rendered profiles. [width-tool](../tests/browser/width-tool.js)
- [x] **C06** Select by marquee, lasso and polygon, group nested objects and change stacking order. Enter and exit a group, distribute objects and align against both selection and Stage.
  - **Studio review** · Selection, alignment and stacking order. [stage-selection](../tests/browser/stage-selection.js) · [stacking](../tests/browser/stacking.js)
- [x] **C07** Move the pivot, rotate, skew, flip, scale and reset. Compare numeric transform fields with handle movement. Distort a raw shape and inspect its envelope after commit.
  - **Studio review** · Transform handles and shape distortion. [free-transform](../tests/browser/free-transform.js) · [shape-envelope](../tests/browser/shape-envelope.js)
- [x] **C08** Compare Union, Intersect, Punch and Crop on overlapping drawing objects with a hole. Inspect which operand survives and whether the resulting outline is editable.
  - **Studio review** · Boolean results on overlapping objects. [booleans](../tests/browser/booleans.js)
- [x] **C09** Apply tint, brightness, alpha and advanced channel adjustments to separate instances. Test overlapping blend modes over transparent and solid backgrounds.
  - **Studio review** · Color adjustments and compositing. [tint](../tests/browser/tint.js) · [effects](../tests/browser/effects.js)
- [x] **C10** Stack shadow, blur, glow, bevel and color adjustments. Reorder, disable, copy and remove effects. Check edge padding and whether cached instances refresh after edits.
  - **Studio review** · Filter settings and rendering. [bevel](../tests/browser/bevel.js) · [effects](../tests/browser/effects.js)
- [x] **C11** On a supported movie clip, rotate and translate along three axes. Compare local and global axes, pivot, perspective and vanishing point when nested and animated.
  - **Studio review** · Projected layers only. Native nested 3D camera behavior is outside scope. [perspective](../tests/browser/perspective.js)

## Artwork, text, symbols and interchange

[Manual pp. 226–229, 264–268, 281–290, 315–316, 318–320, 329–334, 362–380](https://helpx.adobe.com/pdf/flash_reference.pdf#page=269)

- [x] **L01** Import a transparent PNG, a JPEG and a numbered image sequence. Compare library assets, frame ordering, missing numbers, pixel dimensions, smoothing and compression.
  - **Studio review** · Image assets and numbered sequence import. [image-sequence](../tests/browser/image-sequence.js) · [editor](../tests/browser/editor.js)
- [x] **L02** Break apart a bitmap and select a color range. Trace a second copy at two detail settings. Verify the traced result contains editable contours and holes.
  - **Studio review** · Raster tracing and editable geometry. [trace-bitmap](../tests/browser/trace-bitmap.js)
- [x] **L03** Import a layered PSD with masks, transparency, text and effects. Compare selective layer import, flattening and editable options against a composite rendered by the source application.
  - **Studio review** · PSD layer import. Full Photoshop effects fidelity is unsupported. [psd](../tests/browser/psd.js)
- [x] **L04** Import layered Illustrator artwork containing clipping paths, gradients and live text. Compare registration, editable paths, layer-to-frame mapping and fallback rasterization.
  - **Studio review** · Native Illustrator layer import is unsupported. Use SVG interchange. [svg-import](../tests/browser/svg-import.js)
- [x] **L05** Create static, dynamic and input text. Mix fonts, spacing, alignment and multiline layout. Test rotated text, missing fonts, embedded glyph subsets and a character outside the subset.
  - **Studio review** · Text modes, formatting and fonts. [classic-text](../tests/browser/classic-text.js) · [fonts](../tests/browser/fonts.js)
- [x] **L06** Break a word into characters and then outlines. Inspect counters and kerning. Verify the original editable text remains intact in a duplicate symbol.
  - **Studio review** · Converting text to contours. [text-outlines](../tests/browser/text-outlines.js)
- [x] **L07** Create folders and duplicate names in the Library. Sort, preview, rename, replace, update and delete assets. Check references across scenes and nested symbols after every operation.
  - **Studio review** · Library organization and references. [library-organizer](../tests/browser/library-organizer.js)
- [x] **L08** Convert a selection to each symbol type using multiple registration positions. Duplicate an instance, duplicate its definition and swap symbols. Compare shared edits with instance-only overrides.
  - **Studio review** · Symbol conversion and placement. [symbols](../tests/browser/symbols.js)
- [x] **L09** Edit a nested symbol in place and in isolation. Follow the breadcrumb path back to the root. Compare parent transforms, playhead restoration and the visibility of surrounding art.
  - **Studio review** · Nested symbol editing and preview. [symbols](../tests/browser/symbols.js) · [nested-preview](../tests/browser/nested-preview.js)
- [x] **L10** Set a graphic to loop, play once and hold one frame with different starting offsets. Compare parent seeks with independent movie clip playback in Test Movie.
  - **Studio review** · Graphic playback within a parent timeline. [drawing-keys](../tests/browser/drawing-keys.js) · [scene-order](../tests/browser/scene-order.js)
- [x] **L11** Give a button distinct Up, Over, Down and Hit artwork. Check a hit region extending outside the visible art, rollover, drag-out, release and disabled preview.
  - **Studio review** · Button interactions and state changes. [editor](../tests/browser/editor.js) · [button-sounds](../tests/browser/button-sounds.js)
- [x] **L12** Configure nine-slice scaling on a bordered panel. Compare corners, edges and center at several aspect ratios. Repeat after swapping the library item.
  - **Studio review** · Resizing a sliced symbol. [nine-slice](../tests/browser/nine-slice.js)
- [x] **L13** Copy a shared asset between projects. Resolve a naming collision, update the source, then test the destination with the source unavailable.
  - **Studio review** · Cross-project transfer. Automatic external library synchronization is outside scope. [library-transfer](../tests/browser/library-transfer.js)
- [x] **L14** Export a frame as SVG with a gradient, mask, bitmap and text. Open it independently and inspect view bounds, clipping, external dependencies and editable path structure.
  - **Studio review** · Standalone SVG output. [svg-export](../tests/browser/svg-export.js)

## Timeline, scenes and frame animation

[Manual pp. 122–126, 136–141, 214–218, 222–225, 229–230, 236–237](https://helpx.adobe.com/pdf/flash_reference.pdf#page=219)

- [x] **T01** Build a folder with three art layers and one guide. Reorder, collapse, lock, hide and outline them individually and as a group. Compare editor visibility with published content.
  - **Studio review** · Layer folders and copied layer state. [folders](../tests/browser/folders.js) · [layer-copy](../tests/browser/layer-copy.js)
- [x] **T02** Extend a held drawing, insert a copied keyframe and then a blank keyframe. Compare clearing a key with removing its frames. Check the previous exposure and downstream timing.
  - **Studio review** · Held and blank frame ranges. [exposures](../tests/browser/exposures.js)
- [x] **T03** Move and copy a rectangle of frames across multiple layers, including a locked layer. Paste over occupied cells, reverse the sequence and compare unaffected layers.
  - **Studio review** · Moving and copying frame selections. [ranges](../tests/browser/ranges.js)
- [x] **T04** Draw a short cycle frame by frame. Set onion-skin limits, move the playhead with fixed and sliding ranges, compare outlines with full art and edit multiple frames together.
  - **Studio review** · Onion display limits and layer visibility. [onion-display](../tests/browser/onion-display.js) · [onion-layers](../tests/browser/onion-layers.js)
- [x] **T05** Scrub through blank cells, step in both directions and loop a selected interval. Check first and final frames, playback speed and whether the range survives a timeline switch.
  - **Studio review** · Playback controls and frame navigation. [transport](../tests/browser/transport.js)
- [x] **T06** Attach labels and comments on adjacent layers. Move frames, duplicate a scene and reorder scenes. Compare jumps to named frames with sequential playback through the boundary.
  - **Studio review** · Timeline annotations and scene order. [frame-markers](../tests/browser/frame-markers.js) · [scene-order](../tests/browser/scene-order.js)
- [x] **T07** Mask two layers with one animated silhouette. Lock for preview, unlock to edit, detach one layer and compare the edge of the mask in the editor and exported output.
  - **Studio review** · Mask rendering in published output. [mask-export](../tests/browser/mask-export.js)
- [x] **T08** Distribute several objects to layers, then build successive exposures from the selection. Check object order, names, registration and frame count after reopening.
  - **Studio review** · Selection and exposures. Distribution requires unkeyed drawings without masks, guides or bones. [stage-selection](../tests/browser/stage-selection.js) · [exposures](../tests/browser/exposures.js)

## Tweens, guides, curves and rigging

[Manual pp. 1–2, 5, 161–213](https://helpx.adobe.com/pdf/flash_reference.pdf#page=166)

- [x] **A01** Apply a classic tween between matching instances with scale, rotation and color changes. Inspect intermediate values, specified turns and behavior with a missing or incompatible endpoint.
  - **Studio review** · Tween turns and color changes. [tween-spin](../tests/browser/tween-spin.js) · [tint](../tests/browser/tint.js)
- [x] **A02** Attach a classic tween to a curved guide with snapped endpoints. Toggle path orientation, move one anchor and detach the guide. Check that the guide itself stays out of the movie.
  - **Studio review** · Motion guides and path editing. [guides](../tests/browser/guides.js) · [motion-path](../tests/browser/motion-path.js)
- [x] **A03** Vary a guide’s width and color along its length. Compare resulting size and color changes to constant-width and solid-color controls.
  - **Studio review** · Guide width and color influence. [guide-style](../tests/browser/guide-style.js)
- [x] **A04** Add a custom classic ease to one property and then to all properties. Sample the first, quarter, middle and final positions to distinguish ease from duration changes.
  - **Studio review** · Custom easing across channels. [multi-ease](../tests/browser/multi-ease.js) · [animation-more](../tests/browser/animation-more.js)
- [x] **A05** Create a motion tween from raw artwork and from an existing symbol. Inspect automatic conversion, target selection and how the editor handles multiple selected objects.
  - **Studio review** · Motion targets and eligibility feedback. [motion](../tests/browser/motion.js) · [motion-plus](../tests/browser/motion-plus.js)
- [x] **A06** Key horizontal position, vertical position, rotation and opacity on different frames. Remove a single property key and verify interpolation of unrelated properties is unchanged.
  - **Studio review** · Channel keys and sampled rotation. [property-keys](../tests/browser/property-keys.js)
- [x] **A07** Edit a motion path with handles, replace it with a copied path, reverse it and compare path orientation and spacing with fixed and roving keys.
  - **Studio review** · Path geometry and intermediate key timing. [motion-path](../tests/browser/motion-path.js) · [roving](../tests/browser/roving.js)
- [x] **A08** Stretch, split, join and reverse motion spans. Copy motion to a second object at a different origin. Inspect key timing, offsets, color effects and endpoint continuity.
  - **Studio review** · Motion transfer and reversed timing. [motion-plus](../tests/browser/motion-plus.js) · [reverse](../tests/browser/reverse.js)
- [x] **A09** Apply a motion preset to a second target and save a custom preset. Reload it in a new document and verify the destination object retains its identity.
  - **Studio review** · Saved motion presets and target offsets. [presets](../tests/browser/presets.js)
- [x] **A10** In Motion Editor, isolate a curve, add points, change tangent handles and apply easing. Compare graph values to the Stage at the same playhead positions.
  - **Studio review** · Graph controls and evaluated values. [motion-graph](../tests/browser/motion-graph.js)
- [x] **A11** Copy a curve spanning 10–40 to a property spanning 100–200. Test ordinary paste and fit-to-range paste separately. Check absolute values versus rescaled values and the time axis.
  - **Studio review** · Ordinary and fitted paste yield distinct sampled positions. [motion-graph](../tests/browser/motion-graph.js)
- [x] **A12** Shape-tween two asymmetric silhouettes. Compare angular and distributed interpolation, then add matching shape hints in contour order and check the middle frame for unwanted twists.
  - **Studio review** · Shape interpolation and paired hints. [shape-more](../tests/browser/shape-more.js) · [hints](../tests/browser/hints.js)
- [x] **A13** Tween a fill with a hole, a stroke and a gradient. Reverse endpoint winding and remove one hint. Compare invalid tween feedback when the endpoint is grouped art.
  - **Studio review** · Shape and drawing keys. Arbitrary compound morphs are outside RC guarantees. [shape-more](../tests/browser/shape-more.js) · [drawing-keys](../tests/browser/drawing-keys.js)
- [x] **A14** Rig three symbol instances into a jointed arm. Move the tip, reposition the root and add a branch. Verify joint hierarchy, armature layer creation and undo.
  - **Studio review** · Joint creation and branching. [bone-tool](../tests/browser/bone-tool.js) · [armature-branches](../tests/browser/armature-branches.js)
- [x] **A15** Rig one continuous filled shape and adjust which bones influence nearby vertices. Compare deformation at both ends of the bend and check for detached contours.
  - **Studio review** · Chain deformation. Arbitrary per-vertex influence painting is outside scope. [chain](../tests/browser/chain.js)
- [x] **A16** Lock, release and limit rotation and translation using onstage controls. Drag beyond each limit and compare actual joint values with Properties. Repeat after reopening.
  - **Studio review** · Joint controls and solver limits. [joint-controls](../tests/browser/joint-controls.js) · [limits](../tests/browser/limits.js)
- [x] **A17** Insert poses at frames 1, 25 and 49. Retime the middle pose and vary spring and damping settings. Compare tip position and settling time during preview and playback.
  - **Studio review** · Pose timing and retiming. [pose-timing](../tests/browser/pose-timing.js)
- [x] **A18** On a supported target, compare a posed armature with one controlled interactively in the movie. Verify that unsupported combinations produce clear feedback and preserve the source rig.
  - **Studio review** · Studio rig and playback checks. Native AIR runtime IK is unsupported. [chain](../tests/browser/chain.js) · [realtime](../tests/browser/realtime.js)

## Sound authoring, synchronization and export

[Manual pp. 5, 252–258, 391–393](https://helpx.adobe.com/pdf/flash_reference.pdf#page=257)

- [x] **S01** Import a stereo WAV and MP3 into the Library, onto the Stage and by dropping onto a layer. Compare active frame, waveform, library reuse, duration and invalid-file handling.
  - **Studio review** · Importing audio and handling invalid sources. [sound-import](../tests/browser/sound-import.js)
- [x] **S02** Assign a sound with Event synchronization. Set another sound on a fresh keyframe and check the remembered mode. Repeat with Stream and compare the resulting exposure lengths.
  - **Studio review** · Timeline sound assignments and sync settings. [sound-layers](../tests/browser/sound-layers.js)
- [x] **S03** Trigger Event twice before the first copy ends. Repeat with Start and then Stop. Compare overlapping voices, the sound being stopped and unrelated simultaneous sounds.
  - **Studio review** · Voice scheduling and stopping. [audio-runtime](../tests/browser/audio-runtime.js)
- [x] **S04** Place a Stream click track beneath numbered frames. Scrub forward and backward, pause, seek, resume and loop. Check that playback follows the timeline even after a slow frame.
  - **Studio review** · Timeline seeking and scrub audio. [scrub-sound](../tests/browser/scrub-sound.js)
- [x] **S05** Split the stream at frame 25, move the second segment to frame 49 and inspect the gap. Verify the first resumed sample follows the cut without replaying the beginning.
  - **Studio review** · Audio placement during frame edits. [sound-frames](../tests/browser/sound-frames.js)
- [x] **S06** Trim a sound using in and out points. Set a finite repeat count, then continuous looping. Check boundary samples and how a short exposure affects each sync mode.
  - **Studio review** · Trim boundaries and playback settings. [sound-edit](../tests/browser/sound-edit.js) · [sound-more](../tests/browser/sound-more.js)
- [x] **S07** Apply fade-in, fade-out and channel effects. Edit left and right envelope points independently. Compare channel peaks at the beginning, midpoint and end of each segment.
  - **Studio review** · Independent stereo levels and ramps. [envelope](../tests/browser/envelope.js) · [sound-more](../tests/browser/sound-more.js)
- [x] **S08** Attach sounds to button states. Exercise repeated rollover, press, drag-out and release while background audio plays. Verify the correct state triggers and no stray duplicate starts.
  - **Studio review** · State-triggered button audio. [button-sounds](../tests/browser/button-sounds.js)
- [x] **S09** Remove an assignment without deleting its library asset, replace the source and reopen. Check all remaining placements, trim points, envelopes and use counts.
  - **Studio review** · Sound placement and editing. [sound-layers](../tests/browser/sound-layers.js) · [sound-edit](../tests/browser/sound-edit.js)
- [x] **S10** Compare individual asset compression with document-wide stream and event settings. Inspect output duration, channels, sample rate, file size, clipping and the timing of the last click.
  - **Studio review** · Audio publishing settings and output size. [publish-audio](../tests/browser/publish-audio.js) · [audio-budget](../tests/browser/audio-budget.js)

## Video import, preview and delivery

[Manual pp. 2–3, 240–251, 381–384, 394, 419–424](https://helpx.adobe.com/pdf/flash_reference.pdf#page=246)

- [x] **V01** Import the numbered H.264 clip as a timeline reference. Test library-only import and immediate placement. Scrub to frames 1, 24, 25 and 96 and compare visible counters.
  - **Studio review** · Video placement and frame preview. [video](../tests/browser/video.js)
- [x] **V02** Repeat with audio included and excluded. Scrub across click boundaries and play the timeline with Enter. Compare the 30 fps source against the 24 fps document and measure drift.
  - **Studio review** · Source timing and audio handling. [video-more](../tests/browser/video-more.js) · [movie-audio](../tests/browser/movie-audio.js)
- [x] **V03** Trace two poses over the reference. Publish the movie and inspect both image and audio tracks. The traced animation should remain while the H.264 guide and its sound stay out of the deliverable.
  - **Studio review** · Guide visibility and rendered output. [video-more](../tests/browser/video-more.js) · [linear-export](../tests/browser/linear-export.js)
- [x] **V04** Import a compatible embedded FLV and compare it with the H.264 reference. Inspect timeline extension, scaling, clipping, project size and frame visibility in the supported published target.
  - **Studio review** · Studio video import. Native embedded FLV playback in Flash is outside scope. [video-more](../tests/browser/video-more.js)
- [x] **V05** Place external video in a playback component. Change dimensions, skin, autoplay and control visibility. Test delayed loading, pause, seek, replay and end-of-media behavior using local test media.
  - **Studio review** · Browser playback controls. Legacy component skins are unsupported. [video-controls](../tests/browser/video-controls.js)
- [x] **V06** Add timed cue points to a test video and inspect embedded markers. Check names, times and callback order during playback, seeks across cues and replay from the beginning.
  - **Studio review** · Cue timing and navigation. [video-cues](../tests/browser/video-cues.js)
- [x] **V07** Move the local media folder after saving. Open offline, locate the missing source, relink a replacement and verify placement, trim and cue timing. Check behavior with a shorter replacement.
  - **Studio review** · Replacing media and preserving trim settings. [video-relink](../tests/browser/video-relink.js) · [video-trim](../tests/browser/video-trim.js)
- [x] **V08** Import a damaged file and a valid file with an unavailable codec. Record diagnostic details and verify the document remains editable without losing the prior video.
  - **Studio review** · Media validation. Codec availability depends on the browser. [video](../tests/browser/video.js)
- [x] **V09** Export a movie with nested animation, transparency and a stereo track. Compare frame count, dimensions, first and last frames, alpha and click synchronization in an independent decoder.
  - **Studio review** · Encoded audio and video output. MP4 does not preserve alpha. [webm-audio](../tests/browser/webm-audio.js) · [mp4](../tests/browser/mp4.js)
- [x] **V10** Compare timeline-end export with a fixed-duration export using a looping movie clip and a stop frame. Record how the reference handles nested playback and any external encoder dependency.
  - **Studio review** · Duration and frame range selection. [movie-duration](../tests/browser/movie-duration.js) · [movie-range](../tests/browser/movie-range.js)

## Delivery across formats

[Manual pp. 3–4, 7, 27–40, 150–151, 385–394](https://helpx.adobe.com/pdf/flash_reference.pdf#page=34)

- [x] **P01** Convert a copy of the animation to Canvas and WebGL. Compare editable timelines, names, unsupported effects, warnings and the original file before and after conversion.
  - **Studio review** · CreateJS output only for this review. Editable WebGL document conversion is unsupported. [createjs](../tests/browser/createjs.js)
- [x] **P02** Generate a sprite sheet from a symbol with empty frames, repeated poses and an off-center pivot. Reconstruct the cycle from its metadata and inspect trimming, padding and registration.
  - **Studio review** · Sheet layout and frame metadata. [sprites](../tests/browser/sprites.js)
- [x] **P03** Publish Canvas with bitmap packing enabled and disabled. Set a small atlas limit, inspect generated images and compare frame edges, loading and filenames on repeat publication.
  - **Studio review** · Canvas output and sprite sheets reviewed separately. Automatic atlas packing parity is unverified. [createjs](../tests/browser/createjs.js) · [sprites](../tests/browser/sprites.js)
- [x] **P04** Export still images and a numbered sequence with transparent regions and hidden layers. Compare alpha, color, crop, frame order and output count after independent reimport.
  - **Studio review** · Rendered frames and sequence archive. [linear-export](../tests/browser/linear-export.js) · [editor](../tests/browser/editor.js)
- [x] **P05** Compare Test Movie with the exported SWF, Canvas and WebGL versions where supported. Inspect nested timing, guide omission, masks, buttons and sound. Record any target-specific fallback.
  - **Studio review** · Browser, mask and SWF export checks. No WebGL target or Adobe player verification. [createjs](../tests/browser/createjs.js) · [mask-export](../tests/browser/mask-export.js) · [editor](../tests/browser/editor.js)
- [x] **P06** Move each self-contained output to a clean folder, disable external access and replay. Inspect missing dependencies, bundled libraries and asset paths. Document required external services separately.
  - **Studio review** · Offline browser playback of self-contained exports. [editor](../tests/browser/editor.js) · [station](../tests/browser/station.js)

## Adobe parity status

**0 of 98 comparisons verified.** Flash Professional CC 2015 cannot run on the review machine. No matching Adobe traces were available. W01, W02, W04 and W07 still require project, viewport, workspace and recovery comparisons. They locate related Studio tests. A green test establishes the listed Studio behavior. Each comparison against an Adobe build still needs a recorded reference version and matching project. Features from later Flash releases and Studio-specific exports are included here to keep the distinction visible.

| Cases | Studio checks | Comparison still needed |
|---|---|---|
| W03, W05–06 | [Rulers and guides](../tests/browser/ruler-guides.js), [History](../tests/browser/history.js), [Find and replace](../tests/browser/find-replace.js) | Gesture coverage, recorded commands and scene boundaries |
| D01–07 | [Merge Drawing](../tests/browser/merge-drawing.js), [Pen joins](../tests/browser/pen-join.js), [edge and vertex drags](../tests/browser/pull-path.js) | Mixed fills, cutout ovals and tolerance at different zoom levels |
| D08–14 | [Brush](../tests/browser/brush.js), [eraser](../tests/browser/eraser.js), [paint and gap handling](../tests/browser/paint-tools.js), [recognition](../tests/browser/recognition.js) | Physical pen pressure and tilt, brush footprints and shape recognition thresholds |
| C01–05 | [Swatches](../tests/browser/swatches.js), [gradient stops](../tests/browser/gradient-stops.js), [bitmap fill](../tests/browser/bitmap-fill.js), [stroke widths](../tests/browser/width-tool.js) | Gradient interpolation and asymmetric widths |
| C06–08 | [Selection](../tests/browser/stage-selection.js), [Free Transform](../tests/browser/free-transform.js), [envelope](../tests/browser/shape-envelope.js), [boolean operations](../tests/browser/booleans.js) | Deformation of compound objects, gradients and bitmap fills |
| C09–11 | [Tint](../tests/browser/tint.js), [relief filters](../tests/browser/bevel.js), [projected layers](../tests/browser/perspective.js) | Filter pixels, global camera and projected hit testing |
| L01–06 | [Image sequences](../tests/browser/image-sequence.js), [bitmap tracing](../tests/browser/trace-bitmap.js), [PSD](../tests/browser/psd.js), [SVG](../tests/browser/svg-import.js), [outlines](../tests/browser/text-outlines.js) | Native Illustrator import, Photoshop effects and font substitution |
| L07–14 | [Organizer](../tests/browser/library-organizer.js), [symbols](../tests/browser/symbols.js), [nine-slice](../tests/browser/nine-slice.js), [transfer](../tests/browser/library-transfer.js), [SVG export](../tests/browser/svg-export.js) | External library updates and format-specific loss |
| T01–08 | [Frame ranges](../tests/browser/ranges.js), [onion skin](../tests/browser/onion-layers.js), [annotations](../tests/browser/frame-markers.js), [scene order](../tests/browser/scene-order.js), [exposures](../tests/browser/exposures.js) | Long timelines, masking across nested folders and cue continuity at scene cuts |
| A01–11 | [Guide styling](../tests/browser/guide-style.js), [roving](../tests/browser/roving.js), [property curves](../tests/browser/multi-ease.js), [motion transfer](../tests/browser/motion-plus.js), [drawing keys](../tests/browser/drawing-keys.js) | Arc-length sampling, motion origin and curve handles at matching subframes |
| A12–18 | [Shape hints](../tests/browser/hints.js), [shape interpolation](../tests/browser/shape-more.js), [Bone tool](../tests/browser/bone-tool.js), [branches](../tests/browser/armature-branches.js), [pose timing](../tests/browser/pose-timing.js) | Native IK constraints, spring response and arbitrary mesh weights |
| S01–10 | [Sound layers](../tests/browser/sound-layers.js), [scrub](../tests/browser/scrub-sound.js), [envelopes](../tests/browser/envelope.js), [button states](../tests/browser/button-sounds.js), [compression](../tests/browser/publish-audio.js) | Latency on physical hardware, sample alignment after MP3 compression and repeated seeks |
| V01–10 | [Controls](../tests/browser/video-controls.js), [cue points](../tests/browser/video-cues.js), [trims](../tests/browser/video-trim.js), [range](../tests/browser/movie-range.js), [stereo WebM](../tests/browser/webm-audio.js) | Legacy component behavior, linked media and script-driven stopping |
| P01–06 | [Sprite sheets](../tests/browser/sprites.js), [CreateJS](../tests/browser/createjs.js), [GIF](../tests/browser/gif.js), [WAV](../tests/browser/wav-export.js) | Target-specific interactivity, original SWF display lists and WebGL publishing |

## Compare rendered movies

Render the same original project in the reference application and Studio. Match frame range, dimensions, frame rate, audio sample rate, channel layout, background and alpha settings. Prefer lossless video with PCM audio to keep encoding differences out of the comparison. Run the following command from the repository root with FFmpeg and ffprobe installed.

```sh
node tools/compare-movies.js reference.mov studio.mov
```

The JSON report compares the first video stream and first audio stream. Pixel checks use decoded eight-bit RGBA frames. Timing checks use presentation timestamps and frame durations from ffprobe. Audio checks compare decoded floating-point PCM and timestamps in blocks of 1,024 samples per channel. Ranges are inclusive and start at 1. The command exits with 0 for a match, 1 for differences and 2 if comparison fails.

Record the application version, export settings, operating system and report with each case. Lossy encoding, channel conversions, fonts, alpha and color management can all cause differences. An exact match establishes agreement for those rendered frames and samples only. Verify layer structure, editing, scripts and interactions separately.
